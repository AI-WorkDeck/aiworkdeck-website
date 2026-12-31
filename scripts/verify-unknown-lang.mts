// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A first path segment that is not one of our languages must give the site's 404, never a 500.
 *
 * Paths the middleware skips (`/foo.png`, `/apple-touch-icon.png`, `/api`, `/apix/...`) reach `app/[lang]`
 * without a language check. The layout calls notFound(), but Next renders the page beside the layout, not after it:
 * the home page read `LOCALE_META['foo.png'].bcp47` and threw a TypeError, and the request sometimes ended as a 500.
 * So every page, and its generateMetadata, checks the language itself.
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
const langDir = path.join(repo, 'app', '[lang]');

function pages(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return pages(full);
        return entry.name === 'page.tsx' ? [full] : [];
    });
}

const is404 = (error: unknown) =>
    error instanceof Error && 'digest' in error && (error as { digest?: unknown }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404';

const files = pages(langDir).sort();
assert.ok(files.length > 40, `expected the [lang] pages, found ${files.length}`);

// 1. Every page and generateMetadata reads the language through routeParams(), never straight from params.
//    (Pages pull in client components, so they cannot be imported here; the build check in the report covers rendering.)
const failures: string[] = [];
for (const file of files) {
    const rel = path.relative(repo, file);
    const src = fs.readFileSync(file, 'utf8');
    if (/await\s+params\b|\buse\(\s*params\s*\)|params\.then\(/.test(src)) failures.push(`${rel}: reads params without routeParams()`);
    if (/\bparams\b/.test(src) && !/routeParams\(params\)/.test(src)) failures.push(`${rel}: uses params but never calls routeParams(params)`);
}

// 2. routeParams() gives the site's 404 for anything that is not an offered language, and passes the rest through.
let routeParams: (<P extends { lang: string }>(params: Promise<P>) => Promise<P>) | undefined;
try {
    ({ routeParams } = await import('@/lib/route-locale'));
} catch (error) {
    failures.push(`lib/route-locale: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
}
if (routeParams) {
    const { i18n } = await import('@/i18n-config');
    for (const lang of ['foo.png', 'api', 'apple-touch-icon.png', '中', 'zh-XX', '', 'constructor', '__proto__']) {
        try {
            await routeParams(Promise.resolve({ lang, id: 'x' }));
            failures.push(`routeParams lang=${JSON.stringify(lang)}: accepted`);
        } catch (error) {
            if (!is404(error)) failures.push(`routeParams lang=${JSON.stringify(lang)}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
        }
    }
    for (const lang of i18n.locales) {
        assert.deepStrictEqual(await routeParams(Promise.resolve({ lang, id: 'x' })), { lang, id: 'x' }, `routeParams keeps ${lang} and the other segments`);
    }
}

if (failures.length) {
    console.error(`FAIL ${failures.length} problem(s):\n  ${failures.join('\n  ')}`);
    process.exit(1);
}
console.log(`PASS ${files.length} [lang] pages read the language through routeParams(); unknown languages give 404, offered ones pass`);
