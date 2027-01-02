'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import type { Dictionary } from '@/get-dictionary';
import { LOCALE_META, type Locale } from '@/i18n-config';
import { SITE_ID, SITE_IDS, siteConfigOf, type SiteId } from '@/lib/site-config';
import { AccountRequests } from './AccountRequests';
import { BqtAdmin } from './BqtAdmin';
import { ChargesPanel } from './ChargesPanel';
import { CircleAdmin } from './CircleAdmin';
import { ClosedPayments } from './ClosedPayments';
import { CommunityModeration } from './CommunityModeration';
import { CostLedger } from './CostLedger';
import { DeveloperReview } from './DeveloperReview';
import { FeedbackInbox } from './FeedbackInbox';
import { Login } from './Login';
import { MENU, type Tab } from './nav';
import { Overview } from './Overview';
import { PackReview } from './PackReview';
import { PluginReview } from './PluginReview';
import { QuizGrowth } from './QuizGrowth';
import { AiSection } from './sections/AiSection';
import { CommerceSection } from './sections/CommerceSection';
import { EarningsSection } from './sections/EarningsSection';
import { FailedSection } from './sections/FailedSection';
import { GiftSection } from './sections/GiftSection';
import { InstallsSection } from './sections/InstallsSection';
import { PricingSection } from './sections/PricingSection';
import { SkillsSection } from './sections/SkillsSection';
import { UsersSection } from './sections/UsersSection';
import { TelemetryDashboard } from './telemetry/TelemetryDashboard';
import { T } from './text';
import { Transparency } from './Transparency';
import { Notice, SectionHeader, Skeleton } from './ui';
import { readView, type Scope, type View } from './view';

export function siteClient(site: SiteId, copy: Dictionary['adminSites'], lang: Locale, needLogin: () => void, onReadonly: (text: string) => void, readonly = false) {
    const config = siteConfigOf(site);
    const url = (path: string) => site === SITE_ID ? path : `/api/admin/sites/${site}/${path.slice('/api/'.length)}`;
    return {
        site, config, url, copy, needLogin, readonly, locale: LOCALE_META[lang].bcp47,
        fetch: async (path: string, init?: RequestInit) => {
            const res = await window.fetch(url(path), { ...init, cache: 'no-store' });
            // 只读登录被拒绝时，各页自己不一定会说，这里统一提示
            if (res.status === 403) {
                const error = (await res.clone().json().catch(() => null))?.error;
                if (error === 'admin_readonly') onReadonly(T.readonly.denied);
                if (error === 'admin_readonly_other_site') onReadonly(T.readonly.otherSite);
            }
            return res;
        },
        /** 后台内的链接，带上站点。 */
        adminUrl: (tab: Tab, target: SiteId = site) => `/${lang}/admin?tab=${tab}&adminSite=${target}`,
        publicUrl: (path: string) => `${config.origin}${path}${path.includes('?') ? '&' : '?'}site=${site}`,
    };
}
/** 用户自己写的内容，服务端不给只读登录看。 */
const HIDDEN_WHEN_READONLY: Tab[] = ['feedback', 'community', 'failed'];

export type SiteClient = ReturnType<typeof siteClient>;
export type SiteClients = Partial<Record<SiteId, SiteClient>>;
const AdminSite = createContext<SiteClient | null>(null);
export function useAdminSite() {
    const value = useContext(AdminSite);
    if (!value) throw new Error('AdminWorkspace required');
    return value;
}

