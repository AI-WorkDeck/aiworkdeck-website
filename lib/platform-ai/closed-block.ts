// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Per-key, per-family opt-out of the OpenRouter closed-weight block (item 302).
 *
 * The desktop calls OpenRouter directly with the user's sub-key, so the only enforcement at OpenRouter is a guardrail.
 * OpenRouter model_availability semantics per key (verified live by the lead, 2026-12-18):
 *   - a key has at most ONE explicit policy; assigning another replaces it, and assigning one clears opted_out;
 *   - the effective policy is the explicit one if present, else the workspace default unless opted_out;
 *   - unassigning an explicit policy restores the earlier opted_out state (a key that was opted out comes back fully
 *     OPEN), so this code NEVER sends assigned:false for a non-default policy;
 *   - PUT default assigned:true clears the explicit policy and the opt-out (full block);
 *   - opting out of the default (assigned:false) works only while there is no explicit policy (else 409).
 *
 * Config (all three or the feature is off: no calls, behaviour as before; a partial or malformed set is also off):
 *   - `OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID`: the combined policy, the workspace default, blocks all three families;
 *   - `OPENROUTER_CLOSED_BLOCK_POLICIES`: JSON keyed by the sorted, comma-joined set of BLOCKED families, all six
 *     non-empty proper subsets: anthropic, openai, google, "anthropic,google", "anthropic,openai", "google,openai".
 *     None of them is a workspace default (a workspace has only one). A seventh key "none" switches the retention lock
 *     on (below); without it only regions are handled, as before;
 *   - `OPENROUTER_CLOSED_BLOCK_WORKSPACE_ID`.
 *
 * Per key, B = families whose region verdict (lib/platform-ai/ai-region.ts `closedWeight`) is not true:
 *   - B = all three → under the default with no explicit policy and not opted out (PUT default assigned:true);
 *   - B = empty → with the retention lock: the explicit policy "none" (one PUT). Without it: opted out with no explicit
 *     policy (explicit present: PUT default true, re-read, PUT default false);
 *   - otherwise → the explicit policy POLICIES[B] (one PUT assigned:true, atomic from any state).
 * The state is re-read before every PUT and passed as expected_assignment; a 409 gets one re-read and retry per step.
 *
 * Retention lock (dev-board#2286): the user holds the key, so what our clients send cannot be relied on. The policies
 * themselves force zero-retention endpoints (`enforce_zdr_*`) and allow the ones that may keep parts for safety review
 * (`allow_safety_retention_*`): see RETENTION_LOCK. A key has one policy at a time, so all eight carry it, also "none",
 * which blocks no family. With the lock on, a key is handed out only when the policy in effect has been read back with
 * every one of these fields, whatever the region. New keys: see `releaseNewKey`. Keys on the old account are not covered.
 *
 * Fail closed: after the steps the state is read and must block every family in B. A failed step toward more access
 * leaves the key as it was (still blocking at least B) and is only logged; if B is not fully blocked (a step toward
 * less access failed, or the state cannot be read while B is non-empty or the lock is on) `ensureClosedBlock` returns ok:false and the
 * caller must not hand the key out. Logs carry the policy label and the error kind/status only: never a key, key hash,
 * IP or country.
 */
import * as mgmt from '@/lib/openrouter-mgmt';
import { CLOSED_FAMILIES, type AiRegion, type ClosedFamily } from './ai-region';
import { getDb } from '@/lib/db';

type Env = Record<string, string | undefined>;

export interface ClosedBlockConfig {
    workspaceId: string;
    defaultPolicyId: string;
    /** sorted comma-joined blocked set → policy id (the six non-empty proper subsets) */
    policies: Record<string, string>;
    /** The policy that blocks no family and only carries the retention lock ("none"). Set = the lock is on. */
    openPolicyId?: string;
}

/** What every policy must carry when the lock is on. OpenRouter has no safety-retention field for the other two groups. */
export const RETENTION_LOCK: Record<string, true> = {
    enforce_zdr_anthropic: true, enforce_zdr_openai: true, enforce_zdr_google: true, enforce_zdr_xai: true, enforce_zdr_other: true,
    allow_safety_retention_google: true, allow_safety_retention_openai: true, allow_safety_retention_other: true,
};
export const hasRetentionLock = (config: Record<string, unknown>) => Object.keys(RETENTION_LOCK).every(k => config[k] === true);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const warned = new Set<string>();
const warnOnce = (msg: string) => { if (!warned.has(msg)) { warned.add(msg); console.warn(msg); } };

/** Canonical key of a family set: sorted, comma-joined. */
export const setKey = (families: readonly string[]) => [...new Set(families.map(f => f.trim().toLowerCase()))].sort().join(',');

/** The six non-empty proper subsets of the closed families, as setKey strings. */
export const SUBSET_KEYS: string[] = (() => {
    const out: string[] = [];
    for (let mask = 1; mask < (1 << CLOSED_FAMILIES.length) - 1; mask++) out.push(setKey(CLOSED_FAMILIES.filter((_, i) => mask & (1 << i))));
    return out.sort();
})();

/** null = feature off. A partial or malformed configuration is also off (and logged once): never guess a policy id. */
export function closedBlockConfig(env: Env = process.env): ClosedBlockConfig | null {
    const raw = (env.OPENROUTER_CLOSED_BLOCK_POLICIES ?? '').trim();
    const workspaceId = (env.OPENROUTER_CLOSED_BLOCK_WORKSPACE_ID ?? '').trim();
    const defaultPolicyId = (env.OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID ?? '').trim();
    if (!raw && !workspaceId && !defaultPolicyId) return null;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
    const policies: Record<string, string> = {};
    const open = (parsed as { none?: unknown } | null)?.none;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            const key = setKey(k.split(','));
            if (SUBSET_KEYS.includes(key) && typeof v === 'string' && UUID.test(v)) policies[key] = v;
        }
    }
    const ids = SUBSET_KEYS.map(k => policies[k]);
    const valid = UUID.test(workspaceId) && UUID.test(defaultPolicyId) && ids.every(Boolean)
        && (open === undefined || (typeof open === 'string' && UUID.test(open)))
        && new Set([defaultPolicyId, ...ids, ...(open === undefined ? [] : [open])]).size === SUBSET_KEYS.length + (open === undefined ? 1 : 2);
    if (!valid) {
        warnOnce('[closed-block] OPENROUTER_CLOSED_BLOCK_* incomplete or malformed: feature off');
        return null;
    }
    if (open === undefined) warnOnce('[closed-block] no "none" policy: keys are set by region only, without the retention lock');
    return { workspaceId, defaultPolicyId, policies, ...(open === undefined ? {} : { openPolicyId: open as string }) };
}

