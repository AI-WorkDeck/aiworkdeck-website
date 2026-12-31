// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// 钉住 promoter 的安全性质：无服务器构建、审批门、输入校验、失败自动回滚、旧入口仍 exit 1。
// 行为测试在临时沙箱里真跑 promote-next-artifact.sh（pm2 / npm / curl / systemd-run 为桩），
// 不联网、不碰任何服务器。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';

const repo = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const code = text => text.split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
const workflow = read('.github/workflows/promote-next-artifact.yml');
const server = read('scripts/promote-next-artifact.sh');
const phase = read('scripts/promote-remote-phase.sh');
const job = name => workflow.split(`\n  ${name}:\n`)[1].split(/\n  [a-z-]+:\n/)[0];

test('workflow is dispatch-only, gated per site, never cancelled mid-deploy', () => {
  const on = workflow.split('\non:\n')[1].split('\npermissions:')[0];
  assert.match(on, /^  workflow_dispatch:\n/);
  assert.doesNotMatch(on, /\n  (push|pull_request|workflow_run|schedule|repository_dispatch):/);
  assert.match(on, /site:[\s\S]*type: choice\n\s+options: \[cn, intl\]/);
  assert.match(workflow, /concurrency:\n  group: promote-next-\$\{\{ inputs\.site \}\}\n  cancel-in-progress: false\n/);
  const verify = job('verify'), promote = job('promote');
  assert.doesNotMatch(verify, /secrets\.|environment:|ssh /, 'pre-gate job must not see secrets or SSH');
  assert.match(promote, /\n    needs: verify\n/);
  assert.match(promote, /\n    environment: production-\$\{\{ inputs\.site \}\}\n/);
  assert.equal(workflow.match(/secrets\./g).length, 3, 'only the gated job reads secrets');
  assert.equal(promote.match(/secrets\./g).length, 3);
  assert.match(promote, /DEPLOY_SSH_KEY: \$\{\{ secrets\.DEPLOY_SSH_KEY \}\}/);
  assert.match(promote, /StrictHostKeyChecking yes/);
  // 国内站目标机地址和主机公钥只从 production-cn 的 Environment secret 来，没设就报错，不回落写死的地址
  assert.match(promote, /CN_DEPLOY_HOST: \$\{\{ secrets\.CN_DEPLOY_HOST \}\}/);
  assert.match(promote, /CN_KNOWN_HOSTS: \$\{\{ secrets\.CN_KNOWN_HOSTS \}\}/);
  assert.match(promote, /Environment 缺 CN_DEPLOY_HOST"; exit 1/);
  assert.match(promote, /Environment 缺 CN_KNOWN_HOSTS"; exit 1/);
  assert.match(promote, /ip=\$CN_DEPLOY_HOST;/);
  const cnTarget = promote.split('if [ "$SITE" = cn ]; then')[1].split('\n          else\n')[0];
  assert.doesNotMatch(cnTarget, /[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/, 'cn target address must not be inline');
  assert.equal(promote.match(/ssh-ed25519 AAAA[A-Za-z0-9+\/]/g).length, 1, 'only the intl host key stays inline');
  assert.match(promote, /8\.222\.164\.103 ssh-ed25519 AAAA/);
  assert.doesNotMatch(workflow, /ssh-keyscan|StrictHostKeyChecking[= ]no/);
});

test('inputs are validated before anything is downloaded', () => {
  const steps = job('verify');
  const validate = steps.split('- name: Validate inputs')[1].split('- uses:')[0];
  assert.ok(steps.indexOf('Validate inputs') < steps.indexOf('Verify official artifact'));
  for (const pattern of ['refs/heads/master', '^(cn|intl)$', '^[1-9][0-9]{0,19}$', '^[0-9a-f]{40}$']) assert.ok(validate.includes(pattern), pattern);
  // 用户输入只经 env 进 shell，不直接插值进脚本
  assert.doesNotMatch(validate.split('run:')[1], /\$\{\{ inputs\./);
});

test('no Next build, server install or destructive git on any promoter path', () => {
  for (const [name, text] of [['workflow', workflow], ['server', server], ['phase', phase]]) {
    const body = code(text);
    for (const forbidden of [/next build/, /npm run build(?!-release)/, /deploy-build-swap/, /deploy-intl\.sh/, /npm install/, /reset --hard/, /git clean/, /crontab/, /rm -rf[^\n]*(\.env|\bdata\b)/]) {
      assert.doesNotMatch(body, forbidden, `${name}: ${forbidden}`);
    }
  }
  assert.match(code(server), /capped npm ci --no-audit --no-fund/);
  assert.match(code(server), /systemd-run --scope --quiet -p MemoryMax=/);
  assert.match(code(server), /refusing uncapped install/);
  assert.match(code(server), /git merge --ff-only/);
});

test('rollback path exists on server and in workflow', () => {
  assert.match(server, /trap '[^']*rollback; exit 1' ERR/);
  assert.match(server, /local_health \|\| \{[^}]*rollback; exit 1; \}/);
  assert.match(server, /mv \.next-old \.next/);
  assert.match(server, /mv \.node_modules-old node_modules/);
  const last = workflow.split('- name: Roll back after failed activation or health check')[1];
  assert.match(last, /if: failure\(\) && steps\.activate\.outcome != 'skipped'/);
  assert.match(last, /promote-remote-phase\.sh rollback/);
  assert.match(last, /exit 1/);
});

test('legacy ci.yml deploy jobs still hard-fail first', () => {
  const ci = read('.github/workflows/ci.yml');
  for (const name of ['deploy-cn', 'deploy-intl']) {
    const first = ci.split(`  ${name}:\n`)[1].split('    steps:\n')[1].split('      - ')[1];
    assert.ok(first.startsWith('name: Block unsafe production build path (#1648)\n'));
    assert.match(first, /\n {10}exit 1\n/);
    assert.doesNotMatch(first, /if:|continue-on-error/);
  }
});

test('PM2 version warnings do not corrupt health JSON or bypass the Node version check', () => {
  const health = server.match(/^local_health\(\) \{[\s\S]*?^\}/m)?.[0];
  assert.ok(health, 'exercise the actual local_health function');
  const script = `set -euo pipefail
SITE=intl HOST=localhost PORT=3000 APP=. PM2_NAME=app
lcurl() { printf 200; }
sqlite_probe() { return 0; }
pm2() {
  [ "$1" = jlist ] || return 90
  if [ "\${2:-}" != --silent ]; then
    printf '\\n>>>> In-memory PM2 is out-of-date, do:\\n>>>> $ pm2 update\\n'
  fi
  printf '[{"name":"app","pm2_env":{"node_version":"%s"}}]\\n' "$PM2_FIXTURE_NODE_VERSION"
}
${health}
local_health || exit 1
`;
  for (const [version, expected] of [['0.0.0', 1], [process.versions.node, 0]]) {
    const result = spawnSync('bash', ['-c', script], {
      encoding: 'utf8', env: {...process.env, PM2_FIXTURE_NODE_VERSION: version},
    });
    assert.equal(result.status, expected, `${version}: ${result.stdout}\n${result.stderr}`);
    assert.doesNotMatch(result.stderr, /SyntaxError|JSON/);
    assert.doesNotMatch(result.stdout, /did not report node_version/);
    if (expected) assert.match(result.stdout, /pm2 node 0\.0\.0 !=/);
  }
});

// ---------------------------------------------------------------------------
// 行为：沙箱里的「服务器」。需要 Linux（/proc/meminfo、GNU coreutils、mv -T）。
const linux = process.platform === 'linux';
const sha256 = data => createHash('sha256').update(data).digest('hex');
const sh = (cmd, args, cwd, env = {}) => execFileSync(cmd, args, {cwd, encoding: 'utf8', env: {...process.env, ...env}});
const gitEnv = {GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid'};
const write = (file, text) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text); };
const fakeSqlite = marker => `const fs=require('fs');if(fs.existsSync(__dirname+'/BROKEN'))throw Error('dlopen GLIBC');module.exports=class{exec(){}prepare(){return{run(){}}}close(){}};module.exports.marker=${JSON.stringify(marker)};`;

function sandbox(extraWebFiles = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'awd-promote-')));
  const bin = path.join(root, 'bin'), app = path.join(root, 'app'), log = path.join(root, 'calls.log');
  const stub = (name, body) => { write(path.join(bin, name), `#!/usr/bin/env bash\necho "${name} $*" >> ${log}\n${body}\n`); fs.chmodSync(path.join(bin, name), 0o755); };
  const onPath = name => process.env.PATH.split(':').map(dir => path.join(dir, name)).find(file => fs.existsSync(file));
  const realLn = onPath('ln'), realMv = onPath('mv');
  stub('ln', `if [ -f ${root}/fail-ln ] && [[ " $* " == *".web-next-rollback-"* ]]; then echo "injected ln failure" >&2; exit 1; fi\nexec ${JSON.stringify(realLn)} "$@"`);
  stub('mv', `if [ -f ${root}/fail-mv-web ] && [[ " $* " == *" public/web"* ]] && [[ " $* " == *".web-next-rollback-"* ]]; then echo "injected mv failure" >&2; exit 1; fi\nexec ${JSON.stringify(realMv)} "$@"`);
  stub('pm2', `[ "$1" = jlist ] && echo "[{\\"name\\":\\"app\\",\\"pm2_env\\":{\\"node_version\\":\\"$(node -v | tr -d v)\\"}}]"; exit 0`);
  stub('systemd-run', 'while [[ "$1" == -* ]]; do [ "$1" = -p ] && shift; shift; done; exec "$@"');
  stub('npm', `case " $* " in *" build "*|*" run build "*) echo FORBIDDEN-BUILD >> ${log}; exit 99;; esac
[ "$1" = ci ] && { mkdir -p node_modules/better-sqlite3 && cat > node_modules/better-sqlite3/index.js <<'JS'
${fakeSqlite('new')}
JS
[ -f ${root}/sqlite-broken ] && touch node_modules/better-sqlite3/BROKEN; }; exit 0`);
  // health-fail：换入后的新版本 verify-key 500（启动探针照常 200，免得测试干等 90 秒）
  stub('curl', `for a in "$@"; do case "$a" in *registry/skills) echo '[{"id":1}]'; exit 0;;
  *verify-key) [ -f ${root}/health-fail ] && grep -q new ${app}/.next/BUILD_ID && { printf 500; exit 0; };; esac; done; printf 200`);

  const origin = path.join(root, 'origin.git');
  sh('git', ['init', '-q', '--bare', '-b', 'master', origin], root);
  sh('git', ['clone', '-q', origin, app], root);
  const files = {'package.json': '{"name":"fixture"}\n', 'package-lock.json': '{"lockfileVersion":3}\n', 'next.config.ts': 'export default {}\n',
    'scripts/seed.mjs': "import fs from 'fs';fs.mkdirSync('data',{recursive:true});fs.appendFileSync('data/seeded','1');\n",
    'scripts/web-install-artifact.mjs': "import fs from 'fs';const [stage,id]=process.argv.slice(2);fs.mkdirSync('.web-releases',{recursive:true});fs.renameSync(stage,'.web-releases/'+id);fs.symlinkSync('../.web-releases/'+id,'public/.web-next');fs.renameSync('public/.web-next','public/web');\n",
    ...Object.fromEntries(['web-rollback-artifact.mjs', 'web-release-files.mjs'].map(name => ['scripts/' + name, fs.readFileSync(path.join(repo, 'scripts', name), 'utf8')])),
    'lib/brand.ts': '//\n', 'content.txt': 'old\n', '.gitignore': '*.generated.json\n/node_modules\n/.next/\n/.next-old/\n/.node_modules-old/\n/.promote/\n/data/*\n.env*.local\n/public/web/\n/.web-releases/\n'};
  for (const [name, text] of Object.entries(files)) write(path.join(app, name), text);
  sh('git', ['add', '-A'], app); sh('git', ['commit', '-qm', 'prev'], app, gitEnv);
  const prev = sh('git', ['rev-parse', 'HEAD'], app).trim();
  write(path.join(app, 'content.txt'), 'new\n');
  sh('git', ['commit', '-qam', 'target'], app, gitEnv);
  const target = sh('git', ['rev-parse', 'HEAD'], app).trim();
  sh('git', ['push', '-q', 'origin', 'master'], app);
  sh('git', ['reset', '-q', '--hard', prev], app);   // 沙箱初始化：「服务器」停在上一版
  // 线上现状：旧 .next / 旧依赖 / env / 数据 / 旧 Web 版本
  write(path.join(app, '.next/BUILD_ID'), 'old');
  write(path.join(app, '.next/brand/brand.generated.json'), 'old-brand');
  write(path.join(app, '.next/static/chunks/old.js'), 'old-chunk');
  write(path.join(app, 'node_modules/better-sqlite3/index.js'), fakeSqlite('old'));
  write(path.join(app, '.env.local'), 'SECRET=keep\n');
  write(path.join(app, 'data/awd.db'), 'db');
  write(path.join(app, '.web-releases/old/index.html'), 'old-web');
  write(path.join(app, '.web-releases/old/assets/old-aaa.js'), 'old-asset');
  // 带嵌入文件保护的版本才能作退回目标（dev-board#2999）
  write(path.join(app, '.web-releases/old/editor/office_thread.js'), 'readOnlyModel');
  write(path.join(app, '.web-releases/old/release-manifest.json'), '{"files":{"editor/office_thread.js":{}}}');
  fs.mkdirSync(path.join(app, 'public'), {recursive: true});
  fs.symlinkSync('../.web-releases/old', path.join(app, 'public/web'));

  // 产物（与 CI promote-next-artifact.py 输出同形）
  const rel = path.join(app, '.promote', 'rel1'), bundle = path.join(root, 'bundle'), web = path.join(root, 'web');
  write(path.join(bundle, '.next/BUILD_ID'), 'new');
  write(path.join(bundle, '.next/brand/brand.generated.json'), 'new-brand');
  write(path.join(bundle, '.next/static/chunks/new.js'), 'new-chunk');
  for (const name of ['package.json', 'package-lock.json', 'next.config.ts']) write(path.join(bundle, name), files[name]);
  const abi = process.versions.modules;
  write(path.join(bundle, 'provenance.json'), JSON.stringify({sourceSha: target, site: 'intl', buildMode: 'webpack', nodeAbi: abi}));
  write(path.join(web, 'index.html'), 'new-web');
  write(path.join(web, 'assets/new-bbb.js'), 'new-asset');
  write(path.join(web, 'editor/assets/editor-new-bbb.js'), 'new-editor-asset');
  for (const [relPath, text] of Object.entries(extraWebFiles)) write(path.join(web, relPath), text);
  fs.mkdirSync(rel, {recursive: true});
  sh('tar', ['-czf', path.join(rel, 'next-artifact.tar.gz'), '-C', bundle, '.'], root);
  sh('tar', ['-czf', path.join(rel, 'web-workbench.tar.gz'), '-C', web, '.'], root);
  const list = sh('find', ['.', '-type', 'f'], bundle).trim().split('\n').map(f => f.slice(2)).sort();
  write(path.join(rel, 'files.sha256'), list.map(f => `${sha256(fs.readFileSync(path.join(bundle, f)))}  ${f}`).join('\n') + '\n');
  const digest = f => sha256(fs.readFileSync(path.join(rel, f)));
  write(path.join(rel, 'release.env'), `SITE=intl\nSHA=${target}\nNEXT_TAR_SHA256=${digest('next-artifact.tar.gz')}\nWEB_TAR_SHA256=${digest('web-workbench.tar.gz')}\nNODE_ABI=${abi}\nAPP=${app}\nPM2_NAME=app\nNODE_BIN=\nSQLITE_PYTHON=\nHOST=www.workdeck.ai\nPORT=3000\n`);
  const run = (...args) => spawnSync('bash', [path.join(repo, 'scripts/promote-next-artifact.sh'), ...args, rel], {encoding: 'utf8', env: {...process.env, PATH: `${bin}:${process.env.PATH}`}});
  const calls = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  const at = f => fs.readFileSync(path.join(app, f), 'utf8');
  const head = () => sh('git', ['rev-parse', 'HEAD'], app).trim();
  return {root, app, rel, prev, target, run, calls, at, head, cleanup: () => fs.rmSync(root, {recursive: true, force: true})};
}

