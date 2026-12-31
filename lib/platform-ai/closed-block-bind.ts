// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Put existing customer keys under a policy that carries the retention lock (dev-board#2286), one key at a time.
 * Run through scripts/openrouter-bind-lock.mts; steps and undo in doc/openrouter-account-rotation.md.
 *
 * Only active keys of the current OpenRouter account. A key keeps the families it is blocked from:
 *   - already under one of our eight policies: left alone (they carry the lock themselves);
 *   - opted out of the default (nothing blocked): the "none" policy;
 *   - an explicit policy we do not know: ours with the same restrictions apart from the lock, else a conflict.
 * Nothing is written unless all eight policies read back with the lock and no key is in conflict. Before each PUT the
 * original state goes to the record file; after it the state and the policy are read back. The first failure stops the
 * run and leaves that key as it is. The record holds key hashes, user ids and policy contents, never a key.
 */
import fs from 'node:fs';
import { getDb } from '../db';
import * as mgmt from '../openrouter-mgmt';
import { closedBlockConfig, effectivePolicyId, hasRetentionLock, keyAccountFingerprint, RETENTION_LOCK, type ClosedBlockConfig } from './closed-block';

type State = mgmt.PolicyAssignmentState;
interface Target { label: string; id: string; config: Record<string, unknown> }
interface Entry { at: string; userId: string; hash: string; before: State; beforeConfig: Record<string, unknown> | null; target: string }
export interface BindLine { userId: string; key: string; action: 'none' | 'bind' | 'bound' | 'restore' | 'restored' | 'conflict' | 'failed'; policy?: string; reason?: string }
export interface BindReport { problems: string[]; lines: BindLine[]; otherAccount: number; stopped: boolean }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const only = (s: State, id: string) => s.policy_ids.length === 1 && s.policy_ids[0] === id && !s.opted_out;
const reasonOf = (e: unknown) => e instanceof mgmt.OpenRouterMgmtError ? `${e.kind}${e.status ? ` ${e.status}` : ''}` : e instanceof Error ? e.message : 'error';
const short = (hash: string) => hash.slice(0, 8);

/** A policy's restrictions without the lock, comparable whatever the order of fields and lists. */
function restrictions(config: Record<string, unknown>): string {
    const plain = (v: unknown): unknown => Array.isArray(v) ? v.map(plain).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, plain(x)])) : v;
    return JSON.stringify(plain(Object.fromEntries(Object.entries(config).filter(([k, v]) => v != null && !(k in RETENTION_LOCK)))));
}

function config(): ClosedBlockConfig & { openPolicyId: string } {
    const cfg = closedBlockConfig();
    if (!cfg?.openPolicyId || !mgmt.currentMgmtAccount()) throw new Error('not_configured: OPENROUTER_CLOSED_BLOCK_* with a "none" policy and OPENROUTER_PROVISIONING_KEY are required');
    return cfg as ClosedBlockConfig & { openPolicyId: string };
}

async function readTargets(cfg: ClosedBlockConfig & { openPolicyId: string }) {
    const targets: Target[] = [], problems: string[] = [];
    for (const [label, id] of [['default', cfg.defaultPolicyId], ...Object.entries(cfg.policies), ['none', cfg.openPolicyId]]) {
        const p = await mgmt.getModelAvailabilityPolicy(id, cfg.workspaceId);
        if (!hasRetentionLock(p.config)) problems.push(`${label}: retention lock missing`);
        if (p.isWorkspaceDefault !== (label === 'default')) problems.push(`${label}: wrong default status`);
        if (label === 'none' && p.ignoredModels.length) problems.push('none: blocks models');
        targets.push({ label, id, config: p.config });
    }
    return { targets, problems };
}

/** What this key needs. `target` is absent when nothing has to change. */
async function planKey(hash: string, cfg: ClosedBlockConfig, targets: Target[]) {
    const before = await mgmt.getKeyPolicyAssignment(hash, cfg.workspaceId);
    const now = effectivePolicyId(before, cfg);
    if (before.policy_ids.length > 1) return { before, conflict: 'several explicit policies' };
    if (targets.some(t => t.id === now)) return { before };
    if (!now) return before.opted_out ? { before, beforeConfig: null, target: targets.find(t => t.label === 'none')! } : { before, conflict: 'no policy in effect and not opted out' };
    const beforeConfig = (await mgmt.getModelAvailabilityPolicy(now, cfg.workspaceId)).config;
    const target = targets.find(t => restrictions(t.config) === restrictions(beforeConfig));
    return target ? { before, beforeConfig, target } : { before, conflict: 'explicit policy with other restrictions' };
}

