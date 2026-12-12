import type { LexicalEditor, LexicalNode } from "lexical";
import * as React from "react";
import { $isCodeNode } from "@lexical/code";
import { $isLinkNode } from "@lexical/link";
import { $isListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isTableNode } from "@lexical/table";
import { $dfs } from "@lexical/utils";
import { cleanup, render, waitFor } from "@testing-library/react";
import { $getRoot, $isElementNode } from "lexical";
import { afterEach, expect, test } from "vitest";

import { Editor } from "../editor";
import { $isCheckBlockNode } from "../nodes/check-block-node";
import { $convertToMarkdownDocument } from "../transformers/markdown-document-export";
import {
  lexicalContentToMarkdown,
  markdownToLexicalContent,
} from "../utils/lexical-converter";
import { NOTION_BLOCKS_MIME } from "../utils/notion-empty-blocks";

declare const __NOTION_CLIPBOARD_PAYLOAD__: string;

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

/*
 * A table copied from Notion (2026-11-19). Its HTML has a row for each line
 * of a cell — the bullets of a cell's list rows of their own — and links on
 * file names Notion took for sites. The plain text keeps the cells whole.
 */
const NOTION_HTML =
  '<meta charset=\'utf-8\'><p><strong>Các việc cần làm</strong></p>\n<table>\n<thead>\n<tr>\n<th></th>\n<th></th>\n<th></th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>Dọn dẹp AGENTS/CLAUDE.md</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td><a href="http://MEMORY.md">MEMORY.md</a></td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Tái cấu trúc các thư mục</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• source code</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• configuration files</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• testing (test suites)</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• assets</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• documents</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>• adr, scratch,...</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Chỉ AI agent nơi lấy ngữ cảnh</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Tìm hiểu claude agent team</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Viết những thứ còn thiếu xót</td>\n<td>business</td>\n<td></td>\n</tr>\n<tr>\n<td>hiệu năng</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>bảo mật</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>bugs do người dùng báo về</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>verify agents</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>test, fuzz test (kiểu click lung tung, cố dùng thử như người thật), tìm bugs trong implementation code, cố tìm ra các vấn đề rồi tự sửa luôn, lặp lại quy trình đó cho đến khi PR sẵn sàng để merge</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Recall lại quá trình làm trước đây để tìm những thiếu xót</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Xây dựng một quy trình để làm 1 new feature</td>\n<td></td>\n<td></td>\n</tr>\n<tr>\n<td>Chẳng hạn phân bổ thời gian 70% for spec, 10% for execute code, 20% for testing, document</td>\n<td></td>\n<td></td>\n</tr>\n</tbody>\n</table>\n<ul>\n<li>Mattpocock không xem lại <a href="http://spec.md">spec.md</a> mà AI tạo ra</li>\n</ul>\n<!-- notionvc: 2bc80f1c-a032-4a1b-8213-8fbc37ce6fc3 -->';
const NOTION_TEXT =
  "**Các việc cần làm**\n\n|  |  |  |\n| --- | --- | --- |\n| Dọn dẹp AGENTS/CLAUDE.md\nMEMORY.md |  |  |\n| Tái cấu trúc các thư mục\n  • source code\n  • configuration files\n  • testing (test suites)\n  • assets\n  • documents\n  • adr, scratch,... |  |  |\n| Chỉ AI agent nơi lấy ngữ cảnh |  |  |\n| Tìm hiểu claude agent team |  |  |\n| Viết những thứ còn thiếu xót | business\nhiệu năng\nbảo mật\nbugs do người dùng báo về\nverify agents\ntest, fuzz test (kiểu click lung tung, cố dùng thử như người thật), tìm bugs trong implementation code, cố tìm ra các vấn đề rồi tự sửa luôn, lặp lại quy trình đó cho đến khi PR sẵn sàng để merge |  |\n| Recall lại quá trình làm trước đây để tìm những thiếu xót |  |  |\n| Xây dựng một quy trình để làm 1 new feature\nChẳng hạn phân bổ thời gian 70% for spec, 10% for execute code, 20% for testing, document |  |  |\n\n- Mattpocock không xem lại spec.md mà AI tạo ra";

