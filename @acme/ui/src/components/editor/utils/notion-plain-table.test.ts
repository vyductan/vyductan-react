import { describe, expect, test } from "vitest";

import { hasSplitRows, notionPlainTables } from "./notion-plain-table";

// As Notion puts a table on the clipboard as plain text (2026-11-19).
const COPY = [
  "**Các việc cần làm**",
  "",
  "|  |  |  |",
  "| --- | --- | --- |",
  "| Dọn dẹp AGENTS/CLAUDE.md",
  "MEMORY.md |  |  |",
  "| Tái cấu trúc các thư mục",
  "  • source code",
  "  • assets |  |  |",
  "| Chỉ AI agent nơi lấy ngữ cảnh |  |  |",
  "| Viết những thứ còn thiếu xót | business",
  "hiệu năng",
  "bảo mật |  |",
  "",
  "**Nov 18, 2026**",
].join("\n");

describe("notionPlainTables", () => {
  test("a row runs on over lines until one ends with a pipe", () => {
    const [table] = notionPlainTables(COPY);
    expect(table!.map((row) => [row.cells, row.lines])).toStrictEqual([
      [["", "", ""], 1],
      [["Dọn dẹp AGENTS/CLAUDE.md<br>MEMORY.md", "", ""], 2],
      [["Tái cấu trúc các thư mục<br>• source code<br>• assets", "", ""], 3],
      [["Chỉ AI agent nơi lấy ngữ cảnh", "", ""], 1],
      [
        [
          "Viết những thứ còn thiếu xót",
          "business<br>hiệu năng<br>bảo mật",
          "",
        ],
        3,
      ],
    ]);
  });

  test("an escaped pipe stays in its cell", () => {
    const [table] = notionPlainTables("| a \\| b | c |");
    expect(table![0]!.cells).toStrictEqual(["a \\| b", "c"]);
  });

  test("tables apart are apart", () => {
    const tables = notionPlainTables("| a |\n\ntext\n\n| b |\n| c |");
    expect(tables.map((rows) => rows.length)).toStrictEqual([1, 2]);
  });

  test("only rows over several lines are ones Notion's HTML split", () => {
    expect(hasSplitRows(notionPlainTables(COPY)[0]!)).toBe(true);
    expect(hasSplitRows(notionPlainTables("| a | b |\n| c | d |")[0]!)).toBe(
      false,
    );
  });

  test("preserves relative indent for nested Notion cell bullets", () => {
    const markdown = [
      "| Step | Do |",
      "| --- | --- |",
      "| 1 | Top line",
      "  • parent",
      "      ◦ child",
      "          ▪ grandchild |",
    ].join("\n");

    const [table] = notionPlainTables(markdown);
    expect(table![1]!.cells[1]).toBe(
      "Top line<br>• parent<br>    ◦ child<br>        ▪ grandchild",
    );
  });

  test("preserves relative indent for a continuation line under a bullet", () => {
    const markdown = [
      "| Step | Do |",
      "| --- | --- |",
      "| 4 | **Webhook:**",
      "  • Endpoint:",
      "    https://example.com/webhook",
      "  • Reuse if present |",
    ].join("\n");

    const [table] = notionPlainTables(markdown);
    expect(table![1]!.cells[1]).toBe(
      "**Webhook:**<br>• Endpoint:<br>  https://example.com/webhook<br>• Reuse if present",
    );
  });

  test("preserves relative indent when line 0 of a cell starts with a bullet", () => {
    const markdown = [
      "| A | B |",
      "| --- | --- |",
      "|   • a",
      "      ◦ b | x |",
    ].join("\n");

    const [table] = notionPlainTables(markdown);
    expect(table![1]!.cells).toStrictEqual(["• a<br>    ◦ b", "x"]);
  });

  test("counts only non-empty lines in row.lines when a cell has a blank line", () => {
    const markdown = ["| 1 | a", "", "b | c |"].join("\n");
    const [table] = notionPlainTables(markdown);
    expect(table![0]).toStrictEqual({
      cells: ["1", "a<br>b", "c"],
      lines: 2,
    });
  });

  test("does not close a row on an escaped trailing pipe", () => {
    const markdown = ["| a | first \\|", "second |"].join("\n");
    const [table] = notionPlainTables(markdown);
    expect(table![0]).toStrictEqual({
      cells: ["a", "first \\|<br>second"],
      lines: 2,
    });
  });

  test("ignores pipe tables inside fenced code blocks", () => {
    const markdown = [
      "```markdown",
      "| a | b |",
      "| --- | --- |",
      "| 1 | 2 |",
      "```",
      "",
      "| c | d |",
    ].join("\n");

    const tables = notionPlainTables(markdown);
    expect(tables).toHaveLength(1);
    expect(tables[0]![0]!.cells).toStrictEqual(["c", "d"]);
  });

  test("single-line triple-backtick inline code does not suppress subsequent tables", () => {
    const markdown = [
      "```code```",
      "",
      "| a | b |",
      "| --- | --- |",
      "| 1 | 2 |",
    ].join("\n");
    const tables = notionPlainTables(markdown);
    expect(tables).toHaveLength(1);
    expect(tables[0]![1]!.cells).toStrictEqual(["1", "2"]);
  });

  test("a 4-backtick fence ignores inner 3-backtick lines and parses later tables", () => {
    const markdown = [
      "````markdown",
      "```",
      "| ignored | table |",
      "```",
      "````",
      "",
      "| real | cell |",
    ].join("\n");

    const tables = notionPlainTables(markdown);
    expect(tables).toHaveLength(1);
    expect(tables[0]![0]!.cells).toStrictEqual(["real", "cell"]);
  });
});
