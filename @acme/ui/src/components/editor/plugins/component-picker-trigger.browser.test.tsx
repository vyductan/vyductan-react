import type { ElementNode, LexicalEditor } from "lexical";
import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createTableNodeWithDimensions } from "@lexical/table";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
} from "lexical";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { Editor } from "../editor";

// Runs in the `browser` project: the slash menu opens from the text before a
// real caret, so "/" has to be a real key press.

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

async function renderEditor() {
  let editor: LexicalEditor | null = null;

  render(
    <Editor autoFocus={false}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );

  await waitFor(() => expect(editor).not.toBeNull());
  await userEvent.click(
    await waitFor(() => {
      const node = document.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      );
      expect(node).not.toBeNull();
      return node!;
    }),
  );
  return editor!;
}

/** The slash menu lists block types; "Numbered list" is always among them. */
const menuIsOpen = () =>
  [...document.querySelectorAll('[role="option"]')].some((option) =>
    option.textContent?.includes("Numbered list"),
  );

const waitBriefly = () => new Promise((resolve) => setTimeout(resolve, 250));

function pastePlainText(root: HTMLElement, text: string) {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", text);
  root.dispatchEvent(
    new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData,
    }),
  );
}

test("'/' at the start of an empty line opens the menu", async () => {
  await renderEditor();

  await userEvent.keyboard("/");

  await waitFor(() => expect(menuIsOpen()).toBe(true));
});

test("'/' in the middle of a line does not open the menu", async () => {
  await renderEditor();

  await userEvent.keyboard("abc 123 /");
  await new Promise((resolve) => setTimeout(resolve, 400));

  expect(menuIsOpen()).toBe(false);
});

test("'/' after text in an earlier, differently formatted run does not open it", async () => {
  await renderEditor();

  // Bold then plain splits the line into two text nodes; the "/" lands at the
  // start of the second one, which is not the start of the line.
  const modifier = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
  await userEvent.keyboard(
    `{${modifier}>}b{/${modifier}}bold{${modifier}>}b{/${modifier}}/`,
  );
  await new Promise((resolve) => setTimeout(resolve, 400));

  expect(menuIsOpen()).toBe(false);
});

test("'/' at the start of a soft line break opens the menu", async () => {
  await renderEditor();

  await userEvent.keyboard("first line{Shift>}{Enter}{/Shift}/");

  await waitFor(() => expect(menuIsOpen()).toBe(true));
});

/**
 * In a narrow panel (VS Code's side editor) the menu was the width of the
 * "/todo" typed — a sliver its items could not fit in. It takes its own
 * width, whatever the text it opened from.
 */
test("in a narrow window the menu keeps its own width", async () => {
  await page.viewport(560, 800);
  try {
    await renderEditor();

    await userEvent.keyboard("/todo");

    const menu = await waitFor(() => {
      const option = document.querySelector('[role="option"]');
      expect(option).not.toBeNull();
      return option!.closest<HTMLElement>(".bg-popover")!;
    });
    expect(menu.getBoundingClientRect().width).toBeGreaterThan(300);
  } finally {
    await page.viewport(1280, 800);
  }
});