async function pasteClipboard(
  html: string,
  plain: string,
  extra?: Record<string, string>,
) {
  let editor: LexicalEditor | null = null;
  render(
    <Editor autoFocus={false}>
      <EditorRefPlugin onReady={(next) => (editor = next)} />
    </Editor>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const live = editor as unknown as LexicalEditor;
  const root = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
  root.focus();
  live.update(() => $getRoot().selectEnd(), { discrete: true });
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/html", html);
  clipboardData.setData("text/plain", plain);
  for (const [type, value] of Object.entries(extra ?? {})) {
    clipboardData.setData(type, value);
  }
  root.dispatchEvent(
    new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData,
    }),
  );
  return { live, root };
}

async function paste() {
  const { live } = await pasteClipboard(NOTION_HTML, NOTION_TEXT);
  return live;
}

/** The table's rows, each cell's lines (blocks or line breaks) joined by " / ". */
function $rows(): string[][] {
  const table = $getRoot().getChildren().find($isTableNode);
  if (!table) return [];
  const lines = (node: LexicalNode): string[] =>
    $isElementNode(node) &&
    !node.isInline() &&
    node
      .getChildren()
      .some((child) => $isElementNode(child) && !child.isInline())
      ? node.getChildren().flatMap(lines)
      : [node.getTextContent()];
  return table
    .getChildren()
    .map((row) =>
      $isElementNode(row)
        ? row
            .getChildren()
            .map((cell) =>
              $isElementNode(cell)
                ? cell
                    .getChildren()
                    .flatMap(lines)
                    .join("\n")
                    .replaceAll("\n", " / ")
                : "",
            )
        : [],
    );
}

test("a table from Notion keeps its cells of several lines as one row each", async () => {
  const live = await paste();
  await waitFor(() =>
    expect(live.getEditorState().read($rows)).toStrictEqual([
      ["", "", ""],
      ["Dọn dẹp AGENTS/CLAUDE.md / MEMORY.md", "", ""],
      [
        "Tái cấu trúc các thư mục / source code / configuration files / testing (test suites) / assets / documents / adr, scratch,...",
        "",
        "",
      ],
      ["Chỉ AI agent nơi lấy ngữ cảnh", "", ""],
      ["Tìm hiểu claude agent team", "", ""],
      [
        "Viết những thứ còn thiếu xót",
        "business / hiệu năng / bảo mật / bugs do người dùng báo về / verify agents / test, fuzz test (kiểu click lung tung, cố dùng thử như người thật), tìm bugs trong implementation code, cố tìm ra các vấn đề rồi tự sửa luôn, lặp lại quy trình đó cho đến khi PR sẵn sàng để merge",
        "",
      ],
      ["Recall lại quá trình làm trước đây để tìm những thiếu xót", "", ""],
      [
        "Xây dựng một quy trình để làm 1 new feature / Chẳng hạn phân bổ thời gian 70% for spec, 10% for execute code, 20% for testing, document",
        "",
        "",
      ],
    ]),
  );
});

test("a cell's bullets from Notion are a list in the cell", async () => {
  const live = await paste();
  await waitFor(() =>
    expect(
      live.getEditorState().read(() => {
        const table = $getRoot().getChildren().find($isTableNode);
        const list = table
          ? $dfs(table)
              .map(({ node }) => node)
              .find($isListNode)
          : undefined;
        return list?.getChildren().map((item) => item.getTextContent());
      }),
    ).toStrictEqual([
      "source code",
      "configuration files",
      "testing (test suites)",
      "assets",
      "documents",
      "adr, scratch,...",
    ]),
  );
});

test("a file name Notion linked as a site is plain words again", async () => {
  const live = await paste();
  await waitFor(() =>
    expect(live.getEditorState().read(() => $dfs().length)).toBeGreaterThan(5),
  );
  expect(
    live.getEditorState().read(() =>
      $dfs()
        .map(({ node }) => node)
        .filter($isLinkNode)
        .map((link) => link.getURL()),
    ),
  ).toStrictEqual([]);
});

