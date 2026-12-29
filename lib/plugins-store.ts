import { parse as parseYaml } from 'yaml';
import { SELLS_ITEMS } from '@/lib/features';
import { withTransaction } from './db';
import { publicHttpsUrl, validatePluginPlatformManifest } from './plugin-manifest-platform';
import { toZhHant } from '@/lib/zh-hant';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { scanPluginPackage, type ScanReport } from './plugin-scan';
import { canonicalPayload, signPayload, sha256, type SignedPayload } from './plugin-signing';
import { siteConfig } from './site-config';
import { isLocale, LOCALE_META } from '@/i18n-config';
import { PLUGIN_EN } from '@/lib/plugin-en';

/**
 * 插件的提交 / 审核 / 分发存储。契约见桌面端仓库 docs/PLUGIN_DISTRIBUTION.md，
 * Web 插件（web/ + frontendEntry）见 docs/NATIVE_PACK_DISTRIBUTION.md §11。
 *
 * 与 Skill 的关键区别：Skill 是纯文本、登录即发布；插件是可执行代码、
 * 与宿主同 JVM 同权限，因此**必须人工审核后签名才能上架，没有自动通过路径**。
 *
 * 二进制不放 public/——那样会绕过状态检查被直接下载。统一存 data/plugin-files/
 * 由 API 路由按状态与路径白名单流式返回。
 */

const PLUGINS_FILE = path.join(process.cwd(), 'data', 'plugins.json');
const FILES_ROOT = path.join(process.cwd(), 'data', 'plugin-files');

export const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-]{1,49}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

/** 受理硬性上限，见 PLUGIN_DISTRIBUTION.md §3 */
export const LIMITS = {
  packageBytes: 20 * 1024 * 1024,
  entryCount: 2000,
  singleFileBytes: 50 * 1024 * 1024,
  unpackedBytes: 100 * 1024 * 1024,
};

export type PluginStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export interface PluginToolInfo {
  name: string;
  description?: string;
  permissions?: string[];
}

export interface PluginEntry {
  id: string;
  version: string;
  name: string;
  description: string;
  icon?: string;
  author: string; // 提交者 username（快照，便于 registry 直出）
  authorId: string;
  homepage?: string;
  permissions: string[];
  tools: PluginToolInfo[];
  /** Web 插件入口（web/ 之下的相对路径）；纯 JAR 插件为空。见 NATIVE_PACK_DISTRIBUTION.md §11 */
  frontendEntry?: string;
  /** 相对包根路径 -> sha256 */
  files: Record<string, string>;
  size: number;
  status: PluginStatus;
  scan: ScanReport;
  /** 审核意见：驳回原因或封禁原因 */
  reviewNote?: string;
  reviewedAt?: string;
  signature?: string; // 审核通过时生成
  publishedAt?: string;
  downloads: number;
  submittedAt: string;
  updatedAt: string;
  priceCents?: number; // 定价（分），缺省/0 = 免费（PR-W3）
  pricingModel?: 'once'; // 预留字段，本轮只有一次性买断
  /** 免费开源网页投稿不依赖开发者资格；收费、闭源及令牌投稿仍需资格与声明权限复核。 */
  requiresDeveloperReview?: boolean;
}

/** 定价上限：¥1999，与 lib/products.ts 保持一致 */
export const MAX_PLUGIN_PRICE_CENTS = SELLS_ITEMS ? 199900 : 0;

function ensureDirs() {
  fs.mkdirSync(path.join(process.cwd(), 'data'), { recursive: true });
  fs.mkdirSync(FILES_ROOT, { recursive: true });
}

