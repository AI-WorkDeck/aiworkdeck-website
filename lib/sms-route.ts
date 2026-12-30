// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 国内站验证码的选路：第二账号先发，看回执，没送达就由原账号用同一个码补发。
 *
 * 开关是 `data/sms-route.json`：`{"gongfuPercent":100,"receiptTimeoutSec":15}`，每次请求现读，改完即生效。
 * 文件缺失或写坏 = 0，全部走资易，与没有这个功能时一样。
 *
 * 回执检查跑在发码的那个进程里（官网是一个常驻的 `next start` 进程）。进程在这十几秒里重启，
 * 这一次检查就丢了；用户再点一次会直接走资易（{@link RECENT_REQUEST_MS}），所以仍然收得到。
 */
import fs from 'fs';
import path from 'path';
import { getDb } from './db';
import { sendNotifyMail } from './mail-notify';
import { brandName } from './brand';

const CONFIG_FILE = path.join(process.cwd(), 'data', 'sms-route.json');
const DEFAULT_RECEIPT_TIMEOUT_SEC = 15;
const FIRST_POLL_MS = 3_000;
const POLL_EVERY_MS = 2_000;
const ALERT_EVERY_MS = 60 * 60 * 1000;

/** 同一号码同一场景在这段时间内再次要码，直接走资易：再点一次本身就说明可能没收到。 */
export const RECENT_REQUEST_MS = 10 * 60 * 1000;

