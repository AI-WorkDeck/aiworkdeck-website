import { brand } from './brand';
import { DOWNLOADS_ORIGIN } from './site-config';

const version = '1.9.0';

/** Signed China Android artifact, verified against mobile CI and the existing download CDN. The default brand's app only. */
export const CN_ANDROID_RELEASE = {
    version,
    versionCode: 16,
    bytes: 44167686,
    sha256: 'cca4b64261c788fb5f6717bb7b7c0a9c9fec11b51c0b58aebd2fdcf788a610ab',
    url: `${DOWNLOADS_ORIGIN}/update/mobile/android/${brand.ids.desktop.artifactBaseName}-${version}-cn.apk`,
} as const;
