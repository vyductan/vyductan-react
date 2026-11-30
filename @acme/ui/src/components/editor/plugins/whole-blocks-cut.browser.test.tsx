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
 * The page as in the report: a to-do with two under it, "Before" above and
 * "After" below. `from` is where the selection starts in "Nlabs"; it runs
 * to the end of "Demo".
 */
async function setup(from: number) {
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
      // Dragged back up, as in the report.
      const selection = (demo as TextNode).select(4, 4);
      selection.focus.set(nlabs.getKey(), from, "text");
    },
    { discrete: true },
  );
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
  root.focus();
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
 * As in Notion: dragged over from "bs" of "Nlabs" into the lines below, the
 * words selected are cut and "Nla" stays, its checkbox with it. The lines
 * were cut whole, past what was selected.
 */
test("Cut from the middle of a line takes the words selected", async () => {
  const { live, root } = await setup(3);

  const data = clipboard(root, "cut");

  await waitFor(() =>
    expect(lines(live)).toStrictEqual(["Before", "Nla", "After"]),
  );
  const text = data.getData("text/plain");
  expect(text.startsWith("bs")).toBe(true);
  for (const words of ["Goal", "Demo"]) expect(text).toContain(words);
});

test("Copy from the middle of a line carries the words selected", async () => {
  const { live, root } = await setup(3);

  const text = clipboard(root, "copy").getData("text/plain");

  expect(text.startsWith("bs")).toBe(true);
  expect(lines(live)).toStrictEqual([
    "Before",
    "Nlabs",
    "Goal",
    "Demo",
    "After",
  ]);
});

/** Selected whole, start to end, the lines are cut as lines. */
test("Cut on lines selected whole takes them as lines", async () => {
  const { live, root } = await setup(0);

  const data = clipboard(root, "cut");

  await waitFor(() => expect(lines(live)).toStrictEqual(["Before", "After"]));
  const text = data.getData("text/plain");
  for (const words of ["Nlabs", "Goal", "Demo"]) expect(text).toContain(words);
  expect(text).not.toContain("Before");
  expect(text).not.toContain("After");
});
