// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { toBaseLocale, type Locale } from '@/i18n-config';
import { brand } from '@/lib/brand';
import { SITE_ID } from '@/lib/site-config';

/**
 * 服务条款、隐私政策和手机隐私政策的 18 种译文有没有跟上中英文新文字。
 * false：这些语言的页面直接显示英文（繁体显示简体），页顶用访问者的语言说明；译文核对完改成 true。
 */
export const LEGAL_TRANSLATIONS_READY: boolean = false;

/** 国内站：[本页以英文显示, 以中文版为准] */
const CN_NOTES: Partial<Record<Locale, [string, string]>> = {
    ja: ["このページは英語で表示しています。", "中国語版が優先されます。"],
    ko: ["이 페이지는 영어로 표시됩니다.", "중국어본이 우선합니다."],
    fr: ["Cette page est affichée en anglais.", "La version chinoise prévaut."],
    de: ["Diese Seite wird auf Englisch angezeigt.", "Maßgeblich ist die chinesische Fassung."],
    es: ["Esta página se muestra en inglés.", "Prevalece la versión en chino."],
    it: ["Questa pagina è mostrata in inglese.", "Prevale la versione cinese."],
    pt: ["Esta página é apresentada em inglês.", "Prevalece a versão em chinês."],
    nl: ["Deze pagina wordt in het Engels weergegeven.", "De Chinese versie heeft voorrang."],
    ru: ["Эта страница показана на английском языке.", "Преимущественную силу имеет китайская версия."],
    id: ["Halaman ini ditampilkan dalam bahasa Inggris.", "Versi bahasa Mandarin yang berlaku."],
    ms: ["Halaman ini dipaparkan dalam bahasa Inggeris.", "Versi bahasa Cina diguna pakai."],
    vi: ["Trang này được hiển thị bằng tiếng Anh.", "Bản tiếng Trung được ưu tiên áp dụng."],
    hi: ["यह पृष्ठ अंग्रेज़ी में दिखाया गया है।", "चीनी संस्करण मान्य होगा।"],
    ar: ["تُعرض هذه الصفحة باللغة الإنجليزية.", "وتُرجَّح النسخة الصينية."],
    el: ["Αυτή η σελίδα εμφανίζεται στα αγγλικά.", "Υπερισχύει η κινεζική έκδοση."],
    tr: ["Bu sayfa İngilizce gösterilmektedir.", "Çince sürüm esas alınır."],
    th: ["หน้านี้แสดงเป็นภาษาอังกฤษ", "ให้ยึดฉบับภาษาจีนเป็นหลัก"],
    "zh-hant": ["本頁以簡體中文顯示。", "以簡體中文版為準。"],
};

/** 国际站：[本页以英文显示, 以英文版为准] */
const INTL_NOTES: Partial<Record<Locale, [string, string]>> = {
    ja: ["このページは英語で表示しています。", "英語版が適用されます。"],
    ko: ["이 페이지는 영어로 표시됩니다.", "영어본이 적용됩니다."],
    fr: ["Cette page est affichée en anglais.", "La version anglaise fait foi."],
    de: ["Diese Seite wird auf Englisch angezeigt.", "Maßgeblich ist die englische Fassung."],
    es: ["Esta página se muestra en inglés.", "La versión en inglés es la que se aplica."],
    it: ["Questa pagina è mostrata in inglese.", "Fa fede la versione inglese."],
    pt: ["Esta página é apresentada em inglês.", "Aplica-se a versão em inglês."],
    nl: ["Deze pagina wordt in het Engels weergegeven.", "De Engelse versie is van toepassing."],
    ru: ["Эта страница показана на английском языке.", "Применяется английская версия."],
    id: ["Halaman ini ditampilkan dalam bahasa Inggris.", "Versi bahasa Inggris yang berlaku."],
    ms: ["Halaman ini dipaparkan dalam bahasa Inggeris.", "Versi bahasa Inggeris yang terpakai."],
    vi: ["Trang này được hiển thị bằng tiếng Anh.", "Bản tiếng Anh được áp dụng."],
    hi: ["यह पृष्ठ अंग्रेज़ी में दिखाया गया है।", "अंग्रेज़ी संस्करण लागू होता है।"],
    ar: ["تُعرض هذه الصفحة باللغة الإنجليزية.", "والنسخة الإنجليزية هي المعمول بها."],
    el: ["Αυτή η σελίδα εμφανίζεται στα αγγλικά.", "Ισχύει η αγγλική έκδοση."],
    tr: ["Bu sayfa İngilizce gösterilmektedir.", "İngilizce sürüm geçerlidir."],
    th: ["หน้านี้แสดงเป็นภาษาอังกฤษ", "ให้ใช้ฉบับภาษาอังกฤษเป็นหลัก"],
    "zh-hant": ["本頁以簡體中文顯示。", "如有歧義，以英文版為準。"],
};

/** 这种语言的页面实际用哪种语言显示；用自己的译文时返回 null。 */
export function legalShownIn(lang: Locale): 'zh' | 'en' | null {
    // 其他品牌的译文由它们自己提供，不受影响
    return !brand.isDefault || LEGAL_TRANSLATIONS_READY || lang === 'zh' || lang === 'en' ? null : toBaseLocale(lang) === 'zh' ? 'zh' : 'en';
}

export function legalShownNote(lang: Locale): string | undefined {
    const note = legalShownIn(lang) && (SITE_ID === 'cn' ? CN_NOTES : INTL_NOTES)[lang];
    if (!note) return undefined;
    // 日文、泰文和中文句间不空格
    return [note[0], note[1]].join(['ja', 'zh-hant'].includes(lang) ? '' : ' ');
}
