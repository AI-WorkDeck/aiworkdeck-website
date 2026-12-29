// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real two-artifact cross-release browser test (dev-board#2999 / PR #371):
// Builds TWO distinct real web-workbench releases (Artifact A with setIdA and
// Artifact B with setIdB, distinct engineVersion and distinct soffice.js bytes/SRI),
// deploys A -> B with real scripts/web-install-artifact.mjs, and rolls back B -> A
// with real scripts/web-rollback-artifact.mjs, then verifies in real headless Chromium:
//   1. forward-old-shell-new-editor-same-origin: Shell A + live editor.html B loads 100% setIdA (0 setIdB)
//   2. forward-old-shell-new-editor-cdn: Shell A + live editor.html B with CDN loads bundle.json same-origin & 100% setIdA from CDN (0 setIdB)
//   3. rollback-new-shell-old-editor: after real rollback B -> A, Shell B + rolled-back editor.html A loads 100% setIdB (0 setIdA)
//   4. missing-descriptor-fails-closed: removing setIdA/bundle.json fails closed with 0 setIdB engine/font loads
//
// Requires `npm --prefix web-workbench run build` (for Artifact A in public/web)
// and populated web-workbench/.cache/editor-assets.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';

const wbRoot = fileURLToPath(new URL('../', import.meta.url));
const repoRoot = path.resolve(wbRoot, '..');
const publicWebA = path.resolve(repoRoot, 'public/web');
const cacheAssets = path.join(wbRoot, '.cache/editor-assets');
const outDir = path.resolve(
  process.env.CROSS_RELEASE_TEST_OUTPUT || '/Volumes/AgentScratch/Builds/web-speed-cache-20261229/cross-release-browser',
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

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.metadata': 'application/json',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.ttc': 'font/otf',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.md': 'text/plain; charset=utf-8',
};

function webShellCsp(cdnOrigin) {
  const connect = cdnOrigin ? `'self' blob: ${cdnOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connect}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

function webEditorCsp(cdnOrigin) {
  const script = cdnOrigin ? `'self' 'unsafe-inline' 'unsafe-eval' ${cdnOrigin}` : `'self' 'unsafe-inline' 'unsafe-eval'`;
  const connect = cdnOrigin ? `'self' blob: ${cdnOrigin}` : `'self' blob:`;
  return `default-src 'self'; script-src ${script}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connect}; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

