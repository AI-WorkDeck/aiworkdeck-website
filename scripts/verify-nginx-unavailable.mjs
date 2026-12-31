// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * deploy/nginx/unavailable.conf 的回归测试：起一个真的 nginx，看上游不在时各种方法拿到什么。
 *
 *   node scripts/verify-nginx-unavailable.mjs [片段路径]
 *   NGINX_BIN=/path/to/nginx node scripts/verify-nginx-unavailable.mjs
 *
 * 守的是：重启那几秒里 POST（登录、付款、AI 对话）也要拿到 503 + 503.json，不是 nginx 的 405 错误页；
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
const html = fs.readFileSync(path.join(repo, 'deploy/nginx/503.html'), 'utf8');

// --- 假上游：/api/status/<码> 照码回；/api/close 收下请求就断开；/api/hang 收下不回 ----------------
const hits = {};
const upstream = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    if (req.url.endsWith('/close')) return req.socket.destroy();
    if (req.url.endsWith('/hang')) return;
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
events { worker_connections 64; }
http {
  types { text/html html; application/json json; }
  default_type application/octet-stream;
  access_log off;
  client_body_temp_path body; proxy_temp_path proxy; fastcgi_temp_path f; uwsgi_temp_path u; scgi_temp_path s;
  proxy_next_upstream error timeout invalid_header http_500 http_503 http_404;
  proxy_http_version 1.1; proxy_set_header Connection ""; proxy_read_timeout 1s;
  server {
    listen 127.0.0.1:${port};
    include unavailable.conf;
    location ^~ /live/ { proxy_pass http://127.0.0.1:${upstreamPort}/; }
    location ^~ /api/status/ { proxy_pass http://127.0.0.1:${upstreamPort}; }
    location = /api/close { proxy_pass http://127.0.0.1:${upstreamPort}; }
    location = /api/hang { proxy_pass http://127.0.0.1:${upstreamPort}; }
    location ^~ /api/ { proxy_pass http://127.0.0.1:${deadPort}; proxy_request_buffering off; }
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
const ask = (method, url, { body, to = port, connection = agent } = {}) => new Promise((ok, fail) => {
  const req = http.request({ host: '127.0.0.1', port: to, path: url, method, agent: connection, headers: body ? { 'Content-Length': body.length } : {} }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
  });
  req.on('error', fail);
  req.end(body);
});

const failures = [];
const check = (name, fn) => { try { fn(); } catch (e) { failures.push(`${name}: ${e.message.split('\n')[0]}`); } };
const kind = (b) => (b === json ? '503.json' : b === html ? '503.html' : b === '' ? '(empty)' : JSON.stringify(b.replace(/\s+/g, ' ').slice(0, 60)));
async function unavailable(method, url, want, options) {
  const r = await ask(method, url, options);
  const h = r.headers;
  console.log(`${method.padEnd(7)} ${url.padEnd(24)} ${r.status} | ${h['content-type']} | Retry-After ${h['retry-after']} | ${h['cache-control']} | ${kind(r.body)}`);
  const name = `${method} ${url}`;
  check(name, () => assert.strictEqual(r.status, 503));
  check(name, () => assert.strictEqual(h['content-type'], want === json ? 'application/json' : 'text/html'));
  check(name, () => assert.strictEqual(h['retry-after'], '15'));
  check(name, () => assert.strictEqual(h['cache-control'], 'no-store'));
  check(name, () => assert.ok(r.body === (method === 'HEAD' ? '' : want), `body is ${kind(r.body)}`));
}

try {
  for (let i = 0; ; i++) {
    try { await ask('GET', '/live/up'); break; } catch (e) { if (i > 50) throw e; await new Promise((ok) => setTimeout(ok, 100)); }
  }
  console.log(`${version}  ${path.relative(repo, snippet)}\n\n[1] 上游不在`);
  const form = Buffer.from('{"password":"x"}');
  for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const options = ['POST', 'PUT', 'PATCH'].includes(method) ? { body: form } : {};
    for (const url of ['/api/auth/login', '/api/x?next=/zh']) await unavailable(method, url, json, options);
    for (const url of ['/', '/zh/account', '/x/app.js']) await unavailable(method, url, html, options);
  }
  // 大请求体没读完就回了响应，nginx 会关掉这条连接，所以不用共享的那条
  await unavailable('POST', '/api/large', json, { body: Buffer.alloc(900_000, 'a'), connection: false });

  console.log('\n[2] 上游收下请求后断开（502）或超时（504）：同一张兜底页，而且请求只发给上游一次');
  for (const url of ['/api/close', '/api/hang']) {
    await unavailable('POST', url, json, { body: form });
    check(url, () => assert.strictEqual(hits[url], 1, `upstream got it ${hits[url]} times`));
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
  console.log(failures.some((f) => f.includes('/api/status/')) ? '有差异' : '16 个状态码 × 6 种方法，与直连上游相同（含上游自己的 405 与 503）');

  // 内部地址不对外：直接访问不能拿到兜底页
  const inner = await ask('GET', '/__awd_unavailable/api/x');
  check('/__awd_unavailable/', () => assert.ok(inner.body !== json, 'reachable from outside'));
} finally {
  const gone = new Promise((ok) => child.once('exit', ok));
  child.kill('SIGQUIT');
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