export async function bindRetentionLock(opts: { apply?: boolean; userIds?: string[]; record?: string } = {}): Promise<BindReport> {
    const cfg = config();
    if (opts.apply && !opts.record) throw new Error('record_required: --apply needs --record=<new file>');
    const all = getDb().prepare('SELECT userId, orKeyHash, mgmtAccount FROM openrouter_keys WHERE disabledAt IS NULL ORDER BY id').all() as { userId: string; orKeyHash: string; mgmtAccount: string | null }[];
    const wanted = all.filter(r => !opts.userIds || opts.userIds.includes(r.userId));
    const rows = wanted.filter(r => keyAccountFingerprint(r.mgmtAccount) === mgmt.currentMgmtAccount());
    const { targets, problems } = await readTargets(cfg);
    const report: BindReport = { problems, lines: [], otherAccount: wanted.length - rows.length, stopped: false };
    const line = (r: { userId: string; orKeyHash: string }, action: BindLine['action'], more: Partial<BindLine> = {}) => ({ userId: r.userId, key: short(r.orKeyHash), action, ...more });

    // Look at every key first: a conflict anywhere stops the run before anything is written
    for (const r of rows) {
        try {
            const p = await planKey(r.orKeyHash, cfg, targets);
            report.lines.push(p.conflict ? line(r, 'conflict', { reason: p.conflict }) : p.target ? line(r, 'bind', { policy: p.target.label }) : line(r, 'none'));
        } catch (e) { report.lines.push(line(r, 'failed', { reason: reasonOf(e) })); }
    }
    if (!opts.apply) return report;
    if (problems.length || report.lines.some(l => l.action === 'conflict' || l.action === 'failed')) { report.stopped = true; return report; }

    fs.writeFileSync(opts.record!, '', { flag: 'wx', mode: 0o600 });
    for (const [i, r] of rows.entries()) {
        if (report.lines[i].action !== 'bind') continue;
        try {
            const p = await planKey(r.orKeyHash, cfg, targets); // read again: this is the state the PUT is conditional on
            if (p.conflict) throw new Error(p.conflict);
            if (!p.target) { report.lines[i] = line(r, 'none'); continue; }
            const entry: Entry = { at: new Date().toISOString(), userId: r.userId, hash: r.orKeyHash, before: p.before, beforeConfig: p.beforeConfig ?? null, target: p.target.id };
            fs.appendFileSync(opts.record!, `${JSON.stringify(entry)}\n`, { flush: true });
            await mgmt.putKeyPolicyAssignment(r.orKeyHash, cfg.workspaceId, p.target.id, true, p.before);
            const after = await mgmt.getKeyPolicyAssignment(r.orKeyHash, cfg.workspaceId);
            const read = (await mgmt.getModelAvailabilityPolicy(p.target.id, cfg.workspaceId)).config;
            if (!only(after, p.target.id) || !hasRetentionLock(read) || restrictions(read) !== restrictions(p.target.config)) throw new Error('read back does not match');
            report.lines[i] = line(r, 'bound', { policy: p.target.label });
        } catch (e) {
            report.lines[i] = line(r, 'failed', { reason: reasonOf(e) });
            report.stopped = true;
            break;
        }
    }
    return report;
}

/**
 * Put the keys in a record file back as they were, last one first; `userIds` limits it to those users. A key changed since
 * then stops the run. "none" is not needed: it is taken out of the configuration first, or the next request binds again.
 */
export async function restoreBindings(file: string, opts: { apply?: boolean; userIds?: string[] } = {}): Promise<BindReport> {
    const cfg = closedBlockConfig();
    if (!cfg || !mgmt.currentMgmtAccount()) throw new Error('not_configured: OPENROUTER_CLOSED_BLOCK_* and OPENROUTER_PROVISIONING_KEY are required');
    const entries = fs.readFileSync(file, 'utf-8').split('\n').filter(Boolean).map(l => JSON.parse(l) as Entry)
        .filter(e => !opts.userIds || opts.userIds.includes(e.userId)).reverse();
    const report: BindReport = { problems: [], lines: [], otherAccount: 0, stopped: false };
    for (const e of entries) {
        const line = (action: BindLine['action'], reason?: string) => { report.lines.push({ userId: e.userId, key: short(e.hash), action, ...(reason ? { reason } : {}) }); };
        const isBefore = (s: State) => same([...s.policy_ids].sort(), [...e.before.policy_ids].sort()) && s.opted_out === e.before.opted_out;
        const read = () => mgmt.getKeyPolicyAssignment(e.hash, cfg.workspaceId);
        try {
            let now = await read();
            if (isBefore(now)) { line('none'); continue; }
            if (!only(now, e.target)) { line('conflict', 'changed since the record was made'); report.stopped = true; break; }
            if (!opts.apply) { line('restore'); continue; }
            if (e.before.policy_ids.length) await mgmt.putKeyPolicyAssignment(e.hash, cfg.workspaceId, e.before.policy_ids[0], true, now);
            else { // it was opted out: OpenRouter takes that only from a key without an explicit policy
                await mgmt.putKeyPolicyAssignment(e.hash, cfg.workspaceId, cfg.defaultPolicyId, true, now);
                now = await read();
                await mgmt.putKeyPolicyAssignment(e.hash, cfg.workspaceId, cfg.defaultPolicyId, false, now);
            }
            if (!isBefore(await read())) throw new Error('read back does not match');
            line('restored');
        } catch (err) { line('failed', reasonOf(err)); report.stopped = true; break; }
    }
    return report;
}
