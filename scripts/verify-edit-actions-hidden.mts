/**
 * Edit-action metrics are not shown anywhere (2026-12-08). No current desktop build sends
 * editor.action, so agentEditActions / manualEditActions / per-project editActions and the
 * telemetry "docs edited" total are always 0, and a constant 0 must not be presented as data.
 * The API fields stay for compatibility (doc/desktop-contract.md).
 *   npx tsx scripts/verify-edit-actions-hidden.mts   (any cwd)
 */
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath } from 'url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []);

const ui = [...walk(path.join(repo, 'app')), ...walk(path.join(repo, 'components'))];
const banned = /\b(agentEditActions|manualEditActions|editActions|docsEdited|perAgentEdit)\b/;
for (const file of ui) {
  const hit = fs.readFileSync(file, 'utf8').split('\n').find(line => banned.test(line) && !/^\s*(\/\/|\*|\{\/\*)/.test(line));
  assert.ok(!hit, `${path.relative(repo, file)} renders an edit-action metric (always 0): ${hit?.trim()}`);
}
console.log(`  OK  no edit-action metric in ${ui.length} TSX files`);

for (const f of fs.readdirSync(path.join(repo, 'dictionaries')).filter(f => f.endsWith('.json'))) {
  const text = JSON.stringify(JSON.parse(fs.readFileSync(path.join(repo, 'dictionaries', f), 'utf8')));
  assert.ok(!text.includes('{edit}'), `dictionaries/${f}: saved-time formula still mentions AI edits`);
}
console.log('  OK  saved-time formula text has no edit term in any locale');
console.log('verify-edit-actions-hidden: OK');
