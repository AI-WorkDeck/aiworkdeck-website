# China Android download publication (#1672 / #1673)

The China `/start` page now offers a native Android APK, without requiring website login. `/api/download?target=android-cn` uses the existing `dl.aiworkdeck.com` type-A URL signing route; international deployments reject this China-only target. This is a new entry, not an upgrade of a previously published APK URL. No new CDN, bucket or credential is introduced.

Release: 1.4.0 (code 7), package `com.aiworkdeck.mobile.cn`, minimum Android 10 (API 29), 42,215,169 bytes. SHA256: `b4180656fe51e260afc5a994fad22bd0b1ee76fe49b2f004c5c39fb2bc6de8f8`. Signing certificate SHA256: `6f1c370709491cc7ecbfa2d20b7968817bbdebb6d395d0dcf143fc39a5f013df`.

Immutable object: `oss://awd-downloads/update/mobile/android/AI-WorkDeck-1.4.0-cn.apk`. Source mobile commit starts `9d3dab5`; the Android app subtree is unchanged at final mobile source `56636bd`. Existing scoped OSS credentials stay in Beijing `/etc/aiworkdeck/mirror-sync.env`; CDN signing credentials stay in website `.env.local`. Never store credentials here.

Update 2026-12-26: 1.10.0 (code 17), 44,725,262 bytes, SHA256 `88e7f76131cb006b0d624811e3285edc0bac7691c761dcca99069434ea320252`, same signing certificate (SHA-256 `6f1c3707…013df`); object `oss://awd-gf-downloads/update/mobile/android/AI-WorkDeck-1.10.0-cn.apk` from mobile release build `5cdf77a` (CI run 51355635183, artifact cn-release-apk). Checked on an emulator before release: sign-in, Assistants area, opening a decision item. 1.9.0 object kept.

Update 2026-12-23 (dev-board#2598): 1.9.0 (code 16), 44,167,686 bytes, SHA256 `cca4b64261c788fb5f6717bb7b7c0a9c9fec11b51c0b58aebd2fdcf788a610ab`, same signing certificate; object `oss://awd-gf-downloads/update/mobile/android/AI-WorkDeck-1.9.0-cn.apk` (bucket moved to the Gongfu account 2026-12-21) from mobile release build `5fc409a` (android-release run 50622966689). The URL returns to signed `dl.aiworkdeck.com` (certificate renewed to 2027-03-21), ending the 2026-11-28 mirror stopgap. 1.7.x objects kept.

Update 2026-11-10: 1.6.1 (code 10), 42,460,925 bytes, SHA256 `ddfe4f7289c35f3e5214fa75b16603e9bdda67273cc1eed385af7b812248cd9f`, same signing certificate; object `oss://awd-downloads/update/mobile/android/AI-WorkDeck-1.6.1-cn.apk` from mobile release build `561531b` (android-release run 42837162311). 1.6.0 object kept.

Update 2026-11-09: 1.6.0 (code 9), 42,428,161 bytes, SHA256 `ca09e31c98b2281a9defec0f41bcf6c76472af35dc4aeabcd82cb566a04383f9`, same signing certificate; object `oss://awd-downloads/update/mobile/android/AI-WorkDeck-1.6.0-cn.apk` from mobile release build `a17bd1e` (android-release run 42622245977). 1.4.0 object kept.

Publication order: validate signature/version/source and full file hash; confirm the versioned object is absent; upload and verify origin readback; only then activate the website source exposing the link. Verify the live China redirect and full CDN bytes; verify the international target remains unavailable. Keep previous versioned artifacts. Test with `NEXT_PUBLIC_AWD_SITE=cn` and `intl`, `NODE_OPTIONS=--conditions=react-server`, running `scripts/verify-mobile-download.mts` from a fresh temporary directory. This contract test does not download a real APK or simulate installation.
