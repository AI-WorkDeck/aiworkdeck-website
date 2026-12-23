// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/** Emails a brand brings itself: templates/email/<name>.<language>.html, listed in brand/templates.md of the main repo. */
import { i18n } from '@/i18n-config';
import { brandText } from '@/lib/brand-text';
import generated from './brand-mail.generated.json';

export type MailName = 'sign-in-code' | 'password-reset-code' | 'review-result' | 'new-comment' | 'new-reply' | 'badge-awarded';
export interface MailTemplate { name: MailName; vars: Record<string, string> }

const templates = generated as Partial<Record<string, Record<string, string>>>;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };

/** The plain-text part of a template. */
function plainText(html: string): string {
  let text = html.replace(/<title>[\s\S]*?<\/title\s*>/i, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li|tr)\s*>/gi, '\n');
  for (let before = ''; before !== text;) { before = text; text = text.replace(/<[^>]*>/g, ''); }
  return `${text.replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, e => ENTITIES[e]).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim()}\n`;
}

/** The brand's own mail, or null: then the built-in text is sent. A template without a <title> keeps the built-in subject. */
export function brandMail({ name, vars }: MailTemplate): { subject?: string; html: string; text: string } | null {
  const own = templates[name];
  const lang = own && [i18n.defaultLocale, 'en', 'zh', ...Object.keys(own)].find(l => own[l]);
  if (!lang) return null;
  const html = brandText(own[lang], lang);
  const fill = (text: string, safe: (s: string) => string) => text.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? safe(vars[key]) : all));
  const raw = (s: string) => s;
  const title = /<title>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1].trim();
  return { ...(title ? { subject: fill(title, raw) } : {}), html: fill(html, escapeHtml), text: fill(plainText(html), raw) };
}
