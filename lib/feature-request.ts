import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { inboxBase } from '@/lib/feedback-inbox';
import { sendNotifyMail } from '@/lib/mail-notify';
import { siteConfig, mailLinkOrigin, offeredBase } from '@/lib/site-config';

/**
 * 官网「提交需求」表单的服务端逻辑。
 *
 * 不自建一套需求库：提交直接投进云端反馈收件箱（lib/feedback-inbox.ts 的
 * `POST /api/feedback/ingest`，公网开放、配额闸门，与桌面端反馈浮窗同一条管道），
 * 由此自动获得三样东西——优化者每日取件分诊、官网后台「用户反馈」分区可见、
 * 处理回执落在同一条记录上。表单只额外做两件事：给优化者发一封即时通知邮件
 * （收件箱本身是拉模式，邮件补时效），以及在收件箱不可达或限流时本地 JSONL 留底。
 *
 * 环境变量：
 * - AWD_FEATURE_REQUEST_NOTIFY_TO  通知邮件收件人（优化者/维护者邮箱）；不配则跳过邮件
 * - 发信设置与邮箱验证码同一套，见 lib/mail-transport.ts
 * - AWD_FEEDBACK_INBOX_BASE  收件箱地址（复用 lib/feedback-inbox.ts 的读取，默认生产地址）
 */

const FALLBACK_FILE = path.join(process.cwd(), 'data', 'feature-requests-fallback.jsonl');

// 接口公开，留底和它的邮件都要有上限。次数只记在本进程内存里（PM2 单实例），重启后清零。
const FALLBACK_MAX_BYTES = 5 * 1024 * 1024;
const FALLBACK_MAX_PER_DAY = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_MAIL_PAUSE_MS = 30 * 60 * 1000;
const FALLBACK_MAIL_RETRY_MS = 5 * 60 * 1000;
let keptAt: number[] = [];
let nextFallbackMailAt = 0;

export const TEXT_MAX = 2000;
export const CONTACT_MAX = 120;

export interface FeatureRequestInput {
  text: string;
  contact: string;
  lang: string;
  ip: string;
}

export type SubmitOutcome =
  | { ok: true; id: number | null }
  | { ok: false; error: 'invalid' | 'server' };

/** 收件箱没收下、要在本地留底的原因：被限流（429），或连不上、出错。 */
type NotTaken = 'quota' | 'unreachable';

/** 校验失败返回 null，通过返回修剪后的输入。 */
export function normalizeInput(raw: { text?: unknown; contact?: unknown }): { text: string; contact: string } | null {
  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  const contact = typeof raw.contact === 'string' ? raw.contact.trim() : '';
  if (text.length < 5 || text.length > TEXT_MAX) return null;
  if (contact.length > CONTACT_MAX) return null;
  return { text, contact };
}

/**
 * 收件箱按 installId 计每日配额（20/天）。官网没有安装概念，用 IP 哈希顶上：
 * 同一 IP 一天最多 20 条，恰好也是这张表单想要的反滥用口径。不存原始 IP。
 */
function installIdFor(ip: string): string {
  return `web-${crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32)}`;
}

