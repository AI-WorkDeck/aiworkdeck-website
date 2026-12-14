/** CN signs once; INTL mirrors the same data and localizes only public display. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import AdmZip from 'adm-zip';

const self = fileURLToPath(import.meta.url);
const repo = path.dirname(path.dirname(self));
const mode = process.argv[2];
if (!mode) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'awd-plugin-mirror-'));
    try {
        const cn = path.join(root, 'cn');
        const intl = path.join(root, 'intl');
        fs.mkdirSync(cn); fs.mkdirSync(intl);
        const run = (cwd: string, site: string, action: string) => execFileSync(
            path.join(repo, 'node_modules/.bin/tsx'), ['--tsconfig', path.join(repo, 'tsconfig.json'), self, action],
            { cwd, env: { ...process.env, NEXT_PUBLIC_AWD_SITE: site, AWD_PLUGIN_SIGNING_KEY: '' }, stdio: 'inherit' },
        );
        run(cn, 'cn', 'seed');
        fs.cpSync(path.join(cn, 'data'), path.join(intl, 'data'), { recursive: true });
        fs.copyFileSync(path.join(cn, 'public-key.pem'), path.join(intl, 'public-key.pem'));
        run(intl, 'intl', 'verify');
        run(cn, 'cn', 'verify');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
} else {
    assert.ok(!fs.existsSync('package.json'), 'Use an isolated fixture directory');
    const store = await import('@/lib/plugins-store');
    const signing = await import('@/lib/plugin-signing');
    if (mode === 'seed') {
        const keys = signing.generateKeyPair();
        process.env.AWD_PLUGIN_SIGNING_KEY = keys.privateKeyPem;
        fs.writeFileSync('public-key.pem', keys.publicKeyPem);
        const zip = new AdmZip();
        const files = {
            'manifest.json': JSON.stringify({ id: 'mirror-theme', version: '1.0.2', name: '%plugin.name%', description: '%plugin.desc%', contributes: { themes: [{ id: 'paper', file: 'themes/paper.json' }] } }),
            'themes/paper.json': JSON.stringify({ colors: { 'surface-primary': '#ffffff' } }),
            'l10n/zh-CN.json': JSON.stringify({ 'plugin.name': '极光玻璃', 'plugin.desc': '专注工作皮肤' }),
            'l10n/en-US.json': JSON.stringify({ 'plugin.name': 'Aurora Glass', 'plugin.desc': 'A focus skin' }),
            'l10n/ja-JP.json': JSON.stringify({ 'plugin.name': 'オーロラガラス', 'plugin.desc': '集中できるテーマ' }),
        };
        for (const [name, text] of Object.entries(files)) zip.addFile(name, Buffer.from(text));
        const submitted = store.submitPlugin(zip.toBuffer(), { id: 'mirror-author', username: 'mirror-tester' });
        assert.equal(submitted.error, undefined);
        assert.equal(submitted.plugin?.name, '极光玻璃');
        assert.equal(submitted.plugin?.description, '专注工作皮肤');
        assert.deepEqual(store.approvePlugin('mirror-theme', '1.0.2'), { ok: true });
        // Most official plugins keep a literal Chinese manifest name and translate it in l10n/<locale>.json.
        const literal = (id: string, manifest: Record<string, unknown>, dicts: Record<string, Record<string, string>>) => {
            const z = new AdmZip();
            z.addFile('manifest.json', Buffer.from(JSON.stringify({ id, version: '1.0.0', contributes: { themes: [{ id: 'paper', file: 'themes/paper.json' }] }, ...manifest })));
            z.addFile('themes/paper.json', Buffer.from(JSON.stringify({ colors: { 'surface-primary': '#ffffff' } })));
            for (const [locale, dict] of Object.entries(dicts)) z.addFile(`l10n/${locale}.json`, Buffer.from(JSON.stringify(dict)));
            assert.equal(store.submitPlugin(z.toBuffer(), { id: 'mirror-author', username: 'mirror-tester' }).error, undefined);
            assert.deepEqual(store.approvePlugin(id, '1.0.0'), { ok: true });
        };
        literal('literal-zh', { name: '项目沟通', description: '律所沟通' }, {
            'zh-CN': { 'plugin.name': '项目沟通', 'plugin.description': '律所沟通' },
            'zh-TW': { 'plugin.name': '專案溝通', 'plugin.description': '律所溝通' },
            'en-US': { 'plugin.name': 'Project Chat', 'plugin.description': 'Firm chat' },
        });
        literal('literal-en', { name: 'Event Lead Portal', description: 'Booth leads' }, {
            'zh-CN': { 'plugin.name': '展会线索', 'plugin.description': '展位线索' },
        });
        console.log('PASS CN submit and sign localized plugin with an isolated test key');
    } else {
        const { siteConfig } = await import('@/lib/site-config');
        const entry = store.getPlugin('mirror-theme', '1.0.2')!;
        assert.equal(entry.name, '极光玻璃', 'The mirrored registry must remain the CN original');
        assert.equal(entry.description, '专注工作皮肤');
        assert.equal(process.env.AWD_PLUGIN_SIGNING_KEY, '', 'INTL must not require a signing key');
        const expected = siteConfig.defaultLocale === 'zh'
            ? { name: '极光玻璃', description: '专注工作皮肤' }
            : { name: 'Aurora Glass', description: 'A focus skin' };
        const registryBefore = fs.readFileSync('data/plugins.json');
        const filesBefore = Object.keys(entry.files).map(name => [name, store.readPluginFile(entry.id, entry.version, name)!] as const);
        const { GET } = await import('@/app/api/registry/plugins/route');
        const { NextRequest } = await import('next/server');
        const response = await GET(new NextRequest('http://localhost/api/registry/plugins'));
        assert.equal(response.status, 200);
        const rows = await response.json();
        assert.equal(rows.length, 3);
        const row = (id: string) => rows.find((r: { id: string }) => r.id === id);
        assert.equal(row('mirror-theme').name, expected.name, 'Actual registry API must localize the mirrored CN name');
        assert.equal(row('mirror-theme').description, expected.description);
        const zhLiteral = store.getPlugin('literal-zh', '1.0.0')!;
        const enLiteral = store.getPlugin('literal-en', '1.0.0')!;
        assert.equal(zhLiteral.name, '项目沟通', 'Registry keeps the literal manifest name');
        assert.equal(row('literal-zh').name, siteConfig.defaultLocale === 'zh' ? '项目沟通' : 'Project Chat', 'Registry API translates a literal name for the site language');
        assert.deepEqual(store.getPluginDisplay(zhLiteral, 'en'), { name: 'Project Chat', description: 'Firm chat' }, 'English store shows the package English name');
        assert.deepEqual(store.getPluginDisplay(zhLiteral, 'fr'), { name: 'Project Chat', description: 'Firm chat' }, 'Missing visitor dictionary falls back to English');
        assert.deepEqual(store.getPluginDisplay(zhLiteral, 'zh'), { name: '项目沟通', description: '律所沟通' });
        assert.deepEqual(store.getPluginDisplay(zhLiteral, 'zh-hant'), { name: '專案溝通', description: '律所溝通' });
        assert.deepEqual(store.getPluginDisplay(enLiteral, 'zh'), { name: '展会线索', description: '展位线索' });
        assert.deepEqual(store.getPluginDisplay(enLiteral, 'fr'), { name: 'Event Lead Portal', description: 'Booth leads' }, 'A literal is never replaced by a Chinese fallback');
        assert.deepEqual(store.getPluginDisplay(enLiteral, 'zh-hant'), { name: '展會線索', description: '展位線索' }, 'zh-TW without a zh-TW dictionary converts the zh-CN one, never keeps English (X47)');
        assert.deepEqual(store.getPluginDisplay(entry, 'zh-hant'), { name: '極光玻璃', description: '專注工作皮膚' }, 'zh-TW without a zh-TW dictionary converts the Simplified text (X47)');
        assert.deepEqual(row('mirror-theme').i18n['zh-hant'], { name: '極光玻璃', description: '專注工作皮膚' }, 'Registry entries carry zh-hant display (X47)');
        assert.deepEqual(row('literal-zh').i18n['zh-hant'], { name: '專案溝通', description: '律所溝通' }, 'A package zh-TW dictionary wins');
        const { toZhHant } = await import('@/lib/zh-hant');
        for (const r of rows) if (/[\u4e00-\u9fff]/.test(r.i18n.zh.name)) {
          const h = r.i18n['zh-hant'].name;
          assert.ok(/[\u4e00-\u9fff]/.test(h), `${r.id}: zh-hant name is Chinese when i18n.zh is`);
          assert.equal(toZhHant(h), h, `${r.id}: zh-hant name has no Simplified-only characters`);
        }
        const hantRows = await (await GET(new NextRequest('http://localhost/api/registry/plugins?lang=zh-hant'))).json();
        assert.equal(hantRows.find((r: { id: string }) => r.id === 'mirror-theme').name, '極光玻璃', '?lang=zh-hant serves Traditional in place');
        assert.equal(hantRows.find((r: { id: string }) => r.id === 'literal-en').name, '展會線索', 'English literals with a zh-CN dictionary are shown converted to zh-TW readers');
        assert.deepEqual(store.getPluginDisplay(entry), expected, 'Marketplace display uses the same localized fields');
        assert.deepEqual(store.getPluginDisplay(entry, 'ja'), { name: 'オーロラガラス', description: '集中できるテーマ' });
        assert.deepEqual(store.getPluginDisplay(entry, 'zh'), { name: '极光玻璃', description: '专注工作皮肤' });
        assert.deepEqual(store.getPluginDisplay(entry, 'fr'), { name: 'Aurora Glass', description: 'A focus skin' }, 'Missing preferred dictionary falls back to English');
        for (const language of ['unknown', '../../outside', '/tmp/outside', 'constructor', '__proto__']) {
            assert.deepEqual(store.getPluginDisplay(entry, language), expected, 'Only existing URL locales may select a package dictionary');
        }
        assert.deepEqual(fs.readFileSync('data/plugins.json'), registryBefore);
        for (const [name, bytes] of filesBefore) {
            assert.deepEqual(store.readPluginFile(entry.id, entry.version, name), bytes);
            assert.equal(signing.sha256(bytes), entry.files[name]);
        }
        assert.ok(signing.verifyPayload(store.payloadOf(entry), entry.signature!, fs.readFileSync('public-key.pem', 'utf8')));
        assert.deepEqual(store.getPluginDisplay({ ...entry, id: 'legacy-no-files', name: 'Legacy', description: 'Legacy description' }), { name: 'Legacy', description: 'Legacy description' });
        console.log(`PASS ${process.env.NEXT_PUBLIC_AWD_SITE}: API/display localized; mirrored registry, signed manifest/files and signature unchanged; missing legacy files retain display`);
    }
}
