import type { LexicalEditor } from "lexical";
import * as React from "react";
import { $isListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $dfs } from "@lexical/utils";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { Editor } from "../editor";
import { markdownToLexicalContent } from "../utils/lexical-converter";

// Runs in the `browser` project: it measures the page as drawn.

Object.assign(globalThis, { React });

function EditorRefPlugin({
  onReady,
}: {
  onReady: (editor: LexicalEditor) => void;
}) {
  const [editor] = useLexicalComposerContext();
  React.useEffect(() => {
    onReady(editor);
  }, [editor, onReady]);
  return null;
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

/** Left edge of an element's words, not of its box. */
function textLeft(element: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(element.querySelector("[data-lexical-text]")!);
  return range.getBoundingClientRect().left;
}

/**
 * As in Notion: a nested to-do's checkbox stands under its parent's words.
 * A level was 40px, wider than the parent's checkbox and its gap, and the
 * sub-to-do sat out past the words above it.
 */
test("a nested to-do's checkbox lines up with its parent's words", async () => {
  let editor: LexicalEditor | null = null;
  render(
    <div style={{ width: 720 }}>
      <Editor autoFocus={false}>
        <EditorRefPlugin onReady={(next) => (editor = next)} />
      </Editor>
    </div>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.setEditorState(
    live.parseEditorState(
      JSON.stringify(
        markdownToLexicalContent(
          "- [x] Parent\n  - [x] Child\n    - [ ] Grandchild\n",
        ),
      ),
    ),
  );
  const icons = await waitFor(() => {
    const found = [
      ...document.querySelectorAll<HTMLElement>("[data-check-icon]"),
    ];
    expect(found).toHaveLength(3);
    return found;
  });

  const [parent, child, grandchild] = icons.map((icon) => ({
    icon: icon.getBoundingClientRect().left,
    text: textLeft(icon.parentElement!),
  }));
  expect(Math.abs(child!.icon - parent!.text)).toBeLessThanOrEqual(4);
  expect(Math.abs(grandchild!.icon - child!.text)).toBeLessThanOrEqual(4);
});

/** The `[data-lexical-text]` words of an item, not of what is nested in it. */
function ownTextLeft(item: HTMLElement): number {
  const words = [...item.children].find((child) =>
    child.matches("[data-lexical-text]"),
  )!;
  const range = document.createRange();
  range.selectNodeContents(words);
  return range.getBoundingClientRect().left;
}

/**
 * A checklist (as Notion's to-dos paste in) nested the same: the box under
 * the parent's words. The holder of the nested list kept the item's 30px
 * for the box, and the nested list its 24 on top: 54 a level.
 */
test("a nested checklist item's box lines up with its parent's words", async () => {
  let editor: LexicalEditor | null = null;
  render(
    <div style={{ width: 720 }}>
      <Editor autoFocus={false}>
        <EditorRefPlugin onReady={(next) => (editor = next)} />
      </Editor>
    </div>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.setEditorState(
    live.parseEditorState(
      JSON.stringify(markdownToLexicalContent("- Parent\n  - Child\n")),
    ),
  );
  live.update(
    () => {
      for (const { node } of $dfs()) {
        if ($isListNode(node)) node.setListType("check");
      }
    },
    { discrete: true },
  );

  const [parent, child] = await waitFor(() => {
    const items = [
      ...document.querySelectorAll<HTMLElement>(
        '[contenteditable="true"] li:not(.rich-text-list-holder)',
      ),
    ];
    expect(items).toHaveLength(2);
    return items;
  });
  const box = (item: HTMLElement) =>
    item.getBoundingClientRect().left +
    Number.parseFloat(getComputedStyle(item, "::before").left);

  expect(Math.abs(box(child!) - ownTextLeft(parent!))).toBeLessThanOrEqual(4);
});
