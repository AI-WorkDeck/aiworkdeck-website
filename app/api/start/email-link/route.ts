import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/sessions';
import { sendNotifyMail } from '@/lib/mail-notify';
import { onePerWindow } from '@/lib/one-per-window';
import { SITE_ID, isUsHost, siteConfig } from '@/lib/site-config';

/**
 * 移动端「把下载链接发到我的邮箱」（dev-board#304）。
 * 每用户 5 分钟一封（进程内冷却，够用——这是便民按钮不是营销通道）。
 */
export const dynamic = 'force-dynamic';

const oncePerUser = onePerWindow(5 * 60_000);

export async function POST(request: NextRequest) {
    const user = await getSessionUser();
    if (!user) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (!user.email) {
        return NextResponse.json({ error: 'no_email' }, { status: 400 });
    }
    const { email } = user;
    // 与开始页显示的地址一致：在 aiworkdeck.us 上点的，信里也给 aiworkdeck.us
    const us = SITE_ID === 'intl' && isUsHost(request.headers.get('x-forwarded-host') ?? request.headers.get('host'));
    const url = `${us ? 'https://www.aiworkdeck.us' : siteConfig.origin}/${siteConfig.defaultLocale}/start`;
    const ok = await oncePerUser(user.id, () => sendNotifyMail({
        to: email,
        subject: 'AI WorkDeck 桌面端下载链接 / Your AI WorkDeck download link',
        text:
            `在电脑浏览器打开下面的链接，下载安装 AI WorkDeck 桌面端：\n${url}\n\n` +
            `Open the link below in the browser on your computer to download AI WorkDeck:\n${url}\n`,
    }));
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'not_sent' }, { status: 502 });
}
