// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 日志里怎么写一个错误：只写类型和错误码，不写错误文字。错误文字可能带着正在处理的内容，
 * 比如 JSON 解析失败会引用原文开头。用在经手提问、回答和正文的地方。
 */
export function errorKind(e: unknown): string {
  if (!(e instanceof Error)) return typeof e;
  const code = (x: unknown) => { const c = (x as { code?: unknown } | undefined)?.code; return typeof c === 'string' && /^[\w.-]{1,64}$/.test(c) ? c : ''; };
  return [e.name, code(e) || code(e.cause)].filter(Boolean).join(' ');
}
