// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real HTTP/2 (TLS) sequential-queue test (dev-board#2999 / PR #371 round 3):
// Serves all 5 CDN boot files strictly SEQUENTIALLY over a single real HTTP/2
// connection capped at 200 KB/s total (no fault injected):
//   - Stream 1 (soffice.wasm) streams at 200 KB/s while Streams 2..5 wait in queue
//     (testing BOTH queued-for-body after headers AND queued-for-headers).
//   - After 60 s of 200 KB/s pacing (well past the 8 s aggregate idle/connect limit
//     and 30 s aggregate throughput window), releases the rate cap while keeping strict
//     sequential delivery so the browser finishes booting, edits, saves, and exports DOCX.
//   - Asserts: real HTTP/2 (`h2`), ZERO fallback to origin (`editorIframeLoads === 1`),
//     ZERO aborted CDN streams, ZERO origin engine/font requests, and valid DOCX export.
//
// Requires `npm --prefix web-workbench run build` first.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import http2 from 'node:http2';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import { createPreviewServer } from '../scripts/preview.mjs';

const wbRoot = fileURLToPath(new URL('../', import.meta.url));
const repoRoot = path.resolve(wbRoot, '..');
const publicWeb = path.resolve(repoRoot, 'public/web');
const bundle = JSON.parse(await fs.readFile(path.join(publicWeb, 'asset-bundle.json'), 'utf8'));
const outDir = path.resolve(
  process.env.CDN_H2_TEST_OUTPUT || '/Volumes/AgentScratch/Builds/web-speed-cache-20261229/cdn-h2-sequential',
);
await fs.mkdir(outDir, { recursive: true });

const CHROME_CANDIDATES = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);

let chromePath = '';
for (const c of CHROME_CANDIDATES) {
  try { await fs.access(c); chromePath = c; break; } catch { /* try next */ }
}
assert.ok(chromePath, 'No Chromium/Chrome executable found');

const PACED_KBPS = Number(process.env.CDN_H2_KBPS || 200);
const PACED_SECONDS = Number(process.env.CDN_H2_PACED_SECONDS || 60);

// Generate an ephemeral self-signed TLS certificate for localhost HTTP/2.
const certDir = await fs.mkdtemp(path.join(outDir, 'tls-'));
const keyPath = path.join(certDir, 'key.pem');
const certPath = path.join(certDir, 'cert.pem');
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
  '-keyout', keyPath, '-out', certPath,
  '-days', '1', '-subj', '/CN=localhost',
  '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
], { stdio: 'ignore' });
const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);

const MIME = {
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.js': 'text/javascript; charset=utf-8',
  '.metadata': 'application/json',
  '.ttc': 'font/otf',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
};

