// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * deploy/nginx/unavailable.conf 的回归测试：起一个真的 nginx，看上游不在时各种方法拿到什么。
 *
 *   node scripts/verify-nginx-unavailable.mjs [片段路径]
 *   NGINX_BIN=/path/to/nginx node scripts/verify-nginx-unavailable.mjs
 *
 * 守的是：重启那几秒里 POST（登录、付款、AI 对话）也要拿到 503 + 503.json，不是 nginx 的 405 错误页；
 * 上游已经收下请求才断开或超时的，不能带 Retry-After，正文要说明可能已经处理；
 * 浏览器整页打开的 /api/ 地址（下载一类）拿到的是网页，不是裸 JSON，状态码与 Retry-After 同上；
 * 桌面端的 AI 对话在后两种情况下不能是任何 5xx（桌面端会换新编号重发，再扣一次费）；
 * 上游在的时候，它自己的响应（含 405、503）一个字节都不改。
 *
 * 只监听 127.0.0.1 的随机端口，配置与日志都在临时目录，不碰本机已有的 nginx，不需要 sudo。
 */
import assert from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snippet = path.resolve(process.argv[2] || path.join(repo, 'deploy/nginx/unavailable.conf'));
const nginx = process.env.NGINX_BIN || 'nginx';
const json = fs.readFileSync(path.join(repo, 'deploy/nginx/503.json'), 'utf8');
const unfinished = fs.readFileSync(path.join(repo, 'deploy/nginx/unfinished.json'), 'utf8');
const html = fs.readFileSync(path.join(repo, 'deploy/nginx/503.html'), 'utf8');

// --- 假上游：/api/status/<码> 照码回；…/close 收下请求就断开；…/hang 收下不回；…/stream 发出一段就断开 ----------------
const chat = '/api/account/ai/v1/chat/completions';
// 浏览器整页打开的 /api/ 地址，和长得像、但由脚本或 <img> 读取的地址
const pages = [
  '/api/download?target=mac', '/api/download', '/api/plugins/template?type=web', '/api/transparency/receipt/r1',
  '/api/quiz/card?type=a&download=1', '/api/cert/c1?layout=seal&download=1',
  '/api/admin/transparency/export?period=2026', '/api/admin/feedback/f1/attachments/a1', '/api/admin/telemetry?from=a&format=csv',
  '/api/admin/plugins/p1?version=1&path=a.js', '/api/admin/packs/p1?version=1&archive=a.zip',
  '/api/admin/sites/us/admin/plugins/p1?version=1&path=a.js', '/api/admin/sites/us/transparency/receipt/r1',
];
const notPages = [
  '/api/downloads', '/api/download/x', '/api/x?next=/api/download', '/api/transparency', '/api/admin/transparency/receipts?id=r1',
  '/api/quiz/card?type=a', '/api/cert/c1?layout=seal', '/api/admin/telemetry?from=a', '/api/admin/feedback/f1',
  '/api/admin/plugins/p1', '/api/admin/packs/p1?version=1', '/api/admin/sites/us/admin/plugins/p1',
];
const hits = {};
const upstream = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const how = req.headers['x-how'];
    const key = `${req.method} ${req.url}${how ? ` (${how})` : ''}`;
    hits[key] = (hits[key] || 0) + 1;
    // 对话接口的路径是固定的，用查询参数选哪一种；整页打开的地址连参数也固定，用请求头选
    if (/[/?]close$/.test(req.url) || how === 'close') return req.socket.destroy();
    if (/[/?]hang$/.test(req.url) || how === 'hang') return;
    if (/[/?]stream$/.test(req.url)) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: 1\n\n');
      return setTimeout(() => req.socket.destroy(), 200);
    }
    const status = Number(req.url.match(/status\/(\d+)/)?.[1] || 200);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Upstream': 'yes', Allow: 'GET', 'Retry-After': '7', 'Cache-Control': 'private' });
    res.end(JSON.stringify({ error: 'from_upstream', method: req.method, url: req.url, bytes: Buffer.concat(chunks).length }));
  });
});
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const upstreamPort = await listen(upstream);
// 两个空出来的端口：一个给 nginx，一个没人听（死端口）
const holders = [net.createServer(), net.createServer()];
const [port, deadPort] = await Promise.all(holders.map(listen));
await Promise.all(holders.map((s) => new Promise((ok) => s.close(ok))));