// Create a static server matching production Nginx header rules for any versioned setId
// plus optional override of /web/index.html to simulate an already-open tab from an older/newer shell.
function createReleaseHttpServer({ liveWebRoot, shellIndexHtml, getCdnOrigin = () => '', isCdn = false, getOriginForCors = () => '', onRequest = () => {} }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    onRequest(pathname);

    if (isCdn) {
      const cors = {
        'Access-Control-Allow-Origin': getOriginForCors(),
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
      if (!pathname.startsWith('/web/editor/lowa/') && !pathname.startsWith('/web/editor/compressed/')) {
        res.writeHead(403, cors);
        res.end('Forbidden');
        return;
      }
      try {
        const rel = pathname.slice('/web/'.length);
        const file = path.resolve(liveWebRoot, rel);
        if (!file.startsWith(liveWebRoot + path.sep)) throw Error('invalid');
        const bytes = await fs.readFile(file);
        const ext = path.extname(file);
        const headers = { ...cors, 'Content-Type': MIME[ext] || 'application/octet-stream' };
        if (pathname.startsWith('/web/editor/compressed/') || pathname.endsWith('/soffice.wasm') || pathname.endsWith('/soffice.data')) {
          headers['Content-Encoding'] = 'br';
        }
        res.writeHead(200, headers);
        res.end(bytes);
      } catch {
        res.writeHead(404, cors);
        res.end('Not found');
      }
      return;
    }

    // Origin server
    const cdnOrigin = getCdnOrigin();
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-cache');

    if (pathname === '/api/auth/me') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ user: null }));
      return;
    }
    if (pathname === '/api/web/capabilities') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ authenticated: false, aiEnabled: false }));
      return;
    }
    if (pathname.startsWith('/test-support/')) {
      const name = pathname.slice('/test-support/'.length);
      if (['useZetaOfficeWebview.js', 'zetaOfficeRelay.js'].includes(name)) {
        const bytes = await fs.readFile(path.join(wbRoot, 'vendor/core/frontend/src/composables', name));
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(bytes);
        return;
      }
    }

    if (pathname === '/web' || pathname === '/web/' || pathname === '/web/index.html') {
      const headers = {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': webShellCsp(cdnOrigin),
      };
      if (cdnOrigin) {
        headers['Server-Timing'] = `awd-asset-origin;desc="${cdnOrigin}"`;
        headers['Set-Cookie'] = `awd_web_asset_origin=${encodeURIComponent(cdnOrigin)}; Path=/web; SameSite=Lax`;
      }
      res.writeHead(200, headers);
      res.end(shellIndexHtml);
      return;
    }

    if (!pathname.startsWith('/web/')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    try {
      const rel = pathname.slice('/web/'.length);
      const file = path.resolve(liveWebRoot, rel);
      if (!file.startsWith(liveWebRoot + path.sep)) throw Error('invalid');
      const bytes = await fs.readFile(file);
      const ext = path.extname(file);
      const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
      if (pathname.startsWith('/web/editor/')) {
        headers['Content-Security-Policy'] = webEditorCsp(cdnOrigin);
      }
      if (pathname.startsWith('/web/editor/compressed/') || pathname.endsWith('/soffice.wasm') || pathname.endsWith('/soffice.data')) {
        headers['Content-Encoding'] = 'br';
      }
      res.writeHead(200, headers);
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
}

// 1. Prepare two distinct real built artifacts A and B in a clean temp workspace.
const workRoot = await fs.mkdtemp(path.join(outDir, 'deploy-sim-'));
const deployRoot = path.join(workRoot, 'site');
const stageA = path.join(workRoot, 'stage-a');
const stageB = path.join(workRoot, 'stage-b');
const assetsB = path.join(workRoot, 'assets-b');
const manifestBPath = path.join(workRoot, 'asset-manifest-b.json');

try {
  // Copy minimal server scripts into deployRoot (same layout as production server)
  for (const dir of ['scripts', 'web-workbench/scripts', 'web-workbench/src']) {
    await fs.cp(path.join(repoRoot, dir), path.join(deployRoot, dir), { recursive: true });
  }
  await fs.copyFile(path.join(repoRoot, 'web-workbench/package.json'), path.join(deployRoot, 'web-workbench/package.json'));

  // Stage A = real current built public/web
  await fs.cp(publicWebA, stageA, { recursive: true });
  execFileSync(process.execPath, [path.join(repoRoot, 'scripts/web-artifact.mjs'), 'pack', stageA], { cwd: repoRoot, stdio: 'inherit' });
  const bundleA = JSON.parse(await fs.readFile(path.join(stageA, 'asset-bundle.json'), 'utf8'));
  const shellHtmlA = await fs.readFile(path.join(stageA, 'index.html'), 'utf8');

  // Stage B = second real Vite build with distinct engineVersion + distinct soffice.js bytes/SHA-256/SRI
  await fs.mkdir(path.join(assetsB, 'lowa'), { recursive: true });
  for (const entry of await fs.readdir(cacheAssets, { withFileTypes: true })) {
    if (entry.name === 'lowa') continue;
    await fs.copyFile(path.join(cacheAssets, entry.name), path.join(assetsB, entry.name));
  }
  for (const entry of await fs.readdir(path.join(cacheAssets, 'lowa'), { withFileTypes: true })) {
    const src = path.join(cacheAssets, 'lowa', entry.name);
    const dst = path.join(assetsB, 'lowa', entry.name);
    if (entry.name === 'soffice.js') {
      const orig = await fs.readFile(src);
      await fs.writeFile(dst, Buffer.concat([orig, Buffer.from('\n/* cross-release-artifact-B */\n')]));
    } else if (entry.isFile()) {
      await fs.copyFile(src, dst);
    }
  }
  const origManifest = JSON.parse(await fs.readFile(path.join(wbRoot, 'asset-manifest.json'), 'utf8'));
  const jsBBytes = await fs.readFile(path.join(assetsB, 'lowa/soffice.js'));
  const manifestB = {
    ...origManifest,
    engineVersion: `${origManifest.engineVersion}-next`,
    files: {
      ...origManifest.files,
      'lowa/soffice.js': {
        ...origManifest.files['lowa/soffice.js'],
        bytes: jsBBytes.length,
        sha256: sha256(jsBBytes),
      },
    },
  };
  await fs.writeFile(manifestBPath, JSON.stringify(manifestB, null, 2) + '\n');

  execFileSync(process.execPath, [path.join(wbRoot, 'scripts/build.mjs')], {
    cwd: wbRoot,
    env: {
      ...process.env,
      AWD_WEB_BUILD_OUT: stageB,
      AWD_WEB_BUILD_ASSETS: assetsB,
      AWD_WEB_BUILD_MANIFEST: manifestBPath,
    },
    stdio: 'inherit',
  });
  execFileSync(process.execPath, [path.join(repoRoot, 'scripts/web-artifact.mjs'), 'pack', stageB], { cwd: repoRoot, stdio: 'inherit' });
  const bundleB = JSON.parse(await fs.readFile(path.join(stageB, 'asset-bundle.json'), 'utf8'));
  const shellHtmlB = await fs.readFile(path.join(stageB, 'index.html'), 'utf8');
  assert.notEqual(bundleA.setId, bundleB.setId, 'Artifacts A and B must have distinct setIds');
  assert.notEqual(bundleA.files['soffice.js'].sha256, bundleB.files['soffice.js'].sha256, 'Artifacts A and B must have distinct soffice.js hashes');

  // Install A, then upgrade A -> B via real scripts/web-install-artifact.mjs
  execFileSync(process.execPath, [path.join(deployRoot, 'scripts/web-install-artifact.mjs'), stageA, `${revision}-${'a'.repeat(16)}`, revision], { cwd: deployRoot, stdio: 'inherit' });
  execFileSync(process.execPath, [path.join(deployRoot, 'scripts/web-install-artifact.mjs'), stageB, `${revision}-${'b'.repeat(16)}`, revision], { cwd: deployRoot, stdio: 'inherit' });

  const liveWebLink = path.join(deployRoot, 'public/web');

  async function runBrowserScenario({ name, shellHtml, expectedSet, forbiddenSet, useCdn = false, expectFail = false }) {
    const liveWebRoot = await fs.realpath(liveWebLink);
    const originReqs = [];
    const cdnReqs = [];
    let cdnServer = null;
    let cdnOrigin = '';
    let originUrl = '';

    const originServer = createReleaseHttpServer({
      liveWebRoot,
      shellIndexHtml: shellHtml,
      getCdnOrigin: () => cdnOrigin,
      onRequest: (p) => originReqs.push(p),
    });
    if (useCdn) {
      cdnServer = createReleaseHttpServer({
        liveWebRoot,
        shellIndexHtml: '',
        isCdn: true,
        getOriginForCors: () => originUrl,
        onRequest: (p) => cdnReqs.push(p),
      });
      await new Promise(r => cdnServer.listen(0, '127.0.0.1', r));
      cdnOrigin = `http://localhost:${cdnServer.address().port}`;
    }
    await new Promise(r => originServer.listen(0, '127.0.0.1', r));
    originUrl = `http://127.0.0.1:${originServer.address().port}`;
    const activeOriginServer = originServer;

    const profileDir = await fs.mkdtemp(path.join(outDir, `profile-${name}-`));
    let browser = null;
    let browserPid = null;
    try {
      browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: 'new',
        userDataDir: profileDir,
        protocolTimeout: 120000,
        args: ['--use-mock-keychain', '--password-store=basic', '--no-first-run', '--disable-dev-shm-usage'],
      });
      browserPid = browser.process()?.pid ?? null;
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 960 });

      const startMs = Date.now();
      await page.goto(`${originUrl}/web/?lang=zh`, { waitUntil: 'domcontentloaded' });

      if (expectFail) {
        await page.waitForFunction(
          () => document.querySelector('#prep-error')?.hidden === false
            || document.querySelector('#editor-cover')?.dataset.bootStatus === 'error',
          { timeout: 20000, polling: 100 },
        );
        const allReqs = [...originReqs, ...cdnReqs];
        assert.ok(originReqs.includes(`/web/editor/lowa/${expectedSet}/bundle.json`), `${name}: must request expected bundle.json`);
        assert.equal(allReqs.filter(p => p.includes(`/${forbiddenSet}/`)).length, 0, `${name}: must NOT load any forbidden set files`);
        const elapsedMs = Date.now() - startMs;
        console.log(`PASS ${name} failedClosedMs=${elapsedMs}`);
        return { name, passed: true, failedClosedMs: elapsedMs, originReqsCount: originReqs.length, cdnReqsCount: cdnReqs.length };
      }

      await page.waitForFunction(
        () => document.querySelector('#save-button')?.dataset.status === 'saved'
          && document.querySelector('#doc-preview')?.hidden === true
          && document.querySelector('#editor-cover')?.hidden === true,
        { timeout: 60000, polling: 100 },
      );
      const readyMs = Date.now() - startMs;

      const execCmd = (action, params = {}) => page.evaluate(async (a, p) => {
        const { createIframeEditorExecutor } = await import('/test-support/useZetaOfficeWebview.js');
        const ex = createIframeEditorExecutor(document.querySelector('#editor-container iframe'));
        const r = await ex.executeCommand(a, p);
        ex.dispose();
        if (r?.bytes) r.bytes = Array.from(new Uint8Array(r.bytes));
        return r;
      }, action, params);

      const marker = `CROSS_${name.replace(/-/g, '_')}`;
      assert.equal((await execCmd('insert_at_cursor', { text: marker })).success, true);
      await page.click('#save-button');
      await page.waitForFunction(() => document.querySelector('#save-button')?.dataset.status === 'saved', { timeout: 20000 });
      const exported = await execCmd('export_document', { name: `${name}.docx` });
      const docXml = await (await JSZip.loadAsync(Uint8Array.from(exported.bytes))).file('word/document.xml').async('string');
      assert.ok(docXml.includes(marker), `${name}: exported DOCX must contain marker ${marker}`);

      const assetReqs = useCdn ? cdnReqs : originReqs;
      assert.ok(originReqs.includes(`/web/editor/lowa/${expectedSet}/bundle.json`), `${name}: must load same-origin bundle.json for ${expectedSet}`);
      assert.equal(cdnReqs.filter(p => p.endsWith('/bundle.json')).length, 0, `${name}: bundle.json must NEVER load from CDN`);
      assert.ok(assetReqs.includes(`/web/editor/lowa/${expectedSet}/soffice.wasm`), `${name}: wasm must come from ${expectedSet}`);
      assert.ok(assetReqs.includes(`/web/editor/lowa/${expectedSet}/soffice.data`), `${name}: data must come from ${expectedSet}`);
      assert.ok(assetReqs.includes(`/web/editor/lowa/${expectedSet}/soffice.js`), `${name}: js must come from ${expectedSet}`);
      assert.ok(assetReqs.includes(`/web/editor/lowa/${expectedSet}/soffice.data.js.metadata`), `${name}: metadata must come from ${expectedSet}`);
      assert.ok(assetReqs.includes(`/web/editor/compressed/${expectedSet}/cjk.ttc`), `${name}: font must come from ${expectedSet}`);

      const allReqs = [...originReqs, ...cdnReqs];
      assert.equal(allReqs.filter(p => p.includes(`/${forbiddenSet}/`)).length, 0, `${name}: ZERO requests may touch ${forbiddenSet}`);
      assert.equal(originReqs.filter(p => p === '/api/web/asset-config').length, 0, `${name}: 0 /api/web/asset-config calls`);

      console.log(`PASS ${name} readyMs=${readyMs} expectedSet=${expectedSet} forbiddenHits=0`);
      return { name, passed: true, readyMs, expectedSet, forbiddenSet, useCdn, originReqsCount: originReqs.length, cdnReqsCount: cdnReqs.length };
    } finally {
      if (browser) {
        await Promise.race([browser.close(), new Promise(r => setTimeout(r, 5000))]);
        if (browserPid) { try { process.kill(browserPid, 'SIGKILL'); } catch { /* already exited */ } }
      }
      activeOriginServer.closeAllConnections();
      await new Promise(r => activeOriginServer.close(r));
      if (cdnServer) {
        cdnServer.closeAllConnections();
        await new Promise(r => cdnServer.close(r));
      }
      await fs.rm(profileDir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  const results = [];
  // 1 & 2: Forward deploy A -> B live; already-open Shell A opens live editor.html B
  results.push(await runBrowserScenario({
    name: 'forward-old-shell-new-editor-same-origin',
    shellHtml: shellHtmlA,
    expectedSet: bundleA.setId,
    forbiddenSet: bundleB.setId,
    useCdn: false,
  }));
  results.push(await runBrowserScenario({
    name: 'forward-old-shell-new-editor-cdn',
    shellHtml: shellHtmlA,
    expectedSet: bundleA.setId,
    forbiddenSet: bundleB.setId,
    useCdn: true,
  }));

  // 3: Roll back B -> A via real scripts/web-rollback-artifact.mjs; open Shell B opens rolled-back editor.html A
  execFileSync(process.execPath, [path.join(deployRoot, 'scripts/web-rollback-artifact.mjs'), '.web-previous'], { cwd: deployRoot, stdio: 'inherit' });
  results.push(await runBrowserScenario({
    name: 'rollback-new-shell-old-editor',
    shellHtml: shellHtmlB,
    expectedSet: bundleB.setId,
    forbiddenSet: bundleA.setId,
    useCdn: false,
  }));

  // 4: Negative fail-closed test: remove setIdB/bundle.json in live rolled-back A; Shell B must fail closed (0 setIdA engine/font loads)
  const liveAfterRollback = await fs.realpath(liveWebLink);
  await fs.rm(path.join(liveAfterRollback, `editor/lowa/${bundleB.setId}/bundle.json`));
  results.push(await runBrowserScenario({
    name: 'missing-descriptor-fails-closed',
    shellHtml: shellHtmlB,
    expectedSet: bundleB.setId,
    forbiddenSet: bundleA.setId,
    expectFail: true,
  }));

  await fs.writeFile(
    path.join(outDir, 'result.json'),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      chromePath,
      setIdA: bundleA.setId,
      setIdB: bundleB.setId,
      results,
    }, null, 2) + '\n',
  );
} finally {
  await fs.rm(workRoot, { recursive: true, force: true, maxRetries: 3 });
}
