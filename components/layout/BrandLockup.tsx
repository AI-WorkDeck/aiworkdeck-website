// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locale } from '@/i18n-config';
import { siteConfig } from '@/lib/site-config';

/** 标志；国内站 zh 页面在字标下多一行中文产品名，左缘与字标对齐（K 标占标志宽度的 22%）。 */
export function BrandLockup({ lang }: { lang: Locale }) {
    const name = lang === 'zh' ? siteConfig.productNameZh : '';
    const logo = <img src="/logo.png" alt="AI WorkDeck" className="max-h-7 w-auto max-w-full" />;
    if (!name) return logo;
    return (
        <span className="flex min-w-0 flex-col items-start gap-1.5">
            {logo}
            <span className="ps-[29px] text-[11px] leading-none whitespace-nowrap text-neutral-gray-medium">{name}</span>
        </span>
    );
}
