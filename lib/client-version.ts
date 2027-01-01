// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { brand } from './brand';
import { CLIENT_VERSION_FROM } from './site-config';

/** 后台「用户」页标出每人在用哪个桌面端版本。没有生效日期的站点（国际站、其他品牌）不记录，也不显示。 */
export const clientVersionsOn = CLIENT_VERSION_FROM !== '';

/** 隐私政策的新文字生效那天的零点（北京时间）起才记。 */
export const recordsClientVersions = () => clientVersionsOn && Date.now() >= Date.parse(`${CLIENT_VERSION_FROM}T00:00:00+08:00`);

export interface Client { version: string; kind: string; os: string | null }

const N = '(?:0|[1-9]\\d{0,3})';
const APP = `${brand.name.ascii}/`;
/** 桌面端自己的格式：`<品牌名>/0.99.0 (ai-gateway)`，系统可以写在分号后面。每一段都限了长度，其余一律不认。 */
const CLIENT = new RegExp(`^(${N}\\.${N}\\.${N}) \\((ai-gateway|account)(?:; (darwin|win32|linux))?\\)$`);

export function parseClient(userAgent: string | null | undefined): Client | null {
  const m = userAgent?.startsWith(APP) ? CLIENT.exec(userAgent.slice(APP.length)) : null;
  return m && { version: m[1], kind: m[2], os: m[3] ?? null };
}