/**
 * When a Notion table cell contains 6-space nested bullets (`      ◦ ...`),
 * Notion's clipboard HTML breaks the table mid-way: `<pre><code>` holds those
 * lines and a `<p>` holds the rest of the table with `<br>`.
 */
test("mends a Notion table truncated mid-cell into pre/code and raw-pipe paragraph", async () => {
  const html =
    "<meta charset='utf-8'><h3>c. Steps</h3>\n" +
    "<table>\n<thead>\n<tr>\n<th><strong>Step</strong></th>\n<th><strong>Do</strong></th>\n<th><strong>Scope</strong></th>\n</tr>\n</thead>\n<tbody>\n" +
    "<tr>\n<td>1</td>\n<td><strong>Migrations:</strong> apply migrations.</td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>• Note: auto-created secret.</td>\n<td>Backend Repo</td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>2</td>\n<td><strong>Expose </strong><strong><code>direct</code></strong><strong> schema:</strong></td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>• Go to Dashboard and add <code>direct</code>.</td>\n<td></td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>• Required before reads work.</td>\n<td>Supabase</td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>3</td>\n<td><strong>Edge Functions &amp; Secrets:</strong></td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>• Set secret <code>TURNSTILE_SECRET_KEY</code>.</td>\n<td></td>\n<td></td>\n</tr>\n" +
    "<tr>\n<td>• Deploy all 3 functions:</td>\n<td></td>\n<td></td>\n</tr>\n" +
    "</tbody>\n</table>\n" +
    "<pre><code>  ◦ `booking-create` (uses `TURNSTILE_SECRET_KEY`)\n  ◦ `booking-lookup` (uses `TURNSTILE_SECRET_KEY`)\n  ◦ `booking-manage` (manage-token auth)\n</code></pre>\n" +
    "<p>• Verify <code>stripe-webhook</code> is deployed. | Supabase |<br>" +
    "| 4 | <strong>Stripe Webhook:</strong><br>" +
    "• In the Staging Stripe Dashboard, check endpoint:<br>" +
    '<a href="https://project-ref.supabase.co/functions/v1/webhook">https://project-ref.supabase.co/functions/v1/webhook</a><br>' +
    "• Reuse existing endpoint if present. | Stripe |<br>" +
    "| 5 | <strong>WordPress Plugin Installation &amp; Pages:</strong><br>" +
    "• Verify pages and shortcodes:<br>" +
    "◦ <strong>Auto-generated</strong> (<code>/checkout/</code>)<br>" +
    "◦ <strong>Created manually</strong> (<code>/experiences/</code>) | WordPress |</p>\n" +
    "<h3>d. Smoke Test</h3>\n" +
    "<!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->";

  const plain = [
    "### c. Steps",
    "",
    "| **Step** | **Do** | **Scope** |",
    "| --- | --- | --- |",
    "| 1 | **Migrations:** apply migrations.",
    "  • Note: auto-created secret. | Backend Repo |",
    "| 2 | **Expose `direct` schema:**",
    "  • Go to Dashboard and add `direct`.",
    "  • Required before reads work. | Supabase |",
    "| 3 | **Edge Functions & Secrets:**",
    "  • Set secret `TURNSTILE_SECRET_KEY`.",
    "  • Deploy all 3 functions:",
    "      ◦ `booking-create` (uses `TURNSTILE_SECRET_KEY`)",
    "      ◦ `booking-lookup` (uses `TURNSTILE_SECRET_KEY`)",
    "      ◦ `booking-manage` (manage-token auth)",
    "  • Verify `stripe-webhook` is deployed. | Supabase |",
    "| 4 | **Stripe Webhook:**",
    "  • In the Staging Stripe Dashboard, check endpoint:",
    "    https://project-ref.supabase.co/functions/v1/webhook",
    "  • Reuse existing endpoint if present. | Stripe |",
    "| 5 | **WordPress Plugin Installation & Pages:**",
    "  • Verify pages and shortcodes:",
    "      ◦ **Auto-generated** (`/checkout/`)",
    "      ◦ **Created manually** (`/experiences/`) | WordPress |",
    "",
    "### d. Smoke Test",
  ].join("\n");

  const { live, root } = await pasteClipboard(html, plain);

  await waitFor(() => {
    const table = root.querySelector("table");
    expect(table?.querySelectorAll("tr")).toHaveLength(6);
  });

  const snapshot = live.getEditorState().read(() => {
    const nodes = $dfs().map(({ node }) => node);
    const table = nodes.find($isTableNode);
    const step4Row = table?.getChildren().at(4);
    const step4Cell = $isElementNode(step4Row)
      ? step4Row.getChildren().at(1)
      : undefined;
    const step4TopLists = $isElementNode(step4Cell)
      ? step4Cell.getChildren().filter($isListNode).length
      : 0;
    return {
      codeNodes: nodes.filter($isCodeNode).length,
      tables: nodes.filter($isTableNode).length,
      tableRows: table?.getChildrenSize() ?? 0,
      step4TopLists,
      markdown: $convertToMarkdownDocument(),
      topTexts: $getRoot()
        .getChildren()
        .map((c) => `${c.getType()}:${c.getTextContent().slice(0, 20)}`),
    };
  });

  expect(snapshot.codeNodes).toBe(0);
  expect(snapshot.tables).toBe(1);
  expect(snapshot.tableRows).toBe(6);
  expect(snapshot.step4TopLists).toBe(1);
  expect(snapshot.topTexts).toStrictEqual([
    "heading:c. Steps",
    expect.stringMatching(/^table:/),
    "heading:d. Smoke Test",
  ]);
  expect(snapshot.markdown).toContain("&nbsp;&nbsp;• `booking-create`");
  expect(snapshot.markdown).toContain("&nbsp;&nbsp;• **Auto-generated**");
  expect(snapshot.markdown).toContain(
    "<br>&nbsp;&nbsp;https://project-ref.supabase.co/functions/v1/webhook<br>",
  );
  // Reloaded from markdown, Step 4 still keeps a single list (not split in two)
  const reloaded = markdownToLexicalContent(snapshot.markdown);
  const reloadedTable = (
    reloaded.root as {
      children?: Array<{
        type?: string;
        children?: Array<{
          children?: Array<{ children?: Array<{ type?: string }> }>;
        }>;
      }>;
    }
  ).children?.find((node) => node.type === "table");
  const reloadedStep4Children =
    reloadedTable?.children?.[4]?.children?.[1]?.children ?? [];
  expect(
    reloadedStep4Children.filter((child) => child.type === "list"),
  ).toHaveLength(1);
  // Round-trips cleanly
  expect(lexicalContentToMarkdown(reloaded)).toBe(snapshot.markdown);
});

