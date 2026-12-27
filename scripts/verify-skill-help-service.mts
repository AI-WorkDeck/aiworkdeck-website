// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The sentence next to the AI writing help for skills names the service that this site really sends the texts to.
 * Calls both kinds of help (draft and chat) through their routes, for ordinary and for pay-later accounts, and notes
 * which host is asked. When a call goes wrong, the server log says how long the answer was and what kind of error it was,
 * never what was asked or answered. The network is replaced. Run it in an empty folder, once per site (NEXT_PUBLIC_AWD_SITE).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

assert.ok(!fs.existsSync('package.json'), 'run it in an empty folder');
fs.mkdirSync('data');
const cn = process.env.NEXT_PUBLIC_AWD_SITE !== 'intl';
const model = cn ? 'qwen3.8-max' : 'deepseek/deepseek-v4-pro';
fs.writeFileSync('models.json', JSON.stringify({ workspaceId: 'ws-test', models: [model] }));
Object.assign(process.env, {
    AWD_KEY_ENCRYPTION_SECRET: 'offline', DASHSCOPE_API_KEY: 'offline-bailian', BAILIAN_WORKSPACE_ID: 'ws-test', OPENROUTER_API_KEY: 'offline-openrouter',
    BAILIAN_AUTHORIZED_MODELS_FILE: path.resolve('models.json'), BAILIAN_AVAILABLE_MODELS_FILE: path.resolve('models.json'), AWD_POSTPAID_ENABLED: 'true',
});
delete process.env.BAILIAN_BASE_URL;
fs.writeFileSync('data/users.json', JSON.stringify(['ordinary', 'postpaid'].map((id, i) => ({ id, username: id, displayName: id, email: `${id}@example.org`, phone: `1390000000${i}`, passwordHash: 'x:y', createdAt: '2026-01-01' }))));

// The dictionaries are for the server only; that package refuses to load outside Next.
const require = createRequire(import.meta.url);
const serverOnly = require.resolve('server-only');
require.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {} } as NodeJS.Module;

