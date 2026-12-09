import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { revokeApiKeyByPlaintext } from '@/lib/api-keys';
import { auditAccountKey } from '@/lib/firm-audit-account';

export const dynamic = 'force-dynamic';

/**
 * 吊销调用方自己这把 AWD Key（Bearer awdk_ 鉴权，dev-board#2159）。
 * 桌面端「断开连接 / 退出登录」时调用：用户断开一台丢失的电脑，期望这把 Key 立刻失效，
 * 而不是只删掉本机文件。只能吊销请求头里的这一把；不认 Cookie（避免浏览器跨站触发）。
 * 无效或已吊销的 Key 回 401，桌面端把 200 和 401 都当作「这把 Key 已经不能用了」。
 */
export async function POST(request: NextRequest) {
  const user = resolveKeyUser(request);
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const key = /^Bearer\s+(\S+)$/i.exec((request.headers.get('authorization') || '').trim())?.[1] ?? '';
  const revoked = revokeApiKeyByPlaintext(key);
  if (!revoked) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  auditAccountKey(user, 'ACCOUNT_API_KEY_REVOKED', { id: revoked.id, prefix: revoked.prefix }, 'user', request);
  return NextResponse.json({ success: true });
}