/**
 * Notion puts to-dos on the HTML clipboard as `<ul><li>[ ]  ...</li></ul>`
 * rather than `<input type="checkbox">`, so Lexical read them as bullet items.
 */
test("converts Notion HTML [ ] / [x] bullet lists into CheckBlockNodes", async () => {
  const html =
    "<meta charset='utf-8'><ul>" +
    "<li>[ ]  Item with <code>code</code> and <strong>bold</strong></li>" +
    "<li>[x]  Done item<ul><li>[ ]  Nested item</li></ul></li>" +
    "<li><code>[ ]</code> literal</li>" +
    "</ul><!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->";
  const plain = [
    "- [ ]  Item with `code` and **bold**",
    "- [x]  Done item",
    "\t- [ ]  Nested item",
    "- `[ ]` literal",
  ].join("\n");

  const { live } = await pasteClipboard(html, plain);

  await waitFor(() => {
    const count = live
      .getEditorState()
      .read(() => $getRoot().getChildren().filter($isCheckBlockNode).length);
    expect(count).toBe(3);
  });

  const md = live.getEditorState().read(() => $convertToMarkdownDocument());
  expect(md).toBe(
    [
      "- [ ] Item with `code` and **bold**",
      "- [x] Done item",
      "\t- [ ] Nested item",
      "",
      "- `[ ]` literal",
    ].join("\n"),
  );
});

