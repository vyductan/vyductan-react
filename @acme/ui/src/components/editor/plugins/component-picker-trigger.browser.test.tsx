import type { ElementNode, LexicalEditor } from "lexical";
import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createHeadingNode } from "@lexical/rich-text";
import { $createTableNodeWithDimensions } from "@lexical/table";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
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

async function clickAfterLeadingSlash(paragraphEl: HTMLElement) {
  const walker = document.createTreeWalker(paragraphEl, NodeFilter.SHOW_TEXT);
  const domText = walker.nextNode();
  expect(domText).not.toBeNull();
  const range = document.createRange();
  range.setStart(domText!, 0);
  range.setEnd(domText!, 1);
  const slashRect = range.getBoundingClientRect();
  const paragraphRect = paragraphEl.getBoundingClientRect();
  await userEvent.click(paragraphEl, {
    position: {
      x: Math.ceil(slashRect.right - paragraphRect.left),
      y: slashRect.top - paragraphRect.top + slashRect.height / 2,
    },
  });
}

test("real pointer click after '/' in existing '/no-prose' does not open the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const text = $createTextNode("/no-prose");
      $getRoot().clear().append($createParagraphNode().append(text));
      text.selectEnd();
    },
    { discrete: true },
  );

  const paragraphEl = await waitFor(() => {
    const node = document.querySelector<HTMLElement>(
      '[contenteditable="true"] p',
    );
    expect(node?.textContent).toBe("/no-prose");
    return node!;
  });

  await clickAfterLeadingSlash(paragraphEl);
  await waitFor(() =>
    expect(
      live.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) && selection.isCollapsed()
          ? selection.anchor.offset
          : null;
      }),
    ).toBe(1),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("clicking from a newly typed '/' to existing '/no-prose' on another line closes the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const second = $createParagraphNode();
      $getRoot()
        .clear()
        .append(
          $createParagraphNode().append($createTextNode("/no-prose")),
          second,
        );
      second.selectStart();
    },
    { discrete: true },
  );

  await userEvent.keyboard("/");
  await waitFor(() => expect(menuIsOpen()).toBe(true));

  const firstParagraphEl = document.querySelector<HTMLElement>(
    '[contenteditable="true"] p',
  )!;
  await clickAfterLeadingSlash(firstParagraphEl);

  await waitFor(() =>
    expect(
      live.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) && selection.isCollapsed()
          ? `${selection.anchor.getNode().getTextContent()}@${selection.anchor.offset}`
          : null;
      }),
    ).toBe("/no-prose@1"),
  );
  await waitFor(() => expect(menuIsOpen()).toBe(false));
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("backspacing to merge 'no-prose' onto an existing '/' line does not open the menu", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const first = $createParagraphNode().append($createTextNode("/"));
      const secondText = $createTextNode("no-prose");
      const second = $createParagraphNode().append(secondText);
      $getRoot().clear().append(first, second);
      secondText.select(0, 0);
    },
    { discrete: true },
  );

  await userEvent.keyboard("{Backspace}");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/no-prose",
    ),
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();

  // Also when merging across a Shift+Enter soft break inside one paragraph.
  live.update(
    () => {
      const first = $createTextNode("/");
      const second = $createTextNode("no-prose");
      const paragraph = $createParagraphNode().append(
        first,
        $createLineBreakNode(),
        second,
      );
      $getRoot().clear().append(paragraph);
      second.select(0, 0);
    },
    { discrete: true },
  );

  await userEvent.keyboard("{Backspace}");
  await waitFor(() =>
    expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
      "/no-prose",
    ),
  );
  await waitBriefly();
  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});

test("block copy-paste of '/' into an empty heading does not open the menu", async () => {
  const live = await renderEditor();
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;

  live.update(
    () => {
      const heading = $createHeadingNode("h2");
      $getRoot().clear().append(heading);
      heading.selectStart();
    },
    { discrete: true },
  );

  const clipboardData = new DataTransfer();
  clipboardData.setData(
    "text/html",
    '<div data-lexical-block-copy="true"><p>/</p></div>',
  );
  clipboardData.setData("text/plain", "/");
  root.dispatchEvent(
    new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData,
    }),
  );

  await waitFor(() =>
    expect(
      document.querySelector('[contenteditable="true"] h2')?.textContent,
    ).toBe("/"),
  );
  await waitBriefly();

  expect(menuIsOpen()).toBe(false);
  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
  expect(live.getEditorState().read(() => $getRoot().getTextContent())).toBe(
    "/",
  );
});

test("typing plain '/' before bold text opens the menu without Filter styling between nodes", async () => {
  const live = await renderEditor();

  live.update(
    () => {
      const boldText = $createTextNode("foo").toggleFormat("bold");
      $getRoot().clear().append($createParagraphNode().append(boldText));
      // Placing selection at offset 0 leaves selection format plain, so typing "/"
      // creates a separate plain sibling before the bold "foo" node.
      boldText.select(0, 0);
    },
    { discrete: true },
  );

  await userEvent.keyboard("/");
  await waitFor(() => expect(menuIsOpen()).toBe(true));
  await waitFor(() =>
    expect(
      live.getEditorState().read(() =>
        $getRoot()
          .getFirstChildOrThrow<ElementNode>()
          .getAllTextNodes()
          .filter($isTextNode)
          .map((node) => `${node.getTextContent()}:${node.hasFormat("bold")}`),
      ),
    ).toStrictEqual(["/:false", "foo:true"]),
  );
  await waitBriefly();

  expect(document.querySelector(".lexical-slash-trigger")).toBeNull();
});
