import { type Locale, toBaseLocale } from '@/i18n-config';
import { SITE_ID, siteConfig } from '@/lib/site-config';
import { brandName } from '@/lib/brand';

export function mobileAccountCopy(lang: Locale) {
    // A brand with one site has no service region to choose.
    const regions = !!siteConfig.otherSite;
    return toBaseLocale(lang) === 'zh' ? {
        title: `${brandName('zh')} 手机账户`,
        intro: `${regions ? `${SITE_ID === 'intl' ? '国际区' : '中国区'} · ` : ''}${siteConfig.legalEntity.nameZh || siteConfig.legalEntity.nameEn}。完成注册或重设密码后，请返回应用${regions ? '，并选择相同服务区域登录' : '登录'}。`,
        completeTitle: '账户已准备好',
        completeBody: `请返回 ${brandName('zh')} 应用，${regions ? '在相同服务区域' : ''}使用账户和密码登录。现在可以关闭此页面。`,
    } : {
        title: `${brandName('en')} Mobile Account`,
        intro: `${regions ? `${SITE_ID === 'intl' ? 'International' : 'China'} service · ` : ''}${siteConfig.legalEntity.nameEn}. After registration or password reset, return to the app and sign in${regions ? ' to the same service region' : ''}.`,
        completeTitle: 'Your account is ready',
        completeBody: `Return to the ${brandName('en')} app and sign in with your account and password${regions ? ' in the same service region' : ''}. You can close this page now.`,
    };
}