test("placing the caret after '/' in existing '/no-prose' does not open the menu or add Filter styling", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const text = $createTextNode("/no-prose");
      $getRoot().clear().append($createParagraphNode().append(text));
      text.select(0, 0);
    },
    { discrete: true },
  );

  // Move right onto offset 1 (right after "/"), mimicking arrow-keying or
  // clicking just after the leading slash of an existing command token.
  await userEvent.keyboard("{ArrowRight}");
  await waitFor(() =>
    expect(
      live.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) ? selection.anchor.offset : null;
      }),
    ).toBe(1),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("Escape closes the menu, clears styling, and focus or typing after '/' does not reopen it", async () => {
  const live = await renderEditor();
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;

  await userEvent.keyboard("/");
  await waitFor(() => expect(menuIsOpen()).toBe(true));
  await waitFor(() =>
    expect(document.querySelector(".lexical-slash-trigger")).not.toBeNull(),
  );

  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(menuIsOpen()).toBe(false));
  await waitFor(() =>
    expect(document.querySelector(".lexical-slash-trigger")).toBeNull(),
  );

  // Simulate window/editor refocus or dirty selection update without typing "/".
  root.blur();
  root.focus();
  live.update(
    () => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        selection.dirty = true;
      }
    },
    { discrete: true },
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);

  // Continuing to type text after the dismissed "/" keeps the menu closed.
  await userEvent.keyboard("no-prose");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/no-prose",
    ),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("backspacing existing '/no-prose' back to '/' does not open the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const text = $createTextNode("/no-prose");
      $getRoot().clear().append($createParagraphNode().append(text));
      text.selectEnd();
    },
    { discrete: true },
  );

  await userEvent.keyboard("{Backspace>8/}");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/",
    ),
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);

  // Deleting a selected suffix right after "/" must not open it either.
  live.update(
    () => {
      const text = $createTextNode("/no");
      $getRoot().clear().append($createParagraphNode().append(text));
      text.select(1, 3);
    },
    { discrete: true },
  );

  await userEvent.keyboard("{Backspace}");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/",
    ),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("typing '/' inside a table cell does not open the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const table = $createTableNodeWithDimensions(1, 2, false);
      $getRoot().clear().append(table);
      const firstCell = table
        .getFirstChildOrThrow<ElementNode>()
        .getFirstChildOrThrow<ElementNode>();
      firstCell.selectStart();
    },
    { discrete: true },
  );

  await userEvent.keyboard("/");
  await waitFor(() =>
    expect(document.querySelector("td, th")?.textContent).toContain("/"),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);

  // Moving the caret onto an existing "/no-prose" in a table cell stays closed.
  live.update(
    () => {
      const table = $createTableNodeWithDimensions(1, 1, false);
      const firstCell = table
        .getFirstChildOrThrow<ElementNode>()
        .getFirstChildOrThrow<ElementNode>();
      const text = $createTextNode("/no-prose");
      firstCell.clear().append($createParagraphNode().append(text));
      $getRoot().clear().append(table);
      text.select(1, 1);
    },
    { discrete: true },
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("typing '/' inside inline code does not open the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const codeText = $createTextNode("no-prose").toggleFormat("code");
      $getRoot().clear().append($createParagraphNode().append(codeText));
      const selection = codeText.select(0, 0);
      selection.setFormat(codeText.getFormat());
    },
    { discrete: true },
  );

  await userEvent.keyboard("/");
  await waitFor(() =>
    expect(
      document.querySelector('[contenteditable="true"] code')?.textContent,
    ).toBe("/no-prose"),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("typing '/' before existing text opens the menu without Filter styling and converts the block", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const text = $createTextNode("foo");
      $getRoot().clear().append($createParagraphNode().append(text));
      text.select(0, 0);
    },
    { discrete: true },
  );

  await userEvent.keyboard("/");
  await waitFor(() => expect(menuIsOpen()).toBe(true));
  // Because "foo" follows the caret in the same text node, ".lexical-slash-trigger"
  // must stay off so "::after { content: 'Filter...' }" does not append to "/foo".
  await waitBriefly();
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();

  await userEvent.keyboard("h1");
  await waitFor(() =>
    expect(document.querySelector('[role="option"]')?.textContent).toContain(
      "Heading 1",
    ),
  );
  await userEvent.keyboard("{Enter}");

  await waitFor(() =>
    expect(
      document.querySelector('[contenteditable="true"] h1')?.textContent,
    ).toBe("foo"),
  );
});

test("pasting '/' or '/todo' onto an empty line does not open the menu", async () => {
  const live = await renderEditor();
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;

  pastePlainText(root, "/");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/",
    ),
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();

  live.update(
    () => {
      const paragraph = $createParagraphNode();
      $getRoot().clear().append(paragraph);
      paragraph.select();
    },
    { discrete: true },
  );

  pastePlainText(root, "/todo");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/todo",
    ),
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);
});
