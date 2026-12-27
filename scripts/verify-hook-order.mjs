/** React hooks must run in the same order on every render; a hook after an early return takes the whole page down. The rest of lint is not a gate yet. */
import { ESLint } from 'eslint';
const results = await new ESLint().lintFiles(['app', 'components']);
const found = results.flatMap(r => r.messages.filter(m => m.ruleId === 'react-hooks/rules-of-hooks').map(m => `${r.filePath}:${m.line} ${m.message}`));
if (found.length) { console.error(found.join('\n')); process.exit(1); }
console.log(`PASS hook order: ${results.length} files`);
