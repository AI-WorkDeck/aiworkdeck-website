// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export const isFirefox=/\bFirefox\//.test(globalThis.navigator?.userAgent||'');
/** Runs on the page before soffice.js, never in the workers. In Firefox 162 the page's own Atomics.waitAsync can miss
    an answer and leave load_document hanging. Without it the engine posts to the page instead. The workers keep it:
    without it they reach each other only through the page, which may itself be waiting for them. */
export const enginePrelude=isFirefox?'Atomics.waitAsync=undefined;':'';
