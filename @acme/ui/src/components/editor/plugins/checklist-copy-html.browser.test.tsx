import type { LexicalEditor } from "lexical";
import * as React from "react";
import {
  $createListItemNode,
  $createListNode,
  $isListItemNode,
  $isListNode,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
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
          $createListNode("check").append(
            $createListItemNode(false).append($createTextNode("Open task")),
            $createListItemNode(true).append($createTextNode("Done task")),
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

function copyBothItems(live: LexicalEditor, root: HTMLElement) {
  live.update(
    () => {
      const texts = $getRoot().getAllTextNodes();
      const open = texts.find((node) => node.getTextContent() === "Open task")!;
      const done = texts.find((node) => node.getTextContent() === "Done task")!;
      const selection = open.select(0, 0);
      selection.focus.set(done.getKey(), done.getTextContentSize(), "text");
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
 * Notion takes a list item for a to-do by the checkbox input in it (tried
 * on a page: GitHub's task list and the like come in as to-dos, ticks
 * kept). A checklist was copied with only `role="checkbox"` on its items,
 * and pasted in Notion as bullets.
 */
test("a copied checklist carries a checkbox input per item, ticked as it is", async () => {
  const { live, root } = await setup();

  const html = copyBothItems(live, root).getData("text/html");

  const page = new DOMParser().parseFromString(html, "text/html");
  const boxes = [
    ...page.querySelectorAll<HTMLInputElement>('li > input[type="checkbox"]'),
  ];
  expect(boxes.map((box) => box.hasAttribute("checked"))).toStrictEqual([
    false,
    true,
  ]);
});

/** Pasted back from that HTML alone, it is the same checklist. */
test("the copied HTML pastes back as the same checklist", async () => {
  const { live, root } = await setup();
  const copied = copyBothItems(live, root);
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
      live.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .filter($isListNode)
          .flatMap((list) =>
            list
              .getChildren()
              .filter($isListItemNode)
              .map(
                (item) =>
                  `${list.getListType()}:${item.getTextContent()}:${item.getChecked()}`,
              ),
          ),
      ),
    ).toStrictEqual([
      "check:Open task:false",
      "check:Done task:true",
      "check:Open task:false",
      "check:Done task:true",
    ]),
  );
});
