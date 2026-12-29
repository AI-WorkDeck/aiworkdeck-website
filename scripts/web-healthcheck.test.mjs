// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The health check must accept a rolled-back release as well as a new one, and still catch a broken one.
// Runs the real script; a stand-in curl sends its HTTPS requests to a local server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';

const script = path.resolve('scripts/web-healthcheck.sh'), revision = 'a'.repeat(40);
const NEW = {engineVersion: 'zh-r16', base: 'editor/lowa/zh-r16/'}, OLD = {engineVersion: 'zhcn-r5', base: 'editor/lowa/'};
const release = ({engineVersion, base}, names = ['soffice.js', 'soffice.wasm', 'soffice.data']) => ({revision, engineVersion, files: Object.fromEntries(names.map(name => [base + name, {bytes: 1}]))});

async function check(host, manifest, {missing} = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-healthcheck-')), requested = [];
  const server = http.createServer((request, response) => {
    const name = request.url.replace(/^\/web\/?/, '');
    requested.push(name);
    const isolation = {'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp'};
    if (request.headers.host !== host || request.headers.cookie !== 'awd_site=intl') return response.writeHead(400).end();
    if (name === '' || name === 'editor/editor.html') return response.writeHead(200, isolation).end('<html></html>');
    if (name === 'release-manifest.json') return response.writeHead(200).end(JSON.stringify(manifest));
    if (!manifest.files[name] || name === missing) return response.writeHead(404).end();
    response.writeHead(200, {'content-encoding': 'br', 'content-type': name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'}).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await fs.writeFile(path.join(dir, 'curl'), `#!/usr/bin/env bash
args=()
while (($#)); do
  case "$1" in
    --resolve) shift ;;
    https://*) rest="\${1#https://}"; args+=(-H "Host: \${rest%%/*}" "http://127.0.0.1:${server.address().port}/\${rest#*/}") ;;
    *) args+=("$1") ;;
  esac
  shift
done
PATH="\${PATH#*:}" exec curl "\${args[@]}"
`, {mode: 0o755});
  try {
    const child = spawn('bash', [script, host, '127.0.0.1', revision], {env: {...process.env, PATH: dir + ':' + process.env.PATH}});
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    return {status: await new Promise(resolve => child.on('close', resolve)), output, requested};
  } finally { server.close(); await fs.rm(dir, {recursive: true, force: true}); }
}

for (const host of ['www.aiworkdeck.com', 'www.workdeck.ai']) {
  test(`${host}: a new release passes, checked at its versioned engine address`, async () => {
    const result = await check(host, release(NEW));
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.requested.slice(-2), ['editor/lowa/zh-r16/soffice.wasm', 'editor/lowa/zh-r16/soffice.data']);
  });
  test(`${host}: an older release passes after a rollback, checked at its unversioned address`, async () => {
    const result = await check(host, release(OLD));
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.requested.slice(-2), ['editor/lowa/soffice.wasm', 'editor/lowa/soffice.data']);
  });
  test(`${host}: a wrong version fails`, async () => {
    const revisionResult = await check(host, {...release(NEW), revision: 'b'.repeat(40)});
    assert.notEqual(revisionResult.status, 0);
    assert.match(revisionResult.output, /Wrong Web release served/);
    const engineResult = await check(host, {...release(NEW), engineVersion: 'zh-r17'});
    assert.notEqual(engineResult.status, 0);
    assert.match(engineResult.output, /Engine zh-r17 is listed under/);
  });
  test(`${host}: a missing engine file fails, listed or not, new or old`, async () => {
    for (const kind of [NEW, OLD]) for (const asset of ['soffice.wasm', 'soffice.data']) {
      const served = await check(host, release(kind), {missing: kind.base + asset});
      assert.notEqual(served.status, 0);
      assert.match(served.output, /404/);
      const listed = await check(host, release(kind, ['soffice.wasm', 'soffice.data'].filter(name => name !== asset)));
      assert.notEqual(listed.status, 0);
      assert.match(listed.output, new RegExp(`must list ${asset} once, found 0`));
    }
  });
}
