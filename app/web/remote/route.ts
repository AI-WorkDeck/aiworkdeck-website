// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

/**
 * The page "my computers" (web-workbench/remote.html). middleware.ts answers 404 before this while the remote workbench is off.
 * Not a rewrite in the middleware: when Next listens on 127.0.0.1 it takes its own address for another host and sends the request round again.
 */
export async function GET() {
    const page = await readFile(path.join(process.cwd(), 'public/web/remote.html'));
    return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