// --- nginx：外层配置取两站线上配置里与此有关的几行，片段只替换静态目录 ------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awd-nginx-'));
fs.mkdirSync(path.join(dir, 'logs'));
fs.writeFileSync(path.join(dir, 'unavailable.conf'),
  fs.readFileSync(snippet, 'utf8').replaceAll('/www/wwwroot/awd-maintenance', path.join(repo, 'deploy/nginx')));
fs.writeFileSync(path.join(dir, 'nginx.conf'), `
daemon off; worker_processes 1; pid nginx.pid; error_log logs/error.log;
events { worker_connections 512; }
http {
  types { text/html html; application/json json; }
  default_type application/octet-stream;
  access_log off;
  client_body_temp_path body; proxy_temp_path proxy; fastcgi_temp_path f; uwsgi_temp_path u; scgi_temp_path s;
  proxy_next_upstream error timeout invalid_header http_500 http_503 http_404;
  proxy_http_version 1.1; proxy_set_header Connection ""; proxy_read_timeout 1s;
  upstream failover { server 127.0.0.1:${deadPort}; server 127.0.0.1:${upstreamPort} backup; }
  map $args $chat_upstream { default 127.0.0.1:${upstreamPort}; down 127.0.0.1:${deadPort}; }
  map $http_x_how $api_upstream { default 127.0.0.1:${upstreamPort}; "" 127.0.0.1:${deadPort}; }
  limit_req_zone $server_port zone=one:1m rate=1r/m;
  server {
    listen 127.0.0.1:${port};
    include unavailable.conf;
    location ^~ /live/ { proxy_pass http://127.0.0.1:${upstreamPort}/; }
    location ^~ /api/status/ { proxy_pass http://127.0.0.1:${upstreamPort}; }
    location ~ ^/(api|page)/(close|hang|stream)$ { proxy_pass http://127.0.0.1:${upstreamPort}; }
    location = ${chat} { proxy_pass http://$chat_upstream; }
    location = /api/failover/close { proxy_pass http://failover; }
    location = /api/limited { limit_req zone=one; proxy_pass http://127.0.0.1:${upstreamPort}/status/200; }
    location /api/ { proxy_pass http://$api_upstream; proxy_request_buffering off; }
    location / { proxy_pass http://127.0.0.1:${deadPort}; }
    location ~ \\.(js|css)$ { try_files $uri @proxy; }
    location @proxy { proxy_pass http://127.0.0.1:${deadPort}; }
  }
}
`);
const args = ['-p', `${dir}/`, '-c', path.join(dir, 'nginx.conf')];
const checked = spawnSync(nginx, [...args, '-t'], { encoding: 'utf8' });
if (checked.error || checked.status !== 0) {
  console.error(checked.error?.message || checked.stderr);
  process.exit(1);
}
const version = spawnSync(nginx, ['-v'], { encoding: 'utf8' }).stderr.trim();
const child = spawn(nginx, args, { stdio: 'inherit' });

const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
const ask = (method, url, { body, how, to = port, connection = agent } = {}) => new Promise((ok, fail) => {
  const req = http.request({ host: '127.0.0.1', port: to, path: url, method, agent: connection, headers: { ...(body && { 'Content-Length': body.length }), ...(how && { 'X-How': how }) } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    // close 在正常收完和中途被切断时都会来；res.complete 分得出是哪一种
    res.on('error', () => {});
    res.on('close', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString(), complete: res.complete }));
  });
  // 请求体没发完就先收到响应时，写端可能报 EPIPE / ECONNRESET：响应已经到了，以响应为准
  req.on('error', (e) => { if (!req.res) fail(e); });
  req.end(body);
});

