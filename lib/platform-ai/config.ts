// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getDb } from '../db';
import { SITE_ID, siteConfig } from '../site-config';
// Explicit product selection; new supplier releases never enter the menu automatically.
export const BAILIAN_CHAT_MODELS = ['qwen3.8-max', 'qwen4-max', 'deepseek-v4-pro-0813', 'deepseek-v4.1-flash-1017', 'kimi/kimi-k3.1-pro', 'glm-5.3', 'MiniMax/MiniMax-M3.1-Flash'] as const;
/**
 * Not in the menu, but called by name: sorting of phone captures, the review step of automatic writing and the web client
 * (qwen3.8-flash), dictation (qwen3.8-omni-flash). The gateway serves them; `helperModels` in the model list describes them.
 */
export const BAILIAN_HELPER_MODELS = ['qwen3.8-flash', 'qwen3.8-omni-flash'] as const;
/** Offered in the menu, never picked for the user: no default or fallback may land on these. */
export const BAILIAN_CHOICE_ONLY: ReadonlySet<string> = new Set(['qwen4-max']);
/** Menu hint keys. The app holds the wording in its own languages and ignores a key it does not know. */
export const BAILIAN_MODEL_NOTES: Record<string, string> = { 'qwen4-max': 'long_files' };
export const platformProvider = () => SITE_ID === 'cn' ? 'bailian' as const : 'openrouter' as const;

