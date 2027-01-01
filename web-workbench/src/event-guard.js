// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** The page's own copy of the engine's thread-local "already emptying the call queue" flag
    (executing_system_queue in Emscripten's proxying.c), read from this exact soffice.wasm. */
export const QUEUE_FLAG = {address: 24300, wasm: 'f6804c69ec943a1db11ad4df84590b4ae469c9c0351284e67961127895002853'};

/** Sending an event to the engine locks its call queue, and the first one also allocates memory under that lock. If a
    worker is allocating at that moment, the page waits by emptying the same queue, locks it a second time and freezes
    for good. With the flag set it skips that step and only waits for the memory; the calls it skipped run right after. */
export function guardEvents(engine) {
  const send = engine.__emscripten_run_callback_on_thread;
  if (typeof send !== 'function') throw Error('Expected pinned engine event sender');
  const at = QUEUE_FLAG.address >> 2;
  engine.__emscripten_run_callback_on_thread = (...event) => {
    const before = engine.HEAP32[at];
    engine.HEAP32[at] = 1;
    try { return send(...event); } finally { engine.HEAP32[at] = before; }
  };
}
