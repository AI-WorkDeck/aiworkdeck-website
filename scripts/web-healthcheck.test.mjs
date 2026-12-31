// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The health check must accept a rolled-back release as well as a new one, and still catch every file that is
// missing, has other content or comes with a wrong header. Runs the real script against a local server; a stand-in
// curl sends its HTTPS requests there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const script = path.resolve('scripts/web-healthcheck.sh'), revision = 'a'.repeat(40);
const BIG = 2 * 1024 * 1024 + 1;
const NEW = {page: 'editor/v/0123456789abcdef/', engine: 'editor/lowa/0123456789abcdef/', font: 'cjk-kai-0123456789ab.ttf'};
const OLD = {page: 'editor/', engine: 'editor/lowa/', font: 'cjk-kai.ttf'};
const filesOf = ({page, engine, font}) => ({
  'index.html': 'page', 'assets/index-1.js': 'app',
  [page + 'editor.html']: 'editor', [page + 'office_thread.js']: 'worker', [page + 'zeta.js']: 'zeta', [page + 'UPSTREAM.md']: 'source',
  [engine + 'soffice.js']: 'engine js', [engine + 'soffice.wasm']: Buffer.alloc(BIG, 1), [engine + 'soffice.data']: 'data', [engine + 'soffice.data.js.metadata']: '{}',
  ['editor/' + font]: 'font', ['editor/compressed/' + font]: 'packed font', 'editor/.encodings.json': '{}',
});
const typeOf = name => name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.js') ? 'application/javascript; charset=UTF-8' : name.endsWith('.html') ? 'text/html; charset=utf-8' : name.endsWith('.ttf') ? 'font/ttf' : 'application/octet-stream';
const manifestOf = files => ({revision, files: Object.fromEntries(Object.entries(files).map(([name, content]) => [name, {bytes: Buffer.byteLength(content), sha256: createHash('sha256').update(content).digest('hex')}]))});

/** `change(name, answer)` may alter one answer {status, headers, body}. */
async function check(host, layout, {change = () => {}, manifest = manifestOf(filesOf(layout)), args} = {}) {
  const files = filesOf(layout), dir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-healthcheck-')), requested = {};
  const server = http.createServer((request, response) => {
    const name = request.url.replace(/^\/web\/?/, '');
    requested[name] = request.method;
    const isolation = {'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin'};
    if (request.headers.host !== host || request.headers.cookie !== 'awd_site=intl') return response.writeHead(400).end();
    if (name === '') return response.writeHead(200, isolation).end('<html></html>');
    if (name === 'release-manifest.json') return response.writeHead(200).end(JSON.stringify(manifest));
    if (files[name] === undefined || name.includes('/.')) return response.writeHead(404).end();
    const packed = /soffice\.(?:wasm|data)$|^editor\/compressed\//.test(name);
    const answer = {status: 200, body: Buffer.from(files[name]), headers: {...isolation, 'content-type': typeOf(name), ...(packed ? {'content-encoding': 'br'} : {})}};
    change(name, answer);
    response.writeHead(answer.status, {...answer.headers, 'content-length': answer.body.length}).end(request.method === 'HEAD' ? undefined : answer.body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await fs.writeFile(path.join(dir, 'curl'), `#!/usr/bin/env bash
args=()
while (($#)); do
  case "$1" in
    --resolve) shift ;;
    https://*) rest="\${1#https://}"; args+=(-H "Host: \${rest%%/*}" "${origin}/\${rest#*/}") ;;
    *) args+=("$1") ;;
  esac
  shift
done
PATH="\${PATH#*:}" exec curl "\${args[@]}"
`, {mode: 0o755});
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  try {
    const child = args ? spawn(process.execPath, [path.resolve('scripts/web-check-files.mjs'), origin, host, path.join(dir, 'manifest.json'), ...args])
      : spawn('bash', [script, host, '127.0.0.1', revision], {env: {...process.env, PATH: dir + ':' + process.env.PATH, WEB_CHECK_ORIGIN: origin}});
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    return {status: await new Promise(resolve => child.on('close', resolve)), output, requested};
  } finally { server.close(); await fs.rm(dir, {recursive: true, force: true}); }
}
const fails = (result, message, what) => { assert.notEqual(result.status, 0, what); assert.match(result.output, message, what); };
const host = 'www.workdeck.ai';

for (const site of ['www.aiworkdeck.com', host]) for (const [what, layout] of [['a new release', NEW], ['an older release after a rollback', OLD]]) {
  test(`${site}: ${what} passes, every editor file asked for at its own address`, async () => {
    const {status, output, requested} = await check(site, layout);
    assert.equal(status, 0, output);
    for (const name of Object.keys(filesOf(layout)).filter(name => /^(?:assets|editor)\//.test(name) && !name.includes('/.'))) assert.equal(requested[name], name.endsWith('.wasm') ? 'HEAD' : 'GET', name);
  });
}
test('another release than the expected one fails', async () => {
  fails(await check(host, NEW, {manifest: {...manifestOf(filesOf(NEW)), revision: 'b'.repeat(40)}}), /Wrong Web release served/);
});

const WATCHED = ({page, engine, font}) => [engine + 'soffice.js', engine + 'soffice.wasm', engine + 'soffice.data', engine + 'soffice.data.js.metadata', page + 'office_thread.js', page + 'editor.html', 'editor/compressed/' + font];
for (const [what, layout] of [['new', NEW], ['old', OLD]]) for (const name of WATCHED(layout)) {
  const only = edit => ({change: (asked, answer) => { if (asked === name) edit(answer); }});
  test(`${what} layout, ${name}: missing, other content and wrong headers fail`, async () => {
    fails(await check(host, layout, only(answer => { answer.status = 404; })), /status 404/, 'missing');
    fails(await check(host, layout, only(answer => { answer.body = answer.body.subarray(1); })), /not the one of this release/, 'other length');
    fails(await check(host, layout, {...only(answer => { answer.body[0] ^= 1; }), args: ['--full']}), /not the one of this release/, 'other bytes, same length');
    fails(await check(host, layout, only(({headers}) => { if (headers['content-encoding']) delete headers['content-encoding']; else headers['content-encoding'] = 'br'; })), /Content-Encoding is/, 'encoding');
    fails(await check(host, layout, only(({headers}) => { delete headers['cross-origin-embedder-policy']; })), /isolation headers/, 'isolation');
    if (!name.endsWith('.metadata')) fails(await check(host, layout, only(({headers}) => { headers['content-type'] = 'text/plain'; })), /wrong Content-Type/, 'type');
    const manifest = manifestOf(filesOf(layout)); delete manifest.files[name];
    fails(await check(host, layout, {manifest}), /lists no file for/, 'not in the manifest');
  });
}
