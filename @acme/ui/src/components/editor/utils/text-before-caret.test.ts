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

import {
  $findBlockOf,
  $textBeforeCaretOnLine,
  $textBeforeSelectionStartOnLine,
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
  test("$textBeforeCaretOnLine reads plain text and resets after a LineBreakNode", () => {
    const editor = makeEditor();
    let result: {
      midLine: string | null;
      splitAfterBold: string | null;
      afterBreak: string | null;
      beforeBreakElement: string | null;
      afterBreakElement: string | null;
      blockMatched: boolean;
    } = {
      midLine: null,
      splitAfterBold: null,
      afterBreak: null,
      beforeBreakElement: null,
      afterBreakElement: null,
      blockMatched: false,
    };

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const first = $createTextNode("first line");
        const lineBreak = $createLineBreakNode();
        const bold = $createTextNode("bold").toggleFormat("bold");
        const second = $createTextNode("after");
        paragraph.append(first, lineBreak, bold, second);
        $getRoot().clear().append(paragraph);

        first.select(5, 5);
        const midLine = $textBeforeCaretOnLine();

        second.select(2, 2);
        const splitAfterBold = $textBeforeCaretOnLine();

        bold.select(2, 2);
        const afterBreak = $textBeforeCaretOnLine();

        const beforeBreakSelection = $createRangeSelection();
        beforeBreakSelection.anchor.set(paragraph.getKey(), 1, "element");
        beforeBreakSelection.focus.set(paragraph.getKey(), 1, "element");
        $setSelection(beforeBreakSelection);
        const beforeBreakElement = $textBeforeCaretOnLine();

        const afterBreakSelection = $createRangeSelection();
        afterBreakSelection.anchor.set(paragraph.getKey(), 2, "element");
        afterBreakSelection.focus.set(paragraph.getKey(), 2, "element");
        $setSelection(afterBreakSelection);
        const afterBreakElement = $textBeforeCaretOnLine();

        result = {
          midLine,
          splitAfterBold,
          afterBreak,
          beforeBreakElement,
          afterBreakElement,
          blockMatched: $findBlockOf(second)?.is(paragraph) ?? false,
        };
      },
      { discrete: true },
    );

    expect(result).toStrictEqual({
      midLine: "first",
      splitAfterBold: "boldaf",
      afterBreak: "bo",
      beforeBreakElement: "first line",
      afterBreakElement: "",
      blockMatched: true,
    });
  });

  test("$textBeforeSelectionStartOnLine reads the earlier endpoint for forward and backward selections", () => {
    const editor = makeEditor();
    let result: {
      caretCollapsedWhenRange: string | null;
      forwardNo: string | null;
      backwardNo: string | null;
      forwardSlashNo: string | null;
      backwardSlashNo: string | null;
    } = {
      caretCollapsedWhenRange: null,
      forwardNo: null,
      backwardNo: null,
      forwardSlashNo: null,
      backwardSlashNo: null,
    };

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const text = $createTextNode("/no-prose");
        paragraph.append(text);
        $getRoot().clear().append(paragraph);

        const forwardNoSel = $createRangeSelection();
        forwardNoSel.anchor.set(text.getKey(), 1, "text");
        forwardNoSel.focus.set(text.getKey(), 3, "text");
        $setSelection(forwardNoSel);
        const caretCollapsedWhenRange = $textBeforeCaretOnLine();
        const forwardNo = $textBeforeSelectionStartOnLine();

        const backwardNoSel = $createRangeSelection();
        backwardNoSel.anchor.set(text.getKey(), 3, "text");
        backwardNoSel.focus.set(text.getKey(), 1, "text");
        $setSelection(backwardNoSel);
        const backwardNo = $textBeforeSelectionStartOnLine();

        const forwardSlashNoSel = $createRangeSelection();
        forwardSlashNoSel.anchor.set(text.getKey(), 0, "text");
        forwardSlashNoSel.focus.set(text.getKey(), 3, "text");
        $setSelection(forwardSlashNoSel);
        const forwardSlashNo = $textBeforeSelectionStartOnLine();

        const backwardSlashNoSel = $createRangeSelection();
        backwardSlashNoSel.anchor.set(text.getKey(), 3, "text");
        backwardSlashNoSel.focus.set(text.getKey(), 0, "text");
        $setSelection(backwardSlashNoSel);
        const backwardSlashNo = $textBeforeSelectionStartOnLine();

        result = {
          caretCollapsedWhenRange,
          forwardNo,
          backwardNo,
          forwardSlashNo,
          backwardSlashNo,
        };
      },
      { discrete: true },
    );

    expect(result).toStrictEqual({
      caretCollapsedWhenRange: null,
      forwardNo: "/",
      backwardNo: "/",
      forwardSlashNo: "",
      backwardSlashNo: "",
    });
  });

  test("handles element points inside inline elements such as links", () => {
    const editor = makeEditor();
    let beforeLinkEnd: string | null = null;
    let beforeLinkStart: string | null = null;

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const prefix = $createTextNode("first");
        const link = $createLinkNode("https://example.com").append(
          $createTextNode("click"),
        );
        paragraph.append(prefix, $createLineBreakNode(), link);
        $getRoot().clear().append(paragraph);

        const atLinkStart = $createRangeSelection();
        atLinkStart.anchor.set(link.getKey(), 0, "element");
        atLinkStart.focus.set(link.getKey(), 0, "element");
        $setSelection(atLinkStart);
        beforeLinkStart = $textBeforeCaretOnLine();

        const atLinkEnd = $createRangeSelection();
        atLinkEnd.anchor.set(link.getKey(), 1, "element");
        atLinkEnd.focus.set(link.getKey(), 1, "element");
        $setSelection(atLinkEnd);
        beforeLinkEnd = $textBeforeCaretOnLine();
      },
      { discrete: true },
    );

    expect(beforeLinkStart).toBe("");
    expect(beforeLinkEnd).toBe("click");
  });
});
