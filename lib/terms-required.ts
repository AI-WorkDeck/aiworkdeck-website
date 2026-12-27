// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** 下单被要求先同意新条款时，去账户页的同意卡片；`back` 是点「同意」后回去继续下单的站内地址。 */
export function goToTermsCard(data: { code?: string } | null | undefined, back: string): boolean {
    if (data?.code !== 'terms_required') return false;
    const lang = window.location.pathname.split('/')[1];
    window.location.assign(`/${lang}/account?agree=1&back=${encodeURIComponent(back)}`);
    return true;
}

/** 能下单的几种页面：账户、价格、插件和技能。 */
const BACK = /^\/[a-z]{2}(-[a-z]+)?\/(account|pricing|marketplace\/(plugins|skills)|(plugins|skills)\/[\w.-]+)$/;

/** 点「同意」后只回能下单的本站页面。解析后的路径再查，`/.//` 一类写法解析后会变成外站。 */
export function samePagePath(back: string | undefined): string | null {
    if (!back || !back.startsWith('/') || /[\\\x00-\x20]/.test(back)) return null;
    const url = new URL(back, window.location.origin);
    return url.origin === window.location.origin && BACK.test(url.pathname) && !back.includes('..') ? url.pathname + url.search : null;
}
