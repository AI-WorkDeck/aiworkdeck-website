<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# AI WorkDeck browser workbench

This is the corresponding source for the public `/web/` frontend and its pinned editor integration. It contains no website backend, environment settings, account data or test documents. AGPL-3.0-or-later applies to the workbench; third-party notices are in `UPSTREAM.md`, `licenses/` and `vendor/core/`.

## Reproduce the frontend

Requires Node.js 20+ with npm. Extract this directory beneath a disposable parent directory: the build writes `../public/web/`.

```
npm ci --ignore-scripts
npm run prepare:assets
npm run build
npm run preview
```

Open the printed localhost URL in current Chrome or Edge. The asset preparation script downloads exact pinned files, applies the pinned `soffice.js` patch and font line-height step, and rejects SHA-256 or length mismatches. No credentials are needed to build or edit documents. The production AI endpoints are separate website services; local preview has AI disabled. Tests optionally use an explicitly labeled synthetic response and never imply a live model call.

`npm test` runs storage, version binding and SSE parser tests. `npm run test:browser` needs Microsoft Edge at the default macOS path, or `PUPPETEER_EXECUTABLE_PATH` pointing to Chrome/Edge. It uses a separate temporary browser profile, synthetic documents and random localhost port. Browser tests start their browser with `launchBrowser` from `tests/launch-browser.mjs`, which also stops it when the test is killed or times out (`npm run test:browser-cleanup-browser`).

After building, `node tests/build-output.mjs` verifies the actual source archive against working sources and pinned vendor hashes. `node tests/runtime-browser.mjs` checks immediate runtime consumption, full-font readiness, explicit delivery failures and canceled transfers using the real built iframe. `node tests/fonts-browser.mjs` verifies complete fonts, original-font fallback, Chinese input, saved reload and actual DOCX download. Browser tests use local assets; they do not establish production latency or HTTP/2 behavior.

`npm run test:undo-layout-browser` checks that undoing an AI run leaves the page where it was, at the same zoom and without a dark strip above it. It needs `npm run build` and `PUPPETEER_EXECUTABLE_PATH`.

`npm run test:resize-paint-browser` checks that the page is painted again at once when the editor area changes height. Same requirements.

`npm run test:width-change-browser` checks that a new window width or zoom, which the engine counts as an edit, does not block undoing an AI run, mark the document unsaved, ask before leaving or stop a running AI, while a real edit still blocks the undo. Parts can be named: `undo refuse unsaved whileWorking`.

`npm run test:late-fonts-browser` checks that fonts a document needs are added to the running editor without a restart, with nothing typed lost, and covers a failed download and the restart fallback. `npm run test:embedded-objects-browser` checks documents with embedded files (see below). `npm run test:short-document-browser` checks that blank and one-line documents can be edited within seconds of a reload.

`npm run test:firefox-browser` opens, types, saves and reopens a document in a released Firefox (`FIREFOX_PATH`, default `/usr/bin/firefox`), and checks that an open that never finishes offers a retry which returns to that document, that unsent AI text stays with its own document, that several chosen files are all saved before one is opened and any not yet read are named after a refresh, and that without WebGL (graphics acceleration off) the page keeps the read-only preview and says why it cannot edit. `ONLY=<start of a part's name>` runs one part. CI runs it after the build. Each step prints and has its own limit; a failure leaves a screenshot and the console log in `ARTIFACT_DIR`. In Firefox the page does without `Atomics.waitAsync`, sends no resize before the first document is loaded, and never reads the editor canvas; `src/firefox.js`, `scripts/runtime-transform.mjs` and `swapPreview` say why.

`node tests/progress-browser.mjs` checks the loading overlay under local network throttling, holds the real ready event to verify the initialization stage, and checks failure/retry, reduced motion and the desktop download link. Progress measures decoded content of six main resources (WASM, data and the four Chinese fonts; the Korean and small script fonts are not counted), using totals derived from hash-verified build inputs. It does not describe wire bytes or include later JS/metadata requests. A single backpressured stream preserves immediate WASM compilation without a second retained body. Unknown/mismatched totals and initialization are indeterminate; resource completion never displays 100%. Native editor ready switches to indeterminate document opening; subsequent document operations hide the startup meter. No 100% completion screen is shown while a saved document is still being read or opened. Existing three-minute warning and ten-minute failure limits remain in force.

### Moving to a newer desktop release

```
npm run sync:core                 # the latest published release
npm run sync:core -- v0.99.0      # that release
npm run sync:core -- v0.99.0 --repo DIR   # read it from a local clone of the desktop repository
npm test && npm run build
```

The command replaces `vendor/core`, `source-manifest.json`, `asset-manifest.json` and `src/engine.js`, and updates the release, commit and engine named in `UPSTREAM.md`. It takes the engine and fonts that the desktop release pins, and writes nothing when a hash does not match or when a file in `vendor/core` was edited by hand. Keep website changes out of `vendor/core`: they belong in the build-time transforms in `scripts/`, which stop the build when the code they attach to is gone.

