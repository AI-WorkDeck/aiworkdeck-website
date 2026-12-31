// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 只读后台登录能读哪些接口、读到的内容遮住什么。不在 READS 里的一律拒绝，包括以后新加的接口；转接到另一站全部拒绝。
 * 每行是路径与允许的查询参数：下载、导出、取包内文件都靠参数区分（format、export、path、archive），所以没列的参数也拒绝。
 * 新加后台接口时，先看它会不会写库、触发任务、发消息、给出能直接用的凭证，或带出用户自己写的内容，再决定要不要加进来；
 * scripts/verify-admin-readonly.mts 会要求每个接口都归好类。
 *
 * 有意不列：反馈（正文、截图、语音）、社区（帖子、举报、聊天）、退款和数据请求的详情，都是用户自己写的，遮不可靠；
 * Circle 律所成员要用完整的律所码去查，而律所码能直接兑换；单个用户的联系方式只为看完整的才有；
 * 账目公开的自动取数会带着密钥去问另一站。
 */
const READS: Array<[RegExp, string[]]> = [
  [/^admin\/(overview|quiz|users|installs|charges|ai|costs|commerce|pricing|developers|closed-payments|gift-codes|circle-firms|bqt|account-requests)$/, []],
  [/^admin\/summary$/, ['marked']],
  [/^admin\/telemetry$/, ['from', 'to', 'marked']],
  [/^admin\/bqt\/lawyers$/, ['page']],
  [/^admin\/bqt\/consumes$/, ['state', 'from', 'to', 'page']],
  [/^admin\/(plugins|packs)$/, ['status']],
  [/^admin\/(plugins|packs)\/[\w.-]+$/, ['version']],
  [/^admin\/gateway\/failed-charges$/, ['service', 'from', 'to', 'page', 'pageSize']],
  [/^admin\/transparency$/, ['period']],
];

/** path 不带开头的 /api/。 */
export function readonlyAllows(method: string, path: string, query: URLSearchParams): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  const params = READS.find(([pattern]) => pattern.test(path))?.[1];
  // site 只说明问的是哪个站；q 是搜索，按完整手机号或姓名搜能反查出是谁，只放行界面默认带的空值
  return !!params && [...query].every(([key, value]) => key === 'site' || params.includes(key) || (key === 'q' && !value));
}

/** 姓名与用户名。用户名也遮：它常是真名拼音，还能打开公开主页看到显示名。 */
const NAMES = new Set(['username', 'displayName', 'bqtName', 'author', 'buyer', 'creator', 'redeemedBy']);
/** 联系方式，以及用户或维护者手写、里面可能有姓名和微信号的内容：整项不给。 */
const HIDDEN = new Set([
  'contact', 'contactType', 'organization', 'experience', 'plan', 'snapshot', 'failedSubmissions',
  'note', 'reviewNote', 'homepage', 'findings', 'literals', 'fileName',
  'lastError', // 包晴天扣减失败时对方返回的原话，看 resultCode 就够
]);

