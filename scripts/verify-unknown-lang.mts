// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A first path segment that is not one of our languages must give the site's 404, never a 500.
 *
 * Paths the middleware skips (`/foo.png`, `/apple-touch-icon.png`, `/api`, `/apix/...`) reach `app/[lang]`
 * without a language check. The layout calls notFound(), but Next renders the page beside the layout, not after it:
 * the home page read `LOCALE_META['foo.png'].bcp47` and threw a TypeError, and the request sometimes ended as a 500.
 * So every page, and its generateMetadata, checks the language itself. This holds for every `[lang]` folder under
 * app/: each one is listed below. The mobile handoff offers fewer languages; its layout refuses the others.
 *
 * Run in an empty folder (data/ is created in the working directory):
 *   npm run test:unknown-lang
 */
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath } from 'url';

const cwd = process.cwd();
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), 'run in an empty folder');

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(repo, 'app');

function pages(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return pages(full);
        return entry.name === 'page.tsx' ? [full] : [];
    });
}

const is404 = (error: unknown) =>
    error instanceof Error && 'digest' in error && (error as { digest?: unknown }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404';

function langDirs(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (!entry.isDirectory()) return [];
        const full = path.join(dir, entry.name);
        return entry.name === '[lang]' ? [full] : langDirs(full);
    });
}

const { i18n } = await import('@/i18n-config');
const trees = [{ dir: 'app/[lang]', minPages: 40 }, { dir: 'app/mobile-account/[lang]', minPages: 7 }];
const helperLocales: { helper: string; offered: readonly string[] }[] = [
    { helper: 'routeParams', offered: i18n.locales },
    // The closed mobile handoff is written in English and Simplified Chinese only.
    { helper: 'mobileRouteParams', offered: ['en', 'zh'] },
];
assert.deepStrictEqual(
    langDirs(appDir).map(dir => path.relative(repo, dir).split(path.sep).join('/')).sort(),
    trees.map(tree => tree.dir).sort(),
    'every [lang] folder under app/ is listed here',
);

// 1. Every page and generateMetadata reads the language through routeParams(), never straight from params.
//    (Pages pull in client components, so they cannot be imported here; the build check in the report covers rendering.)
const failures: string[] = [];
let total = 0;
const viaHelper = /\brouteParams\(params\)/;
for (const { dir, minPages } of trees) {
    const files = pages(path.join(repo, dir)).sort();
    assert.ok(files.length >= minPages, `expected the ${dir} pages, found ${files.length}`);
    total += files.length;
    for (const file of files) {
        const rel = path.relative(repo, file);
        const src = fs.readFileSync(file, 'utf8');
        if (/await\s+params\b|\buse\(\s*params\s*\)|params\.then\(/.test(src)) failures.push(`${rel}: reads params without routeParams()`);
        if (/\bparams\b/.test(src) && !viaHelper.test(src)) failures.push(`${rel}: uses params but never calls routeParams(params)`);
    }
}

if (!/await mobileRouteParams\(params\)/.test(fs.readFileSync(path.join(repo, 'app/mobile-account/[lang]/layout.tsx'), 'utf8'))) {
    failures.push('app/mobile-account/[lang]/layout.tsx: must refuse other languages through mobileRouteParams()');
}

// 2. Each helper gives the site's 404 for anything it does not offer, and passes the rest through.
type Helper = <P extends { lang: string }>(params: Promise<P>) => Promise<P>;
let helpers: Record<string, unknown> = {};
try {
    helpers = await import('@/lib/route-locale');
} catch (error) {
    failures.push(`lib/route-locale: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
}
for (const { helper, offered } of helperLocales) {
    const check = helpers[helper] as Helper | undefined;
    if (!check) {
        failures.push(`lib/route-locale: no ${helper}()`);
        continue;
    }
    const unknown = ['foo.png', 'api', 'apple-touch-icon.png', 'not-a-lang', '中', 'zh-XX', '', 'constructor', '__proto__'];
    for (const lang of [...unknown, ...i18n.locales.filter(locale => !offered.includes(locale))]) {
        try {
            await check(Promise.resolve({ lang, id: 'x' }));
            failures.push(`${helper} lang=${JSON.stringify(lang)}: accepted`);
        } catch (error) {
            if (!is404(error)) failures.push(`${helper} lang=${JSON.stringify(lang)}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
        }
    }
    for (const lang of offered) {
        assert.deepStrictEqual(await check(Promise.resolve({ lang, id: 'x' })), { lang, id: 'x' }, `${helper} keeps ${lang} and the other segments`);
    }
}

if (failures.length) {
    console.error(`FAIL ${failures.length} problem(s):\n  ${failures.join('\n  ')}`);
    process.exit(1);
}
console.log(`PASS ${total} pages in ${trees.length} [lang] folders check the language first; unknown languages give 404, offered ones pass`);
