/**
 * One email to each earlier account of the international site about the new operating company.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/send-operator-notice.mts --text <folder>            rehearsal, sends nothing
 *   ... --exclude <file>                                                                         leaves out internal and test accounts
 *   ... --text <folder> --send --count <number the rehearsal printed>                            sends
 *
 * Run in the site's own directory (it reads data/users.json). The folder holds hk-stay.txt and gongfu-stay.txt or,
 * when INTL_GONGFU_MOVE in lib/site-config.ts is true, hk-move.txt and gongfu-move.txt: the subject on the first line, an
 * empty line, then the text. Each account gets the text of its original contracting company.
 * The exclusion file is kept outside the repository: one account id per line, `#` starts a note.
 * What was sent is written to data/operator-notice.jsonl, so a second run goes on where the first one stopped.
 * An account whose sending was cut off is not sent again by itself: check the provider's log, then run with --retry <account id>.
 */
import fs from 'node:fs';
import path from 'node:path';
import { previousVersionOf, type PreviousVersion } from '@/content/legal/previous-intl';
import { isReviewIdentity } from '@/lib/review-account';
import { gongfuCanMove, INTL_TERMS_STILL_ACCEPTED, INTL_TERMS_VERSION, SITE_ID } from '@/lib/site-config';

interface Account { id: string; email: string; createdAt: string; deletedAt?: string; termsVersion?: string }
interface Entry { id: string; version: PreviousVersion; status: 'sending' | 'sent' | 'failed'; at: string; mail?: string; reason?: string }

const LOG = path.join('data', 'operator-notice.jsonl');
const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
const stop = (why: string): never => { console.error(why); process.exit(1); };
const say = (line: string) => console.log(line);

if (SITE_ID !== 'intl') stop('This is for the international site only.');
const send = args.includes('--send');
const folder = option('text') ?? stop('--text <folder> is missing');
const state = gongfuCanMove() ? 'move' : 'stay';
const files = { hk: `hk-${state}.txt`, gongfu: `gongfu-${state}.txt` };
const texts = Object.fromEntries((['hk', 'gongfu'] as const).map(v => {
  const [subject, blank, ...body] = fs.readFileSync(path.join(folder, files[v]), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const text = body.join('\n').trim();
  if (!subject.trim() || blank !== '' || !text) stop(`${files[v]}: the subject on the first line, an empty line, then the text`);
  if (/[【】]|YYYY|\{\w+\}/.test(subject + text)) stop(`${files[v]} still has a blank to fill in`);
  return [v, { subject: subject.trim(), text }];
})) as Record<PreviousVersion, { subject: string; text: string }>;

const log: Entry[] = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const last = new Map(log.map(e => [e.id, e.status]));
const retry = option('retry');

const exclude = option('exclude');
const excluded = new Set((exclude ? fs.readFileSync(exclude, 'utf8') : '').split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean));
if (send && !exclude) stop('--exclude <file> is missing; use an empty file if nobody is to be left out. Nothing was sent.');

let everyone: Account[] = [];
// The parser's own message would quote the file, addresses included.
try { everyone = JSON.parse(fs.readFileSync(path.join('data', 'users.json'), 'utf8')); } catch { stop('data/users.json cannot be read. Nothing was sent.'); }
const unknown = [...excluded].filter(id => !everyone.some(u => u.id === id));
if (unknown.length) stop(`Not an account of this site: ${unknown.join(', ')}. Nothing was sent.`);
const why = { 'on the exclusion list': 0, closed: 0, agreed: 0, 'no usable email': 0, 'store review account': 0, 'same address as another account': 0, 'already sent': 0, 'cut off, check first': 0 };
const seen = new Map<string, PreviousVersion>();
let bothCompanies = 0;
const list: (Account & { version: PreviousVersion })[] = [];
for (const u of everyone) {
  const email = (u.email ?? '').trim().toLowerCase();
  const skip = (reason: keyof typeof why) => { why[reason]++; };
  if (excluded.has(u.id)) { skip('on the exclusion list'); continue; }
  if (u.deletedAt) { skip('closed'); continue; }
  if (u.termsVersion && [INTL_TERMS_VERSION, ...INTL_TERMS_STILL_ACCEPTED].includes(u.termsVersion)) { skip('agreed'); continue; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /\.(invalid|test|example|localhost)$/.test(email)) { skip('no usable email'); continue; }
  if (isReviewIdentity(email)) { skip('store review account'); continue; }
  const version = previousVersionOf(u.createdAt), before = seen.get(email);
  if (before) { skip('same address as another account'); if (before !== version) bothCompanies++; continue; }
  seen.set(email, version);
  const status = last.get(u.id);
  if (status === 'sent') { skip('already sent'); continue; }
  if (status === 'sending' && retry !== u.id) { skip('cut off, check first'); continue; }
  list.push({ ...u, email, version });
}

