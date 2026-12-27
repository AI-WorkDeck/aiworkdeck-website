// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 发信的唯一入口。所有邮件都从 {@link deliver} 出去，「邮件配好了没有」只问 {@link mailConfigured}；
 * 别处不许直接连任何发信服务（scripts/verify-mail.mts 会扫源码）。
 *
 * 通道只由站点决定，不看哪一套设置恰好在：
 * - 国内站：阿里云邮件推送，SMTP over TLS。服务器地址写死，不做成设置，填不成境外的地址；
 * - 国际站：Resend 的 HTTP 接口。
 * 国内站没配齐就是「邮件未配置」，不会改走 Resend，哪怕环境里还留着 Resend 的密钥。
 *
 * 日志只写用途、通道、错误类型和错误码。对方返回的原文可能带收件人，所以不写。
 */
import { SITE_ID } from './site-config';

type Env = Record<string, string | undefined>;

export interface Mail {
    /** 只进日志，说明是哪一类信，如 code、notice、alert */
    kind: string;
    to: string;
    subject: string;
    text: string;
    html?: string;
    /** 同一封信重发时带同一个值，对方据此不发第二遍。只有 Resend 支持 */
    idempotencyKey?: string;
}
/** bad_address = 对方不收这个地址；busy = 发得太快或对方暂时不收，稍后可再试 */
export type MailResult = { ok: true; id?: string } | { ok: false; reason: 'not_configured' | 'bad_address' | 'busy' | 'rejected' | 'unreachable'; status?: number; retryAfterMs?: number };

const TIMEOUT_MS = 10_000;
const DIRECTMAIL = { host: 'smtpdm.aliyun.com', port: 465 };

interface SmtpConfig { user: string; pass: string; from: string }
interface ResendConfig { apiKey: string; from: string }

function smtpConfig(env: Env): SmtpConfig | null {
    const user = env.AWD_MAIL_SMTP_USERNAME || '', pass = env.AWD_MAIL_SMTP_PASSWORD || '', from = env.AWD_MAIL_SMTP_FROM || '';
    return user && pass && from ? { user, pass, from } : null;
}
function resendConfig(env: Env): ResendConfig | null {
    const apiKey = env.AWD_MAIL_RESEND_KEY || '', from = env.AWD_MAIL_FROM || '';
    return apiKey && from ? { apiKey, from } : null;
}

/** 本站能不能发信。 */
export function mailConfigured(env: Env = process.env): boolean {
    return (SITE_ID === 'cn' ? smtpConfig(env) : resendConfig(env)) !== null;
}

/** 发一封。不抛错；失败的原因在返回值里，并记一行日志。 */
export async function deliver(mail: Mail, env: Env = process.env): Promise<MailResult> {
    const smtp = SITE_ID === 'cn' ? smtpConfig(env) : null, resend = SITE_ID === 'cn' ? null : resendConfig(env);
    if (!smtp && !resend) return { ok: false, reason: 'not_configured' };
    const { result, code } = smtp ? await viaDirectMail(mail, smtp) : await viaResend(mail, resend!);
    if (!result.ok) console.warn(`[mail] not sent: kind=${mail.kind} via=${smtp ? 'directmail' : 'resend'} reason=${result.reason} status=${result.status ?? '-'} code=${code || '-'}`);
    return result;
}

type Outcome = { result: MailResult; code?: string };
/** 错误码原样写进日志前先看一眼：只认短的标识符，不让一段文字混进来。 */
const plain = (v: unknown) => typeof v === 'string' && /^[\w.-]{1,64}$/.test(v) ? v : undefined;

async function viaResend(mail: Mail, cfg: ResendConfig): Promise<Outcome> {
    let res: Response, body: string;
    try {
        res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json', ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}) },
            body: JSON.stringify({ from: cfg.from, to: [mail.to], subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        body = await res.text();
    } catch (e) {
        return { result: { ok: false, reason: 'unreachable' }, code: plain((e as { cause?: { code?: unknown } })?.cause?.code) ?? plain((e as Error)?.name) };
    }
    const { status } = res;
    let answer: { id?: unknown; name?: unknown } | null = null;
    try { answer = JSON.parse(body); } catch { /* 不是 JSON */ }
    if (status >= 200 && status < 300) { const id = plain(answer?.id); return { result: { ok: true, ...(id ? { id } : {}) } }; }
    const code = plain(answer?.name);
    if (status === 429) {
        const seconds = Number(res.headers.get('retry-after'));
        return { result: { ok: false, reason: 'busy', status, ...(Number.isFinite(seconds) && seconds > 0 ? { retryAfterMs: seconds * 1000 } : {}) }, code };
    }
    // 422 是对收件地址本身的拒绝（无效或被压制）
    return { result: { ok: false, reason: status === 422 ? 'bad_address' : 'rejected', status }, code };
}

/** 测试用：把国内站的发信指到本机的假服务器。生产代码不调用。 */
let testTarget: { host: string; port: number; ca: string } | null = null;
export function setSmtpTargetForTests(target: typeof testTarget): void { testTarget = target; }

async function viaDirectMail(mail: Mail, cfg: SmtpConfig): Promise<Outcome> {
    try {
        const { createTransport } = await import('nodemailer');
        const transport = createTransport({
            ...DIRECTMAIL,
            ...(testTarget ? { host: testTarget.host, port: testTarget.port, tls: { ca: testTarget.ca, servername: 'localhost' } } : {}),
            secure: true,
            auth: { user: cfg.user, pass: cfg.pass },
            connectionTimeout: TIMEOUT_MS, greetingTimeout: TIMEOUT_MS, socketTimeout: TIMEOUT_MS,
            disableFileAccess: true, disableUrlAccess: true,
        });
        await transport.sendMail({ from: cfg.from, to: { name: '', address: mail.to }, subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) });
        return { result: { ok: true } };
    } catch (e) {
        const err = e as { code?: unknown; responseCode?: unknown; command?: unknown; name?: unknown };
        const status = typeof err.responseCode === 'number' ? err.responseCode : undefined, code = plain(err.code) ?? plain(err.name);
        if (status === undefined) return { result: { ok: false, reason: 'unreachable' }, code };
        // SMTP 的 4xx 是「暂时不行，稍后再试」；收件人那一步的 5xx 是地址的问题；其余（口令、发信地址、内容）是我们这边的问题
        const reason = status < 500 ? 'busy' : err.command === 'RCPT TO' ? 'bad_address' : 'rejected';
        return { result: { ok: false, reason, status }, code };
    }
}
