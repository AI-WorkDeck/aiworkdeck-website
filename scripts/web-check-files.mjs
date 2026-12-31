// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Asks the running site for every file the editor of a release needs and compares it with the release manifest.
// One missing file, wrong byte or wrong header leaves users without an editor or without a font. No AI request.
//
// Usage: node scripts/web-check-files.mjs ORIGIN HOST MANIFEST [--full]
//   ORIGIN: where to connect (https://203.0.113.1, http://127.0.0.1:3000). HOST: the site asked for.
//   Without --full, files over 2 MB are checked by headers and length only. The server itself runs --full after a restart.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import {createHash} from 'node:crypto';

const FONT = {ttf: 'font/ttf', otf: 'font/otf', ttc: 'font/collection'};
const NEEDED = [/\/soffice\.js$/, /\/soffice\.wasm$/, /\/soffice\.data$/, /\/soffice\.data\.js\.metadata$/, /\/office_thread\.js$/, /\/zeta\.js$/, /\/editor\.html$/, /^editor\/compressed\/.+\.(?:ttf|otf|ttc)$/];

export function expectedHeaders(name) {
  const compressed = /^editor\/compressed\/.+\.(ttf|otf|ttc)$/.exec(name), engine = /\/soffice\.(?:wasm|data)$/.test(name);
  const type = compressed ? FONT[compressed[1]] : name.endsWith('.wasm') ? 'application/wasm' : engine ? 'application/octet-stream'
    : name.endsWith('.js') ? /^(?:text|application)\/javascript\b/ : name.endsWith('.html') ? /^text\/html\b/ : null;
  return {encoding: compressed || engine ? 'br' : undefined, type};
}
function get(origin, host, name, method) {
  const url = new URL(origin), secure = url.protocol === 'https:';
  return new Promise((resolve, reject) => {
    const request = (secure ? https : http).request({host: url.hostname, port: url.port || (secure ? 443 : 80), servername: secure ? host : undefined, method, path: '/web/' + name,
      headers: {Host: host, Cookie: 'awd_site=intl'}, timeout: 30000}, response => {
      const hash = createHash('sha256'); let bytes = 0;
      response.on('data', chunk => { bytes += chunk.length; hash.update(chunk); });
      response.on('end', () => resolve({status: response.statusCode, headers: response.headers, bytes, sha256: hash.digest('hex')}));
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(Error('no answer for 30 seconds')));
    request.on('error', reject);
    request.end();
  });
}
async function checkFile(origin, host, name, pin, full) {
  const whole = full || pin.bytes <= 2 * 1024 * 1024;
  const answer = await get(origin, host, name, whole ? 'GET' : 'HEAD'), {headers} = answer, {encoding, type} = expectedHeaders(name);
  if (answer.status !== 200) return `status ${answer.status}`;
  if (headers['content-encoding'] !== encoding) return `Content-Encoding is ${headers['content-encoding'] ?? 'missing'}, expected ${encoding ?? 'none'}`;
  if (type && !(type instanceof RegExp ? type.test(headers['content-type']) : headers['content-type']?.split(';')[0] === type)) return `wrong Content-Type: ${headers['content-type']}`;
  if (headers['cross-origin-embedder-policy'] !== 'require-corp' || headers['cross-origin-resource-policy'] !== 'same-origin') return 'isolation headers are missing';
  if (whole ? answer.bytes !== pin.bytes || answer.sha256 !== pin.sha256 : Number(headers['content-length']) !== pin.bytes) return 'the content is not the one of this release';
}
export async function checkFiles(origin, host, manifest, {full = false} = {}) {
  // Next does not serve names with a leading dot, and no page asks for them.
  const names = Object.keys(manifest.files).filter(name => /^(?:assets|editor)\//.test(name) && !/\/\./.test(name));
  const problems = NEEDED.filter(needed => !names.some(name => needed.test(name))).map(needed => `The release manifest lists no file for ${needed}`);
  const waiting = [...names];
  await Promise.all(Array.from({length: 4}, async () => {
    while (waiting.length) {
      const name = waiting.shift();
      const problem = await checkFile(origin, host, name, manifest.files[name], full).catch(error => error.message);
      if (problem) problems.push(`${name}: ${problem}`);
    }
  }));
  return {count: names.length, problems};
}
if (process.argv[1] && import.meta.url.endsWith('/web-check-files.mjs') && process.argv[1].endsWith('web-check-files.mjs')) {
  const [origin, host, manifestFile, mode] = process.argv.slice(2);
  const {count, problems} = await checkFiles(origin, host, JSON.parse(fs.readFileSync(manifestFile, 'utf8')), {full: mode === '--full'});
  for (const problem of problems) console.error('WEB-FILE-ERROR ' + problem);
  if (problems.length) process.exit(1);
  console.log(`${count} editor files served as released on ${host}`);
}
