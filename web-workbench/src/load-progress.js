// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Counts decoded resource content, never Content-Length (compressed wire bytes).
// `skipped` resources are never requested by this boot: they count as done and stay out of the total.
export function createLoadProgress(sizes, emit, now = () => performance.now(), skipped = []) {
  const entries = new Map(Object.entries(sizes).map(([name, size]) => [name, {size, loaded: 0, complete: false}]));
  if (entries.size !== 6 || ![...entries.values()].every(item => Number.isSafeInteger(item.size) && item.size > 0) ) throw Error('Invalid resource sizes');
  for (const name of skipped) entries.set(name, {size: 0, loaded: 0, complete: true});
  const total = [...entries.values()].reduce((sum, item) => sum + item.size, 0);
  let last = -Infinity, reliable = true;
  function publish(force = false) {
    const time = now();
    if (!force && time - last < 100) return;
    last = time;
    const values = [...entries.values()];
    try { emit({version: 1, loaded: values.reduce((sum, item) => sum + item.loaded, 0), total, reliable, completed: values.filter(item => item.complete).length}); } catch { /* Telemetry cannot fail resource loading. */ }
  }
  publish(true);
  return (response, name) => {
    const item = entries.get(name);
    if (!item || !response.body) return response;
    const reader = response.body.getReader();
    let received = 0, cancelled = false;
    const body = new ReadableStream({
      async pull(controller) {
        try {
          const {done, value} = await reader.read();
          if (cancelled) return;
          if (done) {
            item.complete = true;
            if (received !== item.size) reliable = false;
            reader.releaseLock(); controller.close(); publish(true); return;
          }
          received += value.byteLength;
          if (received > item.size) reliable = false;
          item.loaded = Math.max(item.loaded, Math.min(received, item.size));
          controller.enqueue(value); publish();
        } catch (error) { if (!cancelled) { reader.releaseLock(); controller.error(error); publish(true); } }
      },
      async cancel(reason) { cancelled = true; try { await reader.cancel(reason); } finally { reader.releaseLock(); } },
    }, {highWaterMark: 0});
    return new Response(body, {status: response.status, statusText: response.statusText, headers: response.headers});
  };
}
const FONT_FILES = {sans: 'cjk-sans-faces.ttc', serif: 'cjk-serif-faces.ttc', kai: 'cjk-kai.ttf', fangsong: 'cjk-fangsong.ttf'};
/** Fonts left out by ?fonts=… (bundled-fonts.js); without the parameter every font is loaded. */
export function skippedFonts(search) {
  const wanted = new URLSearchParams(search).get('fonts')?.split(',').map(name => name.trim());
  return wanted ? Object.keys(FONT_FILES).filter(name => !wanted.includes(name)).map(name => FONT_FILES[name]) : [];
}
let track;
export function configureBootProgress(sizes) {
  track = createLoadProgress(sizes, progress => parent.postMessage({__lo: 'lo-relay', type: 'boot-progress', ...progress}, location.origin), undefined, skippedFonts(location.search));
}
export function trackResourceResponse(response, name) { return track ? track(response, name) : response; }