const errInfo = (e: unknown) => e instanceof mgmt.OpenRouterMgmtError ? `${e.kind}${e.status ? ` ${e.status}` : ''}` : 'error';
const is409 = (e: unknown) => e instanceof mgmt.OpenRouterMgmtError && e.status === 409;

/** Families the key is effectively blocked from. An explicit policy we do not know counts as blocking nothing. */
export function effectiveBlocked(state: mgmt.PolicyAssignmentState, cfg: ClosedBlockConfig): Set<ClosedFamily> {
    const explicit = state.policy_ids[0];
    if (explicit) {
        if (explicit === cfg.defaultPolicyId) return new Set(CLOSED_FAMILIES);
        const key = Object.keys(cfg.policies).find(k => cfg.policies[k] === explicit);
        return new Set((key ? key.split(',') : []) as ClosedFamily[]);
    }
    return !state.opted_out && state.workspace_default_policy_ids.includes(cfg.defaultPolicyId) ? new Set(CLOSED_FAMILIES) : new Set();
}

/** The policy that governs the key now: the explicit one, else the workspace default unless opted out, else none. */
export function effectivePolicyId(state: mgmt.PolicyAssignmentState, cfg: ClosedBlockConfig): string | null {
    return state.policy_ids[0] ?? (!state.opted_out && state.workspace_default_policy_ids.includes(cfg.defaultPolicyId) ? cfg.defaultPolicyId : null);
}

/** The blocked set B of a region verdict: every family whose verdict is not true (a disabled family is blocked). */
export function blockedSet(region: Pick<AiRegion, 'closedWeight'>): ClosedFamily[] {
    return CLOSED_FAMILIES.filter(f => region.closedWeight[f] !== true);
}

interface Step { policyId: string; label: string; assign: boolean }