export function readSmsRoute(): { gongfuPercent: number; receiptTimeoutMs: number } {
  let raw: { gongfuPercent?: unknown; receiptTimeoutSec?: unknown } | null = null;
  try {
    raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch { /* 缺失或写坏：按 0 */ }
  const inRange = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && v >= min && v <= max ? v : fallback;
  return {
    gongfuPercent: inRange(raw?.gongfuPercent, 0, 100, 0),
    // 上限低于 60 秒的重发冷却：补发先于用户的下一次请求。阿里云另按「同签名同号码每分钟 1 条」限流，
    // 补发后马上再要码可能被它拒绝（提示过于频繁）；已发出的那枚码仍然有效，所以越短越好
    receiptTimeoutMs: inRange(raw?.receiptTimeoutSec, 3, 45, DEFAULT_RECEIPT_TIMEOUT_SEC) * 1000,
  };
}

/** 按号段判断运营商。携号转网看不出来，只作统计用。 */
export function carrierOf(phone: string): 'mobile' | 'unicom' | 'telecom' | 'other' {
  if (/^1(3[5-9]|34[0-8]|4[78]|5[0-27-9]|65|7[28]|8[2-478]|9[578]|70[356])/.test(phone)) return 'mobile';
  if (/^1(3[0-2]|4[56]|5[56]|6[67]|7[156]|8[56]|96|70[47-9])/.test(phone)) return 'unicom';
  if (/^1(33|349|49|53|62|7[37]|8[019]|9[0139]|70[0-2])/.test(phone)) return 'telecom';
  return 'other';
}

type DispatchFields = Partial<{
  bizId: string; receiptStatus: string; errCode: string; receiptMs: number; resent: number; resendResult: string;
}>;

/** 记录只用来看送达情况，写不进去也不能影响发码。**不记手机号。** */
export function recordDispatch(scene: string, phone: string, channel: 'gongfu' | 'ziyi', fields: DispatchFields = {}): number | null {
  try {
    return Number(getDb().prepare(
      `INSERT INTO sms_dispatch (sentAt, scene, carrier, channel, bizId, errCode, resent, resendResult)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(Date.now(), scene, carrierOf(phone), channel, fields.bizId ?? null, fields.errCode ?? null, fields.resent ?? 0, fields.resendResult ?? null).lastInsertRowid);
  } catch (e) {
    console.warn('[sms-route] 记录写入失败:', e instanceof Error ? e.message : e);
    return null;
  }
}

function updateDispatch(id: number | null, fields: DispatchFields): void {
  if (id === null) return;
  try {
    const keys = Object.keys(fields) as (keyof DispatchFields)[];
    getDb().prepare(`UPDATE sms_dispatch SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => fields[k]), id);
  } catch (e) {
    console.warn('[sms-route] 记录更新失败:', e instanceof Error ? e.message : e);
  }
}

/** 网关给的错误码：只认短的标识符，且不含 5 位以上的连续数字，免得把号码或验证码带进日志和告警信。 */
export function safeCode(value: unknown): string {
  return typeof value === 'string' && /^[\w.:-]{1,64}$/.test(value) && !/\d{5}/.test(value) ? value : 'UNKNOWN_CODE';
}

const ALERTS = {
  'gongfu-rejected': ['第二账号没有受理验证码短信，已改走原账号', '第二账号（AWD_SMS_GF）没有受理，已当场改由原账号（AWD_SMS）发出。请检查第二账号的余额与状态。'],
  'both-rejected': ['两家都没有受理验证码短信', '第二账号（AWD_SMS_GF）和原账号（AWD_SMS）都没有受理，用户看到发送失败，收不到验证码。请检查两个短信账号的余额与状态。'],
  'resend-failed': ['验证码补发失败', '第二账号（AWD_SMS_GF）没有送达，原账号（AWD_SMS）补发也失败了，用户可能收不到验证码。请检查两个短信账号的余额与状态。'],
} as const;

/** 每种「情况 + 原因代码」最近一小时发生的时刻，与上一封信的时刻。只在本进程内，重启就从头算。 */
const occurrences = new Map<string, { at: number[]; mailedAt: number }>();

/** 给维护者发告警信，同一种原因每小时最多一封。不等发信，发信失败也不影响发码。`reason` 只许是原因代码。 */
export function alertSendFailed(kind: keyof typeof ALERTS, reason: string): void {
  const now = Date.now(), key = `${kind} ${reason}`;
  const seen = occurrences.get(key) ?? { at: [], mailedAt: -Infinity };
  seen.at = [...seen.at.filter(t => now - t < ALERT_EVERY_MS), now];
  occurrences.set(key, seen);
  if (now - seen.mailedAt < ALERT_EVERY_MS) return;
  seen.mailedAt = now;
  const [subject, text] = ALERTS[kind];
  void sendNotifyMail({
    to: process.env.AWD_COST_ALERT_EMAIL,
    subject: `[${brandName('zh')}] ${subject}`,
    text: `${text}\n\n原因代码：${reason}\n最近一小时：${seen.at.length} 次（含这一次）\n\n同一种原因一小时最多发一封。\n`,
  });
}

export interface Receipt { status: 'pending' | 'failed' | 'delivered'; errCode: string }

export interface ReceiptJob {
  dispatchId: number | null;
  timeoutMs: number;
  /** 查一次回执；查询本身出错就抛，按「还没有回执」处理。 */
  query: (timeoutMs: number) => Promise<Receipt>;
  /** 这枚码是否还等着用户输入（没被用掉、没被换掉、没过期）。 */
  stillNeeded: () => boolean;
  /** 用资易补发同一个码。 */
  resend: () => Promise<unknown>;
  /** 补发失败的原因代码。 */
  reasonOf: (e: unknown) => string;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** 等回执；明确失败或到点仍未送达就补发。从不抛错。 */
export async function watchReceipt({ dispatchId, timeoutMs, query, stillNeeded, resend, reasonOf }: ReceiptJob): Promise<void> {
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;
  let receipt: Receipt = { status: 'pending', errCode: '' };
  await sleep(Math.min(FIRST_POLL_MS, timeoutMs));
  for (;;) {
    const left = deadline - Date.now();
    try {
      receipt = await query(Math.max(1_000, Math.min(3_000, left)));
    } catch (e) {
      console.warn('[sms-route] 回执查询失败:', e instanceof Error ? e.message : e);
    }
    if (receipt.status !== 'pending' || Date.now() >= deadline) break;
    await sleep(Math.min(POLL_EVERY_MS, deadline - Date.now()));
  }
  updateDispatch(dispatchId, {
    receiptStatus: receipt.status === 'pending' ? 'timeout' : receipt.status,
    errCode: receipt.errCode,
    receiptMs: Date.now() - startedAt,
  });
  if (receipt.status === 'delivered') return;

  let needed = true; // 查不了库就当还需要：多发一条好过收不到
  try { needed = stillNeeded(); } catch { /* 见上 */ }
  if (!needed) return;
  try {
    await resend();
    updateDispatch(dispatchId, { resent: 1, resendResult: 'ok' });
  } catch (e) {
    updateDispatch(dispatchId, { resent: 1, resendResult: 'failed' });
    console.error('[sms-route] 资易补发失败，用户可能收不到验证码: dispatch=%s', dispatchId);
    alertSendFailed('resend-failed', `第二账号 ${receipt.status === 'pending' ? 'TIMEOUT' : safeCode(receipt.errCode)}，原账号 ${reasonOf(e)}`);
  }
}