test("converts Notion HTML to-dos nested under regular bullets and numbered items", async () => {
  const html =
    "<meta charset='utf-8'>" +
    "<ul>" +
    "<li>Parent bullet<ul><li>[ ]  Nested todo</li></ul></li>" +
    "<li>Sibling bullet</li>" +
    "</ul>" +
    "<ol>" +
    "<li>First<ul><li>[x]  Nested done</li></ul></li>" +
    "<li>Second</li>" +
    "</ol>" +
    "<!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->";
  const plain = [
    "- Parent bullet",
    "\t- [ ]  Nested todo",
    "- Sibling bullet",
    "1. First",
    "\t- [x]  Nested done",
    "2. Second",
  ].join("\n");

  const { live } = await pasteClipboard(html, plain);

  await waitFor(() => {
    const todos = live.getEditorState().read(() =>
      $getRoot()
        .getChildren()
        .filter($isCheckBlockNode)
        .map((node) => ({
          checked: node.getChecked(),
          indent: node.getIndent(),
          text: node.getTextContent(),
        })),
    );
    expect(todos).toStrictEqual([
      { checked: false, indent: 1, text: "Nested todo" },
      { checked: true, indent: 1, text: "Nested done" },
    ]);
  });

  const md = live.getEditorState().read(() => $convertToMarkdownDocument());
  expect(md).toContain("- Parent bullet");
  expect(md).toContain("\t- [ ] Nested todo");
  expect(md).toContain("- Sibling bullet");
  expect(md).toContain("1. First");
  expect(md).toContain("\t- [x] Nested done");
  expect(md).toContain("2. Second");
});

/**
 * Fail-closed guard: when a table's trailing sibling does NOT end with `|`
 * (so it is not spilled pipe rows), do not swallow it.
 */
test("does not swallow trailing siblings that do not close the table with a pipe", async () => {
  const html =
    "<meta charset='utf-8'><table><thead><tr><th>A</th><th>B</th></tr></thead>" +
    "<tbody><tr><td>1</td><td>x</td></tr></tbody></table>" +
    "<p>unrelated paragraph without pipe</p>" +
    "<!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->";
  const plain = ["| A | B |", "| --- | --- |", "| 1 | x", "y |"].join("\n");

  const { live, root } = await pasteClipboard(html, plain);

  await waitFor(() => {
    expect(root.textContent).toContain("unrelated paragraph without pipe");
  });
  expect(
    live.getEditorState().read(() => $getRoot().getChildren().length),
  ).toBeGreaterThanOrEqual(2);
});

const EMPTY_LINE_MARK = "\u2063";

test.skipIf(!__NOTION_CLIPBOARD_PAYLOAD__)(
  "replays a captured Notion clipboard payload cleanly and round-trips",
  async () => {
    const { html, plain, customTypes } = JSON.parse(
      __NOTION_CLIPBOARD_PAYLOAD__,
    ) as {
      html: string;
      plain: string;
      customTypes?: Array<{ mime?: string; value?: string }>;
    };
    const extra: Record<string, string> = {};
    for (const entry of customTypes ?? []) {
      if (entry.mime && typeof entry.value === "string") {
        extra[entry.mime] = entry.value;
      }
    }
    const { live } = await pasteClipboard(html, plain, extra);

    await waitFor(() => {
      const md = live.getEditorState().read(() => $convertToMarkdownDocument());
      expect(md.trim().length).toBeGreaterThan(0);
    });

    roundTripWithEmptyLines(live);
  },
);

const NOTION_VC = "<!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->";

function makeNotionBlocksPayload(
  blocks: Array<{ id: string; type: string; title?: string }>,
): string {
  return JSON.stringify({
    blocks: blocks.map((block) => ({
      blockId: block.id,
      blockSubtree: {
        __version__: 3,
        block: {
          [block.id]: {
            value: {
              id: block.id,
              type: block.type,
              ...(block.title !== undefined
                ? { properties: { title: [[block.title]] } }
                : {}),
            },
          },
        },
      },
    })),
  });
}

function readTopLevelShape(live: LexicalEditor) {
  return live.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .map((node) => ({
        type: node.getType(),
        text: node.getTextContent(),
        children: $isElementNode(node)
          ? node.getChildren().map((child) => child.getType())
          : [],
      })),
  );
}