/** Next PUT toward the target for B, or null when the state is already the target. */
export function nextStep(state: mgmt.PolicyAssignmentState, cfg: ClosedBlockConfig, blocked: readonly ClosedFamily[]): Step | null {
    const D = cfg.defaultPolicyId;
    const hasExplicit = state.policy_ids.length > 0;
    if (blocked.length === CLOSED_FAMILIES.length) {
        return hasExplicit || state.opted_out ? { policyId: D, label: 'default', assign: true } : null;
    }
    if (blocked.length === 0) {
        if (cfg.openPolicyId) return state.policy_ids.length === 1 && state.policy_ids[0] === cfg.openPolicyId ? null : { policyId: cfg.openPolicyId, label: 'none', assign: true };
        if (hasExplicit) return { policyId: D, label: 'default', assign: true }; // never unassign an explicit policy
        return state.opted_out ? null : { policyId: D, label: 'default', assign: false };
    }
    const key = setKey(blocked);
    const target = cfg.policies[key];
    return state.policy_ids.length === 1 && state.policy_ids[0] === target ? null : { policyId: target, label: key, assign: true };
}

export interface ClosedBlockResult {
    /** false = a family in B is not (or cannot be shown to be) blocked, or the retention lock is not confirmed: do not hand the key out. */
    ok: boolean;
    status: 'off' | 'other_account' | 'in_sync' | 'changed' | 'failed';
    calls: number;
}

/** NULL = minted before tagging: the retired account when one is configured, otherwise the only (current) account. */
export const keyAccountFingerprint = (account: string | null | undefined) => account ?? mgmt.retiredMgmtAccount() ?? mgmt.currentMgmtAccount();

/** The block policies live on the current account; a key minted on another (retired) account is not ours to manage. */
function onCurrentAccount(hash: string): boolean {
    const current = mgmt.currentMgmtAccount();
    if (!current) return false;
    let account: string | null | undefined;
    try {
        account = (getDb().prepare('SELECT mgmtAccount FROM openrouter_keys WHERE orKeyHash = ? ORDER BY id DESC LIMIT 1')
            .get(hash) as { mgmtAccount: string | null } | undefined)?.mgmtAccount;
    } catch { account = undefined; }
    return keyAccountFingerprint(account) === current;
}

/** Bring one key's assignment in line with the region verdict of this request. One at a time per key, in the order asked. */
export async function ensureClosedBlock(hash: string, region: AiRegion, env: Env = process.env): Promise<ClosedBlockResult> {
    const cfg = closedBlockConfig(env);
    if (!cfg) return { ok: true, status: 'off', calls: 0 };
    if (!onCurrentAccount(hash)) return { ok: true, status: 'other_account', calls: 0 };
    const apply = async () => {
        note(hash, region, false); // an earlier check no longer counts once the state may change
        const result = await applyClosedBlock(hash, region, cfg);
        if (result.status === 'failed') last.delete(hash); else note(hash, region, true);
        return result;
    };
    const run = (running.get(hash) ?? Promise.resolve()).then(apply, apply);
    running.set(hash, run);
    try { return await run; } finally { if (running.get(hash) === run) running.delete(hash); }
}

/** Policies read with the full lock, for a few minutes. Only a yes is kept. */
const LOCK_FRESH_MS = 5 * 60_000;
async function policyLocked(policyId: string | null, cfg: ClosedBlockConfig): Promise<boolean> {
    if (!policyId) return false;
    if (Date.now() - (lockSeen.get(policyId) ?? 0) < LOCK_FRESH_MS) return true;
    lockSeen.delete(policyId);
    try {
        if (!hasRetentionLock((await mgmt.getModelAvailabilityPolicy(policyId, cfg.workspaceId)).config)) return false;
    } catch (e) {
        console.warn(`[closed-block] policy read failed (${errInfo(e)})`);
        return false;
    }
    lockSeen.set(policyId, Date.now());
    return true;
}

export const UNCONFIRMED = 'closed_block_unconfirmed';

/** Whether a key minted on this account must go through `confirmDefaultLock` and `releaseNewKey`. */
export function lockNewKeys(account: string | null, env: Env = process.env): boolean {
    return !!account && account === mgmt.currentMgmtAccount() && !!closedBlockConfig(env)?.openPolicyId;
}

/** Without a verdict a new key keeps the default, which blocks all three families. */
type Verdict = Pick<AiRegion, 'closedWeight'>;
const ALL_BLOCKED: Verdict = { closedWeight: { anthropic: false, openai: false, google: false } };

