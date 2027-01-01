import { legalShownIn } from '@/content/legal/shown-language';
import type { Locale } from '@/i18n-config';
import { pickLangText } from '@/lib/api-locale';
import { WEBSITE_PAYMENT_CLOSED, websitePaymentClosed } from '@/lib/terms-consent';
import type { User } from '@/lib/users';

/** 不能在网页上付款的账户：付款按钮的位置直接显示原来点了以后才出现的那句；其他账户和没登录的是 null。`text` 是词典里的 accountPage.paymentClosed；撤回出境同意的那句只有中英文。 */
export function paymentClosedNote(user: User | undefined, lang: Locale, text: string) {
    const closed = user && websitePaymentClosed(user);
    if (!closed) return null;
    if (closed === WEBSITE_PAYMENT_CLOSED) return <p className="text-sm leading-relaxed text-neutral-gray-dark">{text}</p>;
    return <p lang={legalShownIn(lang) ? 'en' : undefined} dir={legalShownIn(lang) ? 'ltr' : undefined} className="text-sm leading-relaxed text-neutral-gray-dark">{pickLangText(lang, closed.zh, closed.en)}</p>;
}
