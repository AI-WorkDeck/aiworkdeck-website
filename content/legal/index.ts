// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Legal texts come from the brand folder (legal/<site>/<language>/*.md; the README in the default brand's legal folder
 * describes the format). `npm run brand` turns them into JSON files that become part of the build.
 */
import type { Locale } from '@/i18n-config';
import available from '@/lib/brand-legal.generated.json';
import { brandTexts } from '@/lib/brand-text';
import { SITE_ID, SITE_LEGAL_EFFECTIVE_DATE, SITE_PRIVACY_EFFECTIVE_DATE } from '@/lib/site-config';
import { aiLabelOn, cnCorrections, withAiLabel, withClientVersion, withCnMobile, withCnRecords, withCnReturnedContent, withCnTerms, withDeletedBackups, withWechatPay } from '@/lib/changes-cn.generated';
import { withFreeCreditRule, withPrivacyAdditions } from '@/lib/operator-change.generated';
import type { LegalDocument } from './types';
import { legalShownIn, legalShownNote } from './shown-language';

export type LegalDocKind = 'privacy' | 'terms' | 'mobile-privacy';

/**
 * Reference-translation disclaimer shown on legal pages whenever rendered in a
 * language other than `zh` / `en` (or when falling back to `zh` / `en`).
 */
export const LEGAL_REFERENCE_NOTICE: Record<Locale, string> = {
    zh: '',
    en: '',
    'zh-hant': '本頁法律文本僅供參考，如有歧義，以簡體中文或英文正式版本為準。',
    ja: '本ページの法的文書は参考訳です。解釈に相違がある場合は、中国語または英語の正文が優先されます。',
    ko: '본 페이지의 법률 문서는 참고용 번역본이며, 해석상 차이가 있을 경우 중국어 또는 영어 원본이 우선합니다.',
    th: 'เอกสารทางกฎหมายในหน้านี้เป็นคำแปลเพื่อการอ้างอิงเท่านั้น หากมีความขัดแย้งในการตีความ ให้ยึดฉบับภาษาจีนหรือภาษาอังกฤษเป็นหลัก',
    ms: 'Dokumen undang-undang di halaman ini adalah untuk rujukan sahaja. Sekiranya terdapat percanggahan, versi bahasa Cina atau bahasa Inggeris akan diguna pakai.',
    id: 'Dokumen hukum di halaman ini hanya untuk referensi. Jika terdapat perbedaan penafsiran, versi bahasa Mandarin atau bahasa Inggris yang berlaku.',
    vi: 'Tài liệu pháp lý trên trang này chỉ mang tính chất tham khảo. Trong trường hợp có sự khác biệt, bản tiếng Trung hoặc tiếng Anh sẽ được ưu tiên áp dụng.',
    fr: "Ce document juridique est fourni à titre de référence uniquement. En cas de divergence d'interprétation, la version chinoise ou anglaise prévaut.",
    de: 'Dieses Rechtsdokument dient nur als Referenz. Bei Abweichungen ist die chinesische oder englische Fassung maßgeblich.',
    es: 'Este documento legal se proporciona únicamente como referencia. En caso de discrepancia, prevalecerá la versión en chino o en inglés.',
    pt: 'Este documento jurídico é fornecido apenas para referência. Em caso de divergência, prevalecerá a versão em chinês ou inglês.',
    it: 'Questo documento legale è fornito solo a scopo di riferimento. In caso di discrepanza, prevale la versione cinese o inglese.',
    ru: 'Данный юридический документ предоставлен исключительно для справки. В случае расхождений преимущественную силу имеет версия на китайском или английском языке.',
    el: 'Το παρόν νομικό έγγραφο παρέχεται μόνο για αναφορά. Σε περίπτωση ασυμφωνίας, υπερισχύει η κινεζική ή η αγγλική έκδοση.',
    tr: 'Bu sayfadaki yasal belge yalnızca referans amaçlıdır. Herhangi bir uyuşmazlık durumunda Çince veya İngilizce nüsha geçerlidir.',
    nl: 'Dit juridische document is uitsluitend bedoeld ter referentie. In geval van tegenstrijdigheden prevaleert de Chinese of Engelse versie.',
    hi: 'इस पृष्ठ पर दिया गया कानूनी दस्तावेज़ केवल संदर्भ के लिए है। किसी भी विसंगति की स्थिति में चीनी या अंग्रेज़ी संस्करण मान्य होगा।',
    ar: 'تُقدَّم هذه الوثيقة القانونية كمرجع فقط. وفي حال وجود أي تعارض، يُعتد بالنسخة الصينية أو الإنجليزية.',
};

