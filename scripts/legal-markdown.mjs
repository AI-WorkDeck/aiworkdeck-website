// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads a legal text of a brand (legal/<site>/<language>/*.md). The format is described in brand/aiworkdeck/legal/README.md
// of the main repo. A file with only a title and paragraphs is fine; everything else is optional.

const CJK = /[\u2e80-\u9fff\uff00-\uffef]/;
/** Joins the lines of one paragraph; Chinese and Japanese take no space at a line break. */
const joinLines = (lines) => lines.reduce((text, line) => (!text ? line : text + (CJK.test(text.at(-1)) && CJK.test(line[0]) ? '' : ' ') + line), '');
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

export function parseLegal(source, file = 'legal text') {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->\n?/g, '');
  const front = /^\s*---\n([\s\S]*?)\n---\n/.exec(text);
  const meta = Object.fromEntries((front?.[1] ?? '').split('\n').filter(Boolean).map((line) => {
    const at = line.indexOf(':');
    const key = line.slice(0, at).trim();
    if (at < 0 || !['eyebrow', 'effective', 'summary', 'contents'].includes(key)) throw new Error(`${file}: unknown line between the --- marks: "${line}". Known: eyebrow, effective, summary, contents`);
    return [key, line.slice(at + 1).trim()];
  }));
  const doc = { eyebrow: meta.eyebrow ?? '', title: '', effectiveLabel: meta.effective ?? '', ...(meta.summary ? { summaryLead: meta.summary } : {}), intro: '', highlightsTitle: '', highlights: [], tocTitle: meta.contents ?? '', sections: [] };
  let blocks = null; // null: before the first "## " heading
  const target = () => {
    if (!blocks) doc.sections.push({ id: 'text', title: '', blocks: (blocks = []) });
    return blocks;
  };
  for (const part of text.slice(front?.[0].length ?? 0).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    // A heading may be followed by text without an empty line.
    const [first, ...rest] = part.split('\n');
    const heading = /^(#{1,2})\s+(.*?)(?:\s+\{(#[\w-]+|highlights)\})?$/.exec(first);
    let lines = part.split('\n').map((l) => l.trim());
    if (heading) {
      const [, level, title, mark] = heading;
      if (level === '#') doc.title = title;
      else if (mark === 'highlights') { doc.highlightsTitle = title; blocks = doc.highlights; } else {
        doc.sections.push({ id: mark?.slice(1) ?? `section-${doc.sections.length + 1}`, title, blocks: (blocks = []) });
      }
      lines = rest.map((l) => l.trim()).filter(Boolean);
      if (!lines.length) continue;
    }
    if (lines.every((l) => l.startsWith('|'))) {
      const [head, , ...rows] = lines.map(cells);
      target().push({ type: 'table', head, rows });
    } else if (lines[0].startsWith('- ')) {
      const items = [];
      for (const l of lines) if (l.startsWith('- ')) items.push([l.slice(2)]); else items.at(-1).push(l);
      if (blocks === doc.highlights) doc.highlights.push(...items.map(joinLines));
      else target().push({ type: 'ul', items: items.map(joinLines) });
    } else if (lines.every((l) => l.startsWith('>'))) target().push({ type: 'callout', text: joinLines(lines.map((l) => l.replace(/^>\s?/, ''))) });
    else if (!blocks && !doc.intro) doc.intro = joinLines(lines);
    else if (blocks === doc.highlights) throw new Error(`${file}: the highlights hold a list only, found "${lines[0].slice(0, 60)}"`);
    else target().push({ type: 'p', text: joinLines(lines) });
  }
  if (!doc.title) throw new Error(`${file}: the first line must be the title, "# ..."`);
  return doc;
}

/** The Markdown form of a document. */
export function renderLegal(doc) {
  const cell = (c) => c.replace(/\|/g, '\\|');
  const row = (r) => `| ${r.map(cell).join(' | ')} |`;
  const block = (b) => (b.type === 'ul' ? b.items.map((i) => `- ${i}`).join('\n') : b.type === 'callout' ? `> ${b.text}`
    : b.type === 'table' ? [row(b.head), `|${' --- |'.repeat(b.head.length)}`, ...b.rows.map(row)].join('\n') : b.text);
  return `${[
    ['---', `eyebrow: ${doc.eyebrow}`, `effective: ${doc.effectiveLabel}`, ...(doc.summaryLead ? [`summary: ${doc.summaryLead}`] : []), `contents: ${doc.tocTitle}`, '---'].join('\n'),
    `# ${doc.title}`, doc.intro,
    ...(doc.highlights.length ? [`## ${doc.highlightsTitle} {highlights}`, doc.highlights.map((h) => `- ${h}`).join('\n')] : []),
    ...doc.sections.flatMap((s) => [`## ${s.title} {#${s.id}}`, ...s.blocks.map(block)]),
  ].join('\n\n')}\n`;
}