function webShellCsp(cdnOrigin) {
  return `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: ${cdnOrigin}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

function webEditorCsp(cdnOrigin) {
  return `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' ${cdnOrigin}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: ${cdnOrigin}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

let originUrl = '';
let cdnOrigin = '';
const t0 = Date.now();
const elapsed = () => +((Date.now() - t0) / 1000).toFixed(2);
const result = {
  pacedKBps: PACED_KBPS,
  pacedSeconds: PACED_SECONDS,
  setId: bundle.setId,
  cdnStreams: [],
  originBigRequests: [],
  editorIframeLoads: 0,
  abortedCdnStreams: 0,
  protocols: [],
  passed: false,
};

// Strict sequential queue: prioritize soffice.wasm first so the remaining 4 files
// genuinely wait in queue while soffice.wasm streams at 200 KB/s.
// Stream 2 (soffice.data) receives headers early and waits for body; Streams 3..5
// wait for headers until their turn — exercising BOTH body-idle and header-wait queues!
const queue = [];
let pumping = false;
let paceStartedAt = 0;

function writeHeadersFor(job) {
  if (job.headersSent || job.res.destroyed || job.res.writableEnded) return;
  job.headersSent = true;
  job.rec.headersAt = elapsed();
  job.res.writeHead(200, job.headers);
}

function enqueueJob(job) {
  // Place soffice.wasm at front if queue hasn't started pumping yet so the 45 MB
  // file holds the pipe first (matching Chrome HTTP/2 priority tree behavior).
  if (!pumping && job.name === 'soffice.wasm') {
    queue.unshift(job);
  } else {
    queue.push(job);
  }
  // Send headers immediately ONLY for soffice.wasm (active) and soffice.data
  // (queued for body); keep headers queued for cjk.ttc/soffice.js/metadata until their turn!
  if (job.name === 'soffice.wasm' || job.name === 'soffice.data') {
    writeHeadersFor(job);
  }
  setTimeout(pumpQueue, 100);
}

function pumpQueue() {
  if (pumping || !queue.length) return;
  const job = queue[0];
  if (job.res.destroyed || job.res.writableEnded) {
    queue.shift();
    setImmediate(pumpQueue);
    return;
  }
  pumping = true;
  if (!paceStartedAt) paceStartedAt = Date.now();
  writeHeadersFor(job);
  const chunk = job.body.subarray(job.offset, job.offset + 16384);
  job.offset += chunk.length;
  const isLast = job.offset >= job.body.length;
  if (isLast) queue.shift();

  let settled = false;
  const advance = () => {
    if (settled) return;
    settled = true;
    pumping = false;
    setImmediate(pumpQueue);
  };
  job.res.stream.once('close', advance);
  if (isLast) {
    job.res.end(chunk, () => {
      job.rec.endAt = elapsed();
      job.res.stream.off('close', advance);
      advance();
    });
  } else {
    job.res.write(chunk, () => {
      job.res.stream.off('close', advance);
      advance();
    });
  }
}

const h2Server = http2.createSecureServer({ key, cert }, async (req, res) => {
  const pathname = new URL(req.url, 'https://localhost').pathname;
  const name = path.basename(pathname);
  const rec = { path: pathname, name, startAt: elapsed(), headersAt: null, endAt: null, aborted: false };
  result.cdnStreams.push(rec);
  res.stream.on('error', () => {});
  res.stream.on('close', () => {
    if (!res.writableEnded) {
      rec.aborted = true;
      result.abortedCdnStreams += 1;
    }
    const idx = queue.findIndex(j => j.res === res);
    if (idx >= 0) queue.splice(idx, 1);
  });

  const cors = {
    'Access-Control-Allow-Origin': originUrl,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Encoding, Content-Length, Content-Type',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': 'no-cache',
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  try {
    const filePath = path.resolve(publicWeb, pathname.slice('/web/'.length));
    if (!filePath.startsWith(publicWeb + path.sep)) throw Error('invalid');
    const body = await fs.readFile(filePath);
    const ext = path.extname(filePath);
    const br = pathname.startsWith(bundle.compressedDir)
      || pathname.endsWith('/soffice.wasm')
      || pathname.endsWith('/soffice.data');
    const headers = {
      ...cors,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': String(body.length),
      ...(br ? { 'Content-Encoding': 'br' } : {}),
    };
    enqueueJob({ name, res, body, offset: 0, headers, headersSent: false, rec });
  } catch {
    res.writeHead(404, cors);
    res.end('Not found');
  }
});
h2Server.on('sessionError', () => {});
await new Promise(r => h2Server.listen(0, '127.0.0.1', r));

// Single rate-limited TCP pipe in front of h2Server: 200 KB/s total for PACED_SECONDS,
// then uncapped (while h2Server continues strict sequential stream delivery).
const conns = new Set();
let lastTick = Date.now();
const tcpProxy = net.createServer((client) => {
  const upstream = net.connect(h2Server.address().port, '127.0.0.1');
  const conn = { q: [], buffered: 0, client, upstream };
  conns.add(conn);
  client.pipe(upstream);
  upstream.on('data', (chunk) => {
    conn.q.push(chunk);
    conn.buffered += chunk.length;
    if (conn.buffered > 65536) upstream.pause();
  });
  const teardown = () => {
    conns.delete(conn);
    client.destroy();
    upstream.destroy();
  };
  client.on('close', teardown);
  upstream.on('close', teardown);
  client.on('error', teardown);
  upstream.on('error', teardown);
});
const paceTimer = setInterval(() => {
  const now = Date.now();
  const dt = Math.max(0.001, (now - lastTick) / 1000);
  lastTick = now;
  const active = [...conns].filter(c => c.buffered > 0);
  if (!active.length) return;
  const uncapped = paceStartedAt > 0 && now - paceStartedAt >= PACED_SECONDS * 1000;
  const budgetPerConn = uncapped ? 64 * 1024 * 1024 : Math.max(1, Math.floor((PACED_KBPS * 1024 * dt) / active.length));
  for (const conn of active) {
    let budget = budgetPerConn;
    while (budget > 0 && conn.q.length) {
      const head = conn.q[0];
      const take = Math.min(budget, head.length);
      conn.client.write(head.subarray(0, take));
      conn.buffered -= take;
      budget -= take;
      if (take === head.length) conn.q.shift();
      else conn.q[0] = head.subarray(take);
    }
    if (conn.buffered < 65536) conn.upstream.resume();
  }
}, 25);
await new Promise(r => tcpProxy.listen(0, '127.0.0.1', r));
cdnOrigin = `https://localhost:${tcpProxy.address().port}`;

// Origin HTTP server
const originBackend = createPreviewServer({ testSupport: true });
const originServer = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (pathname === '/web/editor/editor.html') result.editorIframeLoads += 1;
  if (pathname.startsWith(bundle.lowaDir) || pathname.startsWith(bundle.compressedDir)) {
    result.originBigRequests.push({ path: pathname, at: elapsed() });
  }
  if (pathname === '/api/web/capabilities') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ authenticated: false, aiEnabled: false }));
    return;
  }
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = (status, hdrs = {}) => {
    const next = { ...hdrs };
    if (pathname === '/web' || pathname === '/web/' || pathname === '/web/index.html') {
      next['Content-Security-Policy'] = webShellCsp(cdnOrigin);
      next['Server-Timing'] = `awd-asset-origin;desc="${cdnOrigin}"`;
      next['Set-Cookie'] = `awd_web_asset_origin=${encodeURIComponent(cdnOrigin)}; Path=/web; SameSite=Lax`;
    } else if (pathname.startsWith('/web/editor/')) {
      next['Content-Security-Policy'] = webEditorCsp(cdnOrigin);
    }
    return origWriteHead(status, next);
  };
  originBackend.emit('request', req, res);
});
await new Promise(r => originServer.listen(0, '127.0.0.1', r));
originUrl = `http://127.0.0.1:${originServer.address().port}`;

