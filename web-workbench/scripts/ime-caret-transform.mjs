// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The system candidate window opens right under the box with the unfinished text. The pinned editor puts that box
// above the caret, so the candidates cover the line being typed; and it keeps the box where the last click or key
// left the caret, which is wrong once anything else has moved it.

const replacer = code => ({
  replace(before, after) {
    if (code.split(before).length !== 2) throw Error('Expected pinned caret block: ' + before);
    code = code.replace(before, () => after);
  },
  get code() { return code; },
});

/** Under the line, or above it when there is no room below; and read the caret again when a composition starts. */
export function mapImeCaret(source) {
  const edit = replacer(source);
  edit.replace('top: (surface.top || 0) + menuHeight + caret.y * scale, height: caret.height * scale }',
    'top: (surface.top || 0) + menuHeight + caret.y * scale, height: caret.height * scale,\n    lineHeight: (caret.lineHeight || 0) * scale }');
  edit.replace('    const above = box.top - preview.offsetHeight - 4\n',
    `    const above = box.top - preview.offsetHeight - 4
    const below = box.top + (box.lineHeight || box.height * 1.45) + 2
    const hostHeight = host.clientHeight || document.defaultView.innerHeight
`);
  edit.replace("Math.round(above >= 2 ? above : box.top + box.height + 4) + 'px'",
    "Math.round(below + preview.offsetHeight <= hostHeight || above < 2 ? below : above) + 'px'");
  edit.replace("composing = true; compositionCommitted = false; committedText = ''; armTrailingCommit(null)\n",
    `composing = true; compositionCommitted = false; committedText = ''; armTrailingCommit(null)
    // Not reposition(): the caret has not moved, so nobody is told that it has.
    const sequence = positionSequence
    computeRect().then((rect) => { if (rect && composing && !disposed && sequence === positionSequence) applyCursorBox(rect) })
`);
  return edit.code;
}

/** The worker knows the paragraph's line spacing: the caret's y is the top of the line, and the letters sit at its end. */
export function mapCaretLineHeight(source) {
  const edit = replacer(source);
  edit.replace('    try { out.nativeCaret = readNativeCaretRect(ctrl.getFrame(), ctrl.getViewData(), out.charHeightPt); }',
    `    try {
      out.nativeCaret = readNativeCaretRect(ctrl.getFrame(), ctrl.getViewData(), out.charHeightPt);
      const caret = out.nativeCaret, spacing = caret && vc && vc.getPropertyValue('ParaLineSpacing');
      if (spacing) {
        const single = caret.height * 1.45, fixed = spacing.Height * 72 / 2540 * caret.height / (Number(out.charHeightPt) || 12);
        const mode = css.style.LineSpacingMode;
        caret.lineHeight = spacing.Mode === mode.PROP ? single * Math.max(100, spacing.Height) / 100
          : spacing.Mode === mode.FIX ? fixed : spacing.Mode === mode.LEADING ? single + fixed : Math.max(single, fixed);
      }
    }`);
  return edit.code;
}
