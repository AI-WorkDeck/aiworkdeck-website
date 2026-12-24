import { brand } from './brand';

const { applicationIdIntl, applicationIdCn } = brand.ids.android ?? {};
const appStore = brand.links?.appStore;

/** Official mobile store listings. Single source for every page that advertises the mobile app. A store the brand has no app in is undefined. */
export const MOBILE_STORES = {
    appStore,
    appStoreCn: appStore?.replace('apps.apple.com/app/', 'apps.apple.com/cn/app/'),
    googlePlay: applicationIdIntl && `https://play.google.com/store/apps/details?id=${applicationIdIntl}`,
    tencentMyApp: applicationIdCn && `https://sj.qq.com/appdetail/${applicationIdCn}`,
};

export type AppLinkDecision =
    | { kind: 'redirect'; url: string }
    | { kind: 'choose'; wechatBlocked: boolean };

const toStore = (url: string | undefined): AppLinkDecision => (url ? { kind: 'redirect', url } : { kind: 'choose', wechatBlocked: false });

/** Decide where the smart /app link sends a visitor, by User-Agent and site. */
export function resolveAppLink(ua: string, site: 'cn' | 'intl'): AppLinkDecision {
    const cn = site === 'cn';
    if (/iPhone|iPad|iPod/i.test(ua)) {
        return toStore(cn ? MOBILE_STORES.appStoreCn : MOBILE_STORES.appStore);
    }
    if (/Android/i.test(ua)) {
        if (cn) return toStore(MOBILE_STORES.tencentMyApp);
        // WeChat's in-app browser blocks Google Play links
        if (/MicroMessenger/i.test(ua)) return { kind: 'choose', wechatBlocked: true };
        return toStore(MOBILE_STORES.googlePlay);
    }
    return { kind: 'choose', wechatBlocked: false };
}