/**
 * Mirrors `vscode-md`'s empty-lines save/load pipeline (`webview/empty-lines.ts`):
 * marks top-level empty paragraphs with EMPTY_LINE_MARK for markdown export,
 * strips the marker lines to leave extra blank lines, and reloads via marked markdown.
 */
function roundTripWithEmptyLines(live: LexicalEditor): {
  exportedMarkdown: string;
  reloadedTopLevel: Array<{ type: string; text: string }>;
} {
  const json = live.getEditorState().toJSON() as {
    root: {
      children: Array<{
        type: string;
        children?: Array<{ type: string; text?: string }>;
        [key: string]: unknown;
      }>;
      [key: string]: unknown;
    };
  };
  const isEmptyPara = (node: {
    type: string;
    children?: Array<{ type: string; text?: string }>;
  }) =>
    node.type === "paragraph" &&
    (node.children ?? []).every(
      (child) => child.type === "text" && (child.text ?? "") === "",
    );
  const firstBlock = json.root.children.findIndex((n) => !isEmptyPara(n));
  const lastBlock = json.root.children.findLastIndex((n) => !isEmptyPara(n));
  const markedJson = {
    ...json,
    root: {
      ...json.root,
      children: json.root.children.map((node, idx) =>
        idx > firstBlock && idx < lastBlock && isEmptyPara(node)
          ? {
              ...node,
              children: [
                {
                  type: "text",
                  version: 1,
                  text: EMPTY_LINE_MARK,
                  detail: 0,
                  format: 0,
                  mode: "normal",
                  style: "",
                },
              ],
            }
          : node,
      ),
    },
  };
  const exportedWithMarks = live
    .parseEditorState(JSON.stringify(markedJson))
    .read(() => $convertToMarkdownDocument());
  const exportedMarkdown = exportedWithMarks
    .split("\n")
    .filter((line) => line !== EMPTY_LINE_MARK)
    .join("\n");

  const lines = exportedMarkdown.split("\n");
  const markedForReload: string[] = [];
  let blanks = 0;
  let seenBlock = false;
  for (const line of lines) {
    if (line.trim() === "") {
      blanks += 1;
      continue;
    }
    if (blanks > 0) {
      markedForReload.push("");
      if (seenBlock) {
        for (let i = 1; i < blanks; i++)
          markedForReload.push(EMPTY_LINE_MARK, "");
      }
      blanks = 0;
    }
    seenBlock = true;
    markedForReload.push(line);
  }
  const reloadedContent = markdownToLexicalContent(markedForReload.join("\n"));
  expect(
    lexicalContentToMarkdown(reloadedContent)
      .split("\n")
      .filter((line) => line !== EMPTY_LINE_MARK)
      .join("\n"),
  ).toBe(exportedMarkdown);

  interface SerializedNodeShape {
    type: string;
    text?: string;
    children?: SerializedNodeShape[];
  }

  const extractSerializedText = (node: SerializedNodeShape): string =>
    node.text ?? (node.children ?? []).map(extractSerializedText).join("");

  const reloadedTopLevel = (
    (
      reloadedContent.root as {
        children?: SerializedNodeShape[];
      }
    ).children ?? []
  ).map((node) => {
    const text = extractSerializedText(node);
    return {
      type: node.type,
      text: text === EMPTY_LINE_MARK ? "" : text,
    };
  });

  return { exportedMarkdown, reloadedTopLevel };
}

test("restores a single empty block between two Notion paragraphs and round-trips", async () => {
  const html = `<meta charset='utf-8'><p>First paragraph</p><p>Second paragraph</p>${NOTION_VC}`;
  const plain = "First paragraph\n\nSecond paragraph";
  const blocksJson = makeNotionBlocksPayload([
    { id: "p1", type: "text", title: "First paragraph" },
    { id: "e1", type: "text", title: "" },
    { id: "p2", type: "text", title: "Second paragraph" },
  ]);

  const { live } = await pasteClipboard(html, plain, {
    [NOTION_BLOCKS_MIME]: blocksJson,
  });

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "First paragraph", children: ["text"] },
      { type: "paragraph", text: "", children: [] },
      { type: "paragraph", text: "Second paragraph", children: ["text"] },
    ]);
  });

  const { exportedMarkdown, reloadedTopLevel } = roundTripWithEmptyLines(live);
  expect(exportedMarkdown).toBe("First paragraph\n\n\nSecond paragraph");
  expect(reloadedTopLevel).toStrictEqual([
    { type: "paragraph", text: "First paragraph" },
    { type: "paragraph", text: "" },
    { type: "paragraph", text: "Second paragraph" },
  ]);
});

