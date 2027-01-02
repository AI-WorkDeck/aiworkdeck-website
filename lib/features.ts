// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Which parts of the website the brand offers (features in brand.json). */
import { brand, REPO_URL } from '@/lib/brand';
import { SITE_ID } from '@/lib/site-config';
import { SITE_PRICING } from '@/lib/saas-pricing';

/** Pages written for the default brand: its articles, videos, questions, release notes, product tour and price planner. */
export const MARKETING = brand.features.marketingContent === 'default';
export const DONATIONS = !!brand.features.donations;
/** Star count, repository card, contributors and published accounts; they need the address of the repository. */
export const OPEN_SOURCE_CARDS = !!(brand.features.openSourceCards && REPO_URL);

/** The document editor in the browser was built (/web). */
export const WEB_EDITOR = brand.webEditor;

/** Ask before a text goes to a model that may run abroad (crossBorderConsent, on unless it is switched off). The default brand asks on both sites. */
export const ASKS_CROSS_BORDER = brand.isDefault || (brand.sites[SITE_ID]?.legal.crossBorderConsent ?? true);

/** The public list of AI models and who runs them (/legal/ai-models): the default brand's mainland site. The consent texts link to it. */
export const MODEL_LIST = brand.isDefault && SITE_ID === 'cn';

export const COMMUNITY = !!brand.features.community;
export const CHAT_ROOM = !!brand.features.chatRoom;
export const QUIZ = !!brand.features.quiz;
/** Membership tiers, and the credits they add to a top-up. */
export const MEMBERSHIP_TIERS = !!brand.features.membershipTiers;

/** What this site sells (pricing.json). Without the file: nothing. */
export const SELLS_PRO = !!SITE_PRICING.pro;
export const SELLS_TOP_UP = !!SITE_PRICING.topUp;
const { unlocks = {} } = SITE_PRICING;
export const SELLS_UNLOCKS = Object.keys(unlocks).length > 0;
/** Some sentences name both unlocks. An unlock without a price has no limit in this brand, so nothing is said about it. */
export const SELLS_BOTH_UNLOCKS = !!(unlocks['clipboard.unlimited'] && unlocks['stage.unlimited']);
/** Skills and plugins with a price. */
export const SELLS_ITEMS = !!SITE_PRICING.marketplace;
export const AUTHOR_PERCENT = SITE_PRICING.marketplace?.authorPercent ?? 0;

const LEFT_OUT = [
  ...(MARKETING ? [] : ['/articles', '/videos', '/faq', '/updates', '/workspace', '/deployment', '/guides']),
  ...(OPEN_SOURCE_CARDS ? [] : ['/contributors', '/transparency']),
  ...(SELLS_PRO || SELLS_TOP_UP || SELLS_UNLOCKS ? [] : ['/pricing']),
  ...(QUIZ ? [] : ['/quiz']), ...(MEMBERSHIP_TIERS ? [] : ['/membership']),
  // The notice describes the default brand's own transcription gateway and provider.
  ...(brand.isDefault ? [] : ['/legal/transcription-names']),
];

/** false for a page the brand leaves out; path without language, for example "/faq". The middleware answers 404 for it. */
export function isOffered(path: string): boolean {
  if (/^\/community(\/|$)/.test(path)) return /^\/community\/chat(\/|$)/.test(path) ? CHAT_ROOM : COMMUNITY;
  return !LEFT_OUT.some(p => path === p || path.startsWith(`${p}/`));
}

/** The links whose page exists; links to other websites need an address. */
export function offeredLinks<T extends { href: string }>(links: T[]): T[] {
  return links.filter(({ href }) => href && (!href.startsWith('/') || isOffered(href.replace(/^\/[^/]+/, '').replace(/[?#].*$/, ''))));
}