/**
 * Before a key is made: a new key starts under the workspace default, so that policy must be the default and carry the
 * lock. Always read afresh, together with the policy the key will get for this region (kept a few minutes, `policyLocked`).
 * Checked first so that retries during a fault do not leave a row of stopped keys.
 */
export async function confirmDefaultLock(region: Verdict = ALL_BLOCKED, env: Env = process.env): Promise<void> {
    const cfg = closedBlockConfig(env);
    try {
        const B = blockedSet(region), other = B.length === CLOSED_FAMILIES.length ? null : cfg!.policies[setKey(B)] ?? cfg!.openPolicyId!;
        const [policy, otherLocked] = await Promise.all([mgmt.getModelAvailabilityPolicy(cfg!.defaultPolicyId, cfg!.workspaceId), other ? policyLocked(other, cfg!) : true]);
        if (policy.isWorkspaceDefault === true && hasRetentionLock(policy.config)) {
            lockSeen.set(cfg!.defaultPolicyId, Date.now());
            if (otherLocked) return;
            console.warn('[closed-block] the policy for this request does not carry the retention lock: no key made');
            throw new Error(UNCONFIRMED);
        }
        console.warn('[closed-block] the workspace default does not carry the retention lock: no key made');
    } catch (e) {
        if (e instanceof Error && e.message === UNCONFIRMED) throw e;
        console.warn(`[closed-block] default policy read failed (${errInfo(e)}): no key made`);
    }
    throw new Error(UNCONFIRMED);
}

/**
 * A key just made: OpenRouter cannot create one stopped, so stop it, read back that the (locked) default governs it, set
 * and read back the policy for this region while it is still stopped, then start it. Throws on any failure; the caller has
 * not handed the key out and queues it for replacement: a start without an answer may still take effect.
 */
export async function releaseNewKey(hash: string, region: Verdict = ALL_BLOCKED, env: Env = process.env): Promise<void> {
    try {
        const cfg = closedBlockConfig(env)!;
        await mgmt.setKeyDisabled(hash, true);
        const state = await mgmt.getKeyPolicyAssignment(hash, cfg.workspaceId);
        if (effectivePolicyId(state, cfg) !== cfg.defaultPolicyId) throw new Error('not_default');
        const set = await applyClosedBlock(hash, region, cfg, state);
        if (!set.ok) throw new Error('not_set');
        await mgmt.setKeyDisabled(hash, false);
        if (set.status !== 'failed') note(hash, region, true);
    } catch (e) {
        console.warn(`[closed-block] new key not confirmed (${errInfo(e)}): it stays unused`);
        throw new Error(UNCONFIRMED);
    }
}

/** `known`: the state just read by the caller. */
async function applyClosedBlock(hash: string, region: Verdict, cfg: ClosedBlockConfig, known?: mgmt.PolicyAssignmentState): Promise<ClosedBlockResult> {
    const B = blockedSet(region);
    let calls = 0;
    const unread = B.length === 0 && !cfg.openPolicyId; // may the key go out when its state cannot be read
    const read = async () => { calls++; return mgmt.getKeyPolicyAssignment(hash, cfg.workspaceId); };
    const covered = (s: mgmt.PolicyAssignmentState) => { const eb = effectiveBlocked(s, cfg); return B.every(f => eb.has(f)); };

    let state: mgmt.PolicyAssignmentState;
    try { state = known ?? await read(); } catch (e) {
        console.warn(`[closed-block] assignment read failed (${errInfo(e)})${unread ? '' : ': key withheld'}`);
        return { ok: unread, status: 'failed', calls };
    }
    let changed = false, failed = false;
    // at most two PUTs are ever needed (explicit → default → opted out); four bounds a misbehaving upstream
    for (let i = 0; i < 4; i++) {
        const step = nextStep(state, cfg, B);
        if (!step) break;
        try {
            try {
                calls++;
                await mgmt.putKeyPolicyAssignment(hash, cfg.workspaceId, step.policyId, step.assign, state);
            } catch (e) {
                if (!is409(e)) throw e;
                // the stored state changed since our read: re-read once and retry this step if it is still needed
                state = await read();
                const again = nextStep(state, cfg, B);
                if (!again) break;
                calls++;
                await mgmt.putKeyPolicyAssignment(hash, cfg.workspaceId, again.policyId, again.assign, state);
            }
            changed = true;
            state = await read();
        } catch (e) {
            console.warn(`[closed-block] ${step.assign ? 'assign' : 'opt-out of'} ${step.label} failed (${errInfo(e)})`);
            failed = true;
            try { state = await read(); } catch { return { ok: unread, status: 'failed', calls }; }
            break; // leave the key as it is; the coverage check below decides whether it may be handed out
        }
    }
    if (!covered(state)) {
        console.warn('[closed-block] key does not block every ineligible family: key withheld');
        return { ok: false, status: 'failed', calls };
    }
    if (cfg.openPolicyId && !(await policyLocked(effectivePolicyId(state, cfg), cfg))) {
        console.warn('[closed-block] retention lock not confirmed: key withheld');
        return { ok: false, status: 'failed', calls };
    }
    return { ok: true, status: failed ? 'failed' : changed ? 'changed' : 'in_sync', calls };
}