const languagesOf = (kind: LegalDocKind): string[] => (available as Record<string, Record<string, string[]>>)[SITE_ID]?.[kind] ?? [];

/** terms and privacy always exist; mobile-privacy only if the brand has it. */
export const hasLegalDoc = (kind: LegalDocKind): boolean => languagesOf(kind).length > 0;

/** The default brand's new mainland text; it exists in Chinese and English. */
function withCnChanges(kind: LegalDocKind, doc: LegalDocument, lang: Locale): LegalDocument {
    if (SITE_ID !== 'cn' || (lang !== 'zh' && lang !== 'en')) return doc;
    if (kind === 'terms') return withCnTerms(doc, lang);
    if (kind === 'mobile-privacy') return withWechatPay(withDeletedBackups(withCnMobile(doc, lang), lang), lang);
    const changed = withClientVersion(withDeletedBackups(withCnReturnedContent(withCnRecords(doc, lang), lang), lang), lang), corrections = cnCorrections(lang);
    return corrections ? { ...changed, sections: [...changed.sections, corrections] } : changed;
}

/**
 * The text for a visitor's language; without one, Chinese for Traditional Chinese, then English, then Chinese.
 * version `current`: the text in force until the default brand's new mainland text applies. From the publication of the
 * update with the clause on AI labels (ai-label-cn.ts) on, that is, for the texts it changes, the December 2026 text.
 */
export async function loadLegalDoc(kind: LegalDocKind, lang: Locale, version: 'new' | 'current' = 'new'): Promise<{ doc: LegalDocument; referenceNotice?: string }> {
    // 译文还没跟上：整页用英文（繁体用简体），内容与那种语言的页面完全相同
    const beforeLabel = version === 'current' && aiLabelOn(kind);
    const shownIn = version === 'new' || beforeLabel ? legalShownIn(lang) : null;
    if (shownIn) return { doc: { ...(await loadLegalDoc(kind, shownIn, version)).doc, shownIn }, referenceNotice: legalShownNote(lang) };
    const languages = languagesOf(kind);
    const language = [lang, ...(lang === 'zh-hant' ? ['zh'] : []), 'en', 'zh', ...languages].find(l => languages.includes(l));
    const file: { default: LegalDocument } = await import(`@/brand-assets/legal/${SITE_ID}/${kind}.${language}.json`);
    // Names in the language of the text, not of the visitor.
    const doc = brandTexts(file.default, language!);
    const dated = { ...doc, effectiveLabel: doc.effectiveLabel || (kind === 'terms' ? SITE_LEGAL_EFFECTIVE_DATE : SITE_PRIVACY_EFFECTIVE_DATE) };
    const newText = version === 'new' || beforeLabel, changed = newText ? withCnChanges(kind, dated, lang) : dated;
    const added = newText && kind === 'privacy' ? withPrivacyAdditions(changed, lang) : newText && kind === 'terms' ? withFreeCreditRule(changed, lang) : changed;
    return {
        // The clause on AI labels comes after every other change, so that `current` is the same text without it.
        doc: version === 'new' && kind !== 'privacy' && (lang === 'zh' || lang === 'en') ? withAiLabel(kind, added, lang) : added,
        ...(lang === 'zh' || lang === 'en' ? {} : { referenceNotice: LEGAL_REFERENCE_NOTICE[lang] }),
    };
}