const ok = (result, label) => assert.equal(result.status, 0, `${label}\n${result.stdout}\n${result.stderr}`);

test('promote swaps artifact in, keeps rollback copies, preserves env/data, never builds', {skip: !linux && 'needs Linux'}, () => {
  const s = sandbox();
  try {
    ok(s.run('prepare'), 'prepare');
    assert.equal(s.at('.next/BUILD_ID'), 'old', 'prepare must not touch live .next');
    assert.equal(s.head(), s.prev, 'prepare must not move the checkout');
    ok(s.run('activate'), 'activate');
    assert.equal(s.at('.next/BUILD_ID'), 'new');
    assert.equal(s.at('lib/brand.generated.json'), 'new-brand', 'server scripts read the brand values of the build');
    assert.equal(s.at('.next/static/chunks/old.js'), 'old-chunk', 'previous static chunks retained');
    assert.equal(s.at('.next-old/BUILD_ID'), 'old');
    assert.match(s.at('node_modules/better-sqlite3/index.js'), /"new"/);
    assert.match(s.at('.node_modules-old/better-sqlite3/index.js'), /"old"/);
    assert.equal(s.head(), s.target);
    assert.equal(s.at('.env.local'), 'SECRET=keep\n');
    assert.equal(s.at('data/awd.db'), 'db');
    assert.equal(s.at('public/web/index.html'), 'new-web');
    assert.match(s.calls(), /pm2 restart app --update-env/);
    assert.match(s.calls(), /npm ci --no-audit --no-fund/);
    assert.doesNotMatch(s.calls(), /FORBIDDEN-BUILD|npm (install|run build)/);
    ok(s.run('activate'), 'activate retry is idempotent');
    // 发现问题后的人工回滚
    ok(s.run('rollback'), 'manual rollback');
    assert.equal(s.at('.next/BUILD_ID'), 'old');
    assert.equal(s.at('lib/brand.generated.json'), 'old-brand');
    assert.match(s.at('node_modules/better-sqlite3/index.js'), /"old"/);
    assert.equal(s.head(), s.prev);
    assert.equal(s.at('public/web/index.html'), 'old-web');
    assert.equal(s.at('public/web/assets/old-aaa.js'), 'old-asset');
    assert.equal(s.at('public/web/assets/new-bbb.js'), 'new-asset', 'rollback must preserve new-only hashed assets');
    assert.equal(s.at('public/web/editor/assets/editor-new-bbb.js'), 'new-editor-asset', 'rollback must preserve new-only editor hashed assets');
    assert.equal(s.at('.env.local'), 'SECRET=keep\n');
  } finally { s.cleanup(); }
});

