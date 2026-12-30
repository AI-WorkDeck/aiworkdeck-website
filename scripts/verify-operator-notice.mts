/** The email about the new operator: a rehearsal sends nothing, everyone gets one email, and an interrupted run can go on. No network. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-'));
fs.mkdirSync(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'text'));
// Stands in for the provider: writes down every request, and answers as the test says.
fs.writeFileSync(path.join(dir, 'provider.mjs'), `import fs from 'node:fs';
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body), n = fs.existsSync('requests') ? fs.readFileSync('requests', 'utf8').split('\\n').length : 1;
  fs.appendFileSync('requests', JSON.stringify({ url, to: body.to, subject: body.subject, text: body.text, key: init.headers['Idempotency-Key'] }) + '\\n');
  if (process.env.DROP_AT === String(n)) throw new Error('dropped');
  return new Response('{"id":"m"}', { status: process.env.REFUSE_AT === String(n) ? 422 : 200 });
};`);
fs.writeFileSync(path.join(dir, 'move.mts'), `if (process.env.TEST_MOVE) (await import(${JSON.stringify(path.join(repo, 'lib/site-config.ts'))})).INTL_GONGFU_MOVE.allowed = true;`);
const user = (id: string, email: string, createdAt: string, extra = {}) => ({ id, email, createdAt, username: id, ...extra });
fs.writeFileSync(path.join(dir, 'data/users.json'), JSON.stringify([
  user('a', 'A@real.site', '2026-11-16T15:59:59.000Z'), user('b', 'b@real.site', '2026-11-16T16:00:00.000Z'), user('c', 'c@real.site', '2026-12-01T00:00:00.000Z'),
  user('closed', '', '2026-10-01T00:00:00.000Z', { deletedAt: '2026-12-01T00:00:00.000Z' }), user('phone', '', '2026-10-01T00:00:00.000Z'),
  user('fake', 'x@made-up.test', '2026-10-01T00:00:00.000Z'), user('twin', 'a@real.site', '2026-12-01T00:00:00.000Z'), user('ours', 'qa@real.site', '2026-12-01T00:00:00.000Z'), user('review', 'store@real.site', '2026-10-01T00:00:00.000Z'),
  // Already with the US company, under the current or an earlier version of the texts.
  user('agreed', 'd@real.site', '2026-10-01T00:00:00.000Z', { termsVersion: '2026-12-26' }),
]));
const text = (v: string, body: string) => fs.writeFileSync(path.join(dir, 'text', `${v}.txt`), body);
text('hk-stay', 'HK subject\n\nHK text\n'); text('gongfu-stay', 'Gongfu subject\n\nGongfu text\n'); text('hk-move', 'HK may move\n\nHK other\n'); text('gongfu-move', 'Gongfu may move\n\nOther text\n');

fs.writeFileSync(path.join(dir, 'exclude'), '# ours\nours # test account\n');
const run = (args: string[], env: Record<string, string> = {}, site = 'intl') => {
  const r = spawnSync(process.execPath, ['--import', path.join(repo, 'node_modules/tsx/dist/loader.mjs'), '--import', path.join(dir, 'provider.mjs'), '--import', path.join(dir, 'move.mts'), path.join(repo, 'scripts/send-operator-notice.mts'), '--text', 'text', ...(args.includes('--all') ? args.filter(a => a !== '--all') : ['--exclude', 'exclude', ...args])],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: path.join(repo, 'tsconfig.json'), NEXT_PUBLIC_AWD_SITE: site, NEXT_PUBLIC_AWD_DRAFT: '1', AWD_NOTICE_GAP_MS: '0', AWD_MAIL_RESEND_KEY: 'k', AWD_MAIL_FROM: 'f@x', AUTH_REVIEW_ACCOUNT_IDENTITY: 'store@real.site', AUTH_REVIEW_ACCOUNT_CODE: '123456', ...env } });
  return { code: r.status, out: r.stdout + r.stderr };
};
const requests = () => fs.existsSync(path.join(dir, 'requests')) ? fs.readFileSync(path.join(dir, 'requests'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as { to: string[]; subject: string; key: string }) : [];
const to = () => requests().map(r => r.to[0]);

let r = run([]);
assert.equal(r.code, 0, r.out);
assert.match(r.out, /To send: 3 \(HK company 1, Beijing Gongfu 2\)/);
assert.match(r.out, /--- hk-stay\.txt, 1 accounts: HK subject/); assert.match(r.out, /--- gongfu-stay\.txt, 2 accounts: Gongfu subject/); assert.ok(!/may move/.test(r.out));
assert.match(run([], { NEXT_PUBLIC_AWD_INTL_GONGFU_MOVE: 'on' }).out, /gongfu-stay\.txt/, 'the environment does not change it');
assert.match(run([], { TEST_MOVE: '1' }).out, /--- hk-move\.txt, 1 accounts: HK may move[\s\S]*--- gongfu-move\.txt, 2 accounts: Gongfu may move/, 'the text follows the setting of the site');
assert.match(r.out, /exclusion list: 1/); assert.match(r.out, /not sent, agreed: 1/); assert.match(r.out, /other company, needs a decision: 1/);
assert.match(run(['--all']).out, /To send: 4 /);
assert.match(run(['--all', '--send', '--count', '4']).out, /--exclude <file> is missing/);
fs.writeFileSync(path.join(dir, 'exclude'), 'typo\n'); assert.match(run([]).out, /Not an account of this site: typo/); fs.writeFileSync(path.join(dir, 'exclude'), 'ours\n');
assert.ok(!/\b[abc]@real\.site/i.test(r.out), 'no address is printed');
assert.equal(run(['--send']).code, 1);
assert.equal(run(['--send', '--count', '4']).code, 1);
assert.equal(run([], {}, 'cn').code, 1, 'never on the mainland site');
assert.equal(run(['--send', '--count', '3'], { AWD_MAIL_RESEND_KEY: '' }).code, 1);
text('hk-stay', 'HK subject\n\nFrom 【date】\n'); assert.match(run([]).out, /blank to fill in/); text('hk-stay', 'HK subject\n\nHK text\n');
assert.deepEqual(requests(), []);
assert.ok(!fs.existsSync(path.join(dir, 'data/operator-notice.jsonl')));
console.log('  ✓ a rehearsal, a wrong number, a missing key, an unfilled text and the mainland site send nothing');

r = run(['--send', '--count', '3'], { DROP_AT: '2' });
assert.equal(r.code, 1);
assert.deepEqual(to(), ['a@real.site', 'b@real.site'], 'stops where the connection was lost');
r = run([]);
assert.match(r.out, /To send: 1 /); assert.match(r.out, /cut off: b/);
r = run(['--send', '--count', '1'], { REFUSE_AT: '3' });
assert.match(r.out, /Sent 0, failed 1/);
assert.equal(run(['--send', '--count', '1']).code, 0);
assert.equal(run(['--send', '--count', '1', '--retry', 'b']).code, 0);
assert.deepEqual(to(), ['a@real.site', 'b@real.site', 'c@real.site', 'c@real.site', 'b@real.site']);
assert.deepEqual(requests().map(q => q.subject), ['HK subject', 'Gongfu subject', 'Gongfu subject', 'Gongfu subject', 'Gongfu subject']);
assert.equal(requests()[1].key, requests()[4].key, 'the provider can tell that it is the same email');
assert.match(run([]).out, /To send: 0 /);
console.log('  ✓ an interrupted run goes on; nobody who got the email gets it again; each account gets its own company\'s text');

fs.writeFileSync(path.join(dir, 'data/operator-notice.lock'), '');
fs.rmSync(path.join(dir, 'data/operator-notice.jsonl'));
assert.match(run(['--send', '--count', '3']).out, /another run is going on/);
assert.equal(requests().length, 5);
console.log('  ✓ two runs at once are refused');
fs.appendFileSync(path.join(dir, 'data/users.json'), 'x');
r = run([]);
assert.ok(r.code === 1 && /cannot be read/.test(r.out) && !/real\.site/.test(r.out.replace(/审核账号[^\n]*/, '')), 'a damaged file is not quoted');
console.log('  ✓ a damaged user file does not print addresses');
fs.rmSync(dir, { recursive: true });
console.log('PASS operator notice');
