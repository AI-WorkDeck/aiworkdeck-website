// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The corner of the top bar: the brand's logo mark. The default brand has none here and shows a letter, that of the last
// word of its name.
export const brandMark=brand=>brand.mark?`<img class="brand-picture" src="${brand.mark}" width="31" height="31" alt="">`:`<span class="brand-mark">${[...brand.name.split(' ').at(-1)][0].toUpperCase()}<span>·</span></span>`;