const asked: string[] = [];
let body: { provider?: unknown; service_tier?: unknown } = {};
/** What the service answers next; undefined = an ordinary short answer. */
let reply: (() => Response | Promise<Response>) | undefined;
const price = (type: string, value: number) => ({ type, price: value, price_unit: '每百万tokens' });
globalThis.fetch = (async (to: string | URL, init?: RequestInit) => {
    const url = new URL(String(to));
    if (url.pathname.endsWith('/models')) return Response.json(cn
        ? { success: true, output: { total: 1, models: [{ model, name: model, capabilities: ['TG'], features: [], inference_metadata: { request_modality: ['Text'], response_modality: ['Text'] }, model_info: { context_window: 100000, max_input_tokens: 90000, max_output_tokens: 32000 }, prices: [{ range_name: 'Default', prices: [price('input_token', 1), price('output_token', 2)] }] }] } }
        : { data: [{ id: model, name: model, context_length: 100000, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' }, top_provider: { max_completion_tokens: 32000 } }] });
    if (!cn && url.pathname.endsWith('/endpoints/zdr')) return Response.json({ data: [{ model_id: model, provider_name: 'DeepInfra', tag: 'deepinfra/fp8', safety_retention: false, pricing: { prompt: '0.000001', completion: '0.000002' } }] });
    assert.ok(url.pathname.endsWith('/chat/completions'), `unexpected request: ${url}`);
    body = JSON.parse(String(init?.body));
    asked.push(url.host);
    if (reply) return reply();
    return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":1,"completion_tokens":1,"cost":0.000001}}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
}) as typeof fetch;

const { NextRequest } = await import('next/server');
const { createSession, SESSION_COOKIE } = await import('@/lib/sessions');
const { grantCredits } = await import('@/lib/credits');
const { withTransaction } = await import('@/lib/db');
const { acceptPostpaid, POSTPAID_VERSION } = await import('@/lib/postpaid');
withTransaction(db => grantCredits(db, { userId: 'postpaid', pool: 'topup', amountCents: 10000, ledgerKind: 'recharge' }));
acceptPostpaid('postpaid', POSTPAID_VERSION);
const routes = {
    draft: { post: (await import('@/app/api/ai/skill-draft/route')).POST, body: { brief: 'review a lease', lang: 'zh' } },
    chat: { post: (await import('@/app/api/ai/skill-chat/route')).POST, body: { message: 'review a lease', lang: 'zh' } },
};
/** Overseas, every request keeps to providers that keep nothing; the mainland service has no such field. */
const PROVIDER = cn ? undefined : { zdr: true, data_collection: 'deny', only: ['DeepInfra', 'Azure'], ignore: ['DeepSeek', 'Moonshot AI', 'Alibaba', 'Baidu', 'SiliconFlow', 'StreamLake'], max_price: { prompt: 1, completion: 2 } };
for (const user of ['ordinary', 'postpaid']) for (const [name, { post, body: sent }] of Object.entries(routes)) {
    const before = asked.length;
    const refused = await post(new NextRequest(`https://www.example.org/api/ai/skill-${name}`, { method: 'POST', body: JSON.stringify(sent), headers: { cookie: `${SESSION_COOKIE}=${createSession(user).token}` } }));
    assert.equal(refused.status, 403, `${user} ${name}: refused without the consent`);
    assert.equal((await refused.json()).error, 'consent_required');
    assert.equal(asked.length, before, `${user} ${name}: nothing sent without the consent`);
    const res = await post(new NextRequest(`https://www.example.org/api/ai/skill-${name}`, { method: 'POST', body: JSON.stringify({ ...sent, crossBorderConsent: true }), headers: { cookie: `${SESSION_COOKIE}=${createSession(user).token}` } }));
    const text = await res.text();
    assert.equal(res.status, 200, `${user} ${name}: ${text.slice(0, 200)}`);
    assert.equal(asked.length, before + 1, `${user} ${name}: one request`);
    assert.deepEqual(body.provider, PROVIDER, `${user} ${name}`);
    assert.equal(body.service_tier, cn ? undefined : 'default', `${user} ${name}`);
}
// ---- Nothing that was asked or answered reaches the log ----
const QUESTION = 'question-text-marker', ANSWER = 'answer-text-marker';
const written: string[] = [];
const { inspect } = await import('node:util');
const real = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
const listen = () => { written.length = 0; for (const k of Object.keys(real) as (keyof typeof real)[]) console[k] = (...a: unknown[]) => { written.push(a.map(x => typeof x === 'string' ? x : inspect(x, { depth: 9 })).join(' ')); }; };
const heard = () => { Object.assign(console, real); return written.join('\n'); };
const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const stream = (...parts: string[]) => new Response(parts.join(''), { headers: { 'content-type': 'text/event-stream' } });
const usage = event({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.000001 } }) + 'data: [DONE]\n\n';
const broken = () => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode(event({ choices: [{ delta: { content: ANSWER } }] }))); },
    pull(c) { c.error(Object.assign(new Error(`cut off after ${ANSWER}`), { code: 'ECONNRESET' })); },
}), { headers: { 'content-type': 'text/event-stream' } });
const refusedBy = () => new Response(JSON.stringify({ error: { code: 'invalid_prompt', message: `cannot process: ${QUESTION}` } }), { status: 400 });
const unreachable = () => { throw Object.assign(new TypeError(`fetch failed for ${QUESTION}`), { cause: Object.assign(new Error(QUESTION), { code: 'ETIMEDOUT' }) }); };
const ask = async (name: 'draft' | 'chat', next: typeof reply) => {
    const { post } = routes[name];
    reply = next; listen();
    try {
        const res = await post(new NextRequest(`https://www.example.org/api/ai/skill-${name}`, { method: 'POST', body: JSON.stringify({ [name === 'draft' ? 'brief' : 'message']: QUESTION, lang: 'zh', crossBorderConsent: true }), headers: { cookie: `${SESSION_COOKIE}=${createSession('ordinary').token}` } }));
        return { text: await res.text() };
    } finally { reply = undefined; heard(); }
};
const problems: string[] = [];
const expectLog = (label: string, ...wanted: RegExp[]) => {
    const log = written.join('\n');
    if (log.includes(QUESTION) || log.includes(ANSWER)) problems.push(`${label}: content in the log: ${log.slice(0, 300)}`);
    for (const w of wanted) if (!w.test(log)) problems.push(`${label}: ${w} is missing in: ${log.slice(0, 300)}`);
};
const long = ANSWER.repeat(20);
assert.match((await ask('draft', () => stream(event({ choices: [{ delta: { reasoning: ANSWER, content: long } }] }), usage))).text, /ai_bad_output/);
expectLog('draft, unusable answer', /\[skill-draft\] bad output/, new RegExp(`contentChars: ${long.length}`));
await ask('draft', broken);
expectLog('draft, stream cut off', /\[skill-draft\]/);
await ask('draft', refusedBy);
expectLog('draft, refused by the service', ...(cn ? [] : [/\[skill-draft\] openrouter error/, /400/, /invalid_prompt/, /bodyChars: \d+/]));
await ask('draft', unreachable);
expectLog('draft, service unreachable', ...(cn ? [] : [/upstream connect failed after retry/, /ETIMEDOUT/]));
await ask('chat', () => stream(usage));
expectLog('chat, empty answer', /\[skill-chat\] empty completion/);
await ask('chat', broken);
expectLog('chat, stream cut off');