// @ 前最多 64 个字符是邮箱标准的上限；不限长的话，一长串「+」会让匹配越来越慢
const EMAIL = /([^\s@<>()[\]",;:，。；：、（）])[^\s@<>()[\]",;:，。；：、（）]{0,63}@([\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+)/gu;
// 号码前后可以紧挨字母、下划线、句号，但不能是数字（时间戳、长编号），也不能是小数的一部分（0.138…、138….50）。
// 前半段先认出 UUID 与 24 位以上的十六进制校验值，原样跳过
const CODE = String.raw`(?<!\w)(?:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|[\da-f]{24,})(?!\w)`;
const PHONE = new RegExp(String.raw`${CODE}|(?<!\d|(?<![\w.])0\.)((?:\+|00)?86[ -]?)?(1[3-9]\d)[ -]?\d{4}[ -]?(\d{4})(?!\d|\.\d{1,2}(?![\w.]))`, 'gi');
const OTHER_PHONE = new RegExp(String.raw`${CODE}|(\+|(?<!\d|\d[.-])00)[1-9][\d ()-]{6,18}(\d{4})(?!\d)`, 'gi');

const tail = (value: string) => `••••${value.length > 8 ? value.slice(-4) : ''}`;
const maskText = (value: string) => (value.includes('@') ? value.replace(EMAIL, '$1***@$2') : value)
  .replace(PHONE, (all, prefix = '', start, end) => (end ? `${prefix}${start}****${end}` : all))
  .replace(OTHER_PHONE, (all, prefix, end) => (end ? `${prefix}****${end}` : all));
const maskName = (value: string) => value && `${[...value][0]}***`;
/** 联系方式的字段：里面写成什么样都遮，不看像不像邮箱或手机号。 */
const maskEmail = (value: string) => value && `${[...value][0]}***${value.includes('@') ? value.slice(value.lastIndexOf('@')) : ''}`;
function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^(00)?86(?=1\d{10}$)/, '');
  if (!value || (value.includes('*') && digits.length <= 7)) return value; // 接口自己已经遮过
  return /^1\d{10}$/.test(digits) ? `${digits.slice(0, 3)}****${digits.slice(-4)}` : tail(digits);
}
const CONTACTS: Record<string, (value: string) => string> = { email: maskEmail, phone: maskPhone, mobile: maskPhone, mobileMasked: maskPhone };
/** 编号一样的短名字原样；访客或客户端能随便写的其余内容不给。 */
const codeOnly = (value: unknown) => (/^[\w.:-]{1,64}$/.test(String(value)) ? value : '***');
/** 操作人记的是 admin@IP，只留前一段。 */
const noIp = (value: unknown) => (typeof value === 'string' ? value.replace(/@[\s\S]*$/, '') : value);
const empty = (value: unknown) => (typeof value === 'string' ? '' : Array.isArray(value) ? [] : null);

type Json = Record<string, unknown>;
const rows = (value: unknown) => (Array.isArray(value) ? value : []) as Json[];
/** 遮完相同的名字加上序号，一条都不少。 */
function distinct(names: string[]): string[] {
  const used = new Set<string>(), last = new Map<string, number>();
  return names.map(name => {
    let n = last.get(name) ?? 0, out: string;
    do out = ++n > 1 ? `${name} (${n})` : name; while (used.has(out));
    last.set(name, n);
    used.add(out);
    return out;
  });
}
const renameKeys = (value: object, rename: (key: string) => string): Json => {
  const names = distinct(Object.keys(value).map(rename));
  return Object.fromEntries(Object.values(value).map((v, i) => [names[i], v]));
};

function redact(value: unknown, key: string, keep: string[]): unknown {
  if (value == null) return value;
  // 数字不是谁手写的内容：与明细同名的条数照给
  if (HIDDEN.has(key) && !keep.includes(key) && typeof value !== 'number') return empty(value);
  if (typeof value === 'string') return (CONTACTS[key] ?? (NAMES.has(key) ? maskName : maskText))(value);
  if (Array.isArray(value)) return value.map(v => redact(v, key, keep));
  // 键名也可能是用户写的（例如文件名），照正文一样遮
  if (typeof value === 'object') return renameKeys(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k, keep)])), maskText);
  return value;
}

/** 没公开的投稿：名称、文件名、路径都是投稿人自己写的，不给；数量照旧。插件名换成编号，列表里还分得清。已公开的照常显示。 */
const hideAll = (value: unknown) => distinct(rows(value).map(() => '***'));
const codesOnly = (value: unknown) => distinct(rows(value).map(v => String(codeOnly(v))));
const hideTitle = (plugin: Json): Json => (plugin.status === 'approved' ? plugin : { ...plugin, name: plugin.id, permissions: codesOnly(plugin.permissions) });
function hidePlugin(plugin: Json): Json {
  if (plugin.status === 'approved') return plugin;
  const scan = (plugin.scan ?? {}) as Json, toolNames = hideAll(plugin.tools);
  return {
    ...hideTitle(plugin), icon: plugin.icon && codeOnly(plugin.icon), frontendEntry: plugin.frontendEntry && '***',
    tools: rows(plugin.tools).map((t, i) => ({ ...t, name: toolNames[i], ...(t.permissions ? { permissions: codesOnly(t.permissions) } : {}) })),
    files: renameKeys(plugin.files ?? {}, () => '***'),
    scan: {
      ...scan, hits: rows(scan.hits).map(h => ({ ...h, files: hideAll(h.files) })),
      crossCheck: rows(scan.crossCheck).map(c => (codeOnly(c.permission) === c.permission ? c : { ...c, permission: '***', detail: '***' })),
    },
  };
}
const hideInspection = (inspection: unknown) => Object.fromEntries(Object.entries((inspection ?? {}) as Record<string, Json>).map(([archive, found]) => {
  const paths = hideAll(found.entries);
  return [archive, { ...found, entries: rows(found.entries).map((e, i) => ({ ...e, path: paths[i] })) }];
}));

