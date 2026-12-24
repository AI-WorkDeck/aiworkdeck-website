// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * 服务启动时预热公开账目的数字：/transparency 每次部署后的第一个访客不用等一次重算（约 6 秒）。
 * 只在 Node 运行时、且不在 next build 里做（构建时不该去打外部接口）。失败无妨，第一个请求会自己算。
 */
export async function register() {
    // 判断必须直接写在 if 里，webpack 才会把 Node 专用模块从 edge 包里剔掉
    if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
        const { loadPublicTransparency } = await import('@/lib/transparency-public');
        loadPublicTransparency().catch(() => {});
        // 更换平台 AI Key 的收尾（远端停用、最终结算）：没做完就每分钟续做
        const { finishKeyReplacements } = await import('@/lib/openrouter-rotation');
        const { purgeSignInChanges } = await import('@/lib/sign-in-changes');
        const { purgeCodeSendRecords } = await import('@/lib/code-send-guard');
        setInterval(() => {
            finishKeyReplacements().catch(() => {});
            try { purgeSignInChanges(); } catch { /* next minute */ }
            // 发码记录满 24 小时、登录失败记录满 15 分钟就删（里面有网络地址），不等下一次触发
            try { purgeCodeSendRecords(); } catch (e) { console.error('[code-send-guard] clean-up skipped:', (e as { code?: string })?.code ?? 'error'); }
        }, 60_000).unref();
    }
}
