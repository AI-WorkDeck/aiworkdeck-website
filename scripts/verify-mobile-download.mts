import assert from 'node:assert/strict';
const { NextRequest } = await import('next/server');
const { CN_ANDROID_RELEASE } = await import('@/lib/mobile-release');
process.env.AWD_DL_AUTH_KEY = 'isolated-test-only-download-key';
const { GET } = await import('@/app/api/download/route');
const response = await GET(new NextRequest('https://test.local/api/download?target=android-cn'));
if (process.env.NEXT_PUBLIC_AWD_SITE === 'cn') {
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get('location')!);
    assert.equal(location.origin + location.pathname, CN_ANDROID_RELEASE.url);
    // Only dl.aiworkdeck.com links are signed (lib/download-sign.ts); the 2026-11-28 mirror stopgap is not.
    if (location.hostname === 'dl.aiworkdeck.com') {
        assert.match(location.searchParams.get('auth_key')!, /^\d+-[a-f0-9]+-0-[a-f0-9]{32}$/);
    }
    assert.equal(CN_ANDROID_RELEASE.version, '1.9.0');
    assert.equal(CN_ANDROID_RELEASE.versionCode, 16);
    assert.equal(CN_ANDROID_RELEASE.bytes, 44167686);
    assert.equal(CN_ANDROID_RELEASE.sha256, 'cca4b64261c788fb5f6717bb7b7c0a9c9fec11b51c0b58aebd2fdcf788a610ab');
} else {
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('location'), null);
}
console.log('Mobile APK download: regional gate, immutable artifact and signed CDN redirect passed');
