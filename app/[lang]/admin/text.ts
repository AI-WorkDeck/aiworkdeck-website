// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 后台新界面的全部文案。后台只有维护者自己用，固定中文，不进 20 种语言的词典
 * （scripts/check-locales.mjs 也不检查 admin 目录）；集中在一处，方便统一改口径。
 */
import type { TodoKind, Use } from '@/lib/admin-metrics';

export const T = {
    title: '后台',
    refresh: '刷新',
    logout: '退出',
    menu: '菜单',
    scopes: { all: '全部', cn: '国内', intl: '国际' },
    sites: { cn: '国内站', intl: '国际站' },
    noData: '暂无数据',
    login: { title: '登录后台', token: '管理口令', submit: '进入', wrong: '口令不正确', off: '服务器还没有设置管理口令', offline: '暂时连不上，请稍后再试' },

    northStar: '本周在用的律师',
    regular: '常用律师',
    regularNote: '一周用了 3 天以上',
    people: (n: number) => `${n} 人`,
    more: (n: number) => `比前一周多 ${n} 人`,
    less: (n: number) => `比前一周少 ${n} 人`,
    same: '和前一周一样',
    range: (from: string, to: string) => `${from} 至 ${to}`,
    computed: (at: string) => `${at} 计算`,
    trend: '近 12 周',
    trendTable: '用表格看',
    trendHide: '收起表格',
    week: '一周',

    todo: '要处理的事',
    todoEmpty: '现在没有要处理的事。',
    todoLines: {
        plugins: n => `${n} 个插件等审核`,
        developers: n => `${n} 位开发者等审核`,
        packs: n => `${n} 个资源包等审核`,
        reports: n => `${n} 条社区举报`,
        feedback: n => `${n} 条用户反馈`,
        requests: n => `${n} 个退款或数据请求`,
        charges: n => `${n} 笔 AI 扣费没结清`,
        balance: (_, names) => `${names.join('、')}快用完了`,
        failures: n => `24 小时内 ${n} 次请求失败，比平时多`,
        pluginSync: () => '插件超过两小时没有同步',
    } satisfies Record<TodoKind, (n: number, names: string[]) => string>,
    feedbackDown: '反馈暂时读不到',
    requestsMissing: '退款和数据请求暂无数据：网站上的提交入口还没上线',

    funnel: '新用户走到哪一步',
    funnelRange: '近 30 天注册的人',
    registered: '注册',
    firstUse: '7 天内用起来',
    secondWeek: '第二周还回来',
    of: (done: number, due: number) => `${due} 人里的 ${done} 人`,
    waiting: (n: number) => `另有 ${n} 人还没到时间`,
    before: '再往前 30 天',
    noneDue: '还没有人到时间',

    uses: '大家用什么',
    usesRange: '近 30 天，按人数',
    unused: '没有人用',
    useNames: {
        ai: 'AI 对话和改稿', webAi: '网页版 AI', ocr: '文字识别', asr: '录音转文字', law: '查法规和案例',
        company: '查企业', search: '联网搜索', securities: '查证券数据', skill: '用 AI 做技能', transfer: '手机和电脑互传', team: '团队资料库',
    } satisfies Record<Use, string>,

    money: '本月收支',
    income: '收入',
    refunded: (v: string) => `已减去退款 ${v}`,
    cost: '成本',
    balance: '差额',
    internalCost: (v: string) => `其中我们自己用掉 ${v}`,
    apple: (n: number) => `另有 ${n} 笔苹果订阅，金额没有记录`,

    missing: (site: string) => `${site}的数据暂时读不到，下面不包含它。`,
    split: (parts: string[]) => parts.join('，'),
    daysApart: '两站的日期正好错开，稍后刷新再看合计。',
    hidden: (n: number) => `已排除 ${n} 个内部和测试账号`,
    showInternal: '把它们也算上',

    def: {
        northStar: '到昨天为止的 7 天里，至少有一天真正用它干了活的人：AI 请求成功，或者做成了文字识别、录音转写、法规案例检索。只打开或登录不算；一个账号不管用几台设备都算一个人。没有登录的人看不到，不在里面。两站各自统计后相加，同一个人在两站都有账号会算成两个。',
        regular: '同样的 7 天里，有 3 天或以上干了活的人。',
        registered: '近 30 天注册、现在还在的账号。',
        firstUse: '注册当天起 7 天内第一次干了活的人。注册还不满 7 天的单独列出。',
        secondWeek: '第一次用起来之后，在第 8 到 14 天又干了活的人。还没到第 14 天的单独列出。',
        uses: '近 30 个完整自然日里，每样东西有多少人用成过。同一个人用多次只算一次。AI 对话和改稿在记录里分不开，所以合在一起。',
        income: '本月 1 日起实际收到的钱，减去本月退款。苹果和谷歌的收入没有扣除它们的抽成。用余额买东西不重复计算。',
        cost: '本月 1 日起 AI 模型和代购服务的采购价。不含服务器、短信和支付手续费。我们自己和测试账号用掉的也是真花的钱，所以算在内。',
        balance: '收入减去成本。',
    },

    charges: {
        stuck: (n: number, at: string) => `有 ${n} 笔 AI 扣费没有结清，最早的是 ${at}。系统每小时会再试一次，也可以现在就试。`,
        settle: '现在再试一次',
        settling: '正在结算…',
        failures: '最近 24 小时失败的请求：',
        failure: (name: string, failed: number, total: number) => `${name} ${failed} 次（共 ${total} 次）`,
    },

    users: {
        search: '搜用户名或昵称',
        show: '显示哪些账号',
        filters: { real: '用户', check: '待确认', internal: '内部和测试', all: '全部' },
        checkHint: '这些看起来像我们自己的账号。确认之前仍按真实用户统计。',
        none: '没有符合的账号',
        name: '用户', contact: '联系方式', reveal: '点开看完整的',
        lastWork: '最后使用', lastWorkDef: '最后一次真正用它干活的日期，只登录不算',
        activeDays: (days: number) => `近 ${days} 天用了几天`,
        cost: 'AI 成本', costDef: (days: number) => `近 ${days} 天 AI 和服务的采购价`,
        registered: '注册', kind: '标记', never: '没用过',
        mark: '标为内部', unmark: '取消内部', isReal: '是真实用户',
        markFailed: '没有标上，请再试一次', contactFailed: '联系方式没有取到，请再试一次',
        moreRows: (n: number) => `再显示一些，还有 ${n} 个`,
        markWhat: '「内部」是什么意思', markDef: '我们自己人、测试账号、应用商店审核账号和自动测试的电脑。标上以后，所有数字都不再算它。随时可以取消。',
        auto: { seed: '系统自带', ownMail: '公司邮箱', review: '商店审核', devBuild: '开发测试版' },
        suggested: { name: '名字像测试账号', sharedDevice: '和多个账号共用电脑' },
    },
    installs: {
        title: '电脑', description: '装了桌面端并且上报过使用统计的电脑。统计是匿名的，对不上具体的人。',
        real: '用户的', internal: '内部和测试', none: '没有电脑',
        computer: '电脑', version: '版本', first: '第一次', last: '最近一次', days: '用过几天',
        platforms: [['darwin', 'Mac'], ['win32', 'Windows'], ['linux', 'Linux']] as [string, string][],
    },
    stats: {
        intlPaused: '国际站的桌面端统计已经停收，等用户同意后才会恢复。这里的空缺不代表没有人用。',
        neverReported: '桌面端从来没有报过这个数',
        hidden: (n: number) => `已排除 ${n} 台内部和测试电脑`,
    },
    mirror: {
        plugins: '国际站的插件由国内站审核后自动同步。',
        packs: '资源包只在国内站审核。',
        open: '去国内站审核',
        lastSync: (at: string, n: number) => `上次同步成功：${at}，共 ${n} 个版本。`,
        never: '还没有同步成功过。',
        late: '同步每小时一次，现在已经晚了，新审核的插件还没有到国际站。请让负责服务器的同事看一下。',
    },
} as const satisfies Record<string, unknown>;