async function ingestToInbox(input: FeatureRequestInput): Promise<SubmitOutcome | { ok: false; error: NotTaken }> {
  const payload = {
    installId: installIdFor(input.ip),
    clientRef: crypto.randomUUID(),
    kind: 'IDEA',
    text: input.contact ? `${input.text}\n\n[联系方式] ${input.contact}` : input.text,
    page: 'website:feature-request',
    appVersion: `website-${siteConfig.id}`,
    platform: 'WEB',
    contextJson: JSON.stringify({
      source: 'website-feature-request',
      site: siteConfig.id,
      lang: input.lang,
      contact: input.contact || null,
    }),
  };
  const form = new FormData();
  form.append('payload', JSON.stringify(payload));

  let res: Response;
  try {
    res = await fetch(`${inboxBase()}/api/feedback/ingest`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.warn('[feature-request] 收件箱不可达:', e instanceof Error ? e.message : e);
    return { ok: false, error: 'unreachable' };
  }

  if (res.status === 429) {
    console.warn('[feature-request] 收件箱限流: status=429');
    return { ok: false, error: 'quota' };
  }
  if (!res.ok) {
    console.warn('[feature-request] 收件箱拒收: status=%s', res.status);
    return { ok: false, error: 'unreachable' };
  }
  try {
    const body = await res.json();
    if (body?.code === 0) return { ok: true, id: typeof body?.data?.id === 'number' ? body.data.id : null };
    // code!=0 是请求内容被判不合法（缺字段/格式），不值得留底重放
    console.warn('[feature-request] 收件箱返回业务错误: code=%s', Number(body?.code));
    return { ok: false, error: 'invalid' };
  } catch {
    return { ok: false, error: 'unreachable' };
  }
}

/** 收件箱没收下时本地留底，人工回捞口径与 failed-submissions.jsonl 一致。返回是否写成；到了上限就不写。 */
function logFallback(input: FeatureRequestInput): boolean {
  const now = Date.now();
  keptAt = keptAt.filter(t => now - t < DAY_MS);
  if (keptAt.length >= FALLBACK_MAX_PER_DAY) {
    console.error('[feature-request] 24 小时内留底已满 %s 条，这条没有写', FALLBACK_MAX_PER_DAY);
    return false;
  }
  try {
    fs.mkdirSync(path.dirname(FALLBACK_FILE), { recursive: true });
    if ((fs.statSync(FALLBACK_FILE, { throwIfNoEntry: false })?.size ?? 0) >= FALLBACK_MAX_BYTES) {
      console.error('[feature-request] 留底文件已到 5 MB，这条没有写');
      return false;
    }
    fs.appendFileSync(
      FALLBACK_FILE,
      JSON.stringify({
        at: new Date().toISOString(),
        site: siteConfig.id,
        lang: input.lang,
        text: input.text,
        contact: input.contact || null,
      }) + '\n',
    );
    keptAt.push(now);
    return true;
  } catch (e) {
    console.error('[feature-request] 本地留底也失败了:', e);
    return false;
  }
}

/**
 * 即时通知邮件，best-effort：没配收件人/凭据、发送失败都只 warn，不影响提交结果。
 * 邮件经外部服务发出，只写编号、站点、类型、时间和后台链接；用户写的内容与联系方式只在后台看。
 * 留底的邮件（带 notTaken）全站每 30 分钟最多一封；没发成就等 5 分钟再试，免得发信服务出错时每条提交都等它。
 */
async function notifyByMail(feedbackId: number | null, notTaken?: NotTaken): Promise<void> {
  const to = (process.env.AWD_FEATURE_REQUEST_NOTIFY_TO || '').trim();
  if (!to) return;
  if (notTaken) {
    if (Date.now() < nextFallbackMailAt) {
      console.warn('[feature-request] 已留底，还没到下次发留底通知的时间，这条不发邮件');
      return;
    }
    nextFallbackMailAt = Date.now() + FALLBACK_MAIL_PAUSE_MS; // 先占位，同时到的几条只发一封
  }

  const adminLink = feedbackId == null
    ? `${mailLinkOrigin('cn')}/${offeredBase('zh')}/admin?tab=feedback`
    : `${mailLinkOrigin('cn')}/${offeredBase('zh')}/admin?tab=feedback&fb=${feedbackId}`;
  const subject = `[官网需求] ${siteConfig.id} 站新提交${feedbackId == null ? '' : ` #${feedbackId}`}`;
  const text =
    `官网需求表单收到一条新提交，内容请到后台看。\n\n` +
    `编号：${feedbackId == null ? '（无）' : `#${feedbackId}`}\n` +
    `站点：${siteConfig.id}\n` +
    `类型：需求\n` +
    `时间：${new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')}（北京时间）\n` +
    `后台查看：${adminLink}\n` +
    (notTaken ? `（云端收件箱当时${notTaken === 'quota' ? '限流，没有收下' : '不可达'}，后台里没有这条，内容只在官网服务器的 data/feature-requests-fallback.jsonl。之后 30 分钟内如果还有留底，不再另发邮件，请直接看这个文件）\n` : '');

  const sent = await sendNotifyMail({ to, subject, text });
  if (notTaken && !sent) nextFallbackMailAt = Date.now() + FALLBACK_MAIL_RETRY_MS;
}

/**
 * 主入口。收件箱成功或本地留底成功都算提交成功（对用户而言诉求已被记录）；
 * 只有内容不合法，或收件箱没收下、本地也没写成时向用户报错。
 */
export async function submitFeatureRequest(input: FeatureRequestInput): Promise<SubmitOutcome> {
  const outcome = await ingestToInbox(input);
  if (outcome.ok) {
    await notifyByMail(outcome.id);
    return outcome;
  }
  if (outcome.error !== 'quota' && outcome.error !== 'unreachable') return { ok: false, error: outcome.error };
  // 收件箱限流或不可达：留底 + 邮件（邮件里注明原因和只在本地留底），仍算成功；留底没写成（含到了上限）就不能说收到了
  if (!logFallback(input)) return { ok: false, error: 'server' };
  await notifyByMail(null, outcome.error);
  return { ok: true, id: null };
}
