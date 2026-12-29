import { brand } from '@/lib/brand';

/** 后台的菜单结构。每个 tab 都有自己的网址（?tab=），旧链接里的名字保持不变。 */
export type Tab =
    | 'overview' | 'users' | 'requests' | 'telemetry' | 'installs' | 'growth'
    | 'costs' | 'commerce' | 'earnings' | 'closedPayments' | 'gift' | 'transparency'
    | 'feedback' | 'plugins' | 'developers' | 'packs' | 'skills' | 'community' | 'failed'
    | 'ai' | 'pricing' | 'bqt' | 'circle';

export const MENU: { label: string; tabs: { key: Tab; label: string }[] }[] = [
    { label: '概览', tabs: [{ key: 'overview', label: '概览' }] },
    {
        label: '用户',
        tabs: [
            { key: 'users', label: '用户' },
            { key: 'requests', label: '退款和数据请求' },
        ],
    },
    {
        label: '使用与留存',
        tabs: [
            { key: 'telemetry', label: '桌面端统计' },
            { key: 'installs', label: '电脑' },
            { key: 'growth', label: '法律人格测试' },
        ],
    },
    {
        label: '收入与成本',
        tabs: [
            { key: 'costs', label: '成本和余额' },
            { key: 'commerce', label: '购买记录' },
            { key: 'earnings', label: '作者分成' },
            { key: 'closedPayments', label: '注销后付款' },
            { key: 'gift', label: '兑换码' },
            { key: 'transparency', label: '账目公开' },
        ],
    },
    { label: '反馈', tabs: [{ key: 'feedback', label: '反馈' }] },
    {
        label: '审核',
        tabs: [
            { key: 'plugins', label: '插件' },
            { key: 'developers', label: '开发者' },
            { key: 'packs', label: '资源包' },
            { key: 'skills', label: '技能' },
            { key: 'community', label: '社区' },
            { key: 'failed', label: '没交成的投稿' },
        ],
    },
    {
        label: '设置',
        tabs: [
            { key: 'ai', label: 'AI' },
            { key: 'pricing', label: '服务定价' },
        ],
    },
    // 包晴天是默认品牌自己的产品 brand-ok: only shown for the default brand
    ...(brand.isDefault ? [{ label: '包晴天', tabs: [{ key: 'bqt' as const, label: '包晴天' }] }] : []),
    { label: 'Circle', tabs: [{ key: 'circle', label: 'Circle' }] },
];

export function isTab(v: string | null | undefined): v is Tab {
    return MENU.some(g => g.tabs.some(t => t.key === v));
}
