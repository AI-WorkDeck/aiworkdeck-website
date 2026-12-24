// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The look of the brand being built: colours, fonts and pictures. Called by scripts/brand.mjs.
//
//   app/brand.generated.css      colours and fonts of another brand; empty for the default brand, whose look is globals.css
//   brand-assets/                logo.png and og.png, served by app/brand/*, and the font files
//   app/icon.png, favicon.ico    the browser icon
//
//   node scripts/brand-look.mjs --check   the colours in globals.css are those of the default brand's palette
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOT, ensureBrandKit } from './fetch-brand-kit.mjs';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (channels) => `#${channels.map((c) => Math.round(c).toString(16).padStart(2, '0').toUpperCase()).join('')}`;
/** A colour moved towards white by t (0 to 1). */
const lighter = (color, t) => hex(rgb(color).map((c) => c + (255 - c) * t));

/** The website may have its own palette (palette.web); a brand without one uses the main roles. */
function roles(palette) {
  const { light: L, dark } = (palette.web ?? palette).roles;
  return { L, D: dark ?? { bg: L.text, surface: L.text, text: L.surface, 'text-2': L['surface-3'], 'text-3': L['border-strong'], accent: L['accent-hover'], 'accent-text': L.mint } };
}

/** Variables of globals.css that follow from palette roles one to one. */
function roleVariables(palette) {
  const { L, D } = roles(palette);
  return {
    '--king-forest': L.accent, '--king-forest-darker': L['accent-hover'], '--king-forest-lighter': D.accent, '--king-forest-lightest': L['accent-soft'],
    '--king-mint': L.mint, '--king-mint-lighter': lighter(L.mint, 0.28), '--king-mint-lightest': L['accent-soft'], '--king-bamboo': L.bamboo,
    '--king-gold': L.gold, '--king-gold-line': L['gold-line'], '--king-gold-text': L['gold-text'], '--king-gold-soft': L['gold-soft'],
    '--neutral-white': L.surface, '--neutral-dark-bg': D.surface, '--neutral-gray-dark': L.text, '--neutral-gray-medium': L['text-2'],
    '--neutral-gray-faint': L['text-3'], '--neutral-gray-light': L['surface-3'], '--neutral-gray-pale': L.bg,
    '--border-strong': L['border-strong'], '--accent-hover': L['accent-hover'],
    '--danger': L.danger, '--danger-text': L['danger-text'], '--danger-soft': L['danger-soft'], '--warning-text': L['warning-text'], '--warning-soft': L['warning-soft'],
  };
}

/** The website's further colours. The default brand has values of its own for them in globals.css. */
function furtherVariables(palette) {
  const { L, D } = roles(palette);
  const glow = [0.45, 0, 0.65, 0.8, 0.8, 0.2, 0.1, 0, 0.5, 0.65, 0.45, 0.85, 0.9, 0.65, 0.8, 0.35];
  return {
    '--paper': L.bg, '--ink': L.text, '--ink-body': L['text-2'], '--ink-muted': L['text-2'], '--pine': L.accent, '--pine-deep': L['accent-hover'],
    '--gx-white': '#FFFFFF', '--gx-ink': L.text, '--gx-ti': L['text-2'], '--gx-ti-2': L['text-2'], '--gx-air': L.bg, '--gx-hairline': L.border,
    '--gx-green': L.accent, '--gx-green-deep': L['accent-hover'], '--gx-green-mid': L.accent, '--gx-blue': L.accent,
    '--gx-bar-top': L.surface, '--gx-bar-bottom': L['surface-2'], '--gx-bar-dot': L.border,
    '--gx-btn-light': L['surface-2'], '--gx-btn-light-text': L.text, '--gx-btn-top': L.accent, '--gx-btn-bottom': L['accent-hover'], '--gx-on-dark': D.text,
    '--gx-open-bg': D.bg, '--gx-open-title': D.text, '--gx-open-text': D.text, '--gx-open-body': D['text-2'], '--gx-open-label': D['text-3'],
    '--gx-open-accent': D['accent-text'], '--gx-open-code': D['accent-text'],
    ...Object.fromEntries(glow.map((t, i) => [`--glow-${i + 1}`, rgb(lighter(L.accent, t)).join(' ')])),
  };
}

/** The browser workbench has its own variables (web-workbench/src/tokens.css). */
export function workbenchColours(palette) {
  const { L } = roles(palette);
  return {
    '--bg': L.bg, '--panel': L.bg, '--panel-elevated': L.surface, '--panel-muted': L['surface-2'], '--panel-hover': L['surface-2'],
    '--border': L['border-subtle'], '--border-strong': L.border, '--text': L.text, '--text-soft': L['text-2'], '--text-faint': L['text-3'], '--heading': L.text,
    '--accent': L.accent, '--accent-strong': L['accent-hover'], '--accent-soft': L['accent-soft'], '--success-text': L.accent,
    '--danger': L.danger, '--danger-text': L['danger-text'], '--danger-surface': L['danger-soft'], '--warning': L['warning-text'], '--warning-surface': L['warning-soft'],
  };
}

