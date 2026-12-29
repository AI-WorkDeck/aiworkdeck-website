/**
 * The privacy notice on each site: every date comes from lib/site-config.ts and nothing is left unfilled.
 * Run once with NEXT_PUBLIC_AWD_SITE=cn and once with intl; no database or network IO.
 */
import assert from 'node:assert/strict';
import { i18n } from '@/i18n-config';
import { privacyNotice, PRIVACY_NOTICES } from '@/content/legal/privacy-notice';
import { operatorAnnouncement } from '@/content/legal/announcement-intl';
import { addDays, CLOUD_BACKUP_NOTE_DATE, INTL_GONGFU_MOVE, SITE_ID } from '@/lib/site-config';

assert.equal(addDays('2026-12-25', 31), '2027-01-25', 'sent on the evening of 25 December, 30 full days end on 25 January');
assert.equal(addDays('2027-01-01', -1), '2026-12-31');
assert.equal(addDays('YYYY-MM-DD', 31), 'YYYY-MM-DD');
for (const site of ['cn', 'intl'] as const) {
    for (const text of Object.values(PRIVACY_NOTICES[site].text)) {
        assert.ok(!/2027|\d\d December|12 月 \d\d 日/.test(text), `${site}: publication and launch dates come from the constants`);
    }
}
for (const lang of i18n.locales) {
    const notice = privacyNotice(lang);
    assert.equal(notice !== null, PRIVACY_NOTICES[SITE_ID].text.zh !== '', `${SITE_ID} ${lang}`);
    if (notice) assert.ok(!/[{}]|undefined|Invalid/.test(notice.text), `${SITE_ID} ${lang}: dates filled in`);
}
// The announcement: everyone reads it, so while Beijing Gongfu accounts cannot move it says so and speaks of moving only for the other company.
for (const allowed of [false, true]) {
    INTL_GONGFU_MOVE.allowed = allowed;
    for (const lang of i18n.locales) {
        const a = operatorAnnouncement(lang);
        assert.equal(a !== null, SITE_ID === 'intl');
        if (!a) continue;
        const text = a.paragraphs.join('\n'), zh = a.textLang === 'zh';
        assert.ok(!/[{}【】]|undefined|内部|应用商店|app store/i.test(text), `${lang}: filled in`);
        const choice = a.paragraphs.filter(p => /\*\*(你什么都不做|你想转到|If you do nothing|If you want to move)/.test(p));
        assert.equal(choice.length, 2);
        assert.equal(choice.every(p => p.startsWith(zh ? '原签约方是香港公司的账户：' : 'For accounts whose original contracting party is the Hong Kong company:')), !allowed, lang);
        assert.equal(/网页上暂不能新付款|New payments on the website are not available/.test(text), !allowed, lang);
    }
}
INTL_GONGFU_MOVE.allowed = false;
// The update note about deleted cloud backups is for the international site only (dev-board#3025).
assert.match(CLOUD_BACKUP_NOTE_DATE, SITE_ID === 'intl' ? /^\d{4}-\d{2}-\d{2}$/ : /^$/);
console.log(`PASS privacy notice (${SITE_ID}): ${privacyNotice('en')?.date ?? 'no notice'}`);
