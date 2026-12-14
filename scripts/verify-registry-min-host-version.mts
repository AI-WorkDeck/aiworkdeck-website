/** W39. Run from a fresh temporary cwd: only synthetic plugin data is written. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import AdmZip from 'adm-zip';

assert.ok(!fs.existsSync('package.json') && !fs.existsSync('data'), 'Use a fresh temporary cwd');
process.env.AWD_PLUGIN_SIGNING_KEY = String(crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }));
const { submitPlugin, approvePlugin } = await import('@/lib/plugins-store');
const { NextRequest } = await import('next/server');
const { GET } = await import('@/app/api/registry/plugins/route');

function publish(id: string, version: string, extra: Record<string, unknown>) {
    const zip = new AdmZip();
    zip.addFile('manifest.json', Buffer.from(JSON.stringify({
        id, version, name: `Fixture ${id}`, frontendEntry: 'web/index.html', permissions: [], ...extra,
    })));
    zip.addFile('web/index.html', Buffer.from('<p>Fixture</p>'));
    const r = submitPlugin(zip.toBuffer(), { id: 'w39-author', username: 'fixture' });
    assert.ok(r.plugin, r.error);
    const a = approvePlugin(id, version);
    assert.ok(a.ok, a.reason);
}

publish('w39-gated', '1.0.0', { minHostVersion: '0.90.0' });
publish('w39-gated', '1.1.0', { minHostVersion: '0.92.0' });
publish('w39-plain', '1.0.0', {});
publish('w39-bad', '1.0.0', { minHostVersion: 'latest' });

const list = await (await GET(new NextRequest('http://localhost/api/registry/plugins'))).json() as Array<Record<string, unknown>>;
const byId = new Map(list.map(e => [e.id, e]));
assert.equal(byId.get('w39-gated')?.version, '1.1.0');
assert.equal(byId.get('w39-gated')?.minHostVersion, '0.92.0', 'value of the listed (latest) version');
assert.ok(!('minHostVersion' in byId.get('w39-plain')!), 'omitted when the manifest has none');
assert.ok(!('minHostVersion' in byId.get('w39-bad')!), 'omitted when not x.y.z');
console.log('PASS registry minHostVersion: latest version value, omitted when absent or malformed');
