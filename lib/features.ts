// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Which parts of the website the brand offers (features in brand.json). */
import { brand, REPO_URL } from '@/lib/brand';

/** Pages written for the default brand: its articles, videos, questions, release notes, product tour and price planner. */
export const MARKETING = brand.features.marketingContent === 'default';
export const DONATIONS = !!brand.features.donations;
/** Star count, repository card, contributors and published accounts; they need the address of the repository. */
export const OPEN_SOURCE_CARDS = !!(brand.features.openSourceCards && REPO_URL);

/** The document editor in the browser was built (/web). */
export const WEB_EDITOR = brand.webEditor;

const LEFT_OUT = [
  ...(MARKETING ? [] : ['/articles', '/videos', '/faq', '/updates', '/workspace', '/deployment']),
  ...(OPEN_SOURCE_CARDS ? [] : ['/contributors', '/transparency']),
];

/** false for a page the brand leaves out; path without language, for example "/faq". The middleware answers 404 for it. */
export function isOffered(path: string): boolean {
  return !LEFT_OUT.some(p => path === p || path.startsWith(`${p}/`));
}

/** The links whose page exists; links to other websites need an address. */
export function offeredLinks<T extends { href: string }>(links: T[]): T[] {
  return links.filter(({ href }) => href && (!href.startsWith('/') || isOffered(href.replace(/^\/[^/]+/, '').replace(/[?#].*$/, ''))));
}
