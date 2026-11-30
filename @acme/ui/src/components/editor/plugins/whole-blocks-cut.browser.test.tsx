import type { LexicalEditor, TextNode } from "lexical";
import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { cleanup, render, waitFor } from "@testing-library/react";
import { $getRoot } from "lexical";
import { afterEach, expect, test } from "vitest";

import { Editor } from "../editor";
import { markdownToLexicalContent } from "../utils/lexical-converter";

// Runs in the `browser` project: cut and copy go through real clipboard
// events on the editable.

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

const lines = (live: LexicalEditor) =>
  live.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .map((node) => node.getTextContent()),
  );

/**
 * The page as in the report: a to-do with two under it, dragged over from
 * the end of the last one back into "Nlabs" — all three lines highlighted.
 */
async function setup() {
  let editor: LexicalEditor | null = null;
  render(
    <Editor autoFocus={false}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.setEditorState(
    live.parseEditorState(
      JSON.stringify(
        markdownToLexicalContent(
          "- [ ] Before\n- [ ] Nlabs\n\t- [ ] Goal\n\t- [ ] Demo\n- [ ] After\n",
        ),
      ),
    ),
  );
  live.update(
    () => {
      const texts = $getRoot().getAllTextNodes();
      const demo = texts.find((node) => node.getTextContent() === "Demo")!;
      const nlabs = texts.find((node) => node.getTextContent() === "Nlabs")!;
      const selection = (demo as TextNode).select(4, 4);
      selection.focus.set(nlabs.getKey(), 3, "text");
    },
    { discrete: true },
  );
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
  root.focus();
  await waitFor(() =>
    expect(root.querySelectorAll("[data-block-selected]")).toHaveLength(3),
  );
  return { live, root };
}

function clipboard(root: HTMLElement, type: "cut" | "copy") {
  const data = new DataTransfer();
  root.dispatchEvent(
    new ClipboardEvent(type, {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    }),
  );
  return data;
}

/**
 * As Notion has it, what is highlighted is what goes: Cut on the three lines
 * took the words from "bs" on, and "Nla" stayed behind with its checkbox.
 */
test("Cut on highlighted lines takes them whole", async () => {
  const { live, root } = await setup();

  const data = clipboard(root, "cut");

  await waitFor(() => expect(lines(live)).toStrictEqual(["Before", "After"]));
  const text = data.getData("text/plain");
  for (const words of ["Nlabs", "Goal", "Demo"]) expect(text).toContain(words);
  expect(text).not.toContain("Before");
  expect(text).not.toContain("After");
});

test("Copy of highlighted lines carries them whole, and leaves them", async () => {
  const { live, root } = await setup();

  const data = clipboard(root, "copy");

  const text = data.getData("text/plain");
  for (const words of ["Nlabs", "Goal", "Demo"]) expect(text).toContain(words);
  expect(lines(live)).toStrictEqual([
    "Before",
    "Nlabs",
    "Goal",
    "Demo",
    "After",
  ]);
});
