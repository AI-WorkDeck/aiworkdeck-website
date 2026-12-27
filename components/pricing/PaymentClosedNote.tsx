import { legalShownIn } from '@/content/legal/shown-language';
import type { Locale } from '@/i18n-config';
import { pickLangText } from '@/lib/api-locale';
import { websitePaymentClosed } from '@/lib/terms-consent';
import type { User } from '@/lib/users';

/** 不能在网页上付款的账户：付款按钮的位置直接显示原来点了以后才出现的那句；其他账户和没登录的是 null。 */
export function paymentClosedNote(user: User | undefined, lang: Locale) {
    const closed = user && websitePaymentClosed(user);
    if (!closed) return null;
    return <p lang={legalShownIn(lang) ? 'en' : undefined} dir={legalShownIn(lang) ? 'ltr' : undefined} className="text-sm leading-relaxed text-neutral-gray-dark">{pickLangText(lang, closed.zh, closed.en)}</p>;
}
