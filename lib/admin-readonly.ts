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
const PHONE = /(?<![\w.])((?:\+|00)?86[ -]?)?(1[3-9]\d)[ -]?\d{4}[ -]?(\d{4})(?![\w.])/g;
const OTHER_PHONE = /(\+|(?<![\w.-])00)[1-9][\d ()-]{6,18}(\d{4})(?!\d)/g;

const tail = (value: string) => `••••${value.length > 8 ? value.slice(-4) : ''}`;
const maskText = (value: string) => (value.includes('@') ? value.replace(EMAIL, '$1***@$2') : value)
  .replace(PHONE, '$1$2****$3').replace(OTHER_PHONE, '$1****$2');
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

function redact(value: unknown, key: string, keep: string[]): unknown {
  if (value == null) return value;
  if (HIDDEN.has(key) && !keep.includes(key)) return empty(value);
  if (typeof value === 'string') return (CONTACTS[key] ?? (NAMES.has(key) ? maskName : maskText))(value);
  if (Array.isArray(value)) return value.map(v => redact(v, key, keep));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k, keep)]));
  return value;
}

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
  // 技能和工具的名字由客户端上报，用户自建的可能带人名
  [/^admin\/telemetry$/, body => ({ ...body, ...Object.fromEntries(['topSkills', 'topTools'].map(k => [k, rows(body[k]).map(r => ({ ...r, name: codeOnly(r.name) }))])) })],
  [/^admin\/bqt$/, body => ({
    ...body, settings: { ...(body.settings as Json), updatedBy: noIp((body.settings as Json)?.updatedBy) }, audit: rows(body.audit).map(a => ({ ...a, actor: noIp(a.actor) })),
  })],
  [/^admin\/bqt\/consumes$/, body => ({
    ...body, rows: rows(body.rows).map(r => ({ ...r, requestNo: tail(String(r.requestNo)), refId: r.refId && tail(String(r.refId)), resolvedBy: noIp(r.resolvedBy) })),
  })],
  // 说明是投稿人自己写的
  [/^admin\/plugins(\/|$)/, body => JSON.parse(JSON.stringify(body, (key, value) => key === 'description' ? '' : value))],
];

/** 只读登录看到的内容。数量、金额、版本、时间、状态与账号 ID 原样。 */
export function maskForReadonly<T>(path: string, body: T): T {
  const own = MASKS.find(([pattern]) => pattern.test(path))?.[1];
  // 账目公开里的备注本来就是写给所有人看的
  const plain = JSON.parse(JSON.stringify(body));
  return redact(own ? own(plain) : plain, '', path.startsWith('admin/transparency') ? ['note'] : []) as T;
}