const { relayOpenRouterStream } = await import('@/lib/ai-stream');
listen();
await new Response(relayOpenRouterStream({ upstream: stream(event({ choices: [{ delta: { content: ANSWER } }] })), abortUpstream: () => {}, logTag: 'test', finalize: ({ content }) => { JSON.parse(content); } })).text();
heard();
expectLog('an error thrown while the answer is read', /\[test\] finalize failed/, /SyntaxError/);
listen();
await new Response(relayOpenRouterStream({ upstream: broken(), abortUpstream: () => {}, logTag: 'test', finalize: () => {} })).text();
heard();
expectLog('an error while the stream is read', /\[test\] stream read failed/, /ECONNRESET/);
fs.writeFileSync('data/skills.json', ANSWER);
const { listSkills } = await import('@/lib/skills-store');
listen();
assert.deepEqual(listSkills(), []);
heard();
expectLog('a damaged skills file', /skills\.json/, /SyntaxError/);
fs.rmSync('data/skills.json');
assert.deepEqual(problems, []);

/** Hosts, and the name that people read. */
const SERVICES = [
    { host: /^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/, name: /阿里云百炼|阿里雲百煉|Alibaba Cloud Model Studio/ },
    { host: /^openrouter\.ai$/, name: /OpenRouter/ },
];
const used = SERVICES.filter(s => asked.some(h => s.host.test(h)));
assert.equal(used.length, 1, `one service for this site, asked: ${asked}`);
assert.ok(asked.every(h => used[0].host.test(h)), String(asked));

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime');
const { getDictionary } = await import('@/get-dictionary');
const { i18n } = await import('@/i18n-config');
const { SubmitForm } = await import('@/app/[lang]/skills/submit/SubmitForm');
for (const lang of i18n.locales) {
    const dict = await getDictionary(lang);
    const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} as never }, createElement(SubmitForm, { lang, dict } as never)));
    const sentences = [...html.matchAll(cn ? /<label\b[^>]*>(?:(?!<\/label>)[^])*?<a [^>]*href="[^"]*\/legal\/ai-models"/g : /<label\b[^>]*>(?:(?!<\/label>)[^])*?<a [^>]*href="[^"]*\/legal\/privacy#cross-border"/g)].map(m => m[0]);
    assert.equal(sentences.length, 2, `${lang}: one sentence for the draft and one for the chat`);
    for (const sentence of sentences) for (const service of SERVICES) assert.equal(service.name.test(sentence), service === used[0], `${lang}: ${sentence}`);
}
console.log(`${cn ? 'cn' : 'intl'}: ${asked.length} requests, all to ${[...new Set(asked)]}; the sentence names that service in ${i18n.locales.length} languages`);
process.exit(0);
