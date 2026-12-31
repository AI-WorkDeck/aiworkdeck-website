// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real headless Chromium browser tests for CDN timeout/stall fallback and
// same-origin asset-set integrity enforcement (dev-board#2999 / PR #371):
//   0. empty-switch: WEB_ASSET_ORIGIN="" -> 0 requests to /api/web/asset-config, same-origin versioned boot
//   1. cdn-happy: versioned setId loads via CDN + SHA-256 verified + edit/save/export DOCX
//   2. cdn-http-614: CDN returns Aliyun usage-cap HTTP 614 -> auto-falls back to same-origin; subsequent late fonts stay same-origin (0 new CDN calls)
//   3. cdn-connection-refused: CDN port unreachable (simulates DNS/connect failure) -> auto-falls back immediately; subsequent late fonts stay same-origin
//   4. cdn-mid-disconnect: CDN sends headers + 16 KB then resets TCP socket -> auto-falls back to same-origin
//   5. cdn-slow-trickle: CDN trickles soffice.wasm at ~10 KB/s wire (cold-L2 slow-to-a-crawl) -> aborts at ~31s CDN_SLOW_TIMEOUT, falls back to same-origin; subsequent late fonts stay same-origin
//   6. cdn-shared-slow-no-fallback: 5 concurrent boot files share 200 KB/s total CDN link for 40s (no fault, covers full 30s window & soffice.data 1.08x prefix) -> MUST NOT fall back to origin!
//   7. cdn-stall-no-headers: CDN accepts socket and never sends headers -> aborts, destroys iframe, retries same-origin
//   8. cdn-stall-mid-body: CDN sends headers + partial body then stalls -> aborts, destroys iframe, retries same-origin
//   9. cdn-late-font-stall: after CDN boot, CDN stalls on late kai/fangsong font -> falls back to same-origin & opens doc
//  10. cdn-late-font-614-sticky: after CDN boot, kai returns HTTP 614 while fangsong hangs on CDN -> fangsong aborts immediately (< 4s) and switches to same-origin
//  11. cdn-stale-font-integrity: CDN serves wrong valid font at cjk.ttc -> rejects & falls back ENTIRE set to same-origin
//
// Requires `npm --prefix web-workbench run build` first.
// Output defaults to /Volumes/AgentScratch/Builds/web-speed-cache-20261229/cdn-fallback-browser
// or CDN_TEST_OUTPUT env var.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';
import { createPreviewServer } from '../scripts/preview.mjs';
import { createDocument } from '../src/docx.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicWeb = path.resolve(root, '../public/web');
const bundle = JSON.parse(await fs.readFile(path.join(publicWeb, 'asset-bundle.json'), 'utf8'));
const outDir = path.resolve(
  process.env.CDN_TEST_OUTPUT || '/Volumes/AgentScratch/Builds/web-speed-cache-20261229/cdn-fallback-browser',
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

// Build a synthetic DOCX requiring 楷体 (kai) + 仿宋 (fangsong) for late-font stall test.
const LATE_LINES = [
  '技术服务合同（延迟字体测试）',
  '第一条 乙方按本合同约定提供技术服务。',
  '第二条 甲方应在验收后十五日内支付服务费用。',
];
const lateZip = await JSZip.loadAsync(await createDocument(LATE_LINES, { title: true }));
const LATE_FONTS = ['仿宋', '楷体', '仿宋_GB2312'];
let fontIdx = 0;
lateZip.file(
  'word/document.xml',
  (await lateZip.file('word/document.xml').async('string')).replace(
    /w:eastAsia="[^"]*"/g,
    () => `w:eastAsia="${LATE_FONTS[fontIdx++]}"`,
  ),
);
const lateDocxBytes = await lateZip.generateAsync({ type: 'nodebuffer' });
const lateDocxPath = path.join(outDir, 'late-font-stall-fixture.docx');
await fs.writeFile(lateDocxPath, lateDocxBytes);

