// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 测试用的假发信服务，两站同一种用法。国内站是本机一台真说 SMTP over TLS 的服务器，国际站是拦下来的 Resend 请求。
 * 国内站的环境里故意也放一套完整的 Resend 设置：任何一次发往 Resend 的请求都会记进 leaks，并当场失败。
 * 在被测代码 import 之前、且在脚本自己替换 globalThis.fetch 之后调用。不联网，不发真实邮件。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { setSmtpTargetForTests } from '@/lib/mail-transport';

export interface SentMail { to: string[]; from: string; subject: string; text: string; html: string; at: number }
/** 下一封怎么答：to = 不收这个地址，busy = 太快了，no = 其他拒绝，down = 断开连接 */
export type Reply = 'ok' | 'to' | 'busy' | 'no' | 'down';
/** 假服务器答复里故意带上收件人与内容，用来证明它们不进日志。 */
export const ECHO = 'server-echo-marker';

export const cn = process.env.NEXT_PUBLIC_AWD_SITE !== 'intl';
export const MAIL_ENV: Record<string, string> = {
    AWD_MAIL_RESEND_KEY: 'synthetic-resend', AWD_MAIL_FROM: 'AI WorkDeck <no-reply@resend.test.local>',
    ...(cn ? { AWD_MAIL_SMTP_USERNAME: 'noreply@smtp.test.local', AWD_MAIL_SMTP_PASSWORD: 'synthetic-smtp', AWD_MAIL_SMTP_FROM: 'AI WorkDeck <noreply@smtp.test.local>' } : {}),
};
/** 去掉这一项，本站就是「邮件未配置」。 */
export const MAIL_SECRET = cn ? 'AWD_MAIL_SMTP_PASSWORD' : 'AWD_MAIL_RESEND_KEY';

const words = (s: string) => s.replace(/\r\n[ \t]+/g, ' ').replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([bq])\?(.*?)\?=/gi, (_, k: string, v: string) =>
    k.toLowerCase() === 'b' ? Buffer.from(v, 'base64').toString('latin1') : v.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))));
const utf8 = (latin: string) => Buffer.from(latin, 'latin1').toString('utf8');
function parse(raw: string): Pick<SentMail, 'subject' | 'text' | 'html'> {
    const [head, ...rest] = raw.split('\r\n\r\n'), body = rest.join('\r\n\r\n');
    const header = (h: string, name: string) => words(h).match(new RegExp(`^${name}: (.*)$`, 'im'))?.[1].trim() ?? '';
    const decode = (h: string, b: string) => { const e = header(h, 'content-transfer-encoding').toLowerCase();
        return utf8(e === 'base64' ? Buffer.from(b, 'base64').toString('latin1') : e === 'quoted-printable' ? b.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, x: string) => String.fromCharCode(parseInt(x, 16))) : b).replace(/\r\n/g, '\n'); };
    const boundary = header(head, 'content-type').match(/boundary="?([^";]+)"?/)?.[1];
    const out = { subject: utf8(header(head, 'subject')), text: '', html: '' };
    for (const part of boundary ? body.split(`--${boundary}`).slice(1, -1).map(p => p.replace(/^\r\n/, '').replace(/\r\n$/, '')) : [`${head}\r\n\r\n${body}`]) {
        const [h, ...b] = part.split('\r\n\r\n');
        out[/text\/html/i.test(header(h, 'content-type')) ? 'html' : 'text'] = decode(h, b.join('\r\n\r\n')).replace(/\n$/, '');
    }
    return out;
}

