import type { LexicalEditor } from "lexical";
import * as React from "react";
import {
  $createListItemNode,
  $createListNode,
  $isListItemNode,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { cleanup, render, waitFor } from "@testing-library/react";
import { $createTextNode, $getRoot } from "lexical";
import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { Editor } from "../editor";

// Runs in the `browser` project: the checkbox is a drawn ::before, hit by
// where the pointer is.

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

async function renderChecklist() {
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
  live.update(
    () => {
      $getRoot()
        .clear()
        .append(
          $createListNode("check").append(
            $createListItemNode(false).append($createTextNode("Words to pick")),
          ),
        );
    },
    { discrete: true },
  );
  const item = await waitFor(() => {
    const node = document.querySelector<HTMLLIElement>(
      '[contenteditable="true"] li',
    );
    expect(node).not.toBeNull();
    return node!;
  });
  return { live, item };
}

const checked = (live: LexicalEditor) =>
  live.getEditorState().read(() => {
    const item = $getRoot().getFirstDescendant()?.getParent();
    return $isListItemNode(item) ? item.getChecked() : null;
  });

/** Where the checkbox is: the item's ::before, at its left. */
function boxPoint(item: HTMLElement) {
  const rect = item.getBoundingClientRect();
  const width = Number.parseFloat(getComputedStyle(item, "::before").width);
  return { x: rect.left + width / 2, y: rect.top + rect.height / 2 };
}

/**
 * A drag that picks the words, from their end back past the checkbox, ended
 * with a click on the item where the box is — and ticked it. Notion ticks a
 * box pressed and let go on it, not one a selection ends over.
 */
test("a selection dragged back over the checkbox leaves it unticked", async () => {
  const { live, item } = await renderChecklist();
  const words = item.querySelector<HTMLElement>("[data-lexical-text]")!;
  const end = words.getBoundingClientRect();
  const box = boxPoint(item);

  const at = (x: number, y: number) => ({
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
  words.dispatchEvent(
    new PointerEvent("pointerdown", {
      ...at(end.right - 2, box.y),
      pointerType: "mouse",
    }),
  );
  words.dispatchEvent(new MouseEvent("mousedown", at(end.right - 2, box.y)));
  item.dispatchEvent(
    new PointerEvent("pointerup", {
      ...at(box.x, box.y),
      pointerType: "mouse",
    }),
  );
  item.dispatchEvent(new MouseEvent("mouseup", at(box.x, box.y)));
  // Pressed on the words, let go on the box: the click goes to what holds
  // both, the item.
  item.dispatchEvent(new MouseEvent("click", at(box.x, box.y)));

  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(checked(live)).toBe(false);
});

test("a click on the checkbox still ticks it", async () => {
  const { live, item } = await renderChecklist();
  const rect = item.getBoundingClientRect();
  const box = boxPoint(item);

  await userEvent.click(item, {
    position: { x: box.x - rect.left, y: box.y - rect.top },
  });

  await waitFor(() => expect(checked(live)).toBe(true));
});