test('failed health check after swap rolls back automatically and fails', {skip: !linux && 'needs Linux'}, () => {
  const s = sandbox();
  try {
    ok(s.run('prepare'), 'prepare');
    fs.writeFileSync(path.join(s.root, 'health-fail'), '');
    const result = s.run('activate');
    assert.notEqual(result.status, 0, 'activation must fail');
    assert.match(result.stdout + result.stderr, /ROLLED BACK|回滚/);
    assert.equal(s.at('.next/BUILD_ID'), 'old');
    assert.match(s.at('node_modules/better-sqlite3/index.js'), /"old"/);
    assert.equal(s.head(), s.prev);
    assert.equal(s.at('public/web/index.html'), 'old-web');
    assert.match(s.at('.promote/state'), /phase=rolled-back/);
    ok(s.run('rollback'), 'second rollback is a no-op');
    assert.notEqual(s.run('activate').status, 0, 'a rolled-back release cannot be re-activated');
  } finally { s.cleanup(); }
});

test('prepare rejects tampering and unloadable better-sqlite3 without touching live site', {skip: !linux && 'needs Linux'}, () => {
  const s = sandbox();
  try {
    const sums = path.join(s.rel, 'files.sha256');
    const original = fs.readFileSync(sums, 'utf8');
    fs.writeFileSync(sums, original.replace(/^[0-9a-f]{64}/, '0'.repeat(64)));
    assert.notEqual(s.run('prepare').status, 0, 'per-file SHA mismatch');
    fs.writeFileSync(sums, original);
    fs.appendFileSync(path.join(s.rel, 'release.env'), 'NODE_OPTIONS=--inspect\n');
    assert.match(s.run('prepare').stderr, /unexpected release.env key/);
    fs.writeFileSync(path.join(s.rel, 'release.env'), fs.readFileSync(path.join(s.rel, 'release.env'), 'utf8').replace('NODE_OPTIONS=--inspect\n', ''));
    fs.writeFileSync(path.join(s.root, 'sqlite-broken'), '');
    assert.match(s.run('prepare').stderr, /better-sqlite3 failed to load/);
    assert.notEqual(s.run('activate').status, 0, 'activate requires a successful prepare');
    assert.equal(s.at('.next/BUILD_ID'), 'old');
    assert.equal(s.head(), s.prev);
  } finally { s.cleanup(); }
});