test("restores consecutive empty blocks alongside headings, checklists, tables, and filename unlinking", async () => {
  const html =
    "<meta charset='utf-8'>" +
    "<h2>Section</h2>" +
    '<p>Read <a href="http://notes.md">notes.md</a></p>' +
    "<table><thead><tr><th>Step</th><th>Detail</th></tr></thead>" +
    "<tbody><tr><td>1</td><td>Line one</td></tr>" +
    "<tr><td>Line two</td><td></td></tr></tbody></table>" +
    "<ul><li>[ ]  Verify gap</li></ul>" +
    NOTION_VC;
  const plain = [
    "## Section",
    "",
    "Read notes.md",
    "",
    "| Step | Detail |",
    "| --- | --- |",
    "| 1 | Line one",
    "Line two |",
    "",
    "- [ ]  Verify gap",
  ].join("\n");
  const blocksJson = makeNotionBlocksPayload([
    { id: "h", type: "sub_header", title: "Section" },
    { id: "e1", type: "text", title: "" },
    { id: "e2", type: "text", title: "" },
    { id: "p", type: "text", title: "Read notes.md" },
    { id: "tbl", type: "table" },
    { id: "e3", type: "text", title: "" },
    { id: "td", type: "to_do", title: "Verify gap" },
  ]);

  const { live } = await pasteClipboard(html, plain, {
    [NOTION_BLOCKS_MIME]: blocksJson,
  });

  await waitFor(() => {
    expect(readTopLevelShape(live).map((n) => n.type)).toStrictEqual([
      "heading",
      "paragraph",
      "paragraph",
      "paragraph",
      "table",
      "paragraph",
      "check-block",
    ]);
  });

  expect(readTopLevelShape(live)).toStrictEqual([
    { type: "heading", text: "Section", children: ["text"] },
    { type: "paragraph", text: "", children: [] },
    { type: "paragraph", text: "", children: [] },
    { type: "paragraph", text: "Read notes.md", children: ["text"] },
    {
      type: "table",
      text: expect.any(String),
      children: ["tablerow", "tablerow"],
    },
    { type: "paragraph", text: "", children: [] },
    { type: "check-block", text: "Verify gap", children: ["text"] },
  ]);
  expect(
    live.getEditorState().read(() =>
      $dfs()
        .map(({ node }) => node)
        .filter($isLinkNode),
    ),
  ).toHaveLength(0);

  const { exportedMarkdown, reloadedTopLevel } = roundTripWithEmptyLines(live);
  expect(exportedMarkdown).toContain("## Section\n\n\n\nRead notes.md");
  expect(exportedMarkdown).toContain("\n\n\n- [ ] Verify gap");
  expect(reloadedTopLevel.map((n) => n.type)).toStrictEqual([
    "heading",
    "paragraph",
    "paragraph",
    "paragraph",
    "table",
    "paragraph",
    "check-block",
  ]);
});

test("splits merged Notion bullet list at an empty block and round-trips", async () => {
  const html = `<meta charset='utf-8'><ul><li>One</li><li>Two</li><li>Three</li></ul>${NOTION_VC}`;
  const plain = ["- One", "- Two", "", "- Three"].join("\n");
  const blocksJson = makeNotionBlocksPayload([
    { id: "l1", type: "bulleted_list", title: "One" },
    { id: "l2", type: "bulleted_list", title: "Two" },
    { id: "e1", type: "text", title: "" },
    { id: "l3", type: "bulleted_list", title: "Three" },
  ]);

  const { live } = await pasteClipboard(html, plain, {
    [NOTION_BLOCKS_MIME]: blocksJson,
  });

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      {
        type: "list",
        text: "One\n\nTwo",
        children: ["listitem", "listitem"],
      },
      { type: "paragraph", text: "", children: [] },
      { type: "list", text: "Three", children: ["listitem"] },
    ]);
  });

  const { exportedMarkdown, reloadedTopLevel } = roundTripWithEmptyLines(live);
  expect(exportedMarkdown).toBe("- One\n- Two\n\n\n- Three");
  expect(reloadedTopLevel).toStrictEqual([
    { type: "list", text: "OneTwo" },
    { type: "paragraph", text: "" },
    { type: "list", text: "Three" },
  ]);
});

