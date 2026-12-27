/**
 * W22: every locale gets a translated FAQ with the same structure as the English source.
 *   npx tsx --tsconfig tsconfig.json scripts/verify-faq-locales.mts
 */
import assert from 'node:assert/strict';
const { i18n } = await import('@/i18n-config');
const { communityFaq } = await import('@/lib/community-faq');
const en = communityFaq('en');
let n = 0;
for (const lang of i18n.locales) {
  if (lang === 'en' || lang === 'zh' || lang === 'zh-hant') continue;
  const t = communityFaq(lang);
  assert.notEqual(t.title, en.title, `${lang}: FAQ is translated`);
  for (const k of Object.keys(en) as (keyof typeof en)[]) if (k !== 'sections') assert.ok(typeof t[k] === 'string' && (t[k] as string).trim(), `${lang}: ${k}`);
  assert.equal(t.sections.length, en.sections.length, `${lang}: sections`);
  en.sections.forEach((s, i) => {
    const ts = t.sections[i];
    assert.equal(ts.id, s.id, `${lang}: section ${s.id}`);
    assert.equal(ts.items.length, s.items.length, `${lang}: items in ${s.id}`);
    s.items.forEach((q, j) => {
      const tq = ts.items[j];
      assert.equal(tq.id, q.id, `${lang}: item ${q.id}`);
      assert.ok(tq.q && tq.a && tq.a !== q.a, `${lang}: ${q.id} translated`);
      assert.equal(tq.href ?? null, q.href ? q.href.replace(/^\/en/, `/${lang}`) : null, `${lang}: ${q.id} link stays in the visitor's language`);
      assert.equal((tq.a.match(/\n\n/g) || []).length, (q.a.match(/\n\n/g) || []).length, `${lang}: ${q.id} paragraphs`);
    });
  });
  if (lang !== 'ja') assert.ok(!/[一-鿿]/.test(JSON.stringify(t)), `${lang}: no Chinese characters`);
  n++;
}
// International site: desktop AI goes straight to the provider there, so its answer must not say that content passes through our servers.
if (process.env.NEXT_PUBLIC_AWD_SITE === 'intl') for (const lang of ['zh', 'en'] as const) {
  const answers = communityFaq(lang).sections.flatMap(s => s.items);
  assert.match(answers.find(i => i.id === 'retention')!.a, /直接发送给 OpenRouter|directly to OpenRouter/);
  assert.match(answers.find(i => i.id === 'local-storage')!.a, /几种例外|a few exceptions/);
}
// The other languages say the same: desktop AI goes to OpenRouter, the server logs before 24 December 2026, and the exceptions to local storage.
if (process.env.NEXT_PUBLIC_AWD_SITE === 'intl') {
  const changes = (await import('@/content/faq/international/changes.json')).default as unknown as Record<string, { local: [string, string]; retention: string }>;
  assert.deepEqual(Object.keys(changes).sort(), i18n.locales.filter(l => l !== 'zh' && l !== 'en').sort());
  for (const [lang, { local, retention }] of Object.entries(changes)) {
    const answers = communityFaq(lang as never).sections.flatMap(s => s.items);
    assert.ok(answers.find(i => i.id === 'local-storage')!.a.includes(local[1]), `${lang}: exceptions to local storage`);
    assert.equal(answers.find(i => i.id === 'retention')!.a.split('\n\n')[0], retention, `${lang}: retention`);
    assert.ok(retention.split('OpenRouter').length === 2 && /2026/.test(retention) && /24/.test(retention), `${lang}: route and date`);
  }
}
console.log(`PASS FAQ translated for ${n} locales with the English structure, links and paragraphs`);
