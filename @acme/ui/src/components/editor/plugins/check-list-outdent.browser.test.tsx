import type { LexicalEditor, LexicalNode } from "lexical";
import * as React from "react";
import { $isListItemNode, $isListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $dfs } from "@lexical/utils";
import { cleanup, render, waitFor } from "@testing-library/react";
import { $getRoot, $getSelection, $isRangeSelection } from "lexical";
import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { Editor } from "../editor";
import { $isCheckBlockNode } from "../nodes/check-block-node";
import { markdownToLexicalContent } from "../utils/lexical-converter";

// Runs in the `browser` project: Shift+Tab has to be a real key press.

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

async function renderMarkdown(markdown: string, caretIn: string) {
  let editor: LexicalEditor | null = null;
  render(
    <Editor autoFocus={false}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.setEditorState(
    live.parseEditorState(JSON.stringify(markdownToLexicalContent(markdown))),
  );
  const line = await waitFor(() => {
    const node = [
      ...document.querySelectorAll<HTMLElement>('[contenteditable="true"] *'),
    ].find(
      (element) =>
        element.textContent === caretIn && element.children.length <= 1,
    );
    expect(node).toBeDefined();
    return node!;
  });
  await userEvent.click(line);
  live.update(
    () => {
      const text = $getRoot()
        .getAllTextNodes()
        .find((node) => node.getTextContent() === caretIn)!;
      text.select(1, 1);
    },
    { discrete: true },
  );
  return live;
}

/** The page's lists as nested arrays of their items' words. */
const shape = (live: LexicalEditor) =>
  live.getEditorState().read(() => {
    const walk = (list: LexicalNode | null): unknown[] =>
      $isListNode(list)
        ? list.getChildren().map((item) => {
            const first = $isListItemNode(item) ? item.getFirstChild() : null;
            return $isListNode(first) ? walk(first) : item.getTextContent();
          })
        : [];
    return $getRoot()
      .getChildren()
      .map((node) =>
        $isListNode(node)
          ? walk(node)
          : $isCheckBlockNode(node)
            ? `${node.getTextContent()}@${node.getIndent()}`
            : node.getTextContent(),
      );
  });

const caretText = (live: LexicalEditor) =>
  live.getEditorState().read(() => {
    const selection = $getSelection();
    return $isRangeSelection(selection)
      ? selection.anchor.getNode().getTextContent()
      : null;
  });

test("Shift+Tab takes a nested bullet out a level", async () => {
  const live = await renderMarkdown(
    "- Parent\n  - Child\n  - Other\n",
    "Child",
  );

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

  await waitFor(() =>
    expect(shape(live)).toEqual([["Parent", "Child", ["Other"]]]),
  );
  expect(caretText(live)).toBe("Child");
});

test("Tab mid-line nests a bullet under the one above", async () => {
  const live = await renderMarkdown("- Parent\n- Child\n", "Child");

  await userEvent.keyboard("{Tab}");

  await waitFor(() => expect(shape(live)).toEqual([["Parent", ["Child"]]]));
  expect(caretText(live)).toBe("Child");
});

/** Nothing further out to go: the item stays, and no tab goes in. */
test("Shift+Tab on an outermost bullet leaves it be", async () => {
  const live = await renderMarkdown("- Parent\n- Child\n", "Child");

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
  await userEvent.keyboard("x");

  await waitFor(() => expect(shape(live)).toEqual([["Parent", "Cxhild"]]));
});

/** To-dos on a page are blocks of their own, nested by indent. */
test("Shift+Tab mid-line takes a nested to-do out a level", async () => {
  const live = await renderMarkdown("- [ ] Parent\n  - [ ] Child\n", "Child");
  expect(shape(live)).toEqual(["Parent@0", "Child@1"]);

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

  await waitFor(() => expect(shape(live)).toEqual(["Parent@0", "Child@0"]));
  expect(caretText(live)).toBe("Child");
});

test("Tab mid-line nests a to-do", async () => {
  const live = await renderMarkdown("- [ ] Parent\n- [ ] Child\n", "Child");

  await userEvent.keyboard("{Tab}");

  await waitFor(() => expect(shape(live)).toEqual(["Parent@0", "Child@1"]));
});

/** A checklist (as Notion's to-dos paste in) is a list: it moves the same. */
test("Shift+Tab mid-line takes a nested checklist item out a level", async () => {
  const live = await renderMarkdown(
    "- Parent\n  - Child\n  - Other\n",
    "Child",
  );
  live.update(
    () => {
      for (const node of $dfs()) {
        if ($isListNode(node.node)) node.node.setListType("check");
      }
    },
    { discrete: true },
  );

  await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

  await waitFor(() =>
    expect(shape(live)).toEqual([["Parent", "Child", ["Other"]]]),
  );
  expect(caretText(live)).toBe("Child");
});
