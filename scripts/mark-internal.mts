// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 把我们自己的账号标为「内部 / 测试」（lib/account-marks.ts）。在站点目录里运行，只打印个数，不打印账号。
 * 不加 --apply 只数不写。电脑名用 LIKE 通配，号码用打码形式：
 *   npx tsx scripts/mark-internal.mts --device 'our-mac%' --phone '138****0000' [--apply]
 */
import { parseArgs } from 'node:util';
const { findOwnAccounts, setMark } = await import('@/lib/account-marks');
const { withTransaction } = await import('@/lib/db');

const { values } = parseArgs({ options: { device: { type: 'string', multiple: true }, phone: { type: 'string', multiple: true }, apply: { type: 'boolean' } } });
const ids = findOwnAccounts({ devices: values.device ?? [], phoneMasks: values.phone ?? [] });
if (values.apply) withTransaction(() => ids.forEach(id => setMark('account', id, true)));
console.log(`${values.apply ? '已标记' : '将标记'} ${ids.length} 个账号`);
