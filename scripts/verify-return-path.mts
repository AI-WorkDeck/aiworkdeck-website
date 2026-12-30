/** The address after signing in always stays on this site (lib/return-path.ts). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { returnPath } from '../lib/return-path';

const HOME = '/en/account';
for (const origin of ['https://www.workdeck.ai', 'https://www.aiworkdeck.com', 'http://localhost:3000']) {
  const go = (next: unknown) => returnPath(next, origin, HOME);
  for (const ok of ['/en/start', '/web?lang=en', '/web/?lang=en', '/zh/skills/submit?a=1&b=/x#top', '/en/pricing?checkout=pro', '/zh/plugins/%E4%B8%AD', '/a?u=https://other.example/'])
    assert.equal(go(ok), ok, `kept: ${ok}`);
  assert.equal(go('/en/x/../start'), '/en/start');
  const other = ['//other.example', '///other.example', '\\\\other.example', 'https://other.example', 'https:other.example', 'javascript:alert(1)', 'other.example', '', undefined, null, ['/en/a', '/en/b'], 7,
    // Dot segments that leave a path starting with // once the browser has cleaned it
    '/..//other.example', '/%2e%2e//other.example', '/.//other.example'];
  for (const bad of other) assert.equal(go(bad), HOME, `refused: ${JSON.stringify(bad)}`);
  // Whatever comes in, the browser stays here
  const parts = ['/', '//', '.', '..', '%2e', '%2f', 'x', '?', '#', '@', ':', 'other.example', '\\', ';'];
  let seed = 7; const pick = () => parts[(seed = (seed * 48271) % 2147483647) % parts.length];
  for (let i = 0; i < 50_000; i++) {
    const next = '/' + Array.from({ length: 1 + (i % 7) }, pick).join('');
    assert.equal(new URL(go(next), origin).origin, origin, next);
  }
}
const form = fs.readFileSync('app/[lang]/account/AuthForms.tsx', 'utf8');
assert.match(form, /returnPath\(next, window\.location\.origin,/, 'the form uses it');
assert.doesNotMatch(form, /new URL\(next/, 'and has no rule of its own');
console.log('PASS return address after sign-in stays on this site');
