// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export const isFirefox=/\bFirefox\//.test(globalThis.navigator?.userAgent||'');
/** The engine's threads wake each other through Atomics.waitAsync. In Firefox 162 that left load_document unanswered
    in 10 of 16 opens (1 of 16 without it). Where it is missing the engine uses postMessage instead.
    Must run before soffice.js on the page and in every worker. */
export const enginePrelude=isFirefox?'Atomics.waitAsync=undefined;':'';