test('rollback warns and still completes full rollback on same-name hashed asset collision', {skip: !linux && 'needs Linux'}, () => {
  // Same-name hashed file with different bytes in new release triggers web-rollback-artifact.mjs error;
  // emergency rollback must emit WARN, switch public/web back directly, and finish git/pm2 rollback.
  const s = sandbox({ 'assets/old-aaa.js': 'CORRUPTED-DIFFERENT-BYTES', 'assets/only-new.js': 'only-new' });
  try {
    ok(s.run('prepare'), 'prepare');
    ok(s.run('activate'), 'activate');
    assert.equal(s.at('public/web/index.html'), 'new-web');

    const rb = s.run('rollback');
    ok(rb, 'emergency rollback must succeed even on hashed-asset collision');
    assert.match(rb.stderr, /WARN:.*web-rollback-artifact\.mjs/, 'must log visible WARN on preserve failure');
    assert.equal(s.at('.next/BUILD_ID'), 'old');
    assert.match(s.at('node_modules/better-sqlite3/index.js'), /"old"/);
    assert.equal(s.head(), s.prev);
    assert.equal(s.at('public/web/index.html'), 'old-web');
    assert.equal(s.at('public/web/assets/old-aaa.js'), 'old-asset', 'old hashed asset must not be overwritten');
    assert.equal(fs.existsSync(path.join(s.app, 'public/web/assets/only-new.js')), false, 'pre-flight failure must not partially copy');
    assert.match(s.at('.promote/state'), /phase=rolled-back/);
  } finally { s.cleanup(); }
});

