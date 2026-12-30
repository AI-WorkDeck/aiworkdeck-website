<!-- SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Web workbench sources and licenses

The workbench and editor integration are AGPL-3.0-or-later. Download the corresponding source from [source.zip](./source.zip) and rebuild using its README; the editor source snapshot comes from [AI WorkDeck](https://github.com/AI-WorkDeck/aiworkdeck/tree/989cc42c7b01ba001057a7bb22f9b77f483e8e2e), release 0.60.0. `source-manifest.json` records every vendored file and SHA-256. Build verifies the exact distributed vendor bytes, including explicitly recorded backports below. Third-party copyright and all license identifiers are retained; first-party copyright-holder updates are recorded below.

The editor includes zetajs (MIT) and AI WorkDeck's UNO worker (AGPL-3.0-or-later AND MIT). Details, upstream revision limitations, and local changes are preserved in `editor/UPSTREAM.md` and `vendor/core/frontend/src/zetaoffice/public/UPSTREAM.md`. The complete AGPL is available as `LICENSE` beside the deployed workbench.

The separately fetched LOWA engine is LibreOffice WASM 24.2.8-zhcn-r5, distributed by AI WorkDeck. LibreOffice licensing is MPL-2.0 / LGPL-3.0-or-later; underlying Qt and bundled components retain their respective licenses. Corresponding source/build recipes and component notices are in the [pinned core repository](https://github.com/AI-WorkDeck/aiworkdeck/tree/989cc42c7b01ba001057a7bb22f9b77f483e8e2e/desktop/lowa-build) and its `legal/THIRD-PARTY-COMPONENTS.md`. Do not remove the engine's embedded notices or claim all third-party components are AGPL.

Chinese fonts: Noto Sans SC (Sans2.004), Noto Serif SC (Serif2.002), LXGW WenKai (v1.520), and Zhuque Fangsong (v0.212), all SIL Open Font License 1.1. Their original upstream distribution URLs and exact hashes are pinned in `asset-manifest.json`. Original copyright and OFL texts are shipped in [Noto Sans](./licenses/NotoSans-OFL.txt), [Noto Serif](./licenses/NotoSerif-OFL.txt), [LXGW WenKai](./licenses/LXGWWenKai-OFL.txt), and [Zhuque Fangsong](./licenses/ZhuqueFangsong-OFL.txt).

JSZip 3.10.1 is MIT / GPL-3.0-or-later; used under MIT. Vite, Puppeteer and fake-indexeddb are build/test dependencies, not runtime services. No remote service receives local document bytes until the user explicitly sends an AI request.

## Build-time delivery adaptations

The delivery adaptations do not modify vendor files on disk or the raw engine/font cache. The selected upstream backport is recorded separately below. `scripts/build.mjs` applies a narrowly scoped Vite transform to the four literal font URLs in the pinned editor entry, from `./cjk…` to `./compressed/cjk…`; each expected literal must occur exactly once. Basenames, complete font bytes, family aliases and injection timing remain unchanged. Brotli quality 6 representations are generated beside retained original files. `representation-manifest.json` distinguishes encoded transfer hashes from decoded original hashes; build and release verification decompress every font and compare it with the original `asset-manifest.json` pin. Only the explicit `editor/compressed/` URLs receive `Content-Encoding: br`; old original paths must never receive that header.

No preload hints are injected for the large runtime/font resources. The earlier parallel HTML preloads were withdrawn after two of three production cold-start trials failed with stalled transfers; the underlying transport failure is not yet diagnosed, and withdrawal is not proof of resolution. Mutable URLs stay revalidated; no immutable caching is introduced.

`scripts/runtime-transform.mjs` now adapts four exact blocks in the pinned boot source, rejecting missing or duplicate insertion points. It starts the first-party `src/runtime-transport.js` adapter before font fetching, waits for its results after the complete-font gate, supplies the pinned Emscripten `instantiateWasm` and synchronous `getPreloadedPackage` hooks, and connects disposal. WASM is immediately consumed by `compileStreaming`; data is immediately consumed into a decoded buffer. Metadata remains fetched by the native package loader, whose expected size is checked before handing off the buffer once. Font injection, aliases, native worker startup and native document behavior remain unchanged. The distributed vendor files and engine bytes remain hash-verified.

The adapter requires the existing Brotli and MIME contract, fails explicitly on invalid delivery/compilation/package size, aborts remaining fetches on failure or disposal, and observes early rejections while fonts are pending. It releases its decoded-buffer reference at handoff and ignores compilation/instantiation completing after disposal. Runtime failures do not trigger a second or raw-byte download. This changes consumption scheduling; it is not evidence that the earlier transport failure is fixed or that production cold starts meet ten seconds. Tests exercise the real generated iframe and native editing/export separately from synthetic transport failures. All adapter sources, transforms and tests are included in `source.zip`.

For deployment/rollback overlap, the build also replaces exactly the pinned font fetch block with the first-party `src/font-transport.js` adapter. Correct Brotli responses follow the normal path; missing/wrong encoding headers, failed requests or body decoding failures fall back to the retained original font URL. A rejected response body is canceled before fallback. If both representations of a required bundled font fail, startup fails explicitly instead of continuing with a missing family; optional system-font behavior is unchanged. The same full font bytes are injected at the same native startup point. This is a delivery adaptation, not a font subset or native editor fork; the distributed vendored source remains hash-verified. Keep the fallback and original files while release activation precedes Next restart.

## Selected upstream backport (release 0.75.1)

The base editor remains the 0.60.0 snapshot at `989cc42c7b01ba001057a7bb22f9b77f483e8e2e`. Only the change to `frontend/src/composables/zetaOfficeImeOverlay.js` from [PR #1275](https://github.com/AI-WorkDeck/aiworkdeck/pull/1275), commit `7726f734791391f8cbb562b0f7ac2f8f837f83e8`, is applied: the focused input displays native preedit text, caret, selection and horizontal scrolling during Chinese composition. `source-manifest.json` records the upstream patch, the original file hash and the backported hash before the later copyright-only update below. This is not a full upgrade to the 0.75 editor. Website runtime/font delivery adapters are unchanged.

The other editor changes in the 0.74-to-0.75 release range are not imported: legal-reference cards require the desktop host's writing configuration and lookup handlers, while slide structure and interaction changes require Impress. This browser workbench currently accepts DOCX only and supplies neither host capability.

## First-party copyright update (2026-11-16)

The AI WorkDeck copyright holder in first-party SPDX headers is now 北京公富信息技术有限公司 (BEIJING GONG FU INFORMATION TECHNOLOGY LIMITED), reflecting the maintainer-confirmed company succession. `source-manifest.json` retains the pinned source revision and backport provenance; `localPatches` records the website change and pre-update hashes, while `files` pins the exact distributed bytes after this copyright-only change. No upstream functionality, third-party copyright or license identifier changed.

## Device keys of the remote page: Orca (MIT)

`src/remote/remote-device.mjs` is the browser side of the "my computers" page (`remote.html`). It is an unchanged copy of `shared/remote-device.mjs` in the [AI WorkDeck core repository](https://github.com/AI-WorkDeck/aiworkdeck) at commit `d9e314dd443551afb71b45d41da00fea533df964` (last changed in `b902254aa6f5bc33f2b7275f91e66533cdf33d49`), and `tests/fixtures/remote-device-vectors.json` are the test vectors that the computer's side is checked against too. Change them there first, then copy them here.

The key handling in that file is ported from [Orca](https://github.com/stablyai/orca), commit [`a4bea46f4157784d25643d6ab25132f5b726e325`](https://github.com/stablyai/orca/tree/a4bea46f4157784d25643d6ab25132f5b726e325), Copyright (c) 2026 Lovecast Inc., MIT:

| Orca | Here |
| --- | --- |
| `web-device-key.ts` | `detectDeviceKeySupport`, `getOrCreateDeviceKey` |
| `web-device-key-store.ts` | `createIndexedDbDeviceKeyStore`, `createMemoryDeviceKeyStore` |
| `device-key-proof.ts` | `decodeCanonicalBase64` |

Changes: JavaScript instead of TypeScript; the key that lives only in page memory and the stored pairing code are left out; one key per account and computer; the message format, the commitment and the comparison code are AI WorkDeck's own. The private key is created as not exportable. The full MIT text is in the file itself and in [Orca](./licenses/Orca-LICENSE.txt).