function readPlugins(): PluginEntry[] {
  ensureDirs();
  if (!fs.existsSync(PLUGINS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(PLUGINS_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function writePlugins(list: PluginEntry[]) {
  ensureDirs();
  // 先写临时文件再 rename：审核与下载并发时避免读到半截 JSON
  const tmp = `${PLUGINS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, PLUGINS_FILE);
}

export function listPlugins(filter?: { status?: PluginStatus }): PluginEntry[] {
  const all = readPlugins();
  const list = filter?.status ? all.filter((p) => p.status === filter.status) : all;
  return [...list].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

export function getPlugin(id: string, version?: string): PluginEntry | undefined {
  const all = readPlugins();
  if (version) return all.find((p) => p.id === id && p.version === version);
  // 不指定版本时返回该 id 最新的已上架版本，没有则返回最新提交
  const sameId = all.filter((p) => p.id === id);
  const approved = sameId.filter((p) => p.status === 'approved');
  const pool = approved.length ? approved : sameId;
  return pool.sort((a, b) => compareSemver(b.version, a.version))[0];
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export type SubmitError =
  | 'developer_approval_required'
  | 'developer_permissions_required'
  | 'package_too_large'
  | 'too_many_entries'
  | 'file_too_large'
  | 'unpacked_too_large'
  | 'bad_zip'
  | 'unsafe_path'
  | 'manifest_missing'
  | 'manifest_invalid'
  | 'invalid_id'
  | 'invalid_version'
  | 'invalid_price'
  | 'id_taken'
  | 'version_not_newer'
  | 'jar_missing'
  | 'frontend_entry_invalid'
  | 'no_payload'
  | 'contributed_file_missing';

/** Web 插件资源目录：frontendEntry 必须落在它之下 */
export const WEB_DIR = 'web/';

function pluginDisplayLocales(language?: string): string[] {
  const locale = isLocale(language) ? language : siteConfig.defaultLocale;
  // zh-TW readers get converted zh-CN before English (POLISH X47).
  if (locale === 'zh-hant') return ['zh-TW', 'zh-CN', 'en-US'];
  return [...new Set([LOCALE_META[locale].bcp47, 'en-US', 'zh-CN'])];
}

function pluginDisplayText(value: unknown, fallback: string, files: Map<string, Buffer>, locales = pluginDisplayLocales(), literalKeys: string[] = []): string {
  const text = String(value || fallback);
  const token = /^%([^%]+)%$/.exec(text);
  if (!token && !literalKeys.length) return text;
  // A literal manifest string is in the author's own language. Translate it only from the visitor's
  // dictionary, or English for non-Chinese visitors; never swap it for Chinese or another fallback.
  // zh-TW readers also take the zh-CN dictionary (converted by the caller, X47): same language, other script.
  const visitor = locales[0];
  const tryLocales = token ? locales : visitor === 'zh-TW' ? ['zh-TW', 'zh-CN'] : visitor.startsWith('zh-') ? [visitor] : [...new Set([visitor, 'en-US'])];
  const keys = token ? [token[1]] : literalKeys;
  for (const locale of tryLocales) {
    const bytes = files.get(`l10n/${locale}.json`);
    if (!bytes) continue;
    try {
      const dict = JSON.parse(bytes.toString('utf8'));
      for (const key of keys) {
        const translated = dict?.[key];
        if (typeof translated === 'string' && translated.trim() && !/^%[^%]+%$/.test(translated)) return translated;
      }
    } catch { /* Invalid optional dictionary: try the fallback language. */ }
  }
  return token ? fallback : text;
}

/** Resolve display at read time: INTL mirrors CN-signed entries without rewriting them. */
/**
 * manifest.json `minHostVersion` of this exact version (W39): the oldest app that can run it.
 * Undefined when the manifest has none or it is not plain x.y.z, so old entries keep today's behaviour.
 */
export function getPluginMinHostVersion(entry: PluginEntry): string | undefined {
  try {
    const bytes = readEntryFile(entry, 'manifest.json');
    if (!bytes) return undefined;
    const v = JSON.parse(bytes.toString('utf8'))?.minHostVersion;
    return typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v.trim()) ? v.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function getPluginDisplay(entry: PluginEntry, language?: string): Pick<PluginEntry, 'name' | 'description'> {
  const display = packageDisplay(entry, language);
  // Non-Chinese visitors: a package without English falls back to the curated copy (lib/plugin-en.ts, X34).
  // Only for an explicit visitor language: without one (registry base fields) the package text stays, so the
  // intl site's English default never puts the curated copy outside i18n.en.
  const en = PLUGIN_EN[entry.id];
  if (en && language && !pluginDisplayLocales(language)[0].startsWith('zh-') && /[\u4e00-\u9fff]/.test(display.name + display.description)) return en;
  return display;
}

function packageDisplay(entry: PluginEntry, language?: string): Pick<PluginEntry, 'name' | 'description'> {
  const fallback = language === 'zh-hant'
    ? { name: toZhHant(entry.name), description: toZhHant(entry.description) }
    : { name: entry.name, description: entry.description };
  try {
    const manifestBytes = readEntryFile(entry, 'manifest.json');
    if (!manifestBytes) return fallback;
    const manifest = JSON.parse(manifestBytes.toString('utf8'));
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return fallback;
    const files = new Map<string, Buffer>();
    const locales = pluginDisplayLocales(language);
    for (const locale of locales) {
      const name = `l10n/${locale}.json`;
      const bytes = readEntryFile(entry, name);
      if (bytes) files.set(name, bytes);
    }
    const display = {
      name: pluginDisplayText(manifest.name, entry.name, files, locales, ['plugin.name']),
      description: pluginDisplayText(manifest.description, entry.description, files, locales, ['plugin.description', 'plugin.desc']),
    };
    // zh-TW visitors: a plugin without zh-TW l10n falls back to Simplified; convert it (Taiwan terms, POLISH X47).
    return language === 'zh-hant' ? { name: toZhHant(display.name), description: toZhHant(display.description) } : display;
  } catch { // Older mirrored entries may not have readable package metadata.
    return fallback;
  }
}

/**
 * 受理一个提交包。全部硬性检查通过后落盘为 pending，等待人工审核。
 * 任一检查失败都不落任何文件。
 */
export function submitPlugin(
  zipBuffer: Buffer,
  author: { id: string; username: string },
  opts?: { priceCents?: number; allowedPermissions?: readonly string[]; communitySubmission?: boolean; developerApproved?: boolean }
): { plugin?: PluginEntry; error?: SubmitError; detail?: string } {
  if (zipBuffer.length > LIMITS.packageBytes) return { error: 'package_too_large' };

  let zip: AdmZip;
  try {
    zip = new AdmZip(zipBuffer);
  } catch {
    return { error: 'bad_zip' };
  }

  const entries = zip.getEntries();
  if (entries.length > LIMITS.entryCount) return { error: 'too_many_entries' };

  // 逐条目做 zip slip 与体积检查，同时读进内存
  const files = new Map<string, Buffer>();
  let unpackedBytes = 0;
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const name = entry.entryName;
    if (name.split('/').some(part => /^\.awd-(?:dev|service-trust|bundled)(?:$|[.-])/i.test(part)) || files.has(name) || ((entry.attr >>> 16) & 0o170000) === 0o120000) return { error: 'unsafe_path', detail: name };
    if (!isSafeEntryPath(name)) return { error: 'unsafe_path', detail: name };
    if (entry.header.size > LIMITS.singleFileBytes) return { error: 'file_too_large', detail: name };
    if (unpackedBytes + entry.header.size > LIMITS.unpackedBytes) return { error: 'unpacked_too_large', detail: name };
    unpackedBytes += entry.header.size;
    try {
      files.set(name, entry.getData());
    } catch {
      return { error: 'bad_zip', detail: name };
    }
  }

  const manifestBuf = files.get('manifest.json');
  if (!manifestBuf) return { error: 'manifest_missing' };

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestBuf.toString('utf-8'));
  } catch {
    return { error: 'manifest_invalid' };
  }

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { error: 'manifest_invalid' };
  let platformPayload = 0;
  try { platformPayload = validatePluginPlatformManifest(manifest, files, { allowOfficialAccountAuth: author.id === 'awd-official' }).payloadCount; }
  catch (error) { return { error: 'manifest_invalid', detail: error instanceof Error ? error.message : 'Invalid platform contract' }; }

  const id = String(manifest.id || '').trim().toLowerCase();
  if (!PLUGIN_ID_RE.test(id)) return { error: 'invalid_id' };
  const version = String(manifest.version || '').trim();
  if (!SEMVER_RE.test(version)) return { error: 'invalid_version' };

  const existing = readPlugins().filter((p) => p.id === id);
  if (existing.length) {
    // id 归属：只有原作者能发新版本
    if (existing[0].authorId !== author.id) return { error: 'id_taken' };
    const highest = existing.map((p) => p.version).sort(compareSemver).pop()!;
    if (compareSemver(version, highest) <= 0) {
      return { error: 'version_not_newer', detail: `已有版本 ${highest}` };
    }
  }

  // 定价缺省继承（PR-W3 审查修复）：新版本漏传价格时沿用上一版本标价，
  // 防止付费插件因脚本/旧表单漏传 priceCents 在审核通过后静默变免费；显式传 0 才是改为免费
  let priceCents = opts?.priceCents;
  // 只看上架过的版本：试跑、签名失败或被驳回的版本没有人能买，它的价格不算数。
  // 从未上架过时，用户投稿沿用上一次提交的价格（表单这样承诺）；官方插件按免费算。
  const base = [existing.filter((p) => p.status === 'approved'), existing.filter((p) => p.publishedAt), author.id === 'awd-official' ? [] : existing].find((l) => l.length) ?? [];
  const current = [...base].sort((a, b) => compareSemver(a.version, b.version)).pop()?.priceCents ?? 0;
  if (priceCents === undefined) priceCents = current;
  let openSource = false;
  try {
    publicHttpsUrl(manifest.homepage);
    openSource = true;
  } catch { /* A public source link is required for unqualified community submissions. */ }
  const requiresDeveloperReview = !opts?.communitySubmission || (priceCents ?? 0) > 0 || !openSource;
  if (requiresDeveloperReview && opts?.communitySubmission && !opts.developerApproved) return { error: 'developer_approval_required' };
  // Without paid submissions a user's price may stay or go, but not be set or changed (as for skills). The brand sells its own plugins all the same.
  if (priceCents && priceCents !== current && !siteConfig.allowPaidSubmissions && author.id !== 'awd-official') return { error: 'invalid_price' };

  const backendJars = Array.isArray(manifest.backendJars) ? (manifest.backendJars as string[]) : [];
  for (const jarName of backendJars) {
    if (!isSafeEntryPath(jarName) || !files.has(jarName)) {
      return { error: 'jar_missing', detail: jarName };
    }
  }

  // Web 插件（NATIVE_PACK_DISTRIBUTION.md §11）：frontendEntry 指向包内 web/ 下的静态入口。
  // 越界（../、web/ 之外、绝对路径）与指向不存在的文件都拒收——桌面端会把 web/ 整个
  // 静态服务出去，入口路径是它唯一的加载依据，这里放行等于让它去 load 一个不存在的东西。
  const frontendEntry = manifest.frontendEntry == null ? '' : String(manifest.frontendEntry).trim();
  if (frontendEntry) {
    if (
      !isSafeEntryPath(frontendEntry) ||
      !frontendEntry.startsWith(WEB_DIR) ||
      !files.has(frontendEntry)
    ) {
      return { error: 'frontend_entry_invalid', detail: frontendEntry };
    }
  }

  // 声明式贡献点（桌面仓插件规范 v2.9 §14）：纯声明插件（只有 manifest + 数据文件）
  // 也是合法载荷——模板/样式画像/皮肤声明的文件必须真实存在于包内（与 backendJars 同口径）。
  const contributes = (manifest.contributes ?? {}) as Record<string, unknown>;
  const declaredFiles: string[] = [];
  for (const key of ['templates', 'styleProfiles', 'themes'] as const) {
    const arr = Array.isArray(contributes[key]) ? (contributes[key] as { file?: unknown }[]) : [];
    for (const item of arr) {
      const rel = item && item.file != null ? String(item.file).trim() : '';
      if (!rel || !isSafeEntryPath(rel) || !files.has(rel)) {
        return { error: 'contributed_file_missing', detail: `${key}: ${rel || '(空)'}` };
      }
      declaredFiles.push(rel);
    }
  }
  const settingsCount = Array.isArray(manifest.settings) ? (manifest.settings as unknown[]).length : 0;
  const evidenceSourceCount = Array.isArray((contributes as { evidenceSources?: unknown[] }).evidenceSources)
    ? ((contributes as { evidenceSources?: unknown[] }).evidenceSources as unknown[]).length
    : 0;

  // 全部为空 = 这个包什么都不做，收下来只会浪费审核人力。
  // 声明式内容（模板/画像/皮肤/设置/证据来源声明）算合法载荷。
  if (!backendJars.length && !frontendEntry && !declaredFiles.length && !settingsCount && !evidenceSourceCount && !platformPayload) {
    // A pack may hold only skills, if every one of them can be loaded.
    const skills: unknown[] = Array.isArray(manifest.skills) ? manifest.skills : [];
    const broken = skills.find(dir => !isSkillFolder(dir, files));
    if (!skills.length || broken !== undefined) return { error: 'no_payload', ...(broken !== undefined ? { detail: `skills: ${String(broken)}` } : {}) };
  }

  const permissions = Array.isArray(manifest.permissions) ? (manifest.permissions as string[]) : [];
  if (opts?.allowedPermissions && permissions.some(p => !opts.allowedPermissions!.includes(p))) return { error: 'developer_permissions_required' };
  let scan: ScanReport;
  try {
    scan = scanPluginPackage({ files: expandJarClasses(files, backendJars), declaredPermissions: permissions });
  } catch (error) {
    if (error instanceof Error && error.message === 'unpacked_too_large') return { error: 'unpacked_too_large' };
    throw error;
  }

  const fileHashes: Record<string, string> = {};
  let size = 0;
  for (const [name, buf] of files) {
    fileHashes[name] = sha256(buf);
    size += buf.length;
  }

  const now = new Date().toISOString();
  const entry: PluginEntry = {
    id,
    version,
    name: pluginDisplayText(manifest.name, id, files),
    description: pluginDisplayText(manifest.description, '', files),
    icon: manifest.icon ? String(manifest.icon) : undefined,
    author: author.username,
    authorId: author.id,
    homepage: manifest.homepage ? String(manifest.homepage) : undefined,
    permissions,
    tools: Array.isArray(manifest.tools) ? (manifest.tools as PluginToolInfo[]) : [],
    frontendEntry: frontendEntry || undefined,
    files: fileHashes,
    size,
    status: 'pending',
    scan,
    downloads: 0,
    submittedAt: now,
    updatedAt: now,
    // 0 = 免费不落字段；pricingModel 固定 once（预留）
    priceCents: priceCents && priceCents > 0 ? priceCents : undefined,
    pricingModel: 'once',
    requiresDeveloperReview,
  };

  // 落盘：data/plugin-files/<id>/<version>/...
  const destRoot = path.join(FILES_ROOT, id, version);
  fs.rmSync(destRoot, { recursive: true, force: true });
  for (const [name, buf] of files) {
    const dest = path.join(destRoot, name);
    if (!isInside(destRoot, dest)) return { error: 'unsafe_path', detail: name };
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
  }

  withTransaction(() => writePlugins([...readPlugins(), entry]));
  return { plugin: entry };
}

/** A text file of a skill as the desktop app reads it: UTF-8, up to 200 KB. */
function skillText(files: Map<string, Buffer>, name: string): string | null {
  const bytes = files.get(name);
  if (!bytes || bytes.length > 200 * 1024) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

/** The desktop app can load this folder. Like the app: skill.yml decides if it is there, else SKILL.md. */
function isSkillFolder(dir: unknown, files: Map<string, Buffer>): boolean {
  const folder = typeof dir === 'string' ? dir.replace(/\/$/, '') : '';
  if (!isSafeEntryPath(folder)) return false;
  return files.has(`${folder}/skill.yml`) ? isYamlSkill(folder, files) : isMarkdownSkill(skillText(files, `${folder}/SKILL.md`));
}

/** skill.yml with an id, triggers and a prompt file (docs/SKILL_SPEC.md in the main repo). */
function isYamlSkill(folder: string, files: Map<string, Buffer>): boolean {
  const text = skillText(files, `${folder}/skill.yml`);
  let skill: Record<string, unknown> | null = null;
  try { skill = text === null ? null : parseYaml(text, { version: '1.1', logLevel: 'error' }); } catch { return false; }
  if (!skill || typeof skill !== 'object' || Array.isArray(skill)) return false;
  const filled = (value: unknown) => ['string', 'number'].includes(typeof value) && !!String(value).trim();
  if (!filled(skill.id) || !Array.isArray(skill.triggers) || !skill.triggers.some(filled)) return false;
  const prompt = filled(skill.prompt) ? String(skill.prompt) : 'prompt.md';
  if (!isSafeEntryPath(prompt) || !skillText(files, `${folder}/${prompt}`)?.trim()) return false;
  // One unreadable optional text makes the app skip the whole skill.
  return [...files.keys()].every(name => !(name === `${folder}/prompt.en.md` || (name.startsWith(`${folder}/checklists/`) && name.endsWith('.md'))) || skillText(files, name) !== null);
}

/** SKILL.md with instructions after the optional front matter. */
function isMarkdownSkill(text: string | null): boolean {
  if (text === null) return false;
  const lines = text.split(/\r?\n/);
  if (/^---[ \t]*$/.test(lines[0])) {
    const end = lines.findIndex((line, i) => i > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line));
    if (end < 0) return false;
    lines.splice(0, end + 1);
  }
  return !!lines.join('\n').trim();
}

/** zip 条目路径必须是包内相对路径：不含 ..、不是绝对路径、不含盘符或反斜杠 */
function isSafeEntryPath(name: string): boolean {
  if (!name || name.length > 255) return false;
  if (name.startsWith('/') || name.startsWith('\\') || /^[a-zA-Z]:/.test(name)) return false;
  if (name.includes('\\')) return false;
  return !name.split('/').some((seg) => seg === '..' || seg === '.');
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * 把 JAR 内的 .class 解出来交给扫描器——JAR 本身是压缩的 zip，
 * 直接扫外层字节匹配不到常量池里的字符串。
 */
function expandJarClasses(files: Map<string, Buffer>, jarNames: string[]): Map<string, Buffer> {
  const expanded = new Map(files);
  let expandedBytes = 0;
  for (const jarName of jarNames) {
    const jarBuf = files.get(jarName);
    if (!jarBuf) continue;
    try {
      for (const e of new AdmZip(jarBuf).getEntries()) {
        if (e.isDirectory || !e.entryName.endsWith('.class')) continue;
        expandedBytes += e.header.size;
        if (expandedBytes > LIMITS.unpackedBytes) throw new Error('unpacked_too_large');
        expanded.set(`${jarName}!${e.entryName}`, e.getData());
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'unpacked_too_large') throw error;
      // JAR 解不开时交给人工审核判断，不在此拦截
    }
  }
  return expanded;
}

/** 审核通过：生成签名并上架。未配置签名私钥时返回 false，调用方须提示配置。 */
export function approvePlugin(id: string, version: string): { ok: boolean; reason?: string } {
  return withTransaction(() => {
  const all = readPlugins();
  const entry = all.find((p) => p.id === id && p.version === version);
  if (!entry) return { ok: false, reason: 'not_found' };

  const publishedAt = new Date().toISOString();
  const payload: SignedPayload = { id: entry.id, version: entry.version, publishedAt, files: entry.files };
  const signature = signPayload(payload);
  if (!signature) return { ok: false, reason: 'signing_not_configured' };

  entry.status = 'approved';
  entry.signature = signature;
  entry.publishedAt = publishedAt;
  entry.reviewedAt = publishedAt;
  entry.reviewNote = undefined;
  entry.updatedAt = publishedAt;
  writePlugins(all);
  return { ok: true };
  });
}

export function rejectPlugin(id: string, version: string, note: string): boolean {
  return withTransaction(() => {
  const all = readPlugins();
  const entry = all.find((p) => p.id === id && p.version === version);
  if (!entry) return false;
  const now = new Date().toISOString();
  entry.status = 'rejected';
  entry.reviewNote = note;
  entry.reviewedAt = now;
  entry.updatedAt = now;
  entry.signature = undefined;
  writePlugins(all);
  return true;
  });
}

/** 封禁一个已上架版本；version 传 '*' 封禁该 id 全部版本 */
export function revokePlugin(id: string, version: string, reason: string): boolean {
  return withTransaction(() => {
  const all = readPlugins();
  const targets = version === '*' ? all.filter((p) => p.id === id) : all.filter((p) => p.id === id && p.version === version);
  if (!targets.length) return false;
  const now = new Date().toISOString();
  for (const t of targets) {
    t.status = 'revoked';
    t.reviewNote = reason;
    t.reviewedAt = now;
    t.updatedAt = now;
  }
  writePlugins(all);
  return true;
  });
}

export function incrementDownloads(id: string, version: string) {
  return withTransaction(() => {
  const all = readPlugins();
  const entry = all.find((p) => p.id === id && p.version === version);
  if (!entry) return;
  entry.downloads += 1;
  writePlugins(all);
  });
}

/** 读取某版本包内的一个文件；path 必须是该版本 files 里登记过的键 */
export function readPluginFile(id: string, version: string, relPath: string): Buffer | undefined {
  if (!PLUGIN_ID_RE.test(id) || !SEMVER_RE.test(version) || !isSafeEntryPath(relPath)) return undefined;
  const entry = getPlugin(id, version);
  return entry ? readEntryFile(entry, relPath) : undefined;
}

/** Same checks as readPluginFile, for an entry already in hand: no registry re-read per file. */
function readEntryFile(entry: PluginEntry, relPath: string): Buffer | undefined {
  if (!PLUGIN_ID_RE.test(entry.id) || !SEMVER_RE.test(entry.version) || !isSafeEntryPath(relPath)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(entry.files, relPath)) return undefined;
  const root = path.join(FILES_ROOT, entry.id, entry.version);
  const target = path.join(root, relPath);
  if (!isInside(root, target) || !fs.existsSync(target)) return undefined;
  return fs.readFileSync(target);
}

/** 供自检：重建签名载荷，确认与签名时一致 */
export function payloadOf(entry: PluginEntry): SignedPayload {
  return {
    id: entry.id,
    version: entry.version,
    publishedAt: entry.publishedAt || '',
    files: entry.files,
  };
}

export { canonicalPayload };