test('rollback never switches to a web release that loses embedded files', {skip: !linux && 'needs Linux'}, () => {
  const s = sandbox();
  try {
    write(path.join(s.app, '.web-releases/old/editor/office_thread.js'), 'worker before the protection');
    ok(s.run('prepare'), 'prepare');
    ok(s.run('activate'), 'activate');
    const rb = s.run('rollback');
    assert.notEqual(rb.status, 0);
    assert.match(rb.stderr, /没有嵌入文件保护，不切换/);
    assert.equal(s.at('public/web/index.html'), 'new-web');
    assert.match(s.at('.promote/state'), /phase=rollback-incomplete/);
  } finally { s.cleanup(); }
});

for (const [faultLabel, faultFile] of [['ln', 'fail-ln'], ['mv', 'fail-mv-web']]) {
  test(`manual rollback marks rollback-incomplete on ${faultLabel} failure, finishes git/pm2, and completes on retry`, {skip: !linux && 'needs Linux'}, () => {
    const s = sandbox({ 'assets/old-aaa.js': 'CORRUPTED-DIFFERENT-BYTES' });
    try {
      ok(s.run('prepare'), 'prepare');
      ok(s.run('activate'), 'activate');
      assert.equal(s.at('public/web/index.html'), 'new-web');

      const pm2Before = (s.calls().match(/pm2 restart app --update-env/g) || []).length;
      fs.writeFileSync(path.join(s.root, faultFile), '');
      const rb1 = s.run('rollback');
      assert.notEqual(rb1.status, 0, `manual rollback must exit non-zero when ${faultLabel} fails`);
      assert.match(rb1.stderr, /WARN:.*public\/web/, 'must log visible WARN when public/web switch fails');
      assert.equal(s.at('.next/BUILD_ID'), 'old');
      assert.match(s.at('node_modules/better-sqlite3/index.js'), /"old"/);
      assert.equal(s.head(), s.prev, 'git must still be rolled back');
      assert.equal((s.calls().match(/pm2 restart app --update-env/g) || []).length, pm2Before + 1, 'pm2 must still be restarted');
      assert.equal(s.at('public/web/index.html'), 'new-web', 'public/web stays on new release while symlink swap fails');
      assert.equal(fs.readdirSync(path.join(s.app, 'public')).filter(f => f.startsWith('.web-next-rollback-')).length, 0, 'temp rollback symlink must be cleaned up');
      const state1 = s.at('.promote/state').trim().split('\n');
      assert.equal(state1[state1.length - 1], 'phase=rollback-incomplete');
      assert.doesNotMatch(s.at('.promote/state'), /phase=rolled-back/);

      // Clear the fault and retry rollback to completion
      fs.rmSync(path.join(s.root, faultFile));
      const rb2 = s.run('rollback');
      ok(rb2, 'retry rollback must succeed once fault is cleared');
      assert.equal(s.at('public/web/index.html'), 'old-web');
      assert.equal(fs.readlinkSync(path.join(s.app, 'public/web')), '../.web-releases/old');
      const state2 = s.at('.promote/state').trim().split('\n');
      assert.equal(state2[state2.length - 1], 'phase=rolled-back');
    } finally { s.cleanup(); }
  });

  test(`activate auto-rollback marks rollback-incomplete on ${faultLabel} failure, finishes git/pm2, and completes on manual retry`, {skip: !linux && 'needs Linux'}, () => {
    const s = sandbox({ 'assets/old-aaa.js': 'CORRUPTED-DIFFERENT-BYTES' });
    try {
      ok(s.run('prepare'), 'prepare');
      fs.writeFileSync(path.join(s.root, 'health-fail'), '');
      fs.writeFileSync(path.join(s.root, faultFile), '');

      const act = s.run('activate');
      assert.notEqual(act.status, 0, 'activate must fail');
      assert.match(act.stderr, /WARN:.*public\/web/, 'auto-rollback must log visible WARN when public/web switch fails');
      assert.equal(s.at('.next/BUILD_ID'), 'old');
      assert.match(s.at('node_modules/better-sqlite3/index.js'), /"old"/);
      assert.equal(s.head(), s.prev, 'git must still be rolled back during auto-rollback');
      assert.equal((s.calls().match(/pm2 restart app --update-env/g) || []).length, 2, 'pm2 must restart once for activate and once for rollback');
      assert.equal(s.at('public/web/index.html'), 'new-web');
      assert.equal(fs.readdirSync(path.join(s.app, 'public')).filter(f => f.startsWith('.web-next-rollback-')).length, 0, 'temp rollback symlink must be cleaned up');
      const state1 = s.at('.promote/state').trim().split('\n');
      assert.equal(state1[state1.length - 1], 'phase=rollback-incomplete');
      assert.doesNotMatch(s.at('.promote/state'), /phase=rolled-back/);

      // Clear fault and re-run rollback to finish switching public/web
      fs.rmSync(path.join(s.root, faultFile));
      const rb = s.run('rollback');
      ok(rb, 'manual rollback retry after incomplete auto-rollback must succeed');
      assert.equal(s.at('public/web/index.html'), 'old-web');
      assert.equal(fs.readlinkSync(path.join(s.app, 'public/web')), '../.web-releases/old');
      const state2 = s.at('.promote/state').trim().split('\n');
      assert.equal(state2[state2.length - 1], 'phase=rolled-back');
    } finally { s.cleanup(); }
  });
}
