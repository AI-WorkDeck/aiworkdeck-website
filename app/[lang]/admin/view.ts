import { SITE_ID, SITE_IDS, type SiteId } from '@/lib/site-config';
import { isTab, type Tab } from './nav';

/** 概览可以两站一起看；其余页面一次只看一个站。 */
export type Scope = 'all' | SiteId;
export interface View { tab: Tab; scope: Scope; feedbackId?: number; toCheck?: boolean }

/** 旧链接照常可用：?adminSite=bqt、?adminSite=circle&circleSite=intl、?tab=feedback&fb=12。 */
export function readView(params: URLSearchParams): View {
    const site = params.get('adminSite');
    const circle = params.get('circleSite');
    const fb = params.get('fb');
    const tab = params.get('tab');
    const isSite = (v: string | null): v is SiteId => SITE_IDS.some(id => id === v);
    if (site === 'bqt' && isTab('bqt')) return { tab: 'bqt', scope: 'cn' };
    if (site === 'circle') return { tab: 'circle', scope: isSite(circle) ? circle : SITE_ID };
    return {
        tab: isTab(tab) ? tab : 'overview',
        scope: isSite(site) ? site : 'all',
        toCheck: params.get('show') === 'check',
        feedbackId: fb && /^\d+$/.test(fb) ? Number(fb) : undefined,
    };
}