function readAiConfigFileRaw(): Record<string, any> {
  try {
    const p = path.join(process.cwd(), 'data', 'ai-config.json');
    if (!existsSync(p)) return {};
    return JSON.parse(readFileSync(p, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function deepseekConfig() {
  const file = readAiConfigFileRaw();
  const apiKey = (process.env.AWD_DEEPSEEK_API_KEY?.trim() || (typeof file.deepseekApiKey === 'string' ? file.deepseekApiKey.trim() : '')) || '';
  const rawBase = process.env.AWD_DEEPSEEK_BASE_URL?.trim() || (typeof file.deepseekBaseUrl === 'string' ? file.deepseekBaseUrl.trim() : '') || 'https://api.deepseek.com/v1';
  const defaultModel = process.env.AWD_DEEPSEEK_DEFAULT_MODEL?.trim() || (typeof file.deepseekDefaultModel === 'string' ? file.deepseekDefaultModel.trim() : '') || 'deepseek/deepseek-chat';
  return {
    apiKey,
    baseUrl: /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/.test(rawBase) ? rawBase.replace(/\/+$/, '') : '',
    defaultModel,
  };
}

export const deepseekConfigured = () => {
  const c = deepseekConfig();
  return !!(c.apiKey && c.baseUrl);
};

export function isDeepSeekModelId(modelId: string): boolean {
  const m = (modelId || '').trim().toLowerCase();
  return m === 'deepseek-chat' || m === 'deepseek-reasoner' || m === 'deepseek-v3' || m === 'deepseek-v3.2' || m === 'deepseek-r1' || m === 'deepseek-v4-pro-0813' || m === 'deepseek-v4.1-flash-1017' || m.startsWith('deepseek/');
}

export function mapToDeepSeekUpstreamModel(modelId: string): string {
  const m = (modelId || '').trim().toLowerCase();
  if (m.includes('reasoner') || m.includes('r1')) return 'deepseek-reasoner';
  return 'deepseek-chat';
}
export function bailianConfig() {
  const workspace = process.env.BAILIAN_WORKSPACE_ID?.trim();
  const raw = process.env.BAILIAN_BASE_URL || (workspace ? `https://${workspace}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` : '');
  let baseUrl = '';
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && !url.hash
      && (url.hostname === 'dashscope.aliyuncs.com' || /^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(url.hostname))
      && url.pathname.replace(/\/$/, '') === '/compatible-mode/v1') baseUrl = raw.replace(/\/$/, '');
  } catch { /* Invalid configuration fails closed. */ }
  return { apiKey: process.env.DASHSCOPE_API_KEY || '', baseUrl,
    defaultModel: 'qwen3.8-max' };
}
/**
 * Signs runtime tokens (./auth.ts). One secret at a time: once AWD_RUNTIME_TOKEN_SECRET is set, only tokens signed with it
 * are accepted. A server that does not have the setting yet keeps signing with AWD_KEY_ENCRYPTION_SECRET. A value that is
 * empty, too short or the same as the encryption secret counts as not configured, never as "use the other one". Spaces
 * around the value do not count.
 * A server with a row in runtime_token_signer has moved to a secret of its own, and the row says which one. If the setting is
 * then missing or another one (an old .env.local put back, for example), that is not configured either.
 */
export function runtimeTokenSecret(): string | null {
  const own = process.env.AWD_RUNTIME_TOKEN_SECRET?.trim(), encryption = process.env.AWD_KEY_ENCRYPTION_SECRET;
  const secret = own === undefined ? encryption : own.length >= 32 && own !== encryption?.trim() ? own : null;
  if (!secret) return null;
  const moved = getDb().prepare('SELECT mark FROM runtime_token_signer').get() as { mark: string } | undefined;
  return moved && moved.mark !== runtimeTokenMark(secret) ? null : secret;
}
/** Tells whether two places hold the same signing secret, without holding the secret. */
export const runtimeTokenMark = (secret: string) => createHmac('sha256', secret).update(`runtime-token-signer-v1:${SITE_ID}`).digest('hex');
export const bailianConfigured = () => { const c = bailianConfig(); return !!(c.apiKey && c.baseUrl && runtimeTokenSecret()); };
export const platformBaseUrl = () => `${siteConfig.origin}/api/account/ai/v1`;

/** Deployment-owned, nonsecret snapshot of the workspace's INFERENCE grants. */
export function bailianAuthorizedModels(): Set<string> { return readModelSnapshot('BAILIAN_AUTHORIZED_MODELS_FILE'); }
/** Independently maintained snapshot of models successfully exercised in this workspace. */
export function bailianAvailableModels(): Set<string> { return readModelSnapshot('BAILIAN_AVAILABLE_MODELS_FILE'); }
function readModelSnapshot(variable: string): Set<string> {
  try {
    const snapshot = JSON.parse(readFileSync(process.env[variable] || '', 'utf8'));
    const config = bailianConfig();
    const workspace = process.env.BAILIAN_WORKSPACE_ID || new URL(config.baseUrl).hostname.split('.')[0];
    if (snapshot.workspaceId !== workspace || !Array.isArray(snapshot.models) || !snapshot.models.length
      || snapshot.models.some((id: unknown) => typeof id !== 'string' || !/^[A-Za-z0-9._/-]+$/.test(id))) throw new Error();
    return new Set(snapshot.models);
  } catch { throw new Error('catalog_unavailable'); }
}

/**
 * Models whose inference the supplier has confirmed to stay in mainland China (dev-board#2650). Kept in the same
 * deployment file as the availability snapshot (`mainlandModels`), so a change is corrected without a release.
 * Covers every platform model, also those outside the menu (background, dictation, images). A model that is not
 * listed, or a file without a readable list, means "may leave mainland China".
 */
export function bailianMainlandModels(): Set<string> {
  try {
    const list=JSON.parse(readFileSync(process.env.BAILIAN_AVAILABLE_MODELS_FILE || '', 'utf8')).mainlandModels;
    return new Set(Array.isArray(list)?list.filter((id: unknown): id is string=>typeof id==='string'):[]);
  } catch { return new Set(); }
}

/** Only deployment-verified compatibility constraints; never accept caller-supplied overrides. */
export function bailianModelConstraints(id:string): { thinking?:true; temperature?:number } {
  try {
    const snapshot=JSON.parse(readFileSync(process.env.BAILIAN_AVAILABLE_MODELS_FILE || '', 'utf8'));
    if(!bailianAvailableModels().has(id))return {};
    const value=snapshot.constraints?.[id];
    if(!value)return {};
    if(value.thinking!==true || (value.temperature!==undefined && value.temperature!==1))throw new Error();
    return {thinking:true,...(value.temperature===1?{temperature:1}:{})};
  } catch {throw new Error('catalog_unavailable');}
}
