// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import 'server-only';
import fs from 'node:fs';
import path from 'node:path';

/** A picture written by scripts/brand-look.mjs. It becomes part of the build output, so a server needs no extra file. */
export function brandPicture(name: 'logo.png' | 'og.png' | `logo/${string}.png`): Response {
    return new Response(new Uint8Array(fs.readFileSync(path.join(process.cwd(), 'brand-assets', name))), {
        headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=0' },
    });
}
