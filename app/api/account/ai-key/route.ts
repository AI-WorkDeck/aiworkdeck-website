import { platformProvider, bailianConfigured, platformBaseUrl, bailianConfig } from '@/lib/platform-ai/config';
import { issueRuntimeToken, runtimeTokenFor } from '@/lib/platform-ai/auth';
import { retireOpenRouter, domesticQuota } from '@/lib/platform-ai/billing';
import { platformModels, intlDefaultModel, domesticDefaultModel } from '@/lib/platform-ai/catalog';
import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { getSessionUser } from '@/lib/sessions';
import {
    getActiveKeyRow,
    decryptKeyMaterial,
    isEncryptionConfigured,
} from '@/lib/openrouter-keys';
import { syncAiQuota } from '@/lib/ai-quota';
import { getSpendableBalance } from '@/lib/credits';
import { trialBlockReason } from '@/lib/trial';
import { pickLangText, resolveRequestLocale } from '@/lib/api-locale';
import { canCircleUserCallOverseasModel, getUserCircleFirm } from '@/lib/circle-firms';
import { bqtLinkedLawyer } from '@/lib/bqt-member';
import { modelAllowed } from '@/lib/platform-ai/ai-region';
import { requestRegion } from '@/lib/platform-ai/person-region';
import { zeroRetentionFilter } from '@/lib/platform-ai/zero-retention';
import { ensureClosedBlock, noteClosedBlockChecked, releasedFor, UNCONFIRMED } from '@/lib/platform-ai/closed-block';
import { accountOfRow, keyAccountFor, twoAccountMode } from '@/lib/openrouter-account-routing';
import { queueKeyReplacement } from '@/lib/openrouter-keys';
import { withQuotaLock } from '@/lib/ai-quota';
import { withTransaction } from '@/lib/db';
import { refreshBqtSnapshot } from '@/lib/bqt-ai';

export const dynamic = 'force-dynamic';

const runtimeTokenError = (e: unknown) => e instanceof Error && ['account_key_required', 'not_configured'].includes(e.message) ? e.message : 'upstream_failed';

/**
 * 取 provisioned OpenRouter key 明文（契约 §9）。
 * - 桌面端：Bearer awdk_ 鉴权（主路径）
 * - 账户页：Cookie 鉴权（掩码展示 + 复制，供手动配置）
 *
 * 幂等：已有未禁用 key → 解密返回同一把。这条幂等性是 server 模式下 per-user 计费
 * 隔离的前提，反复调用必须拿到同一把 key，否则用量统计会被打散。
 *
 * **契约变更（Credits 重构 P3）**：不再有 409 no_allocation。
 * 「先去官网分配额度」这一步已经取消——有 Credits 就自动开 key。没有 Credits 时
 * 返回 409 `no_credits`，桌面端应引导去充值而不是去「分配」。
 */
