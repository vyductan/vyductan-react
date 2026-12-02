import type { LexicalEditor } from "lexical";
import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isLineBreakNode,
} from "lexical";
import { afterEach, expect, test } from "vitest";

import { Editor } from "../editor";

// Runs in the `browser` project: copy and paste go through real clipboard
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

async function setup() {
  let editor: LexicalEditor | null = null;
  render(
    <Editor autoFocus={false}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  live.update(
    () => {
      $getRoot()
        .clear()
        .append(
          $createParagraphNode().append(
            $createTextNode("first line,"),
            $createLineBreakNode(),
            $createTextNode("second line."),
          ),
          $createParagraphNode().append($createTextNode("After")),
        );
    },
    { discrete: true },
  );
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
  root.focus();
  return { live, root };
}

function copyFirstLine(live: LexicalEditor, root: HTMLElement) {
  live.update(
    () => {
      const [first, after] = $getRoot().getChildren();
      if (!$isElementNode(first) || !$isElementNode(after)) return;
      const selection = first.selectStart();
      selection.focus.set(after.getKey(), 0, "element");
    },
    { discrete: true },
  );
  const data = new DataTransfer();
  root.dispatchEvent(
    new ClipboardEvent("copy", {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    }),
  );
  return data;
}

/**
 * Notion drops a `<br>` inside a block and runs its two lines together
 * ("first line,second line."); a new line kept by `white-space: pre-wrap`
 * it keeps as the block's own line break (tried on a page: paragraphs,
 * bullets and to-dos alike).
 */
test("a line break is copied as a kept new line, not a <br>", async () => {
  const { live, root } = await setup();

  const html = copyFirstLine(live, root).getData("text/html");

  expect(html).not.toContain("<br");
  const page = new DOMParser().parseFromString(html, "text/html");
  const kept = [...page.querySelectorAll<HTMLElement>("span")].filter(
    (span) => span.style.whiteSpace === "pre-wrap" && span.textContent === "\n",
  );
  expect(kept).toHaveLength(1);
  expect(page.body.textContent).toContain("first line,\nsecond line.");
});

/** Pasted back from that HTML alone, the line break is a line break. */
test("the copied HTML pastes back as one block with its line break", async () => {
  const { live, root } = await setup();
  const copied = copyFirstLine(live, root);
  const only = new DataTransfer();
  only.setData("text/html", copied.getData("text/html"));
  only.setData("text/plain", copied.getData("text/plain"));
  live.update(
    () => {
      const after = $getRoot().getLastChild();
      if ($isElementNode(after)) after.clear().select();
    },
    { discrete: true },
  );

  root.dispatchEvent(
    new ClipboardEvent("paste", {
      clipboardData: only,
      bubbles: true,
      cancelable: true,
    }),
  );

  await waitFor(() =>
    expect(
      live.getEditorState().read(() => {
        const last = $getRoot().getLastChild();
        return $isElementNode(last)
          ? last
              .getChildren()
              .map((node) =>
                $isLineBreakNode(node) ? "BR" : node.getTextContent(),
              )
          : null;
      }),
    ).toStrictEqual(["first line,", "BR", "second line."]),
  );
});