test("falls back to plain text newlines when Notion block subtree metadata is absent", async () => {
  const html = `<meta charset='utf-8'><p>Alpha</p><p>Beta</p>${NOTION_VC}`;
  const plain = "Alpha\n\n\nBeta";

  const { live } = await pasteClipboard(html, plain);

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "Alpha", children: ["text"] },
      { type: "paragraph", text: "", children: [] },
      { type: "paragraph", text: "Beta", children: ["text"] },
    ]);
  });

  expect(roundTripWithEmptyLines(live).exportedMarkdown).toBe(
    "Alpha\n\n\nBeta",
  );
});

test("keeps literal markdown-looking Notion paragraphs out of MarkdownPastePlugin and restores empty gap", async () => {
  const html = `<meta charset='utf-8'><p>Keep \`code\` literal</p><p>- literal dash</p>${NOTION_VC}`;
  const plain = "Keep `code` literal\n\n\n- literal dash";

  const { live } = await pasteClipboard(html, plain);

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "Keep `code` literal", children: ["text"] },
      { type: "paragraph", text: "", children: [] },
      { type: "paragraph", text: "- literal dash", children: ["text"] },
    ]);
  });

  const { exportedMarkdown, reloadedTopLevel } = roundTripWithEmptyLines(live);
  expect(exportedMarkdown).toBe("Keep \\`code\\` literal\n\n\n- literal dash");
  expect(reloadedTopLevel).toStrictEqual([
    { type: "paragraph", text: "Keep `code` literal" },
    { type: "paragraph", text: "" },
    { type: "list", text: "literal dash" },
  ]);
});

test("normalizes existing <p><br><br></p> empty paragraphs without duplicating them", async () => {
  const html = `<meta charset='utf-8'><p>Alpha</p><p><br><br></p><p>Beta</p>${NOTION_VC}`;
  const plain = "Alpha\n\n\nBeta";
  const blocksJson = makeNotionBlocksPayload([
    { id: "p1", type: "text", title: "Alpha" },
    { id: "e1", type: "text", title: "" },
    { id: "p2", type: "text", title: "Beta" },
  ]);

  const { live } = await pasteClipboard(html, plain, {
    [NOTION_BLOCKS_MIME]: blocksJson,
  });

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "Alpha", children: ["text"] },
      { type: "paragraph", text: "", children: [] },
      { type: "paragraph", text: "Beta", children: ["text"] },
    ]);
  });

  const { exportedMarkdown } = roundTripWithEmptyLines(live);
  expect(exportedMarkdown).toBe("Alpha\n\n\nBeta");
});

test("ignores leading and trailing empty blocks in Notion block tree", async () => {
  const html = `<meta charset='utf-8'><p>Only</p>${NOTION_VC}`;
  const plain = "\n\nOnly\n\n";
  const blocksJson = makeNotionBlocksPayload([
    { id: "e1", type: "text", title: "" },
    { id: "p1", type: "text", title: "Only" },
    { id: "e2", type: "text", title: "" },
  ]);

  const { live } = await pasteClipboard(html, plain, {
    [NOTION_BLOCKS_MIME]: blocksJson,
  });

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "Only", children: ["text"] },
    ]);
  });
});

test("leaves non-Notion HTML pastes unchanged even when plain text has extra blank lines", async () => {
  const html = "<meta charset='utf-8'><p>First</p><p>Second</p>";
  const plain = "First\n\n\nSecond";

  const { live } = await pasteClipboard(html, plain);

  await waitFor(() => {
    expect(readTopLevelShape(live)).toStrictEqual([
      { type: "paragraph", text: "First", children: ["text"] },
      { type: "paragraph", text: "Second", children: ["text"] },
    ]);
  });
});