export async function fakeMail() {
    Object.assign(process.env, MAIL_ENV);
    const mails: SentMail[] = [], attempts: number[] = [], leaks: string[] = [], replies: Reply[] = [], logins: string[] = [];
    const next = (): Reply => replies.shift() ?? 'ok';
    const before = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        const to = String(url instanceof Request ? url.url : url);
        if (!/resend/i.test(new URL(to).host)) return before(url, init);
        if (cn) { leaks.push(to); throw new Error('the mainland site must never call Resend'); }
        attempts.push(Date.now());
        const m = JSON.parse(String(init?.body)) as { to: string[]; from: string; subject: string; text: string; html?: string };
        const answer = next(), refuse = (status: number, headers = {}) => new Response(JSON.stringify({ name: 'validation_error', message: `${ECHO} ${m.to} ${m.text}` }), { status, headers });
        if (answer === 'to') return refuse(422);
        if (answer === 'busy') return refuse(429, { 'retry-after': '1' });
        if (answer === 'no') return refuse(403);
        if (answer === 'down') throw Object.assign(new TypeError(`${ECHO} ${m.to}`), { cause: { code: 'ECONNRESET' } });
        mails.push({ ...m, html: m.html ?? '', at: Date.now() });
        return Response.json({ id: 'x' });
    }) as typeof fetch;
    if (!cn) return { mails, attempts, leaks, replies, logins, stop: () => { globalThis.fetch = before; } };

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-mail-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(dir, 'k'), '-out', path.join(dir, 'c')], { stdio: 'ignore' });
    const cert = fs.readFileSync(path.join(dir, 'c'), 'utf8'), key = fs.readFileSync(path.join(dir, 'k'), 'utf8');
    fs.rmSync(dir, { recursive: true });
    const server = tls.createServer({ cert, key }, socket => {
        let buffer = '', data = false, from = '', to: string[] = [], answer: Reply = 'ok';
        const say = (s: string) => socket.write(`${s}\r\n`);
        socket.on('error', () => {});
        socket.setEncoding('latin1');
        say('220 fake ESMTP');
        socket.on('data', chunk => {
            buffer += chunk;
            for (;;) {
                const end = data ? buffer.indexOf('\r\n.\r\n') : buffer.indexOf('\r\n');
                if (end < 0) return;
                const line = buffer.slice(0, end);
                buffer = buffer.slice(end + (data ? 5 : 2));
                if (data) {
                    data = false;
                    if (answer === 'no') { say(`554 ${ECHO} ${to} rejected: ${line.slice(-60).replace(/\s+/g, ' ')}`); continue; }
                    mails.push({ ...parse(line.replace(/\r\n\.\./g, '\r\n.')), from, to, at: Date.now() });
                    say('250 queued'); continue;
                }
                if (/^EHLO/i.test(line)) { socket.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n'); continue; }
                if (/^AUTH PLAIN /i.test(line)) { const [, user, pass] = Buffer.from(line.slice(11), 'base64').toString().split('\0'); logins.push(user); say(pass === MAIL_ENV.AWD_MAIL_SMTP_PASSWORD ? '235 ok' : `535 ${ECHO} ${user}`); continue; }
                if (/^MAIL FROM/i.test(line)) { answer = next(); from = line.match(/<(.*?)>/)![1]; to = []; if (answer === 'down') { socket.destroy(); return; } say('250 ok'); continue; }
                if (/^RCPT TO/i.test(line)) { const a = line.match(/<(.*?)>/)![1]; if (answer === 'to') { say(`550 ${ECHO} ${a} no such user`); continue; } if (answer === 'busy') { say(`451 ${ECHO} ${a} too fast`); continue; } to.push(a); say('250 ok'); continue; }
                if (/^DATA/i.test(line)) { data = true; say('354 go'); continue; }
                if (/^QUIT/i.test(line)) { say('221 bye'); socket.end(); continue; }
                say('250 ok');
            }
        });
    });
    // 一封信一个连接；按连上来的时刻记，不把握手时间算进间隔
    server.on('connection', () => { attempts.push(Date.now()); });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    server.unref();
    setSmtpTargetForTests({ host: '127.0.0.1', port: (server.address() as { port: number }).port, ca: cert });
    return { mails, attempts, leaks, replies, logins, stop: () => { server.close(); setSmtpTargetForTests(null); globalThis.fetch = before; } };
}
