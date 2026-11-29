/**
 * English display copy for registry plugins whose package ships no English (X34 / W40).
 * Display only: the package, its manifest and its signature are unchanged. A plugin that later
 * ships its own en-US l10n wins, because this applies only when the resolved text is still Chinese.
 */
export const PLUGIN_EN: Record<string, { name: string; description: string }> = {
  'due-diligence': {
    name: 'Due Diligence Report',
    description:
      "Files and organizes diligence workpapers (numbering, de-duplication, version chains, status labels, classification, entity tags) and drafts legal documents from five built-in templates: listed-company takeover report (CSRC Standard No. 16), IPO lawyer's work report, IPO legal opinion, shareholders' meeting attestation and M&A diligence report. Every fact is tied to a workpaper. Includes a diligence workbench panel: template picker, filing progress, items awaiting classification, chapter board and gap list.",
  },
};

// Plugins whose templates or output are Chinese-only (from D's read of the sources, 11-29). The registry marks them
// contentLanguage 'zh' so non-Chinese desktop UIs can tag them. pitch-materials is bilingual and not listed.
export const PLUGIN_CONTENT_ZH: ReadonlySet<string> = new Set(['tencent-meeting', 'dpia-workbench', 'due-diligence']);