export function AdminWorkspace({ initial, copy, tooMany, lang }: { initial: View; copy: Dictionary['adminSites']; tooMany: string; lang: Locale }) {
    const [view, setView] = useState(initial);
    const [authed, setAuthed] = useState<'checking' | 'yes' | 'no' | 'offline'>('checking');
    const [readonly, setReadonly] = useState(false);
    const [denied, setDenied] = useState('');
    const [menuOpen, setMenuOpen] = useState(false);
    const needLogin = useCallback(() => { setAuthed('no'); setDenied(''); }, []);
    const clients = useMemo<SiteClients>(() => Object.fromEntries(
        SITE_IDS.filter(id => !readonly || id === SITE_ID).map(id => [id, siteClient(id, copy, lang, needLogin, setDenied, readonly)])), [copy, lang, needLogin, readonly]);

    const check = useCallback(async () => {
        try {
            const res = await window.fetch('/api/admin/charges', { cache: 'no-store' });
            if (res.ok) setReadonly((await res.json()).readonly === true);
            setAuthed(res.status === 401 ? 'no' : res.ok ? 'yes' : 'offline');
        } catch {
            setAuthed('offline');
        }
    }, []);
    useEffect(() => { check(); }, [check]);
    useEffect(() => {
        const back = () => { setView(readView(new URLSearchParams(window.location.search))); setDenied(''); };
        window.addEventListener('popstate', back);
        return () => window.removeEventListener('popstate', back);
    }, []);

    function go(tab: Tab, scope: Scope = view.scope, toCheck = false) {
        const url = new URL(window.location.href);
        url.search = '';
        if (tab !== 'overview') url.searchParams.set('tab', tab);
        if (scope !== 'all') url.searchParams.set('adminSite', scope);
        if (toCheck) url.searchParams.set('show', 'check');
        window.history.pushState(null, '', url);
        setView({ tab, scope, toCheck });
        setMenuOpen(false);
        setDenied('');
        window.scrollTo({ top: 0 });
    }

    if (authed === 'checking') return <div className="mx-auto max-w-sm pt-20"><Skeleton className="h-48 w-full" /></div>;
    if (authed !== 'yes') return <Login offline={authed === 'offline'} tooMany={tooMany} onDone={check} />;

    const { tab } = view;
    const scope = readonly && view.scope === 'all' ? SITE_ID : view.scope;
    const group = MENU.find(g => g.tabs.some(t => t.key === tab))!;
    // 包晴天只在国内站运行；除概览外，其余页面一次只看一个站
    const site: SiteId = tab === 'bqt' ? 'cn' : scope === 'all' ? SITE_ID : scope;
    const scopes: Scope[] = tab === 'bqt' || SITE_IDS.length < 2 ? [] : tab === 'overview' && !readonly ? ['all', ...SITE_IDS] : SITE_IDS;

    return (
        <div dir="ltr" className="lg:grid lg:grid-cols-[9rem_minmax(0,1fr)] lg:gap-12">
            <nav aria-label={T.menu} className="mb-6 lg:sticky lg:top-28 lg:mb-0 lg:self-start">
                <button
                    type="button"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="flex h-11 w-full items-center justify-between border-b border-neutral-gray-light text-base font-semibold text-ink lg:hidden"
                >
                    {group.label}
                    <ChevronDown className={`h-5 w-5 text-neutral-gray-medium transition-transform ${menuOpen ? 'rotate-180' : ''}`} strokeWidth={1.75} />
                </button>
                <ul className={`${menuOpen ? 'block' : 'hidden'} border-b border-neutral-gray-light py-2 lg:block lg:border-0 lg:py-0`}>
                    {MENU.map(g => (
                        <li key={g.label}>
                            <button
                                type="button"
                                aria-current={g === group ? 'page' : undefined}
                                onClick={() => go(g.tabs[0].key)}
                                className={`flex h-11 w-full items-center text-start text-[15px] transition-colors lg:h-10 ${
                                    g === group ? 'font-semibold text-king-forest' : 'text-neutral-gray-dark hover:text-king-forest'
                                }`}
                            >
                                {g.label}
                            </button>
                        </li>
                    ))}
                    <li className="mt-2 border-t border-neutral-gray-light/70 pt-2">
                        <button
                            type="button"
                            onClick={async () => {
                                const res = await window.fetch('/api/admin/login', { method: 'DELETE' }).catch(() => null);
                                if (res?.ok) needLogin(); else setDenied(T.logoutFailed);
                            }}
                            className="flex h-11 w-full items-center gap-2 text-sm text-neutral-gray-medium hover:text-ink lg:h-10"
                        >
                            <LogOut className="h-4 w-4" strokeWidth={1.75} />{T.logout}
                        </button>
                    </li>
                </ul>
            </nav>

            <div
                className="min-w-0"
                // 下载是普通链接，不拦就会打开一页报错
                onClickCapture={readonly ? event => {
                    if (!(event.target as Element).closest('a[href^="/api/admin/"]')) return;
                    event.preventDefault();
                    setDenied(T.readonly.denied);
                } : undefined}
            >
                {readonly && <p className="mb-4 text-sm font-semibold text-king-forest">{T.readonly.banner}</p>}
                {denied && <div role="alert" className="sticky top-20 z-20 mb-4 rounded-lg bg-white shadow-sm"><Notice tone="warn">{denied}</Notice></div>}
                <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                    {group.tabs.length > 1 ? (
                        <div className="-mx-1 flex max-w-full gap-5 overflow-x-auto px-1">
                            {group.tabs.map(t => (
                                <button
                                    key={t.key}
                                    type="button"
                                    aria-current={t.key === tab ? 'page' : undefined}
                                    onClick={() => go(t.key)}
                                    className={`h-11 whitespace-nowrap border-b-2 text-sm transition-colors ${
                                        t.key === tab ? 'border-king-forest font-semibold text-king-forest' : 'border-transparent text-neutral-gray-medium hover:text-ink'
                                    }`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    ) : <h1 className="sr-only text-2xl font-semibold text-ink lg:not-sr-only">{group.label}</h1>}
                    {scopes.length > 0 && (
                        <div role="group" aria-label={copy.choose} className="flex rounded-full bg-neutral-gray-light/50 p-1">
                            {scopes.map(s => {
                                const active = tab === 'overview' ? scope === s : site === s;
                                return (
                                    <button
                                        key={s}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => go(tab, s)}
                                        className={`h-9 rounded-full px-4 text-sm transition-colors ${active ? 'bg-white font-semibold text-ink shadow-sm' : 'text-neutral-gray-dark hover:text-ink'}`}
                                    >
                                        {T.scopes[s]}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
                {readonly && site !== SITE_ID ? <Notice>{T.readonly.otherSite}</Notice> : readonly && HIDDEN_WHEN_READONLY.includes(tab) ? <Notice>{T.readonly.hidden}</Notice> : tab === 'overview' ? (
                    <Overview scope={scope} clients={clients} open={go} />
                ) : (
                    <AdminSite.Provider key={`${tab}:${site}`} value={clients[site]!}>
                        <div className="flex flex-col gap-6"><Page tab={tab} feedbackId={view.feedbackId} toCheck={view.toCheck} /></div>
                    </AdminSite.Provider>
                )}
            </div>
        </div>
    );
}

function Titled({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
    return <><SectionHeader title={title} description={description} />{children}</>;
}

function Page({ tab, feedbackId, toCheck }: { tab: Tab; feedbackId?: number; toCheck?: boolean }) {
    const { needLogin } = useAdminSite();
    switch (tab) {
        case 'users': return <UsersSection toCheck={toCheck} />;
        case 'requests': return <Titled title="退款和数据请求" description="用户在网站上提交的退款、导出数据和其他个人信息请求。"><AccountRequests /></Titled>;
        case 'telemetry': return <TelemetryDashboard />;
        case 'installs': return <InstallsSection />;
        case 'growth': return <Titled title="法律人格测试" description="「测测你是哪种法律人」的参与、类型分布与来源，按北京时间。"><QuizGrowth /></Titled>;
        case 'costs': return <Titled title="成本和余额" description="外部服务还剩多少、每天用多少、还能用几天。"><ChargesPanel /><CostLedger /></Titled>;
        case 'commerce': return <CommerceSection />;
        case 'earnings': return <EarningsSection />;
        case 'closedPayments': return <Titled title="注销后付款" description="账户注销之后又收到的付款，和没能扣费的用量。钱没有记到任何账户，要人工退款或核对，处理完标为已处理。"><ClosedPayments /></Titled>;
        case 'gift': return <GiftSection />;
        case 'transparency': return <Titled title="账目公开" description="每半年公布一次账目与使用情况。先「自动取数」，再补渠道费、前期垫付与捐赠，上传凭证后发布，最后导出 Markdown 贴到仓库。"><Transparency /></Titled>;
        case 'feedback': return <FeedbackInbox focusId={feedbackId} />;
        case 'plugins': return <Titled title="插件审核" description="插件和桌面端有同样的权限，每个版本都要单独看过再通过。"><PluginReview /></Titled>;
        case 'developers': return <DeveloperReview />;
        case 'packs': return <Titled title="资源包审核" description="资源包里是会在用户电脑上运行的程序。通过后还要在服务器上推送镜像。"><PackReview /></Titled>;
        case 'skills': return <SkillsSection />;
        case 'community': return <Titled title="社区" description="帖子的置顶、精选、隐藏和删除，用户举报，以及聊天室发言。"><CommunityModeration /></Titled>;
        case 'failed': return <FailedSection />;
        case 'ai': return <AiSection />;
        case 'pricing': return <PricingSection />;
        case 'bqt': return <BqtAdmin onNeedLogin={needLogin} />;
        case 'circle': return <CircleAdmin onNeedLogin={needLogin} />;
        default: return null;
    }
}