// ---- background variant for the desktop's periodic ai-usage read: never delays the answer, throttled per key ----
const THROTTLE_MS = 10 * 60_000;
/** `confirmed`: OpenRouter has answered that the key is set to this verdict; false while that is under way or unknown. */
interface Check { sig: string; at: number; confirmed: boolean }
const shared = <T>(name: string): Map<string, T> =>
    ((globalThis as unknown as Record<symbol, Map<string, T> | undefined>)[Symbol.for(name)] ??= new Map());
const last = shared<Check>('awd.closed-block.last');
const running = shared<Promise<ClosedBlockResult>>('awd.closed-block.running');
/** policy id → when it was last read with the full retention lock */
const lockSeen = shared<number>('awd.closed-block.lock');
/** Test only. */
export function __resetClosedBlockThrottleForTests() { last.clear(); lockSeen.clear(); }

const sigOf = (region: Verdict) => JSON.stringify(region.closedWeight);
function note(hash: string, region: Verdict, confirmed: boolean) { last.set(hash, { sig: sigOf(region), at: Date.now(), confirmed }); }
function recent(hash: string, region: Verdict): Check | null {
    const prev = last.get(hash);
    return prev && prev.sig === sigOf(region) && Date.now() - prev.at < THROTTLE_MS ? prev : null;
}

/** After ai-key: the next periodic read within the throttle window does not re-check the key. */
export function noteClosedBlockChecked(hash: string, region: AiRegion) {
    if (!recent(hash, region)) note(hash, region, false);
}

/** With the lock on: `releaseNewKey` (or a check since) has read this key back with exactly this verdict. */
export function releasedFor(hash: string, region: AiRegion, env: Env = process.env): boolean {
    return !!closedBlockConfig(env)?.openPolicyId && !!recent(hash, region)?.confirmed;
}

/** Set the key to this verdict unless that was confirmed within the throttle window. Confirmed means `in_sync` or `changed`. */
export async function confirmClosedBlock(hash: string, region: AiRegion, env: Env = process.env): Promise<ClosedBlockResult['status']> {
    if (closedBlockConfig(env) && recent(hash, region)?.confirmed) return 'in_sync';
    return (await ensureClosedBlock(hash, region, env)).status;
}

/** Fire-and-forget sync; returns the promise only so tests can await it (null = skipped). */
export function syncClosedBlockInBackground(hash: string, region: AiRegion, env: Env = process.env): Promise<ClosedBlockResult> | null {
    if (!closedBlockConfig(env)) return null;
    if (recent(hash, region)) return null;
    note(hash, region, false);
    // a failed one is forgotten there: retry on the next read
    return ensureClosedBlock(hash, region, env).catch(() => { last.delete(hash); return { ok: false, status: 'failed', calls: 0 } as ClosedBlockResult; });
}

// ---- daily refresh of the policies' ignored_models from the OpenRouter catalogue (cost-ledger cron) ----

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models?output_modalities=all';

export interface PolicyRefreshEntry { status: 'updated' | 'unchanged' | 'skipped' | 'failed'; models?: number; added?: number; reason?: string }
export interface PolicyRefreshResult {
    status: 'off' | 'done' | 'skipped';
    reason?: string;
    /** "default" = the combined policy; the rest keyed by blocked set ("anthropic", "google,openai", …). */
    policies?: Record<string, PolicyRefreshEntry>;
}

