import type { LexicalEditor } from "lexical";
import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { cleanup, render, waitFor } from "@testing-library/react";
import { $getSelection, $isRangeSelection } from "lexical";
import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { Editor } from "../editor";
import { markdownToLexicalContent } from "../utils/lexical-converter";

// Runs in the `browser` project: a shift+click is real pointer and key input.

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

async function renderTable(markdown: string) {
  let editor: LexicalEditor | null = null;
  render(
    <div style={{ width: 720, padding: 40 }}>
      <Editor autoFocus={false}>
        <EditorRefPlugin onReady={(next) => (editor = next)} />
      </Editor>
    </div>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.setEditorState(
    live.parseEditorState(JSON.stringify(markdownToLexicalContent(markdown))),
  );
  await waitFor(() => expect(document.querySelector("td")).not.toBeNull());
  return live;
}

const selected = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => {
    const selection = $getSelection();
    return $isRangeSelection(selection)
      ? { text: selection.getTextContent(), collapsed: selection.isCollapsed() }
      : (selection?.constructor.name ?? null);
  });

/** The span of words a point in `cell` falls on: its box, for clicking. */
function wordBox(cell: HTMLElement, word: string) {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const at = node.data.indexOf(word);
    if (at === -1) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + word.length);
    return range.getBoundingClientRect();
  }
  throw new Error(`no "${word}"`);
}

/**
 * As anywhere else: a click in a cell, then a shift+click further on in the
 * same cell, selects the words between.
 */
test("shift+click in a cell selects the words between", async () => {
  const editor = await renderTable(
    "| A | B |\n| --- | --- |\n| alpha beta gamma | x |",
  );
  const cell = [...document.querySelectorAll<HTMLElement>("td")].find((td) =>
    td.textContent?.includes("alpha"),
  )!;
  const box = cell.getBoundingClientRect();
  const alpha = wordBox(cell, "alpha");
  const gamma = wordBox(cell, "gamma");

  await userEvent.click(cell, {
    position: { x: alpha.left - box.left + 1, y: alpha.top - box.top + 4 },
  });
  await userEvent.keyboard("{Shift>}");
  await userEvent.click(cell, {
    position: { x: gamma.right - box.left - 1, y: gamma.top - box.top + 4 },
  });
  await userEvent.keyboard("{/Shift}");

  await waitFor(() =>
    expect(selected(editor)).toStrictEqual({
      text: "alpha beta gamma",
      collapsed: false,
    }),
  );
});

test("shift+click past the words of a cell selects to their end", async () => {
  const editor = await renderTable(
    "| A | B |\n| --- | --- |\n| alpha beta gamma | x |",
  );
  const cell = [...document.querySelectorAll<HTMLElement>("td")].find((td) =>
    td.textContent?.includes("alpha"),
  )!;
  const box = cell.getBoundingClientRect();
  const alpha = wordBox(cell, "alpha");

  await userEvent.click(cell, {
    position: { x: alpha.left - box.left + 1, y: alpha.top - box.top + 4 },
  });
  await userEvent.keyboard("{Shift>}");
  // The cell's empty space, under its words.
  await userEvent.click(cell, {
    position: { x: box.width - 6, y: box.height - 4 },
  });
  await userEvent.keyboard("{/Shift}");

  await waitFor(() => {
    const result = selected(editor);
    expect(result).toMatchObject({ collapsed: false });
  });
});

const LIST_CELL =
  "| A | B |\n| --- | --- |\n| top line<br>• first item<br>• second item<br>• third item | x |";

for (const [where, at] of [
  [
    "on a later item's words",
    (cell: HTMLElement, box: DOMRect) => {
      const r = wordBox(cell, "third");
      return { x: r.right - box.left - 1, y: r.top - box.top + 4 };
    },
  ],
  [
    "beside a later item, past its words",
    (cell: HTMLElement, box: DOMRect) => {
      const r = wordBox(cell, "third");
      return { x: box.width - 8, y: r.top - box.top + 4 };
    },
  ],
] as const) {
  test(`shift+click ${where} in a cell with a list selects down to it`, async () => {
    const editor = await renderTable(LIST_CELL);
    const cell = [...document.querySelectorAll<HTMLElement>("td")].find((td) =>
      td.textContent?.includes("first item"),
    )!;
    const box = cell.getBoundingClientRect();
    const top = wordBox(cell, "top");

    await userEvent.click(cell, {
      position: { x: top.left - box.left + 1, y: top.top - box.top + 4 },
    });
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(cell, { position: at(cell, box) });
    await userEvent.keyboard("{/Shift}");

    await waitFor(() => {
      const result = selected(editor);
      expect(result).toMatchObject({ collapsed: false });
      expect((result as { text: string }).text).toContain("third");
    });
  });
}