The engine is served from `editor/lowa/<engine version>/`, so new engine bytes always get a new address. The installer refuses different bytes at an address already in use and keeps the previous release's engine and fonts for pages that are still open.

## Deployment contract

Serve the generated directory at `/web/` on the same origin as the website API. All workbench/editor responses need `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Serve `.wasm` as `application/wasm` and `.data` as `application/octet-stream`; the pinned wasm/data bytes are Brotli-encoded and must have `Content-Encoding: br` (see `asset-manifest.json`). Do not recompress them. Invalid status, MIME, encoding, WASM or package length fails startup explicitly; runtime delivery has no raw-file or repeated-fetch fallback. CSP must permit the editor's WASM and blob workers. The preview server demonstrates the static headers.

The browser calls GET `/api/web/capabilities?lang=zh|en`, POST `/api/web/chat` (SSE), and GET `/api/web/requests/:requestId?lang=zh|en` using same-origin credentials. AI uses the website account's paid available balance. Cancellation stops receiving; it does not promise zero cost or cancel server settlement. Unknown charges remain unknown until a receipt is obtained. No completion request is automatically repeated.

The engine keeps files embedded in a document (an Excel sheet, a PDF…) when it saves. Where it cannot write one back, such as in a footnote, it opens the document read-only and says so (`readOnlyReason` of `load_document`): the page then writes nothing back and the download is the stored original.

Documents and chat history are stored in this browser's IndexedDB. Downloads are the portable backup.

Local data is partitioned per website account. The workbench asks `/api/auth/me` who is signed in and opens the database `ai-workdeck-web-workbench:u-<16 hex>`, where the suffix is a salted SHA-256 of the account id (no email or username). Signed-out visitors use `ai-workdeck-web-workbench:guest`. If the session cannot be verified the workspace does not open (fail closed). The first signed-in account adopts the pre-scoping shared database `ai-workdeck-web-workbench` (all projects, files and chats), after which that database is removed; guests never adopt it. When the page regains focus and the signed-in account differs from the open store, open edits are saved (or explicitly confirmed as discarded) and the page reloads into the new account's store. No account (or guest) can see, download or delete another account's store: the UI only ever opens the current scope, and other accounts' stores that are completely empty are removed silently. Guest documents are never merged into an account: when a signed-in page finds documents in the guest store (other than the untouched first-visit example), the files panel says how many there are and that signing out on the account page returns to them; it only counts them and never opens, copies or exports them (dev-board#2607). A signed-in user (or guest) can wipe their own local data with "Clear my local data in this browser" in the files panel, which offers a ZIP backup of their DOCX files first and affects only the current scope. Caveat: the legacy shared database predates scoping and was visible to anyone using the browser profile, so adopting it by the first account that signs in is not a regression, but that account may receive documents that belonged to someone else on a shared profile. AI receives body paragraphs. Direct editing can additionally read bounded basic tables on demand; headers, footers and footnotes are excluded. Oversized contexts are rejected rather than silently truncated.

## Source and notices

The build emits `source.zip` from an explicit allowlist and `source-manifest.json` with the upstream editor provenance. It never includes `.env`, `.cache`, `node_modules`, generated output, test results or the private website backend. Keep the public source download and notices available with deployments. The vendored editor files are verified against their recorded hashes before building.

The shell's semantic tokens are in `src/tokens.css`, based on the website's approved palette. This release provides a light shell with responsive side panels; it does not claim a separately verified dark theme or full mobile Office feature parity.

### Compressed font delivery

`editor/compressed/` contains Brotli-encoded representations, while the original font paths remain raw and pinned. Serve each compressed response with `Content-Encoding: br` and its decoded font MIME type from `representation-manifest.json`. Do not apply that header to the retained original files or compress an already Brotli-encoded response again. Next headers and the preview server implement this contract; an upstream static-file proxy must do so as well. Release inventory hashes describe bytes on disk/on the wire; representation decoded hashes describe the original font bytes delivered to the editor. Deployment verification must check both separately. The runtime already requires Brotli support for its WASM/data resources.

`src/runtime-transport.js` starts consuming WASM through `WebAssembly.compileStreaming` and data through `arrayBuffer()` while the complete fonts chosen for the document load. Once both runtime responses and all fonts are ready, the pinned engine receives the compiled module and decoded package through its existing `instantiateWasm` and synchronous `getPreloadedPackage` hooks. The package length must match the engine's own metadata. The adapter releases its references after handoff and aborts outstanding fetches on failure/disposal. Native compilation already in progress cannot be interrupted, so late results are ignored. No HTML preload, homepage prewarming, font subset or delayed font registration is used. Fonts and aliases still enter MEMFS at `onRuntimeInitialized`, before native main. This scheduling candidate needs production HTTP/2 comparison; local tests do not promise a ten-second cold start.

## Direct document editing

The default AI mode can locate body text without a manual selection, replace/delete/insert literal text, change basic character and paragraph formatting, create basic tables and set individual cells. Every action uses browser-owned opaque targets and a document-version lease. Arbitrary native commands, code, network access and cross-document actions are unavailable. Merged/split/nested table restructuring, row/column deletion and other desktop tools are outside this version. Each batch requires non-overlapping targets; replacing and formatting the same target takes separate calls with fresh context.

A run uses at most four separately billed generations, with at most one tool call per generation and 24 edits in total. The final generation summarizes verified results. The website persists user/document/run identity, generation order, expiry and the initial quote and enforces the run reservation ceiling alongside the existing per-generation ledger. The UI displays actual settled totals and keeps uncertain fees separate. A complete, settled generation is required before dispatching any tool. Neither a broken stream nor a page reload automatically repeats edits.

Native edits are read back and saved through the IndexedDB version check. Stop prevents later operations; an in-flight edit still finishes its required readback/save and may leave a partial result. Unknown native outcomes block further writes. A memory-only checkpoint supports restoring the entire run while this page remains open and the document has not changed afterward. Reloading or switching documents invalidates this guarded restore; download DOCX backups for durable recovery. Tracked changes are enabled, but the run checkpoint—not a single Undo command—is the complete rollback mechanism.

`node tests/agent-editor-browser.mjs` checks native tools against real LOWA with local assets and no model. `node tests/agent-ui-browser.mjs` exercises the full UI using explicitly synthetic SSE and real editing/storage. `node tests/agent-live-browser.mjs` defaults to a dry-run plan; opt-in live acceptance requires a dedicated account, explicit per-run spend limit and authorization flags. It makes no automatic retries and never treats fixture tests as evidence of real AI success.

`node tests/event-freeze-browser.mjs` checks that the page survives the first event sent to the engine while a worker is allocating memory, and that the engine is not holding its call queue while it waits. The engine does this itself since 24.2.8-zh-r10 (emscripten#28186), so the page adds no protection of its own. The test needs two addresses inside `soffice.wasm`; `tests/engine-locks.mjs` holds them with the hash of the file they were read from and how to read them again. `npm test` fails when the engine changes until that is done.

`agent-ui-browser.mjs` is not part of CI: the editor needs WebGL, which headless browsers on CI runners may not have (the test stops at once with "this browser has no WebGL"). It is run on the Mac mini before each release, with Chrome and Edge: `npm run build`, then `PUPPETEER_EXECUTABLE_PATH=<Chrome or Edge> node tests/agent-ui-browser.mjs`. Without WebGL (graphics acceleration off) the workbench shows the read-only preview with a message to turn graphics acceleration on or use the desktop app, instead of a blank editor.

`node tests/ime-preedit-browser.mjs` checks the real built DOCX iframe using Chromium CDP composition: visible native preedit text/caret, selection and horizontal scrolling, Chinese text commit, save and reload. Requests are restricted to local read-only preview resources; it makes no AI calls. This verifies browser composition handling, not a physical operating-system IME.

`npm run test:caret-box-browser` checks that this box sits under the caret and leaves the line being typed readable, and that the size menu works. The box is placed by `scripts/ime-caret-transform.mjs`, which changes the pinned editor while building. The system candidate window itself is not visible to the test.

### Temporary project and local copies

A stable temporary project is always available in the project picker. Existing projects,
including a legacy “My workspace”, retain their identities and contents. The last selected
project is restored; new browsers start in the temporary project.

“Copy to project” copies selected files and conversations into an existing formal project.
It saves current edits first, then commits all copies in one IndexedDB transaction. Originals
remain unchanged. Copies receive new IDs; conversation file context follows selected file
copies, while unselected file references are detached from live context. Past proposals and
operation logs remain readable but cannot apply or undo source actions. Target history,
including legacy history, is retained. This is browser-local storage, not Java/cloud content
synchronization. New controls have tokens for all 20 website locales; existing editor text
continues to use its current Chinese/English support.

Deleting a document moves it to “Recently deleted” for 30 days (`storage.js`). Older ones are only
marked: nothing is removed until the user asks for it, because the computer's clock can be wrong. Deleting for good
checks, in the same transaction, that the document is still in the state the user was asked about. “Clear my local data” removes them too, and the ZIP backup contains them in their own folder. A low
storage warning never deletes anything. Browser test: `npm run test:recently-deleted-browser`.

Regression: `npm test`; after preparing assets and building, run
`node tests/project-copy-browser.mjs` with an isolated Edge profile (created by the test).
The browser regression uses synthetic local data and makes no paid AI calls.
