// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { brandPicture } from '@/lib/brand-picture';

// The old address; pages use /brand/logo.png. Read once, while building.
export const dynamic = 'force-static';

export const GET = () => brandPicture('logo.png');