const profileDir = await fs.mkdtemp(path.join(outDir, 'profile-h2-'));
let browser = null;
let browserPid = null;
try {
  browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    userDataDir: profileDir,
    protocolTimeout: 180000,
    args: [
      '--use-mock-keychain',
      '--password-store=basic',
      '--no-first-run',
      '--disable-dev-shm-usage',
      '--ignore-certificate-errors',
    ],
  });
  browserPid = browser.process()?.pid ?? null;

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960 });
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  cdp.on('Network.responseReceived', (ev) => {
    if (ev.response.url.startsWith(cdnOrigin)) {
      result.protocols.push({ name: path.basename(new URL(ev.response.url).pathname), protocol: ev.response.protocol });
    }
  });

  const startMs = Date.now();
  await page.goto(`${originUrl}/web/?lang=zh`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelector('#save-button')?.dataset.status === 'saved'
      && document.querySelector('#doc-preview')?.hidden === true
      && document.querySelector('#editor-cover')?.hidden === true,
    { timeout: (PACED_SECONDS + 90) * 1000, polling: 200 },
  );
  result.readyMs = Date.now() - startMs;

  // Verify real HTTP/2 protocol, ZERO fallback, ZERO aborted CDN streams, ZERO origin big requests
  assert.ok(result.protocols.length >= 5, `expected >=5 CDN HTTP/2 responses (got ${result.protocols.length})`);
  assert.ok(result.protocols.every(p => p.protocol === 'h2'), `all CDN responses must use HTTP/2 (got ${JSON.stringify(result.protocols)})`);
  assert.equal(result.editorIframeLoads, 1, `HTTP/2 sequential ${PACED_KBPS} KB/s MUST NOT fall back to origin (iframes=${result.editorIframeLoads})`);
  assert.equal(result.abortedCdnStreams, 0, `HTTP/2 sequential ${PACED_KBPS} KB/s MUST NOT abort any CDN stream (aborted=${result.abortedCdnStreams})`);
  assert.equal(result.originBigRequests.length, 0, `origin must receive ZERO engine/font requests (got ${JSON.stringify(result.originBigRequests)})`);
  assert.ok(result.readyMs >= (PACED_SECONDS - 2) * 1000, `expected >=${PACED_SECONDS - 2}s paced period (got ${result.readyMs}ms)`);

  // Verify editing, saving, and exported DOCX bytes
  const execCmd = (action, params = {}) => page.evaluate(async (a, p) => {
    const { createIframeEditorExecutor } = await import('/test-support/useZetaOfficeWebview.js');
    const ex = createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
    const r = await ex.executeCommand(a, p);
    ex.dispose();
    if (r?.bytes) r.bytes = Array.from(new Uint8Array(r.bytes));
    return r;
  }, action, params);

  const marker = 'H2_SEQUENTIAL_200KBPS_OK';
  assert.equal((await execCmd('insert_at_cursor', { text: marker })).success, true);
  await page.click('#save-button');
  await page.waitForFunction(() => document.querySelector('#save-button')?.dataset.status === 'saved', { timeout: 20000 });
  const exported = await execCmd('export_document', { name: 'h2-seq.docx' });
  const docXml = await (await JSZip.loadAsync(Uint8Array.from(exported.bytes))).file('word/document.xml').async('string');
  assert.ok(docXml.includes(marker), 'exported DOCX must contain typed marker');

  result.passed = true;
  console.log(
    `PASS cdn-h2-sequential-200kbps readyMs=${result.readyMs} iframes=${result.editorIframeLoads} `
    + `aborted=${result.abortedCdnStreams} originBig=${result.originBigRequests.length} h2Responses=${result.protocols.length}`,
  );
} catch (err) {
  result.error = String(err?.stack || err);
  throw err;
} finally {
  clearInterval(paceTimer);
  for (const conn of conns) { try { conn.client.destroy(); conn.upstream.destroy(); } catch { /* ignore */ } }
  if (browser) {
    await Promise.race([browser.close(), new Promise(r => setTimeout(r, 5000))]);
    if (browserPid) { try { process.kill(browserPid, 'SIGKILL'); } catch { /* already exited */ } }
  }
  originServer.closeAllConnections();
  await new Promise(r => originServer.close(r));
  await new Promise(r => tcpProxy.close(r));
  await new Promise(r => h2Server.close(r));
  await fs.rm(profileDir, { recursive: true, force: true, maxRetries: 3 });
  await fs.rm(certDir, { recursive: true, force: true, maxRetries: 3 });
  await fs.writeFile(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
}
