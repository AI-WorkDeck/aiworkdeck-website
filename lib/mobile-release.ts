/** Signed China Android artifact, verified against mobile CI and the existing download CDN. */
export const CN_ANDROID_RELEASE = {
    version: '1.7.1',
    versionCode: 13,
    bytes: 43180526,
    sha256: '97a0fe7916233e96bc04cfc2de6ec59f772ddf657953af9cbb52f84830df45c3',
    // 2026-11-28 stopgap (dl certificate expired): Beijing mirror copy, sha256 verified; restore the dl URL after renewal.
    url: 'https://www.aiworkdeck.com/update/desktop/extra/mobile/android/AI-WorkDeck-1.7.1-cn.apk',
} as const;