const onlyCase = process.argv[2] || '';
const allCases = [
  'empty-switch',
  'cdn-happy',
  'cdn-http-614',
  'cdn-connection-refused',
  'cdn-mid-disconnect',
  'cdn-slow-trickle',
  'cdn-shared-slow-no-fallback',
  'cdn-stall-no-headers',
  'cdn-stall-mid-body',
  'cdn-late-font-stall',
  'cdn-late-font-614-sticky',
  'cdn-stale-font-integrity',
];
const selected = onlyCase ? allCases.filter(c => c === onlyCase) : allCases;
assert.ok(selected.length > 0, `Unknown test case: ${onlyCase}`);

function webShellCsp(cdnOrigin) {
  const connect = cdnOrigin ? `'self' blob: ${cdnOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connect}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

function webEditorCsp(cdnOrigin) {
  const script = cdnOrigin ? `'self' 'unsafe-inline' 'unsafe-eval' ${cdnOrigin}` : `'self' 'unsafe-inline' 'unsafe-eval'`;
  const connect = cdnOrigin ? `'self' blob: ${cdnOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src ${script}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connect}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

async function runCase(mode) {
  const result = {
    mode,
    setId: bundle.setId,
    cdnRequests: [],
    originRequests: [],
    cdnAbortedSockets: 0,
    editorIframeLoads: 0,
    consoleErrors: [],
    passed: false,
  };

  let stallLateFontsNow = false;
  const heldResponses = new Set();
  const trickleTimers = new Set();

  // Shared total-bandwidth pacer for cdn-shared-slow-no-fallback (200 KB/s shared across all
  // concurrent boot files for 40 s — past the full 30 s aggregate window — then uncapped).
  const sharedPaceActive = new Set();
  let sharedPaceStart = 0;
  let sharedPaceLast = Date.now();
  const sharedPaceTimer = mode === 'cdn-shared-slow-no-fallback'
    ? setInterval(() => {
        const now = Date.now();
        const dt = Math.max(0.001, (now - sharedPaceLast) / 1000);
        sharedPaceLast = now;
        const list = [...sharedPaceActive];
        if (!list.length) return;
        const uncapped = sharedPaceStart > 0 && now - sharedPaceStart >= 40000;
        const perStream = uncapped ? 64 * 1024 * 1024 : Math.max(1, Math.floor((200 * 1024 * dt) / list.length));
        for (const item of list) {
          let budget = perStream;
          while (budget > 0 && item.q.length) {
            const head = item.q[0];
            const take = Math.min(budget, head.length);
            item.write(head.subarray(0, take));
            budget -= take;
            if (take === head.length) item.q.shift();
            else item.q[0] = head.subarray(take);
          }
          if (!item.q.length && item.ended) {
            sharedPaceActive.delete(item);
            item.end();
          }
        }
      }, 50)
    : null;
  if (sharedPaceTimer) trickleTimers.add(sharedPaceTimer);

  // 1. Cross-origin CDN server (bound to localhost so origin != 127.0.0.1)
  const cdnBackend = createPreviewServer({ testSupport: false });
  const cdnServer = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const rec = { path: pathname, start: Date.now(), aborted: false };
    result.cdnRequests.push(rec);
    req.on('close', () => {
      if (!res.writableEnded) {
        rec.aborted = true;
        result.cdnAbortedSockets += 1;
      }
    });

    const corsHeaders = {
      'Access-Control-Allow-Origin': originUrl,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Expose-Headers': 'Content-Encoding, Content-Length, Content-Type',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'no-cache',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    // Inject scenario-specific CDN faults
    if (mode === 'cdn-http-614' && pathname.startsWith('/web/editor/')) {
      res.writeHead(614, { ...corsHeaders, 'Content-Type': 'text/plain' });
      res.end('Aliyun CDN domain offline (usage cap)');
      return;
    }

    if (mode === 'cdn-mid-disconnect' && pathname === `${bundle.lowaDir}soffice.data`) {
      const diskBytes = await fs.readFile(path.join(publicWeb, bundle.lowaDir.slice('/web/'.length), 'soffice.data'));
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'br',
        'Content-Length': String(diskBytes.length),
      });
      res.write(diskBytes.subarray(0, 16384), () => {
        setTimeout(() => { try { res.socket?.destroy(); } catch { /* ignore */ } }, 50);
      });
      return;
    }

    if (mode === 'cdn-slow-trickle' && pathname === `${bundle.lowaDir}soffice.wasm`) {
      // Simulate cold-L2 ~10 KB/s wire trickle (1 KB every 100 ms): headers arrive immediately
      // and chunks arrive constantly so the 8 s idle timer NEVER fires; the 10 s / 20 KB/s
      // slow-throughput monitor MUST abort this stream and fall back to same-origin.
      const diskBytes = await fs.readFile(path.join(publicWeb, bundle.lowaDir.slice('/web/'.length), 'soffice.wasm'));
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'application/wasm',
        'Content-Encoding': 'br',
        'Content-Length': String(diskBytes.length),
      });
      let offset = 0;
      const chunkSize = 1024;
      const timer = setInterval(() => {
        if (res.writableEnded || res.destroyed || offset >= diskBytes.length) {
          clearInterval(timer);
          trickleTimers.delete(timer);
          if (!res.writableEnded && !res.destroyed) res.end();
          return;
        }
        res.write(diskBytes.subarray(offset, offset + chunkSize));
        offset += chunkSize;
      }, 100);
      trickleTimers.add(timer);
      res.on('close', () => { clearInterval(timer); trickleTimers.delete(timer); });
      heldResponses.add(res);
      res.on('close', () => heldResponses.delete(res));
      return;
    }

    if (mode === 'cdn-stall-no-headers' && pathname.startsWith(bundle.lowaDir)) {
      heldResponses.add(res);
      res.on('close', () => heldResponses.delete(res));
      return; // Never write headers
    }

    if (mode === 'cdn-stall-mid-body' && pathname === `${bundle.lowaDir}soffice.data`) {
      const diskBytes = await fs.readFile(path.join(publicWeb, bundle.lowaDir.slice('/web/'.length), 'soffice.data'));
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'br',
        'Content-Length': String(diskBytes.length),
      });
      res.write(diskBytes.subarray(0, 16384));
      heldResponses.add(res);
      res.on('close', () => heldResponses.delete(res));
      return; // Stop sending body bytes mid-stream
    }

    if ((mode === 'cdn-late-font-stall' || mode === 'cdn-late-font-614-sticky') && stallLateFontsNow && pathname.startsWith(bundle.compressedDir)) {
      const fontName = path.basename(pathname);
      if (fontName === 'cjk-kai.ttf') {
        if (mode === 'cdn-late-font-614-sticky') {
          res.writeHead(614, { ...corsHeaders, 'Content-Type': 'text/plain' });
          res.end('Aliyun CDN domain offline');
          return;
        }
        // Stall with headers sent + partial chunk
        const diskBytes = await fs.readFile(path.join(publicWeb, bundle.compressedDir.slice('/web/'.length), fontName));
        res.writeHead(200, {
          ...corsHeaders,
          'Content-Type': 'font/ttf',
          'Content-Encoding': 'br',
          'Content-Length': String(diskBytes.length),
        });
        res.write(diskBytes.subarray(0, 8192));
        heldResponses.add(res);
        res.on('close', () => heldResponses.delete(res));
        return;
      }
      if (fontName === 'cjk-fangsong.ttf') {
        // Stall with no headers at all
        heldResponses.add(res);
        res.on('close', () => heldResponses.delete(res));
        return;
      }
    }

    if (mode === 'cdn-stale-font-integrity' && pathname === `${bundle.compressedDir}cjk.ttc`) {
      // Substitute another valid Brotli font (cjk-serif.otf) to simulate a stale/mismatched CDN file
      const wrongFont = await fs.readFile(path.join(publicWeb, bundle.compressedDir.slice('/web/'.length), 'cjk-serif.otf'));
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'font/otf',
        'Content-Encoding': 'br',
        'Content-Length': String(wrongFont.length),
      });
      res.end(wrongFont);
      return;
    }

    // Normal CDN serving: wrap writeHead to attach CORS/CORP/no-cache headers
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (status, hdrs = {}) => origWriteHead(status, { ...hdrs, ...corsHeaders });
    if (mode === 'cdn-shared-slow-no-fallback' && (pathname.startsWith(bundle.lowaDir) || pathname.startsWith(bundle.compressedDir))) {
      if (!sharedPaceStart) sharedPaceStart = Date.now();
      const item = { q: [], ended: false, write: res.write.bind(res), end: res.end.bind(res) };
      res.write = (chunk) => { item.q.push(Buffer.from(chunk)); return true; };
      res.end = (chunk) => { if (chunk) item.q.push(Buffer.from(chunk)); item.ended = true; sharedPaceActive.add(item); return res; };
      res.on('close', () => sharedPaceActive.delete(item));
    }
    cdnBackend.emit('request', req, res);
  });

  // 2. Origin server (127.0.0.1) serving /web with Server-Timing/cookie switch + strict CSP
  const originBackend = createPreviewServer({ testSupport: true });
  let cdnOrigin = '';
  let originUrl = '';
  const activeCdnOrigin = () => (mode === 'empty-switch' ? '' : cdnOrigin);

  const originServer = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    result.originRequests.push({ path: pathname, start: Date.now() });
    if (pathname === '/web/editor/editor.html') {
      result.editorIframeLoads += 1;
    }
    if (pathname === '/api/web/asset-config') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ assetOrigin: activeCdnOrigin() }));
      return;
    }
    if (pathname === '/api/web/capabilities') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ authenticated: false, aiEnabled: false }));
      return;
    }
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (status, hdrs = {}) => {
      const next = { ...hdrs };
      const configured = activeCdnOrigin();
      if (pathname === '/web' || pathname === '/web/' || pathname === '/web/index.html') {
        next['Content-Security-Policy'] = webShellCsp(configured);
        if (configured) {
          next['Server-Timing'] = `awd-asset-origin;desc="${configured}"`;
          next['Set-Cookie'] = `awd_web_asset_origin=${encodeURIComponent(configured)}; Path=/web; SameSite=Lax`;
        }
      } else if (pathname.startsWith('/web/editor/')) {
        next['Content-Security-Policy'] = webEditorCsp(configured);
      }
      return origWriteHead(status, next);
    };
    originBackend.emit('request', req, res);
  });

  await new Promise(r => cdnServer.listen(0, '127.0.0.1', r));
  await new Promise(r => originServer.listen(0, '127.0.0.1', r));
  cdnOrigin = `http://localhost:${cdnServer.address().port}`;
  originUrl = `http://127.0.0.1:${originServer.address().port}`;
  if (mode === 'cdn-connection-refused') {
    // Close the CDN listener before navigation so every CDN request fails with ERR_CONNECTION_REFUSED.
    await new Promise(r => cdnServer.close(r));
  }

  const profileDir = await fs.mkdtemp(path.join(outDir, `profile-${mode}-`));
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
      ],
    });
    browserPid = browser.process()?.pid ?? null;

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960 });
    page.on('pageerror', e => result.consoleErrors.push(String(e.message || e)));

    const ready = () => page.waitForFunction(
      () => document.querySelector('#save-button')?.dataset.status === 'saved'
        && document.querySelector('#doc-preview')?.hidden === true
        && document.querySelector('#editor-cover')?.hidden === true,
      { timeout: 90000, polling: 100 },
    );

    const execCmd = (action, params = {}) => page.evaluate(async (a, p) => {
      const { createIframeEditorExecutor } = await import('/test-support/useZetaOfficeWebview.js');
      const ex = createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
      const r = await ex.executeCommand(a, p);
      ex.dispose();
      if (r?.bytes) r.bytes = Array.from(new Uint8Array(r.bytes));
      return r;
    }, action, params);

    const startMs = Date.now();
    await page.goto(`${originUrl}/web/?lang=zh`, { waitUntil: 'domcontentloaded' });
    await ready();
    result.readyMs = Date.now() - startMs;

    const isolated = await page.evaluate(() => ({
      top: window.crossOriginIsolated,
      iframe: document.querySelector('#editor-container iframe')?.contentWindow?.crossOriginIsolated ?? false,
    }));
    result.crossOriginIsolated = isolated;
    assert.equal(isolated.top, true, `${mode}: top window must be crossOriginIsolated`);
    assert.equal(isolated.iframe, true, `${mode}: editor iframe must be crossOriginIsolated`);

    // Verify editing + saving + exported DOCX bytes contain our edit
    const marker = `VERIFY_${mode.replace(/-/g, '_')}`;
    const insertRes = await execCmd('insert_at_cursor', { text: marker });
    assert.equal(insertRes.success, true, `${mode}: insert_at_cursor must succeed`);
    await page.click('#save-button');
    await ready();
    const exported = await execCmd('export_document', { name: `${mode}.docx` });
    assert.equal(exported.success, true, `${mode}: export_document must succeed`);
    const docXml = await (await JSZip.loadAsync(Uint8Array.from(exported.bytes))).file('word/document.xml').async('string');
    assert.ok(docXml.includes(marker), `${mode}: exported DOCX must contain typed marker ${marker}`);

    const cdnPaths = result.cdnRequests.map(r => r.path);
    const originPaths = result.originRequests.map(r => r.path);
    const configCalls = originPaths.filter(p => p === '/api/web/asset-config').length;
    result.assetConfigCalls = configCalls;
    assert.equal(configCalls, 0, `${mode}: startup must make ZERO /api/web/asset-config requests (got ${configCalls})`);
    // Every CDN request made MUST be a strictly versioned path containing bundle.setId!
    for (const p of cdnPaths) {
      assert.ok(
        p.startsWith(bundle.lowaDir) || p.startsWith(bundle.compressedDir),
        `${mode}: CDN request ${p} must be strictly versioned under ${bundle.setId}`,
      );
    }

    if (mode === 'empty-switch') {
      assert.equal(result.editorIframeLoads, 1, 'empty-switch must boot in 1 iframe');
      assert.equal(cdnPaths.length, 0, 'empty-switch must make 0 CDN requests');
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'empty-switch loads versioned wasm from same-origin');
      assert.ok(originPaths.includes(`${bundle.compressedDir}cjk.ttc`), 'empty-switch loads versioned font from same-origin');
    } else if (mode === 'cdn-happy') {
      assert.equal(result.editorIframeLoads, 1, 'cdn-happy must boot in 1 iframe without fallback');
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'wasm must load from CDN versioned path');
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.data`), 'data must load from CDN versioned path');
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.js`), 'js must load from CDN versioned path');
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.data.js.metadata`), 'metadata must load from CDN versioned path');
      assert.ok(cdnPaths.includes(`${bundle.compressedDir}cjk.ttc`), 'startup font must load from CDN versioned path');
      assert.ok(!originPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'origin must not serve wasm in cdn-happy');
    } else if (mode === 'cdn-shared-slow-no-fallback') {
      assert.equal(result.editorIframeLoads, 1, '200 KB/s shared across 5 files (no fault) MUST NOT fall back to origin');
      assert.equal(result.cdnAbortedSockets, 0, '200 KB/s shared across 5 files must NOT abort any CDN socket');
      assert.ok(result.readyMs >= 38000, `expected >=38s paced window before uncapping (got ${result.readyMs}ms)`);
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'wasm must finish from CDN');
      assert.ok(cdnPaths.includes(`${bundle.lowaDir}soffice.data`), 'data must finish from CDN');
      assert.ok(cdnPaths.includes(`${bundle.compressedDir}cjk.ttc`), 'startup font must finish from CDN');
      assert.ok(!originPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'origin must NOT serve wasm');
      assert.ok(!originPaths.includes(`${bundle.lowaDir}soffice.data`), 'origin must NOT serve data');
    } else if (['cdn-http-614', 'cdn-connection-refused', 'cdn-mid-disconnect', 'cdn-slow-trickle'].includes(mode)) {
      assert.equal(result.editorIframeLoads, 2, `${mode}: must destroy failed CDN iframe and boot once on same-origin`);
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.wasm`), `${mode}: same-origin fallback must load versioned wasm`);
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.data`), `${mode}: same-origin fallback must load versioned data`);
      assert.ok(originPaths.includes(`${bundle.compressedDir}cjk.ttc`), `${mode}: same-origin fallback must load versioned font`);
      const iframeStarts = result.originRequests.filter(r => r.path === '/web/editor/editor.html').map(r => r.start);
      result.fallbackTriggerMs = iframeStarts[1] - iframeStarts[0];
      if (mode === 'cdn-slow-trickle') {
        assert.ok(result.cdnAbortedSockets >= 1, 'slow trickle CDN socket must be aborted');
        assert.ok(result.fallbackTriggerMs >= 28000 && result.fallbackTriggerMs <= 42000, `cdn-slow-trickle fallback ${result.fallbackTriggerMs}ms should trigger after 30s sliding window`);
      } else if (mode === 'cdn-http-614' || mode === 'cdn-connection-refused') {
        assert.ok(result.fallbackTriggerMs < 5000, `${mode}: fast failure should trigger fallback quickly (got ${result.fallbackTriggerMs}ms)`);
      }
      // Verify sticky same-session fallback: uploading a doc needing kai+fangsong makes ZERO new CDN requests!
      const cdnCountBeforeLate = result.cdnRequests.length;
      await (await page.$('#file-input')).uploadFile(lateDocxPath);
      await page.waitForFunction(
        () => document.querySelector('.tab.active')?.textContent?.includes('late-font-stall-fixture')
          && document.querySelector('#doc-preview')?.hidden === true
          && document.querySelector('#save-button')?.dataset.status === 'saved',
        { timeout: 45000, polling: 100 },
      );
      assert.equal(
        result.cdnRequests.length,
        cdnCountBeforeLate,
        `${mode}: after fallback, subsequent late fonts in same open must make ZERO CDN requests`,
      );
      const postOriginPaths = result.originRequests.map(r => r.path);
      assert.ok(postOriginPaths.includes(`${bundle.compressedDir}cjk-kai.ttf`), `${mode}: late kai must go directly to same-origin`);
      assert.ok(postOriginPaths.includes(`${bundle.compressedDir}cjk-fangsong.ttf`), `${mode}: late fangsong must go directly to same-origin`);
    } else if (mode === 'cdn-stall-no-headers' || mode === 'cdn-stall-mid-body') {
      assert.equal(result.editorIframeLoads, 2, `${mode}: must destroy failed CDN iframe and boot once on same-origin`);
      assert.ok(result.cdnAbortedSockets >= 1, `${mode}: stalled CDN socket must be aborted`);
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.wasm`), `${mode}: same-origin fallback must load versioned wasm`);
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.data`), `${mode}: same-origin fallback must load versioned data`);
      assert.ok(originPaths.includes(`${bundle.compressedDir}cjk.ttc`), `${mode}: same-origin fallback must load versioned font`);
      // Compute fallback start latency from first iframe load to second iframe load
      const iframeStarts = result.originRequests.filter(r => r.path === '/web/editor/editor.html').map(r => r.start);
      result.fallbackTriggerMs = iframeStarts[1] - iframeStarts[0];
      assert.ok(result.fallbackTriggerMs >= 7000 && result.fallbackTriggerMs <= 16000, `${mode}: fallback trigger ${result.fallbackTriggerMs}ms should be ~8-12s`);
    } else if (mode === 'cdn-stale-font-integrity') {
      assert.equal(result.editorIframeLoads, 2, 'stale CDN font must reject entire CDN boot and retry same-origin');
      assert.ok(cdnPaths.includes(`${bundle.compressedDir}cjk.ttc`), 'first boot must attempt CDN cjk.ttc');
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.wasm`), 'whole-set fallback must reload wasm from same-origin');
      assert.ok(originPaths.includes(`${bundle.lowaDir}soffice.data`), 'whole-set fallback must reload data from same-origin');
      assert.ok(originPaths.includes(`${bundle.compressedDir}cjk.ttc`), 'whole-set fallback must reload cjk.ttc from same-origin');
      const iframeStarts = result.originRequests.filter(r => r.path === '/web/editor/editor.html').map(r => r.start);
      result.fallbackTriggerMs = iframeStarts[1] - iframeStarts[0];
    } else if (mode === 'cdn-late-font-stall' || mode === 'cdn-late-font-614-sticky') {
      assert.equal(result.editorIframeLoads, 1, 'initial CDN boot must succeed in 1 iframe');
      stallLateFontsNow = true;
      const lateStart = Date.now();
      await (await page.$('#file-input')).uploadFile(lateDocxPath);
      await page.waitForFunction(
        () => document.querySelector('.tab.active')?.textContent?.includes('late-font-stall-fixture')
          && document.querySelector('#doc-preview')?.hidden === true
          && document.querySelector('#save-button')?.dataset.status === 'saved',
        { timeout: 45000, polling: 100 },
      );
      result.lateFontOpenMs = Date.now() - lateStart;
      assert.equal(result.editorIframeLoads, 1, 'late font fallback must not restart the editor iframe');
      if (mode === 'cdn-late-font-stall') {
        assert.ok(result.cdnAbortedSockets >= 2, `both stalled late-font CDN requests must be aborted (got ${result.cdnAbortedSockets})`);
      } else {
        // kai returned 614 fast while fangsong hung without headers -> shared cdnAbort must cancel fangsong immediately (< 7s, not 8s timeout!)
        assert.ok(result.cdnAbortedSockets >= 1, 'hanging fangsong CDN socket must be aborted by sibling 614 fallback');
        assert.ok(result.lateFontOpenMs < 7500, `sibling abort should avoid 8s wait (got ${result.lateFontOpenMs}ms)`);
      }
      const postOriginPaths = result.originRequests.map(r => r.path);
      assert.ok(postOriginPaths.includes(`${bundle.compressedDir}cjk-kai.ttf`), 'kai must fall back to same-origin versioned set');
      assert.ok(postOriginPaths.includes(`${bundle.compressedDir}cjk-fangsong.ttf`), 'fangsong must fall back to same-origin versioned set');
      const fonts = await execCmd('list_fonts');
      assert.ok(fonts.families.includes('霞鹜文楷'), 'kai font must be registered after fallback');
      assert.ok(fonts.families.includes('朱雀仿宋（预览测试版）'), 'fangsong font must be registered after fallback');
      const lateMarker = 'LATE_FONT_EDIT_OK';
      assert.equal((await execCmd('insert_at_cursor', { text: lateMarker })).success, true);
      await page.click('#save-button');
      await ready();
      const lateExport = await execCmd('export_document', { name: 'late-after-stall.docx' });
      const lateXml = await (await JSZip.loadAsync(Uint8Array.from(lateExport.bytes))).file('word/document.xml').async('string');
      assert.ok(lateXml.includes(lateMarker), 'late-font document must save and export typed text');
    }

    result.passed = true;
    console.log(
      `PASS ${mode} readyMs=${result.readyMs}` +
      (result.fallbackTriggerMs != null ? ` fallbackTriggerMs=${result.fallbackTriggerMs}` : '') +
      (result.lateFontOpenMs != null ? ` lateFontOpenMs=${result.lateFontOpenMs}` : '') +
      ` iframes=${result.editorIframeLoads} abortedCdnSockets=${result.cdnAbortedSockets}`,
    );
  } catch (err) {
    result.error = String(err?.stack || err);
    throw err;
  } finally {
    for (const t of trickleTimers) clearInterval(t);
    trickleTimers.clear();
    for (const r of heldResponses) { try { r.destroy(); } catch { /* ignore */ } }
    heldResponses.clear();
    if (browser) {
      await Promise.race([browser.close(), new Promise(r => setTimeout(r, 5000))]);
      if (browserPid) {
        try { process.kill(browserPid, 'SIGKILL'); } catch { /* already exited */ }
      }
    }
    if (cdnServer.listening) {
      cdnServer.closeAllConnections();
      await new Promise(r => cdnServer.close(r));
    }
    originServer.closeAllConnections();
    await new Promise(r => originServer.close(r));
    await fs.rm(profileDir, { recursive: true, force: true, maxRetries: 3 });
  }
  return result;
}

const summary = [];
try {
  for (const mode of selected) {
    summary.push(await runCase(mode));
  }
} finally {
  await fs.writeFile(
    path.join(outDir, 'result.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), chromePath, setId: bundle.setId, results: summary }, null, 2) + '\n',
  );
}