export async function POST(request: NextRequest) {
    const lang = resolveRequestLocale(request, undefined, 'zh');
    const t = (zh: string, en: string) => pickLangText(lang, zh, en);

    const viaKey = resolveKeyUser(request, { allowBridge: true });
    const user = viaKey ?? (await getSessionUser());
    if (!user) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    // 绑定了包晴天的律师不受本站试用约束（DeepSeek 用量优先扣包晴天积分，其余走钱包）。
    const bqt = bqtLinkedLawyer(user.id);
    if (platformProvider() === 'bailian') {
        const responseHeaders = { 'Cache-Control': 'no-store' };
        if (!bqt && trialBlockReason(user.id)) return NextResponse.json({ error: trialBlockReason(user.id) }, { status: 409, headers: responseHeaders });
        if (request.headers.get('x-awd-ai-protocol') !== '2') return NextResponse.json({ error: 'client_upgrade_required',
            message: t('国内平台 AI 已迁移至百炼，请更新客户端后使用', 'China platform AI has moved to Bailian. Update your client to continue.') }, { status: 409, headers: responseHeaders });
        if (!bailianConfigured()) return NextResponse.json({ error: 'not_configured' }, { status: 503, headers: responseHeaders });
        try {
            runtimeTokenFor(user.id, request);
            await retireOpenRouter(user.id);
            if (bqt) await refreshBqtSnapshot(user.id);
            const quota = domesticQuota(user.id);
            if (quota.creditsCents <= 0) return NextResponse.json({ error: 'no_credits' }, { status: 409, headers: responseHeaders });
            const models = await platformModels();
            const defaultModel = domesticDefaultModel(models, bailianConfig().defaultModel);
            return NextResponse.json({ provider: 'bailian', apiKey: issueRuntimeToken(user.id, request), baseUrl: platformBaseUrl(), defaultModel,
                modelCatalogUrl: `${platformBaseUrl()}/models`, limitUsd: quota.limitUsd }, { headers: responseHeaders });
        } catch (e) {
            return NextResponse.json({ error: runtimeTokenError(e),
                message: t('平台 AI 配置暂时不可用，请稍后重试', 'Platform AI configuration is temporarily unavailable. Try again later.') }, { status: 503, headers: responseHeaders });
        }
    }
    const keyUser = resolveKeyUser(request, { allowBridge: true });
    const circleFirm = getUserCircleFirm(user.id);
    const clientSupportsIntlGateway = (request.headers.get('x-awd-ai-capabilities') || '').includes('intl-gateway');
    if (
        platformProvider() !== 'bailian' &&
        keyUser &&
        circleFirm &&
        request.headers.get('x-awd-ai-protocol') === '2' &&
        (clientSupportsIntlGateway || !canCircleUserCallOverseasModel(user.id))
    ) {
        const responseHeaders = { 'Cache-Control': 'no-store' };
        if (trialBlockReason(user.id)) return NextResponse.json({ error: trialBlockReason(user.id) }, { status: 409, headers: responseHeaders });
        try {
            runtimeTokenFor(user.id, request);
            const quota = domesticQuota(user.id);
            if (quota.creditsCents <= 0) return NextResponse.json({ error: 'no_credits' }, { status: 409, headers: responseHeaders });
            // The same list as /ai/v1/models: only models this region may use and a zero-retention host serves
            const region = requestRegion(request), kept = await zeroRetentionFilter();
            const defaultModel = intlDefaultModel((await platformModels()).filter(m => modelAllowed(m.id, region) && kept(m.id)));
            return NextResponse.json({
                provider: 'bailian',
                apiKey: issueRuntimeToken(user.id, request),
                baseUrl: platformBaseUrl(),
                defaultModel,
                modelCatalogUrl: `${platformBaseUrl()}/models`,
                limitUsd: quota.limitUsd,
                aiRegion: region,
            }, { headers: responseHeaders });
        } catch (e) {
            return NextResponse.json({
                error: runtimeTokenError(e),
                message: t('平台 AI 配置暂时不可用，请稍后重试', 'Platform AI configuration is temporarily unavailable. Try again later.'),
            }, { status: 503, headers: responseHeaders });
        }
    }

    // 同一个错误码，提示分两种。文案红线见下面 no_credits 处
    const upstreamFailed = (e: unknown) => NextResponse.json({ error: 'upstream_failed', message: e instanceof Error && e.message === UNCONFIRMED
        ? t('平台 AI 的安全设置没有确认成功，暂时不能使用。请过几分钟再试。', 'The security settings for platform AI could not be confirmed, so it cannot be used right now. Please try again in a few minutes.')
        : t('上游暂时不可用，请稍后重试', 'Upstream service is temporarily unavailable. Please try again later.') }, { status: 502 });

    // 同步要等上游，期间这台设备可能已被移除或密码已改：交出 key 之前重新认一次人
    const stillSignedIn = async () => (viaKey ? resolveKeyUser(request, { allowBridge: true }) : await getSessionUser())?.id === user.id;

    if (!isEncryptionConfigured()) {
        return NextResponse.json({ error: 'not_configured' }, { status: 503 });
    }

    // 试用计量 v0.1.1：试用用户（非 paid、Credits 为 0）用尽 / 到期 → 409 业务码。
    // 桌面端 AccountService#rejectedMessage 已备好人话（条款只写「以协议为准」）。
    const trialBlock = trialBlockReason(user.id);
    if (trialBlock) {
        return NextResponse.json({ error: trialBlock }, { status: 409 });
    }

    // item 302: which OpenRouter account serves this request. A new-account key only for a supported country; a
    // denied/unknown country gets the old (open-weight) account, never a new-account key it may already hold.
    const region = requestRegion(request);
    const keyAccount = keyAccountFor(user.id, region);
    const twoAccounts = twoAccountMode();
    const mintOpts = twoAccounts ? { mintAccount: keyAccount } : {};
    if (twoAccounts) {
        await withQuotaLock(user.id, async () => {
            const row = getActiveKeyRow(user.id);
            // the next sync disables the old key and settles its final usage before minting on the right account
            if (row && accountOfRow(row) !== keyAccount) withTransaction(db => queueKeyReplacement(db, user.id, new Date().toISOString()));
        });
    }
    const wrongAccount = (row: { mgmtAccount?: string | null } | undefined) => twoAccounts && (!row || accountOfRow(row) !== keyAccount);

    const existing = getActiveKeyRow(user.id);
    if (existing?.encKey) {
        let openrouterKey: string;
        try {
            openrouterKey = decryptKeyMaterial(existing.encKey);
        } catch {
            return NextResponse.json(
                { error: 'key_missing', message: t('密钥记录无法解密，请联系维护者重发', 'Key material cannot be decrypted. Please contact support to reissue it.') },
                { status: 409 }
            );
        }
        try {
            // Do not hand out an older wallet-funded limit before subscription consent has been applied.
            // Deliberately NOT a fast read (doc/desktop-contract.md: ai-key waits for the limit sync;
            // 502 / 409 / 503, never an older limit). Fast reads are for ai-usage only.
            const state = await syncAiQuota(user.id, mintOpts);
            const syncedAt = new Date().toISOString();
            if (!state.configured) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
            if (state.creditsCents <= 0) {
                return NextResponse.json(
                    { error: 'no_credits', message: t('平台 AI 额度不可用，可到账户页查看周期额度及钱包续用设置', 'Platform AI allowance is unavailable. Check your period allowance and wallet fallback settings on the account page.') },
                    { status: 409 }
                );
            }
            if (!(await stillSignedIn())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
            if (wrongAccount(existing)) throw new Error('key_account_mismatch');
            // item 302: the key's per-family guardrail must match this request's region before it is handed out
            if (!(await ensureClosedBlock(existing.orKeyHash, region)).ok) throw new Error(UNCONFIRMED);
            noteClosedBlockChecked(existing.orKeyHash, region);
            return NextResponse.json({ openrouterKey, provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', limitUsd: state.limitUsd, syncedAt, aiRegion: region });
        } catch (e) {
            return upstreamFailed(e);
        }
    }

    if (getSpendableBalance(user.id) <= 0) {
        // 文案红线：不能出现「登录」「未授权」「请先」——桌面端对这三个子串做掉线判定，
        // 命中会清掉本地会话（见 frontend/src/services/api.js 的 code:1 分支）。
        return NextResponse.json(
            { error: 'no_credits', message: t('Credits 余额为空，充值后即可使用平台 AI', 'Credits balance is empty. Top up to use platform AI.') },
            { status: 409 }
        );
    }

    try {
        const state = await syncAiQuota(user.id, { ...mintOpts, region });
        if (!(await stillSignedIn())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
        const row = getActiveKeyRow(user.id);
        if (!state.hasKey || !row?.encKey || wrongAccount(row)) {
            return NextResponse.json(
                { error: 'key_missing', message: t('密钥签发未完成，请稍后重试', 'Key provisioning is incomplete. Please try again later.') },
                { status: 409 }
            );
        }
        // item 302: a new key starts under the workspace default block; opt it out per family where this region allows.
        // With the retention lock on that was done and read back before the key was started
        if (!releasedFor(row.orKeyHash, region) && !(await ensureClosedBlock(row.orKeyHash, region)).ok) throw new Error(UNCONFIRMED);
        noteClosedBlockChecked(row.orKeyHash, region);
        return NextResponse.json({
            provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1',
            openrouterKey: decryptKeyMaterial(row.encKey),
            limitUsd: row.limitUsd,
            syncedAt: new Date().toISOString(),
            aiRegion: region,
        });
    } catch (e) {
        return upstreamFailed(e);
    }
}