function css({ isDefault, palette, theme }) {
  if (isDefault) return '';
  const { fonts, gradients = {} } = theme;
  const sans = fonts.web?.sans ?? fonts.sans;
  const display = fonts.web?.display ?? fonts.serif;
  const block = (selector, values) => `${selector} {\n${Object.entries(values).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
  return [
    ...(fonts.files ?? []).map((f) => block('@font-face', {
      'font-family': `'${f.family}'`, src: `url('../brand-assets/${f.src}')`, 'font-weight': f.weight, 'font-style': f.style ?? 'normal', 'font-display': 'swap',
      ...(f.unicodeRange ? { 'unicode-range': f.unicodeRange } : {}),
    })),
    // html:root is stronger than the :root of our stylesheets, whatever order the bundler gives them.
    block('html:root', { ...roleVariables(palette), ...furtherVariables(palette), '--font-mono': fonts.web?.mono ?? fonts.mono }),
    // Stronger than the classes that next/font puts on <body>.
    block('body.site-shell', { '--font-interface': sans, '--font-display-serif': display, '--font-display-serif-cjk': display, 'font-family': 'var(--font-interface)' }),
    ...(gradients.hero ? [block('body .gx-air', { background: gradients.hero }), block('body .gx-aurora', { display: 'none' })] : []),
  ].join('\n');
}

/** An .ico file with PNG entries. */
function ico(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at); head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8); head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map((e) => e.png)]);
}

/** The mark for the corner of the browser editor, 96 pixels wide, as an address that holds the picture itself. */
export async function workbenchMark(loaded, assetPath) {
  const { default: sharp } = await import('sharp');
  const png = await sharp(assetPath(loaded, 'logo.mark'), { density: 300 }).resize(96, 96, { fit: 'contain', background: '#00000000' }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

async function logoPicture(from, to) {
  if (from.endsWith('.png')) return fs.copyFileSync(from, to);
  const { default: sharp } = await import('sharp');
  await sharp(from, { density: 300 }).resize({ height: 274 }).png().toFile(to);
}

async function pictures(loaded, assetPath) {
  const { default: sharp } = await import('sharp');
  const at = (...p) => path.join(ROOT, ...p);
  const need = (key) => {
    const file = assetPath(loaded, key);
    if (!file) throw new Error(`Name a picture as assets.${key} in ${path.join(loaded.dir, 'brand.json')}`);
    if (!fs.existsSync(file)) throw new Error(`The picture ${file} does not exist. It is named as assets.${key} in brand.json`);
    return file;
  };
  const lockup = need('logo.lockup');
  fs.rmSync(at('brand-assets'), { recursive: true, force: true });
  fs.mkdirSync(at('brand-assets/fonts'), { recursive: true });
  for (const f of loaded.theme.fonts.files ?? []) fs.copyFileSync(path.join(loaded.dir, f.src), at('brand-assets', f.src));

  await logoPicture(lockup, at('brand-assets/logo.png'));

  const og = assetPath(loaded, 'art.og');
  if (og) fs.copyFileSync(og, at('brand-assets/og.png'));
  else {
    const { L } = roles(loaded.palette);
    const logo = await sharp(lockup, { density: 300 }).resize({ width: 760, height: 330, fit: 'inside' }).png().toBuffer();
    await sharp({ create: { width: 1200, height: 630, channels: 3, background: L.bg } }).composite([{ input: logo }]).png().toFile(at('brand-assets/og.png'));
  }

  if (loaded.isDefault) {
    for (const f of ['icon.png', 'favicon.ico']) fs.copyFileSync(at('design/icons', f), at('app', f));
    return;
  }
  const mark = need('logo.mark');
  const square = (size) => sharp(mark, { density: 300 }).resize(size, size, { fit: 'contain', background: '#00000000' }).png().toBuffer();
  fs.writeFileSync(at('app/icon.png'), await square(512));
  fs.writeFileSync(at('app/favicon.ico'), ico(await Promise.all([16, 32, 48, 64].map(async (size) => ({ size, png: await square(size) })))));
}

export async function writeLook(loaded, assetPath, logos) {
  fs.writeFileSync(path.join(ROOT, 'app/brand.generated.css'), css(loaded));
  await pictures(loaded, assetPath);
  fs.mkdirSync(path.join(ROOT, 'brand-assets/logo'), { recursive: true });
  for (const [lang, file] of logos) await logoPicture(file, path.join(ROOT, 'brand-assets/logo', `${lang}.png`));
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--check')) {
  const { loadBrand, DEFAULT_BRAND_DIR } = await import(pathToFileURL(path.join(ensureBrandKit(), 'brand/tools/lib/brand.mjs')));
  const expected = roleVariables(loadBrand({ dir: DEFAULT_BRAND_DIR }).palette);
  const globals = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const wrong = Object.entries(expected).flatMap(([name, value]) => {
    const found = [...globals.matchAll(new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`, 'g'))].at(-1)?.[1];
    return found?.toUpperCase() === value.toUpperCase() ? [] : [`${name}: globals.css has ${found}, the palette gives ${value}`];
  });
  if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
  console.log(`globals.css has the ${Object.keys(expected).length} palette colours of the default brand`);
}
