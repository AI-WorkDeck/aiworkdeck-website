// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The page "my computers" (/web/remote, dev-board#1918) stays out of reach while the remote workbench is off,
 * and nothing on the website leads to it.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/verify-remote-page-switch.mts
 *
 * With the address of a running site as argument it also asks that site, which must have the switch off:
 *   npx tsx --tsconfig tsconfig.json scripts/verify-remote-page-switch.mts http://127.0.0.1:3000
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { NextRequest } from 'next/server';
import nextConfig from '@/next.config';
import { config, middleware } from '@/middleware';

const PAGE = ['/web/remote', '/web/remote/', '/web/remote.html', '/web/remote.html/', '/web/%72emote', '/web/remote%2Ehtml',
    '/web/remote%2F', '/web//remote.html', '/web/Remote.html', '/web/remote?lang=en', '/web/remote.html?site=other'];
const OTHER = ['/web', '/web/', '/web/index.html', '/web/remotely'];
const matcher = new RegExp(`^${config.matcher[0]}$`);
const rewrite = (path: string) => middleware(new NextRequest(new URL(path, 'http://site.test')))!.headers.get('x-middleware-rewrite');

for (const value of [undefined, '', '0', 'true']) {
    if (value === undefined) delete process.env.AWD_REMOTE_WORKBENCH_ENABLED; else process.env.AWD_REMOTE_WORKBENCH_ENABLED = value;
    for (const path of PAGE) {
        assert.ok(matcher.test(new URL(path, 'http://site.test').pathname), `${path}: the middleware must see it`);
        assert.match(rewrite(path) ?? '', /\/not-offered(\?|$)/, `${path} must be a 404 with the switch at ${value}`);
    }
    for (const path of OTHER) assert.equal(rewrite(path), null, `${path} is not the remote page`);
}
process.env.AWD_REMOTE_WORKBENCH_ENABLED = '1';
for (const path of [...PAGE, ...OTHER]) assert.equal(rewrite(path), null, `${path} is served with the switch on`);

const resolved = (nextConfig as { default?: typeof nextConfig }).default ?? nextConfig;
const rewrites = await resolved.rewrites!() as Array<{ source: string; destination: string }>;
assert.deepEqual(rewrites.filter(rule => rule.destination.includes('remote')), [{ source: '/web/remote', destination: '/web/remote.html' }]);

// No way in: outside the page itself the address may only be in the files that keep it closed, and in documents.
const root = new URL('..', import.meta.url);
const found = execFileSync('git', ['grep', '-lE', 'web/remote|remote\\.html', '--', 'app', 'components', 'lib', 'dictionaries', 'content', 'public', 'middleware.ts', 'next.config.ts', 'web-workbench/index.html', 'web-workbench/src'],
    { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(name => !name.startsWith('web-workbench/src/remote/'));
assert.deepEqual(found.sort(), ['lib/web-agent-session.ts', 'middleware.ts', 'next.config.ts'], 'the website must not link to the remote page');

const site = process.argv[2];
if (site) {
    for (const path of PAGE) {
        const answer = await fetch(new URL(path, site));
        assert.ok(answer.status === 404 || answer.status === 400, `${site}${path} answers ${answer.status}`);
        assert.ok(!(await answer.text()).includes('/web/assets/remote'), `${path} must not hold the page`);
    }
}
console.log(`remote page switch: ok${site ? ` (also on ${site})` : ''}`);