say(`Accounts: ${everyone.length}. To send: ${list.length} (HK company ${list.filter(u => u.version === 'hk').length}, Beijing Gongfu ${list.filter(u => u.version === 'gongfu').length}).`);
for (const [reason, n] of Object.entries(why)) if (n) say(`  not sent, ${reason}: ${n}`);
if (bothCompanies) say(`  of these, same address but the other company, needs a decision: ${bothCompanies}`);
say('  language: the site does not keep one, so every email carries both Chinese and English');
for (const e of log) if (last.get(e.id) === 'sending' && e.status === 'sending') say(`  cut off: ${e.id}`);
for (const v of ['hk', 'gongfu'] as const) say(`\n--- ${files[v]}, ${list.filter(u => u.version === v).length} accounts: ${texts[v].subject}\n${texts[v].text}\n`);

if (!send) { say(`Rehearsal: nothing was sent. To send, add --send --count ${list.length}`); process.exit(0); }
if (option('count') !== String(list.length)) stop(`--count does not match: there are ${list.length} to send. Nothing was sent.`);
const key = process.env.AWD_MAIL_RESEND_KEY, from = process.env.AWD_MAIL_FROM;
if (!key || !from) stop('AWD_MAIL_RESEND_KEY or AWD_MAIL_FROM is missing. Nothing was sent.');

// Only one run at a time; the file goes away when the run ends.
const LOCK = path.join('data', 'operator-notice.lock');
try { fs.closeSync(fs.openSync(LOCK, 'wx')); } catch { stop(`${LOCK} is there: another run is going on, or one was killed. Nothing was sent.`); }
process.on('exit', () => fs.rmSync(LOCK, { force: true }));

const note = (e: Entry) => { const f = fs.openSync(LOG, 'a', 0o600); fs.writeSync(f, `${JSON.stringify(e)}\n`); fs.fsyncSync(f); fs.closeSync(f); };
const now = () => new Date().toISOString();
let sent = 0, failed = 0;
for (const u of list) {
  note({ id: u.id, version: u.version, status: 'sending', at: now() });
  let res: Response | null = null;
  // The key makes the provider ignore a second request for the same account; a dropped connection stays "sending" for a person to check.
  for (let tries = 0; tries < 3; tries++) {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `operator-notice/${u.id}` },
      body: JSON.stringify({ from, to: [u.email], ...texts[u.version] }),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (res?.status !== 429) break;
    await new Promise(r => setTimeout(r, 2000));
  }
  if (!res) stop(`Connection lost at account ${u.id}. Sent ${sent}. Check the provider's log for it before going on.`);
  if (res!.ok) { note({ id: u.id, version: u.version, status: 'sent', at: now(), mail: ((await res!.json().catch(() => ({}))) as { id?: string }).id }); sent++; }
  else { note({ id: u.id, version: u.version, status: 'failed', at: now(), reason: `HTTP ${res!.status}` }); failed++; if (res!.status === 401 || res!.status === 403) stop(`The provider refused the key. Sent ${sent}.`); }
  await new Promise(r => setTimeout(r, Number(process.env.AWD_NOTICE_GAP_MS ?? 500)));
}
say(`Sent ${sent}, failed ${failed}. A second run sends only to those that failed.`);