/** 个别接口自己的打码，在通用的之前做。 */
const MASKS: Array<[RegExp, (body: Json) => Json]> = [
  // 兑换码与律所码谁拿到都能兑
  [/^admin\/gift-codes$/, body => ({ ...body, codes: rows(body.codes).map(c => ({ ...c, code: tail(String(c.code)) })) })],
  [/^admin\/circle-firms$/, body => ({ ...body, firms: rows(body.firms).map(f => ({ ...f, code: '••••' })) })],
  // ref 是订单号，或「种类:编号」
  [/^admin\/closed-payments$/, body => ({
    ...body, items: rows(body.items).map(item => ({ ...item, ref: String(item.ref).replace(/^([a-z-]+:)?([\s\S]*)$/, (_, kind = '', id) => kind + tail(id)),
      detail: Object.fromEntries(Object.entries((item.detail ?? {}) as Json).map(([key, value]) =>
        [key, typeof value === 'string' && !['channel', 'currency', 'startsAt', 'endsAt'].includes(key) ? tail(value) : value])) })),
  })],
  // n 是访客填的名字；来源取自网址，访客能随便写
  [/^admin\/quiz$/, body => ({
    ...body, recent: rows(body.recent).map(r => ({ ...r, n: maskName(String(r.n ?? '')) || undefined })), sources: rows(body.sources).map(s => ({ ...s, from: codeOnly(s.from) })),
  })],
  // 技能、工具和事项分类的名字由客户端上报，用户自建的可能带人名
  [/^admin\/telemetry$/, body => ({ ...body, ...Object.fromEntries(['topSkills', 'topTools', 'matterDist'].map(k => [k, rows(body[k]).map(r => ({ ...r, name: codeOnly(r.name) }))])) })],
  [/^admin\/bqt$/, body => ({
    ...body, settings: { ...(body.settings as Json), updatedBy: noIp((body.settings as Json)?.updatedBy) }, audit: rows(body.audit).map(a => ({ ...a, actor: noIp(a.actor) })),
  })],
  [/^admin\/bqt\/consumes$/, body => ({
    ...body, rows: rows(body.rows).map(r => ({ ...r, requestNo: tail(String(r.requestNo)), refId: r.refId && tail(String(r.refId)), resolvedBy: noIp(r.resolvedBy) })),
  })],
  // 说明是投稿人自己写的
  [/^admin\/plugins(\/|$)/, body => {
    const plain = JSON.parse(JSON.stringify(body, (key, value) => key === 'description' ? '' : value)) as Json;
    return { ...plain, ...(plain.plugins ? { plugins: rows(plain.plugins).map(hidePlugin) } : {}), ...(plain.plugin ? { plugin: hidePlugin(plain.plugin as Json) } : {}) };
  }],
  [/^admin\/developers$/, body => ({ ...body, developers: rows(body.developers).map(d => ({ ...d, plugins: rows(d.plugins).map(hideTitle) })) })],
  [/^admin\/packs\//, body => (body.inspection && (body.pack as Json)?.status !== 'approved' ? { ...body, inspection: hideInspection(body.inspection) } : body)],
];

/** 只读登录看到的内容。数量、金额、版本、时间、状态与账号 ID 原样。 */
export function maskForReadonly<T>(path: string, body: T): T {
  const own = MASKS.find(([pattern]) => pattern.test(path))?.[1];
  // 账目公开里的备注本来就是写给所有人看的
  const plain = JSON.parse(JSON.stringify(body));
  return redact(own ? own(plain) : plain, '', path.startsWith('admin/transparency') ? ['note'] : []) as T;
}
