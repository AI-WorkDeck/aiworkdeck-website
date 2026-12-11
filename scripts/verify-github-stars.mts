// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// GitHub Star 数（所有者 2026-12-11 恢复）：实时取、短缓存；GitHub API 不通时不显示任何数字（不显示 0）。
// 另验：没有单复数的语言（日/韩/越……）把复数对象写成字符串时，合并后的词典用它，不回退英文。
// 运行：NODE_OPTIONS=--conditions=react-server npx tsx --tsconfig tsconfig.json scripts/verify-github-stars.mts（cwd = 仓库根）
import assert from 'node:assert/strict';

let now = Date.parse('2026-12-11T00:00:00Z');
Date.now = () => now;
let mode: 'fail' | 'ok' = 'fail';
let calls = 0;
globalThis.fetch = (async () => {
    calls++;
    if (mode === 'fail') throw new Error('api.github.com unreachable');
    return new Response(JSON.stringify({ stargazers_count: 201 }), { status: 200 });
}) as typeof fetch;
const settle = () => new Promise(r => setTimeout(r, 10));

const { getGithubStars } = await import('@/lib/github-stars');
const { GET } = await import('@/app/api/github-stars/route');

// 1. API blocked: no number, never 0, page and API both say null
assert.equal(getGithubStars(), null);
await settle();
assert.equal(getGithubStars(), null, 'API down -> no number');
assert.deepEqual(await GET().json(), { stars: null });
const failCalls = calls;

// 2. inside the failure back-off no request storm
now += 60_000;
getGithubStars(); await settle();
assert.equal(calls, failCalls, 'no retry inside 30 min after a failure');

// 3. API back: live count after the back-off
mode = 'ok';
now += 31 * 60_000;
getGithubStars(); await settle();
assert.equal(getGithubStars(), 201);
assert.deepEqual(await GET().json(), { stars: 201 });

// 4. count stays fresh (cached minutes, not hours), and a later failure keeps the last good number
const okCalls = calls;
now += 11 * 60_000;
getGithubStars(); await settle();
assert.equal(calls, okCalls + 1, 'refreshes after 10 min');
mode = 'fail';
now += 11 * 60_000;
getGithubStars(); await settle();
assert.equal(getGithubStars(), 201, 'keeps last good number when GitHub is down');

// 5. labels: plural by count, and plural-less languages keep their own word
const { getDictionary } = await import('@/get-dictionary');
const { plural } = await import('@/lib/plural');
const label = async (l: string, n: number) => plural(l as never, n, (await getDictionary(l as never)).home.ide.facts.stars);
assert.equal(await label('en', 1), 'GitHub star');
assert.equal(await label('en', 201), 'GitHub stars');
assert.equal(await label('ru', 201), 'звезда на GitHub');
assert.equal(await label('ru', 202), 'звезды на GitHub');
assert.equal(await label('ru', 200), 'звёзд на GitHub');
assert.equal(await label('ar', 200), 'نجمة على GitHub');
assert.equal(await label('ja', 201), 'GitHub Stars');
assert.equal(await label('vi', 201), 'Sao GitHub');
assert.equal((await getDictionary('ja' as never)).skillsPage.downloads, 'インストール', 'ja keeps its own word, not English "installs"');

console.log('PASS github stars: live count cached 10 min, no number when GitHub is down, plural labels in every locale');
