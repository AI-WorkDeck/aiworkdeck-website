/**
 * English display copy for registry plugins whose package ships no English (X34 / W40).
 * Display only: the package, its manifest and its signature are unchanged. A plugin that later
 * ships its own en-US l10n wins, because this applies only when the resolved text is still Chinese.
 */
export const PLUGIN_EN: Record<string, { name: string; description: string }> = {
  'due-diligence': {
    name: 'Due Diligence Report',
    description:
      'Files and organizes diligence workpapers (numbering, de-duplication, version chains, status words, classification, entity tags) and drafts legal documents from five built-in templates: acquisition, IPO lawyer work report, IPO legal opinion, shareholder meeting attestation and M&A diligence report. Every fact is tied to a workpaper. Includes a diligence workbench panel: template picker, filing progress, items awaiting classification, chapter board and gap list.',
  },
};
