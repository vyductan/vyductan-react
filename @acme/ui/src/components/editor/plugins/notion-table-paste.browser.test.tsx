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

async function pasteClipboard(html: string, plain: string) {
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

test.skipIf(!__NOTION_CLIPBOARD_PAYLOAD__)(
  "replays a captured Notion clipboard payload cleanly and round-trips",
  async () => {
    const { html, plain } = JSON.parse(__NOTION_CLIPBOARD_PAYLOAD__) as {
      html: string;
      plain: string;
    };
    const { live } = await pasteClipboard(html, plain);

    await waitFor(() => {
      const md = live.getEditorState().read(() => $convertToMarkdownDocument());
      expect(md.trim().length).toBeGreaterThan(0);
    });

    const md = live.getEditorState().read(() => $convertToMarkdownDocument());
    expect(lexicalContentToMarkdown(markdownToLexicalContent(md))).toBe(md);
  },
);
