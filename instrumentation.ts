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
        const { purgeContactLogs } = await import('@/lib/contact-logs');
        const { purgeOldConsents } = await import('@/lib/web-ai/consent');
        const { purgeLabelRequests } = await import('@/lib/label-request');
        const { finishClosings } = await import('@/lib/account-closing');
        const { clearExpiredResponses } = await import('@/lib/gateway/idempotency');
        const { purgeFinishedRequests } = await import('@/lib/account-requests');
        const { purgeTermsAgreements } = await import('@/lib/terms-consent');
        const { purgeRuntimeTokenIssues } = await import('@/lib/platform-ai/auth');
        const { tickPkulawCreditsMonitor } = await import('@/lib/cost-ledger');
        const { purgeCodeSendRecords } = await import('@/lib/code-send-guard');
        setInterval(() => {
            // 接着做没做完的注销收尾，并发出相关告警
            finishClosings().catch(() => {});
            finishKeyReplacements().catch(() => {});
            // 北大法宝 900001 告警补发（带退避）与故障期每小时最多一次免费余额核验
            tickPkulawCreditsMonitor().catch(() => {});
            try { purgeSignInChanges(); } catch { /* next minute */ }
            // 到期的发送记录、登录失败记录与过期验证码；不是每个站都挂了每小时的对账任务
            try { purgeContactLogs(); } catch { /* next minute */ }
            // 注销满 3 年的 AI 出境同意记录
            try { purgeOldConsents(); } catch (e) { console.error('[consent] clean-up skipped:', (e as { code?: string })?.code ?? 'error'); }
            // 网关返回内容过了重试时间就清，每小时的对账任务兜底
            try { clearExpiredResponses(); } catch { /* next minute */ }
            try { purgeFinishedRequests(); } catch { /* next minute */ }
            // 满 12 个月的 AI 令牌签发记录
            try { purgeRuntimeTokenIssues(); } catch { /* next minute */ }
            // 注销满保留期的条款同意记录
            try { purgeTermsAgreements(); } catch (e) { console.error('[terms] clean-up skipped:', e instanceof Error ? e.message : 'error'); }
            // 发码记录满 24 小时、登录失败记录满 15 分钟就删（里面有网络地址），不等下一次触发
            try { purgeCodeSendRecords(); } catch (e) { console.error('[code-send-guard] clean-up skipped:', (e as { code?: string })?.code ?? 'error'); }
        }, 60_000).unref();
        setInterval(() => {
            // 撤回或注销满 184 天的「不加可见标识」申请记录
            try { purgeLabelRequests(); } catch (e) { console.error('[label] clean-up skipped:', (e as { code?: string })?.code ?? 'error'); }
        }, 3_600_000).unref();
    }
}
