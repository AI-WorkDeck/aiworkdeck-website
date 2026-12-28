/**
 * 官方插件上架脚本（维护者侧）。三方作者仍走网站的上传页 + 后台审核；
 * 这个脚本只服务「我们自己发布的插件」——它调的是同一套真实代码：
 * submitPlugin() 受理（含自动扫描、files 哈希、体积与路径校验），
 * 再 approvePlugin() 按管理员动作签名上架。没有任何绕过校验的旁路。
 *
 * 必须在网站部署目录下运行（plugins-store 按 process.cwd()/data 读写），
 * 且 env 里要有 AWD_PLUGIN_SIGNING_KEY，否则 approve 会以 signing_not_configured 失败。
 *
 *   cd /www/wwwroot/www.aiworkdeck.com/new
 *   set -a && . ./.env.local && set +a
 *   node publish-plugin.mjs <插件.zip> [--price-cents N] [--dry-run]
 *
 * 写 plugins.json 要与站点进程共用数据库锁，所以打包时加 `--external:better-sqlite3`（用站点目录自己的模块），
 * 产物放在站点目录里，用 node v22 运行。
 *
 * 本地自测（不碰真实数据）：在一个空目录里跑，data/ 会建在那个空目录下。
 */
import fs from 'fs';
import path from 'path';

// 打包成 CJS 跑（adm-zip 是 CJS，ESM 打包下 require 垫片会炸），所以这里用 require。
declare const require: (m: string) => unknown;

const { OFFICIAL_AUTHOR_ID, OFFICIAL_AUTHOR_NAME } = require('@/lib/store-plugins') as typeof import('@/lib/store-plugins');
const AUTHOR = { id: OFFICIAL_AUTHOR_ID, username: OFFICIAL_AUTHOR_NAME };

function stop(message: string): never {
  console.error(`${message}\n用法：node publish-plugin.mjs <插件.zip> [--price-cents N] [--dry-run]`);
  process.exit(1);
}

// 认不出来的参数一律停下：价格或 --dry-run 写错了却照样上架，用户就会按错的价格买
let zipPath = '';
let dryRun = false;
let priceCents: number | undefined; // 不带价格 = 沿用上一版本的价格；0 = 改为免费
const args = process.argv.slice(2);
while (args.length) {
  const arg = args.shift()!;
  if (arg === '--dry-run') dryRun = true;
  else if (arg === '--price-cents' || arg.startsWith('--price-cents=')) {
    const value = arg === '--price-cents' ? args.shift() ?? '' : arg.slice('--price-cents='.length);
    if (priceCents !== undefined || !/^\d{1,6}$/.test(value)) stop(`价格无效（单位：分的整数，只写一次）：${arg} ${value}`);
    priceCents = Number(value);
  } else if (arg.startsWith('-') || zipPath) stop(`不认识的参数：${arg}`);
  else zipPath = arg;
}
if (!zipPath) stop('缺少插件包');
if (!fs.existsSync(zipPath)) {
  console.error('找不到 zip：' + zipPath);
  process.exit(1);
}

const { submitPlugin, approvePlugin, getPlugin, MAX_PLUGIN_PRICE_CENTS } = require('@/lib/plugins-store') as typeof import('@/lib/plugins-store');
if (priceCents !== undefined && priceCents > MAX_PLUGIN_PRICE_CENTS) stop(`价格超过上限 ${MAX_PLUGIN_PRICE_CENTS} 分`);

const buf = fs.readFileSync(path.resolve(zipPath));
console.log(`受理 ${path.basename(zipPath)}（${buf.length} 字节），作者 ${AUTHOR.username}`);

const res = submitPlugin(buf, AUTHOR, { priceCents });
if (!('plugin' in res) || !res.plugin) {
  console.error('受理失败：' + (res as { error?: string }).error + ' ' + ((res as { detail?: string }).detail || ''));
  process.exit(2);
}
const p = res.plugin;
console.log(`受理通过：${p.id}@${p.version}「${p.name}」，${Object.keys(p.files).length} 个文件 / ${p.size} 字节`);
console.log('声明权限：' + (p.permissions.join(', ') || '（无）'));
console.log('工具：' + p.tools.map((t) => t.name).join(', '));

// 扫描报告是审核依据，必须打出来给人看——不打就等于自动通过
const scan = p.scan as unknown as Record<string, unknown> | undefined;
if (scan) console.log('扫描报告：' + JSON.stringify(scan).slice(0, 1200));

if (dryRun) {
  console.log('--dry-run：停在 pending，不签名不上架。');
  process.exit(0);
}

const appr = approvePlugin(p.id, p.version);
if (!appr.ok) {
  console.error('上架失败：' + appr.reason + (appr.reason === 'signing_not_configured' ? '（env 缺 AWD_PLUGIN_SIGNING_KEY）' : ''));
  process.exit(3);
}
const after = getPlugin(p.id, p.version);
console.log(`已上架：status=${after?.status} publishedAt=${after?.publishedAt} 签名长度=${(after?.signature || '').length}`);
console.log(`价格：${p.priceCents ? p.priceCents + ' 分' : '免费'}`);
