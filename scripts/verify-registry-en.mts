/**
 * W40 / X34 / W41: English in the skill and plugin registries, publisher accounts for official skills,
 * developer samples unlisted. Run from a fresh temporary cwd (synthetic data only):
 *   cd "$(mktemp -d)" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-registry-en.mts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';

assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh temporary cwd');
process.env.AWD_PLUGIN_SIGNING_KEY = String(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }));

const { createUser } = await import('@/lib/users');
const { user: owner } = await createUser({ username: 'fixture-owner', email: 'owner@example.test', password: 'test-password-only', displayName: 'Fixture Person' });
const { user: ops } = await createUser({ username: 'legal-ops', email: 'ops@example.test', password: 'test-password-only', displayName: '法务运营组' });
if (!owner || !ops) throw new Error('fixture users not created');
const publisher = ops;

const now = new Date().toISOString();
const skill = (id: string, name: string, authorId: string) => ({
  id, name, description: `${name}的说明`, icon: '◆', version: '1.0.0', triggers: [`${name}触发`], allowedTools: [], prompt: id === 'community-only' ? 'Answer in English.' : '你是一名律师。',
  authorId, downloads: 0, createdAt: now, updatedAt: now,
});
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync(path.join('data', 'skills.json'), JSON.stringify([
  skill('contract-risk-review', '合同红线审查', ops.id),       // curated English copy, curator account
  skill('li-hun-xie-yi-shu-qi-cao', '离婚协议书起草', owner.id), // official skill submitted from a personal account (W41)
  skill('community-only', '社区投稿', owner.id),                // no curated copy
]));

const skills = await import('@/app/api/registry/skills/route');
const { NextRequest } = await import('next/server');
const plain = await (await skills.GET(new NextRequest('http://localhost/api/registry/skills'))).json() as Array<any>;
const by = (list: Array<any>) => new Map(list.map(e => [e.id, e]));
const s = by(plain);

// Default output keeps the canonical Chinese text (older desktops parse it as before).
assert.equal(s.get('contract-risk-review').name, '合同红线审查');
assert.equal(s.get('contract-risk-review').i18n.en.name, 'Contract Red-Line Review', 'curated skill carries i18n.en');
assert.ok(s.get('contract-risk-review').i18n.en.triggers.length > 0, 'i18n.en has triggers');
assert.equal(s.get('contract-risk-review').i18n.en.authorDisplayName, 'Legal Ops', 'i18n.en carries the curator English name');
assert.ok(s.get('contract-risk-review').i18n['zh-hant'], 'zh-hant still present');
assert.ok(!('en' in s.get('community-only').i18n), 'no curated copy -> no i18n.en');
assert.equal(s.get('contract-risk-review').contentLanguage, 'zh', 'Chinese prompt -> contentLanguage zh, even with i18n.en');
assert.ok(!('contentLanguage' in s.get('community-only')), 'no Chinese in the prompt -> omitted');
// W41: the official skill is shown under the publisher account, never the submitter.
assert.equal(s.get('li-hun-xie-yi-shu-qi-cao').author, 'legal-ops');
assert.equal(s.get('li-hun-xie-yi-shu-qi-cao').authorDisplayName, '法务运营组');
assert.ok(!JSON.stringify(s.get('li-hun-xie-yi-shu-qi-cao')).includes('Fixture Person'), 'submitter display name never exposed for W41 skills');
assert.equal(s.get('community-only').authorDisplayName, 'Fixture Person', 'community skills keep their author');

const en = by(await (await skills.GET(new NextRequest('http://localhost/api/registry/skills?lang=en'))).json());
assert.equal(en.get('contract-risk-review').name, 'Contract Red-Line Review', '?lang=en serves English in place');
assert.equal(en.get('contract-risk-review').authorDisplayName, 'Legal Ops');
assert.equal(en.get('li-hun-xie-yi-shu-qi-cao').name, 'Divorce Agreement Drafter');
assert.equal(en.get('community-only').name, '社区投稿', 'uncurated entries fall back to the original');

const bundle = await import('@/app/api/registry/skills/[id]/bundle/route');
const b = await (await bundle.GET(new NextRequest('http://localhost/x'), { params: Promise.resolve({ id: 'li-hun-xie-yi-shu-qi-cao' }) } as any)).json();
assert.match(b.files['skill.yml'], /legal-ops/, 'installed skill.yml names the publisher');
assert.doesNotMatch(b.files['skill.yml'], /fixture-owner/);

// Plugins: curated English for a Chinese-only package, developer sample unlisted.
const { submitPlugin, approvePlugin } = await import('@/lib/plugins-store');
function publish(id: string, name: string, description: string) {
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ id, version: '1.0.0', name, description, frontendEntry: 'web/index.html', permissions: [] })));
  zip.addFile('web/index.html', Buffer.from('<p>Fixture</p>'));
  const r = submitPlugin(zip.toBuffer(), { id: publisher.id, username: publisher.username });
  assert.ok(r.plugin, `${id}: ${r.error} ${r.detail ?? ''}`);
  const a = approvePlugin(id, '1.0.0');
  assert.ok(a.ok, a.reason);
}
publish('due-diligence', '尽调报告', '尽调底稿入库整理');
publish('hello-plugin', 'Hello 示例插件', '演示插件规范');
publish('english-plugin', 'English Plugin', 'Already in English');

const plugins = await import('@/app/api/registry/plugins/route');
const p = by(await (await plugins.GET(new NextRequest('http://localhost/api/registry/plugins'))).json());
assert.ok(!p.has('hello-plugin'), 'developer sample is not listed');
assert.equal(p.get('due-diligence').i18n.en.name, 'Due Diligence Report', 'Chinese-only package gets curated i18n.en');
assert.equal(p.get('due-diligence').name, '尽调报告', 'curated English stays in i18n.en; base fields keep the package text on both sites');
assert.equal(p.get('english-plugin').i18n.en.name, 'English Plugin');
assert.deepEqual(p.get('due-diligence').i18n.zh, { name: '尽调报告', description: '尽调底稿入库整理' }, 'every entry carries canonical Simplified i18n.zh');
assert.ok([...p.values()].every(e => e.i18n.zh && e.i18n['zh-hant']), 'i18n.zh on every plugin entry');
assert.equal(p.get('due-diligence').contentLanguage, 'zh', 'Chinese-only plugin marked contentLanguage zh');
assert.ok(!('contentLanguage' in p.get('english-plugin')), 'unlisted plugins carry no contentLanguage');
const pe = by(await (await plugins.GET(new NextRequest('http://localhost/api/registry/plugins?lang=en'))).json());
assert.equal(pe.get('due-diligence').name, 'Due Diligence Report', '?lang=en serves English in place');

const { listStorePlugins } = await import('@/lib/store-plugins');
const store = listStorePlugins('en');
const dd = store.find(x => x.id === 'due-diligence')!;
assert.equal(dd.name, 'Due Diligence Report', 'English store card');
assert.equal(dd.chineseOnly, false, 'no "Chinese only" tag once English exists');
assert.equal(listStorePlugins('zh').find(x => x.id === 'due-diligence')!.name, '尽调报告', 'Chinese visitors keep the package text');
console.log('PASS registry English (W40/X34) + publisher accounts (W41) + developer sample unlisted');
