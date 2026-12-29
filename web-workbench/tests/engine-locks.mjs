// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Two lock words inside one exact soffice.wasm, used by event-freeze-browser.mjs only. The product does not use them.
    `wasm` is the SHA-256 of the published (Brotli) file, as in asset-manifest.json. Unpacked it is 161,701,962 bytes,
    SHA-256 006bedbef56dd9bd59b5d6c44103d1989b22f634ad72f038254079ca443e0e7e.

    For a new engine, unpack soffice.wasm (`brotli -d`), disassemble it (`wasm-objdump -d`, or wasm2wat) and read two
    exported functions. A lock is a pthread_mutex_t: its lock word is at +4 and holds 10 while it is held.
    - queue: `_emscripten_run_callback_on_thread` passes a constant, the system call queue, to the function that sends
      the call: i32.const 60480896. The queue starts with its mutex, so the lock word is 60480900.
    - memory: `malloc` starts by locking a constant mutex: i32.const 60494096, so the lock word is 60494100.
    Then check in the function that sends the call (do_proxy in Emscripten's proxying.c) that the queue is unlocked before
    anything is allocated, run event-freeze-browser.mjs, and only then write the new values and hash here. */
export const ENGINE_LOCKS={
 wasm:'780ad3d86158baddb094bc2baf6bae89b0b78641b384524a2b513e1b1e10f2db',
 queue:60480900,
 memory:60494100,
};
