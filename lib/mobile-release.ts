import { brand } from './brand';
import { DOWNLOADS_ORIGIN } from './site-config';

const version = '1.10.0';

/** Signed China Android artifact, verified against mobile CI and the existing download CDN. The default brand's app only. */
export const CN_ANDROID_RELEASE = {
    version,
    versionCode: 17,
    bytes: 44725262,
    sha256: '88e7f76131cb006b0d624811e3285edc0bac7691c761dcca99069434ea320252',
    url: `${DOWNLOADS_ORIGIN}/update/mobile/android/${brand.ids.desktop.artifactBaseName}-${version}-cn.apk`,
} as const;
