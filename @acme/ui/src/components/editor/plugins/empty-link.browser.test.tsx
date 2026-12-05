import type { LexicalEditor } from "lexical";
import * as React from "react";
import { $createLinkNode, $isLinkNode, LinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $dfs } from "@lexical/utils";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isTextNode,
} from "lexical";
import { afterEach, expect, test } from "vitest";

import { Editor } from "../editor";

// Runs in the `browser` project, with the editor's own plugins.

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

const URL = "https://example.com/watch";

/** The links of the page, by their words. */
const links = (live: LexicalEditor) =>
  live.getEditorState().read(() =>
    $dfs()
      .map(({ node }) => node)
      .filter($isLinkNode)
      .map((link) => link.getTextContent()),
  );

const words = (live: LexicalEditor) =>
  live.getEditorState().read(() => $getRoot().getTextContent());

async function renderEditor(value?: string) {
  let editor: LexicalEditor | null = null;
  render(
    <Editor autoFocus={false} value={value}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  return editor as unknown as LexicalEditor;
}

/*
 * A journal's to-do held a link with no words in it, beside the URL's own
 * link: invisible on the page, but kept, and written out with the page
 * (`[](url)` in markdown). A link with no words is nothing a reader can
 * see or follow.
 */
test("a saved link with no words is gone once the page opens", async () => {
  const value = JSON.stringify({
    root: {
      type: "root",
      version: 1,
      direction: null,
      format: "",
      indent: 0,
      children: [
        {
          type: "paragraph",
          version: 1,
          direction: null,
          format: "",
          indent: 0,
          textFormat: 0,
          textStyle: "",
          children: [
            {
              type: "text",
              version: 1,
              text: "Watch this ",
              detail: 0,
              format: 0,
              mode: "normal",
              style: "",
            },
            {
              type: "link",
              version: 1,
              url: URL,
              rel: null,
              target: null,
              title: null,
              direction: null,
              format: "",
              indent: 0,
              children: [],
            },
            {
              type: "link",
              version: 1,
              url: URL,
              rel: null,
              target: null,
              title: null,
              direction: null,
              format: "",
              indent: 0,
              children: [
                {
                  type: "text",
                  version: 1,
                  text: URL,
                  detail: 0,
                  format: 0,
                  mode: "normal",
                  style: "",
                },
              ],
            },
          ],
        },
      ],
    },
  });

  const live = await renderEditor(value);

  await waitFor(() => expect(links(live)).toStrictEqual([URL]));
  expect(words(live)).toBe(`Watch this ${URL}`);
});

/** As the journal had it: in a to-do, beside the URL's autolink. */
test("a saved link with no words in a to-do, beside an autolink, is gone", async () => {
  const text = (value: string) => ({
    type: "text",
    version: 1,
    text: value,
    detail: 0,
    format: 0,
    mode: "normal",
    style: "",
  });
  const link = (type: string, children: unknown[]) => ({
    type,
    version: 1,
    url: URL,
    rel: null,
    target: null,
    title: null,
    direction: null,
    format: "",
    indent: 0,
    ...(type === "autolink" ? { isUnlinked: false } : {}),
    children,
  });
  const value = JSON.stringify({
    root: {
      type: "root",
      version: 1,
      direction: null,
      format: "",
      indent: 0,
      children: [
        {
          type: "list",
          version: 1,
          listType: "check",
          start: 1,
          tag: "ul",
          direction: null,
          format: "",
          indent: 0,
          children: [
            {
              type: "listitem",
              version: 1,
              value: 1,
              checked: false,
              direction: null,
              format: "",
              indent: 0,
              children: [
                text("Watch this "),
                link("link", []),
                link("autolink", [text(URL)]),
              ],
            },
          ],
        },
      ],
    },
  });

  const live = await renderEditor(value);

  await waitFor(() => expect(links(live)).toStrictEqual([URL]));
  expect(words(live)).toBe(`Watch this ${URL}`);
});

test("a link whose words are all taken out goes with them", async () => {
  const live = await renderEditor();
  live.update(
    () => {
      $getRoot()
        .clear()
        .append(
          $createParagraphNode().append(
            $createTextNode("before "),
            $createLinkNode(URL).append($createTextNode("title")),
          ),
        );
    },
    { discrete: true },
  );

  live.update(
    () => {
      const link = $dfs()
        .map(({ node }) => node)
        .find((node) => node instanceof LinkNode);
      const text = link && $isLinkNode(link) ? link.getFirstChild() : null;
      if ($isTextNode(text)) text.setTextContent("");
    },
    { discrete: true },
  );

  await waitFor(() => expect(links(live)).toStrictEqual([]));
  expect(words(live)).toBe("before ");
});
