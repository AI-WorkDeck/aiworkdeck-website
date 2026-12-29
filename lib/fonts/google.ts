// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The default: the build downloads the fonts from Google and serves them itself. See scripts/brand.mjs for the other source.
import { Inter, Instrument_Serif, Noto_Serif_SC } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], variable: '--font-interface' });
// 首页「纸与墨」展示字体（官网升级/01-诊断与方案.md）：西文 Instrument Serif，
// 中文宋体用 Noto Serif SC。中文字体不预加载——按 unicode-range 分片，只下载标题用到的字。
const displaySerif = Instrument_Serif({ subsets: ['latin', 'latin-ext'], weight: '400', style: ['normal', 'italic'], variable: '--font-display-serif' });
const displaySerifCjk = Noto_Serif_SC({ weight: ['500', '600'], variable: '--font-display-serif-cjk', preload: false });

export const fontClasses = `${inter.className} ${inter.variable} ${displaySerif.variable} ${displaySerifCjk.variable}`;