const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const failures = [];
const check = (name, fn) => { try { fn(); } catch (e) { failures.push(`${name}: ${e.message.split('\n')[0]}`); } };
const kind = (b) => (b === json ? '503.json' : b === unfinished ? 'unfinished.json' : b === html ? '503.html' : b === '' ? '(empty)' : JSON.stringify(b.replace(/\s+/g, ' ').slice(0, 60)));
async function unavailable(method, url, want, options, { status, retryAfter } = { status: 503, retryAfter: '15' }) {
  const r = await ask(method, url, options);
  const h = r.headers;
  console.log(`${method.padEnd(7)} ${url.padEnd(24)} ${r.status} | ${h['content-type']} | Retry-After ${h['retry-after']} | ${h['cache-control']} | ${kind(r.body)}`);
  const name = `${method} ${url}${options?.how ? ` (${options.how})` : ''}`;
  check(name, () => assert.strictEqual(r.status, status));
  check(name, () => assert.strictEqual(h['content-type'], want === html ? 'text/html' : 'application/json'));
  check(name, () => assert.strictEqual(h['retry-after'], retryAfter));
  check(name, () => assert.strictEqual(h['cache-control'], 'no-store'));
  check(name, () => assert.ok(r.body === (method === 'HEAD' ? '' : want), `body is ${kind(r.body)}`));
}