/** Catalogue ids of a family: `<family>/…` or `~<family>/…`, `:variant` suffixes included, kept exactly as given. */
export function familyModelIds(ids: readonly string[], family: ClosedFamily): string[] {
    return [...new Set(ids.filter(id => {
        const s = id.trim().toLowerCase();
        return s.startsWith(`${family}/`) || s.startsWith(`~${family}/`);
    }))].sort();
}

/**
 * Add new models to the block policies: all three families to the combined default, each subset policy the union of its
 * families.
 * Add-only: the PUT list is the policy's current list plus catalogue ids it lacks, so a short catalogue can never unblock
 * a model; sent only when something is missing. An empty or failed catalogue fetch is skipped and logged (never an
 * empty list). is_workspace_default is written exactly as read (never flipped); a subset policy that reads as the
 * default, or the combined one that reads as not, is left alone and reported. Assignments are never sent.
 */
export async function refreshClosedBlockPolicies(fetcher: typeof fetch = fetch, env: Env = process.env): Promise<PolicyRefreshResult> {
    const cfg = closedBlockConfig(env);
    if (!cfg) return { status: 'off' };
    let ids: string[] = [];
    try {
        const res = await fetcher(OPENROUTER_MODELS_URL, { signal: AbortSignal.timeout(20_000), cache: 'no-store', redirect: 'error' });
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.data)) ids = data.data.map((m: { id?: unknown }) => m?.id).filter((x: unknown): x is string => typeof x === 'string');
        }
    } catch { ids = []; }
    if (!ids.length) {
        console.warn('[closed-block] model catalogue empty or unavailable: policy refresh skipped');
        return { status: 'skipped', reason: 'catalogue_unavailable' };
    }
    const perFamily = Object.fromEntries(CLOSED_FAMILIES.map(f => [f, familyModelIds(ids, f)])) as Record<ClosedFamily, string[]>;
    const targets: { label: string; policyId: string; fresh: string[]; isDefault: boolean }[] = [
        { label: 'default', policyId: cfg.defaultPolicyId, fresh: CLOSED_FAMILIES.flatMap(f => perFamily[f]), isDefault: true },
        ...SUBSET_KEYS.map(k => ({ label: k, policyId: cfg.policies[k], fresh: (k.split(',') as ClosedFamily[]).flatMap(f => perFamily[f]), isDefault: false })),
    ];
    const policies: PolicyRefreshResult['policies'] = {};
    for (const t of targets) {
        if (!t.fresh.length) {
            console.warn(`[closed-block] catalogue has no models for ${t.label}: policy left as is`);
            policies[t.label] = { status: 'skipped', reason: 'no_family_models' };
            continue;
        }
        try {
            const policy = await mgmt.getModelAvailabilityPolicy(t.policyId, cfg.workspaceId);
            if (policy.isWorkspaceDefault !== undefined && policy.isWorkspaceDefault !== t.isDefault) {
                console.warn(`[closed-block] ${t.label} policy is_workspace_default is ${policy.isWorkspaceDefault}, expected ${t.isDefault}: left as is`);
                policies[t.label] = { status: 'skipped', reason: 'unexpected_default_status' };
                continue;
            }
            const current = new Set(policy.ignoredModels);
            const missing = t.fresh.filter(id => !current.has(id));
            if (!missing.length) { policies[t.label] = { status: 'unchanged', models: current.size }; continue; }
            const next = [...policy.ignoredModels, ...missing];
            // keep every other stored config field; drop nulls (the authoring schema takes values, not cleared fields)
            const config = Object.fromEntries(Object.entries(policy.config).filter(([, v]) => v !== null && v !== undefined));
            const id = await mgmt.putModelAvailabilityPolicy(t.policyId, cfg.workspaceId, policy.name, { ...config, ignored_models: next }, policy.isWorkspaceDefault);
            if (id && id !== t.policyId) console.error(`[closed-block] ${t.label} policy now has another id: update OPENROUTER_CLOSED_BLOCK_*`);
            policies[t.label] = { status: 'updated', models: next.length, added: missing.length };
        } catch (e) {
            console.warn(`[closed-block] ${t.label} policy refresh failed (${errInfo(e)})`);
            policies[t.label] = { status: 'failed', reason: errInfo(e) };
        }
    }
    return { status: 'done', policies };
}
