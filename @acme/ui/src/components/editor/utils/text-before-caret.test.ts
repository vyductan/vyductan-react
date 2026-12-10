import { $createLinkNode, LinkNode } from "@lexical/link";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getRoot,
  $setSelection,
  createEditor,
} from "lexical";
import { describe, expect, test } from "vitest";

import type { LineContext } from "./text-before-caret";
import {
  $caretLineContext,
  $selectionStartLineContext,
  $textBeforeCaretOnLine,
} from "./text-before-caret";

function makeEditor() {
  return createEditor({
    nodes: [LinkNode],
    onError: (error) => {
      throw error;
    },
  });
}

describe("text-before-caret", () => {
  test("$caretLineContext and $textBeforeCaretOnLine track blockKey, lineIndex, textBefore, and hasTextAfter", () => {
    const editor = makeEditor();
    let result: Record<string, LineContext | string | null> = {};

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const blockKey = paragraph.getKey();
        const first = $createTextNode("first line");
        const lineBreak = $createLineBreakNode();
        const bold = $createTextNode("bold").toggleFormat("bold");
        const second = $createTextNode("after");
        paragraph.append(first, lineBreak, bold, second);
        $getRoot().clear().append(paragraph);

        first.select(5, 5);
        const midLine = $caretLineContext();

        bold.select(2, 2);
        const inBold = $caretLineContext();

        second.select(2, 2);
        const midSecond = $caretLineContext();

        second.select(5, 5);
        const endSecond = $caretLineContext();
        const plainString = $textBeforeCaretOnLine();

        const beforeBreakSelection = $createRangeSelection();
        beforeBreakSelection.anchor.set(blockKey, 1, "element");
        beforeBreakSelection.focus.set(blockKey, 1, "element");
        $setSelection(beforeBreakSelection);
        const beforeBreakElement = $caretLineContext();

        const afterBreakSelection = $createRangeSelection();
        afterBreakSelection.anchor.set(blockKey, 2, "element");
        afterBreakSelection.focus.set(blockKey, 2, "element");
        $setSelection(afterBreakSelection);
        const afterBreakElement = $caretLineContext();

        const trailingBreak = $createParagraphNode();
        trailingBreak.append($createTextNode("first"), $createLineBreakNode());
        $getRoot().append(trailingBreak);
        const endAfterBreak = $createRangeSelection();
        endAfterBreak.anchor.set(trailingBreak.getKey(), 2, "element");
        endAfterBreak.focus.set(trailingBreak.getKey(), 2, "element");
        $setSelection(endAfterBreak);
        const emptyAfterBreakElement = $caretLineContext();

        result = {
          midLine:
            midLine &&
            JSON.stringify({
              ...midLine,
              matchesBlock: midLine.blockKey === blockKey,
            }),
          inBold:
            inBold &&
            JSON.stringify({
              ...inBold,
              matchesBlock: inBold.blockKey === blockKey,
            }),
          midSecond:
            midSecond &&
            JSON.stringify({
              ...midSecond,
              matchesBlock: midSecond.blockKey === blockKey,
            }),
          endSecond:
            endSecond &&
            JSON.stringify({
              ...endSecond,
              matchesBlock: endSecond.blockKey === blockKey,
            }),
          plainString,
          beforeBreakElement,
          afterBreakElement,
          emptyAfterBreakElement,
          paragraphKey: blockKey,
          trailingKey: trailingBreak.getKey(),
        };
      },
      { discrete: true },
    );

    const paragraphKey = result.paragraphKey as string;
    const trailingKey = result.trailingKey as string;

    expect(JSON.parse(result.midLine as string)).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 0,
      textBefore: "first",
      hasTextAfter: true,
      matchesBlock: true,
    });
    expect(JSON.parse(result.inBold as string)).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 1,
      textBefore: "bo",
      hasTextAfter: true,
      matchesBlock: true,
    });
    expect(JSON.parse(result.midSecond as string)).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 1,
      textBefore: "boldaf",
      hasTextAfter: true,
      matchesBlock: true,
    });
    expect(JSON.parse(result.endSecond as string)).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 1,
      textBefore: "boldafter",
      hasTextAfter: false,
      matchesBlock: true,
    });
    expect(result.plainString).toBe("boldafter");
    expect(result.beforeBreakElement).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 0,
      textBefore: "first line",
      hasTextAfter: false,
    });
    expect(result.afterBreakElement).toStrictEqual({
      blockKey: paragraphKey,
      lineIndex: 1,
      textBefore: "",
      hasTextAfter: true,
    });
    expect(result.emptyAfterBreakElement).toStrictEqual({
      blockKey: trailingKey,
      lineIndex: 1,
      textBefore: "",
      hasTextAfter: false,
    });
  });

  test("detects trailing siblings on the same visual line but stops at LineBreakNode", () => {
    const editor = makeEditor();
    let withBreak: LineContext | null = null;
    let withBoldSibling: LineContext | null = null;
    let withLinkSibling: LineContext | null = null;

    editor.update(
      () => {
        const p1 = $createParagraphNode();
        const slash1 = $createTextNode("/");
        p1.append(slash1, $createLineBreakNode(), $createTextNode("next"));

        const p2 = $createParagraphNode();
        const slash2 = $createTextNode("/");
        p2.append(slash2, $createTextNode("foo").toggleFormat("bold"));

        const p3 = $createParagraphNode();
        const slash3 = $createTextNode("/");
        p3.append(
          slash3,
          $createLinkNode("https://example.com").append(
            $createTextNode("docs"),
          ),
        );

        $getRoot().clear().append(p1, p2, p3);

        slash1.select(1, 1);
        withBreak = $caretLineContext();

        slash2.select(1, 1);
        withBoldSibling = $caretLineContext();

        slash3.select(1, 1);
        withLinkSibling = $caretLineContext();
      },
      { discrete: true },
    );

    expect(withBreak).toMatchObject({
      lineIndex: 0,
      textBefore: "/",
      hasTextAfter: false,
    });
    expect(withBoldSibling).toMatchObject({
      lineIndex: 0,
      textBefore: "/",
      hasTextAfter: true,
    });
    expect(withLinkSibling).toMatchObject({
      lineIndex: 0,
      textBefore: "/",
      hasTextAfter: true,
    });
  });

  test("$selectionStartLineContext reads the earlier endpoint for forward and backward selections", () => {
    const editor = makeEditor();
    let result: {
      caretCollapsedWhenRange: string | null;
      forwardNo: LineContext | null;
      backwardNo: LineContext | null;
      forwardSlashNo: LineContext | null;
      backwardSlashNo: LineContext | null;
      secondLineBackward: LineContext | null;
      blockKey: string;
    } = {
      caretCollapsedWhenRange: null,
      forwardNo: null,
      backwardNo: null,
      forwardSlashNo: null,
      backwardSlashNo: null,
      secondLineBackward: null,
      blockKey: "",
    };

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const text = $createTextNode("/no-prose");
        const second = $createTextNode("alpha beta");
        paragraph.append(text, $createLineBreakNode(), second);
        $getRoot().clear().append(paragraph);

        const forwardNoSel = $createRangeSelection();
        forwardNoSel.anchor.set(text.getKey(), 1, "text");
        forwardNoSel.focus.set(text.getKey(), 3, "text");
        $setSelection(forwardNoSel);
        const caretCollapsedWhenRange = $textBeforeCaretOnLine();
        const forwardNo = $selectionStartLineContext();

        const backwardNoSel = $createRangeSelection();
        backwardNoSel.anchor.set(text.getKey(), 3, "text");
        backwardNoSel.focus.set(text.getKey(), 1, "text");
        $setSelection(backwardNoSel);
        const backwardNo = $selectionStartLineContext();

        const forwardSlashNoSel = $createRangeSelection();
        forwardSlashNoSel.anchor.set(text.getKey(), 0, "text");
        forwardSlashNoSel.focus.set(text.getKey(), 3, "text");
        $setSelection(forwardSlashNoSel);
        const forwardSlashNo = $selectionStartLineContext();

        const backwardSlashNoSel = $createRangeSelection();
        backwardSlashNoSel.anchor.set(text.getKey(), 3, "text");
        backwardSlashNoSel.focus.set(text.getKey(), 0, "text");
        $setSelection(backwardSlashNoSel);
        const backwardSlashNo = $selectionStartLineContext();

        const secondLineSel = $createRangeSelection();
        secondLineSel.anchor.set(second.getKey(), 5, "text");
        secondLineSel.focus.set(second.getKey(), 0, "text");
        $setSelection(secondLineSel);
        const secondLineBackward = $selectionStartLineContext();

        result = {
          caretCollapsedWhenRange,
          forwardNo,
          backwardNo,
          forwardSlashNo,
          backwardSlashNo,
          secondLineBackward,
          blockKey: paragraph.getKey(),
        };
      },
      { discrete: true },
    );

    expect(result.caretCollapsedWhenRange).toBeNull();
    expect(result.forwardNo).toStrictEqual({
      blockKey: result.blockKey,
      lineIndex: 0,
      textBefore: "/",
      hasTextAfter: true,
    });
    expect(result.backwardNo).toStrictEqual({
      blockKey: result.blockKey,
      lineIndex: 0,
      textBefore: "/",
      hasTextAfter: true,
    });
    expect(result.forwardSlashNo).toStrictEqual({
      blockKey: result.blockKey,
      lineIndex: 0,
      textBefore: "",
      hasTextAfter: true,
    });
    expect(result.backwardSlashNo).toStrictEqual({
      blockKey: result.blockKey,
      lineIndex: 0,
      textBefore: "",
      hasTextAfter: true,
    });
    expect(result.secondLineBackward).toStrictEqual({
      blockKey: result.blockKey,
      lineIndex: 1,
      textBefore: "",
      hasTextAfter: true,
    });
  });

  test("handles element points inside inline elements such as links", () => {
    const editor = makeEditor();
    let atLinkStart: LineContext | null = null;
    let atLinkEndWithTail: LineContext | null = null;
    let atLinkEndAlone: LineContext | null = null;

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const link = $createLinkNode("https://example.com").append(
          $createTextNode("click"),
        );
        const tail = $createTextNode(" tail");
        paragraph.append(
          $createTextNode("first"),
          $createLineBreakNode(),
          link,
          tail,
        );

        const soloParagraph = $createParagraphNode();
        const soloLink = $createLinkNode("https://example.com").append(
          $createTextNode("only"),
        );
        soloParagraph.append(soloLink);

        $getRoot().clear().append(paragraph, soloParagraph);

        const selStart = $createRangeSelection();
        selStart.anchor.set(link.getKey(), 0, "element");
        selStart.focus.set(link.getKey(), 0, "element");
        $setSelection(selStart);
        atLinkStart = $caretLineContext();

        const selEnd = $createRangeSelection();
        selEnd.anchor.set(link.getKey(), 1, "element");
        selEnd.focus.set(link.getKey(), 1, "element");
        $setSelection(selEnd);
        atLinkEndWithTail = $caretLineContext();

        const selSoloEnd = $createRangeSelection();
        selSoloEnd.anchor.set(soloLink.getKey(), 1, "element");
        selSoloEnd.focus.set(soloLink.getKey(), 1, "element");
        $setSelection(selSoloEnd);
        atLinkEndAlone = $caretLineContext();
      },
      { discrete: true },
    );

    expect(atLinkStart).toMatchObject({
      lineIndex: 1,
      textBefore: "",
      hasTextAfter: true,
    });
    expect(atLinkEndWithTail).toMatchObject({
      lineIndex: 1,
      textBefore: "click",
      hasTextAfter: true,
    });
    expect(atLinkEndAlone).toMatchObject({
      lineIndex: 0,
      textBefore: "only",
      hasTextAfter: false,
    });
  });
});