try {
  for (let i = 0; ; i++) {
    try { await ask('GET', '/live/up'); break; } catch (e) { if (child.exitCode !== null || child.signalCode !== null) throw new Error('nginx 没起来就退出了'); if (i > 50) throw e; await new Promise((ok) => setTimeout(ok, 100)); }
  }
  console.log(`${version}  ${path.relative(repo, snippet)}\n\n[1] 上游不在`);
  const form = Buffer.from('{"password":"x"}');
  for (const method of methods) {
    const options = ['POST', 'PUT', 'PATCH'].includes(method) ? { body: form } : {};
    for (const url of ['/api/auth/login', '/api/x?next=/zh']) await unavailable(method, url, json, options);
    for (const url of ['/', '/zh/account', '/x/app.js']) await unavailable(method, url, html, options);
  }
  // 大请求体没读完就回了响应，nginx 会关掉这条连接，所以不用共享的那条
  await unavailable('POST', '/api/large', json, { body: Buffer.alloc(900_000, 'a'), connection: false });

  for (const method of ['GET', 'HEAD']) for (const url of pages) await unavailable(method, url, html);
  for (const url of notPages) await unavailable('GET', url, json);

  // 限流的 503 没有打到上游，也算「没收下」
  await ask('POST', '/api/limited', { body: form });
  await unavailable('POST', '/api/limited', json, { body: form });

  console.log('\n[2] 上游已经收下请求才断开（503）或超时（504），AI 对话是 409：不带 Retry-After，而且只发给上游一次');
  const accepted = [];
  for (const method of methods) {
    const options = { connection: false, ...(['POST', 'PUT', 'PATCH'].includes(method) ? { body: form } : {}) };
    for (const [dir, want] of [['/api', unfinished], ['/page', html]]) {
      accepted.push([method, `${dir}/close`, want, options, { status: 503 }]);
      accepted.push([method, `${dir}/hang`, want, options, { status: 504 }]);
    }
  }
  for (const [urls, want] of [[pages, html], [notPages, unfinished]]) {
    for (const url of urls) {
      // 同一个地址两种都试，各算一次
      accepted.push(['GET', url, want, { how: 'close', connection: false }, { status: 503 }]);
      accepted.push(['GET', url, want, { how: 'hang', connection: false }, { status: 504 }]);
    }
  }
  // 第一个地址连不上、换到第二个才收下：$upstream_bytes_sent 是 "0, 81" 这种形式
  accepted.push(['POST', '/api/failover/close', unfinished, { body: form, connection: false }, { status: 503 }]);
  await Promise.all(accepted.map((a) => unavailable(...a)));
  for (const [method, url, , { how }] of accepted) {
    const key = `${method} ${url}${how ? ` (${how})` : ''}`;
    check(key, () => assert.strictEqual(hits[key], 1, `upstream got it ${hits[key]} times`));
  }

  // 桌面端的 AI 对话：连不上照旧 503；收下之后断开或超时是 409，不能是任何 5xx
  await unavailable('POST', `${chat}?down`, json, { body: form });
  for (const how of ['close', 'hang']) {
    const url = `${chat}?${how}`;
    await unavailable('POST', url, unfinished, { body: form, connection: false }, { status: 409 });
    check(url, () => assert.strictEqual(hits[`POST ${url}`], 1, `upstream got it ${hits[`POST ${url}`]} times`));
  }

  // 流式回答已经开始：状态码早发出去了，只能断开，不能把兜底页接在后面
  for (const url of ['/api/stream', '/page/stream', `${chat}?stream`]) {
    const r = await ask('POST', url, { body: form, connection: false });
    console.log(`POST    ${url.padEnd(24)} ${r.status} | ${JSON.stringify(r.body)} | ${r.complete ? '正常结束' : '中途断开'}`);
    check(url, () => assert.deepStrictEqual([r.status, r.body, r.complete], [200, 'data: 1\n\n', false]));
  }

  console.log('\n[3] 上游在：它自己的响应原样透传');
  const plain = ({ status, headers, body }) => {
    const { date, connection, 'keep-alive': _k, server, 'transfer-encoding': _t, 'content-length': _c, ...rest } = headers;
    return { status, headers: rest, body };
  };
  for (const status of [200, 201, 400, 401, 402, 403, 404, 405, 409, 413, 422, 429, 500, 502, 503, 504]) {
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const options = method === 'POST' ? { body: form } : {};
      const url = `/api/status/${status}`;
      const [through, direct] = [await ask(method, url, options), await ask(method, url, { ...options, to: upstreamPort })];
      check(`${method} ${url}`, () => assert.deepStrictEqual(plain(through), plain(direct), `differs from upstream, got ${through.status} ${kind(through.body)}`));
    }
  }
  // 整页打开的地址：官网在的时候同样原样透传
  for (const url of pages) {
    const r = await ask('GET', url, { how: 'up' });
    check(`${url} (up)`, () => assert.deepStrictEqual([r.status, r.headers['x-upstream'], JSON.parse(r.body).url], [200, 'yes', url]));
  }
  console.log(failures.some((f) => f.includes('/api/status/')) ? '有差异' : '16 个状态码 × 6 种方法，与直连上游相同（含上游自己的 405 与 503）');

  // 内部地址不对外
  for (const url of ['/__awd_unavailable/api/x', '/__awd_unavailable/x', '/__awd_unfinished/api/x', '/__awd_unfinished/x', `/__awd_unfinished${chat}`]) {
    for (const method of ['GET', 'POST']) {
      const inner = await ask(method, url);
      check(`${method} ${url}`, () => assert.strictEqual(inner.status, 404, `reachable from outside, got ${inner.status}`));
    }
  }
} finally {
  // 已经退出的进程不会再发 exit 事件，等它会一直挂住
  const running = child.exitCode === null && child.signalCode === null;
  const gone = running && new Promise((ok) => child.once('exit', ok));
  if (running) child.kill('SIGQUIT');
  agent.destroy();
  upstream.closeAllConnections();
  upstream.close();
  await gone;
  fs.rmSync(dir, { recursive: true });
}

if (failures.length) {
  console.error(`\n${failures.length} 处不对：\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nverify-nginx-unavailable: 全部通过');
