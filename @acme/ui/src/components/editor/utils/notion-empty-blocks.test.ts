import { describe, expect, test } from "vitest";

import {
  anchorMatchesSlot,
  buildNotionEmptyBlockPlan,
  isNotionClipboardHtml,
  parseNotionBlocksEmptyPlan,
  parseNotionPlainEmptyPlan,
} from "./notion-empty-blocks";

interface BlockSpec {
  id: string;
  type: string;
  title?: string;
  content?: string[];
  doubleWrapped?: boolean;
}

function makeBlocksJson(specs: BlockSpec[]): string {
  return JSON.stringify({
    blocks: specs.map((spec) => {
      const value = {
        id: spec.id,
        type: spec.type,
        ...(spec.content ? { content: spec.content } : {}),
        ...(spec.title !== undefined
          ? { properties: { title: [[spec.title]] } }
          : {}),
      };
      return {
        blockId: spec.id,
        blockSubtree: {
          __version__: 3,
          block: {
            [spec.id]: {
              value: spec.doubleWrapped ? { role: "editor", value } : value,
            },
          },
        },
      };
    }),
  });
}

describe("isNotionClipboardHtml", () => {
  test("detects Notion's clipboard marker comment", () => {
    expect(
      isNotionClipboardHtml(
        "<p>Hello</p><!-- notionvc: 45da4884-5380-462e-b9af-74dac1c5d813 -->",
      ),
    ).toBe(true);
    expect(isNotionClipboardHtml("<p>Hello</p>")).toBe(false);
  });
});

describe("parseNotionBlocksEmptyPlan", () => {
  test("records a single empty text block between two paragraphs", () => {
    const json = makeBlocksJson([
      { id: "b1", type: "text", title: "First" },
      { id: "b2", type: "text", title: "" },
      { id: "b3", type: "text", title: "Second" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 2,
      gaps: [
        {
          afterBlockIndex: 0,
          count: 1,
          before: { kind: "paragraph", text: "First" },
          after: { kind: "paragraph", text: "Second" },
        },
      ],
    });
  });

  test("counts consecutive empty text blocks between blocks", () => {
    const json = makeBlocksJson([
      { id: "b1", type: "text", title: "First" },
      { id: "b2", type: "text" },
      { id: "b3", type: "text", title: "" },
      { id: "b4", type: "text", title: "Second" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 2,
      gaps: [
        {
          afterBlockIndex: 0,
          count: 2,
          before: { kind: "paragraph", text: "First" },
          after: { kind: "paragraph", text: "Second" },
        },
      ],
    });
  });

  test("ignores leading and trailing empty text blocks", () => {
    const json = makeBlocksJson([
      { id: "lead", type: "text", title: "" },
      { id: "b1", type: "text", title: "Alpha" },
      { id: "mid", type: "text", title: "" },
      { id: "b2", type: "text", title: "Beta" },
      { id: "trail", type: "text", title: "" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 2,
      gaps: [
        {
          afterBlockIndex: 0,
          count: 1,
          before: { kind: "paragraph", text: "Alpha" },
          after: { kind: "paragraph", text: "Beta" },
        },
      ],
    });
  });

  test("supports mixed block types and double-wrapped record values", () => {
    const json = makeBlocksJson([
      { id: "h", type: "sub_header", title: "Section", doubleWrapped: true },
      { id: "e1", type: "text", title: "" },
      { id: "p", type: "text", title: "Intro", doubleWrapped: true },
      { id: "li", type: "bulleted_list", title: "Bullet" },
      { id: "e2", type: "text", title: "" },
      { id: "td", type: "to_do", title: "Check item" },
      { id: "tbl", type: "table" },
      { id: "e3", type: "text", title: "" },
      { id: "cd", type: "code", title: "const x = 1;" },
      { id: "dv", type: "divider" },
      { id: "im", type: "image" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 8,
      gaps: [
        {
          afterBlockIndex: 0,
          count: 1,
          before: { kind: "heading", text: "Section" },
          after: { kind: "paragraph", text: "Intro" },
        },
        {
          afterBlockIndex: 2,
          count: 1,
          before: { kind: "list-item", text: "Bullet" },
          after: { kind: "todo", text: "Check item" },
        },
        {
          afterBlockIndex: 4,
          count: 1,
          before: { kind: "table", text: "" },
          after: { kind: "code", text: "" },
        },
      ],
    });
  });

  test("does not treat an empty text block with child content as a blank spacer", () => {
    const json = makeBlocksJson([
      { id: "b1", type: "text", title: "Before" },
      { id: "parent", type: "text", title: "", content: ["child-1"] },
      { id: "b2", type: "text", title: "After" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 3,
      gaps: [],
    });
  });

  test("treats mention placeholders as non-empty text blocks", () => {
    const json = makeBlocksJson([
      { id: "b1", type: "text", title: "Before" },
      { id: "mention", type: "text", title: "\u2023" },
      { id: "b2", type: "text", title: "After" },
    ]);

    expect(parseNotionBlocksEmptyPlan(json)).toStrictEqual({
      totalNonEmptyBlocks: 3,
      gaps: [],
    });
  });

  test("returns authoritative empty plan when valid JSON has no empty blocks", () => {
    const json = makeBlocksJson([
      { id: "b1", type: "text", title: "First" },
      { id: "b2", type: "text", title: "Second" },
    ]);

    const plan = buildNotionEmptyBlockPlan({
      blocksJson: json,
      plain: "First\n\n\nSecond",
    });

    expect(plan).toStrictEqual({
      totalNonEmptyBlocks: 2,
      gaps: [],
    });
  });

  test("returns null and falls back to plain text on malformed or incomplete JSON", () => {
    expect(parseNotionBlocksEmptyPlan("{bad json")).toBeNull();
    expect(
      parseNotionBlocksEmptyPlan(
        JSON.stringify({ blocks: [{ blockId: "missing", blockSubtree: {} }] }),
      ),
    ).toBeNull();

    const fallback = buildNotionEmptyBlockPlan({
      blocksJson: "{bad json",
      plain: "First\n\n\nSecond",
    });
    expect(fallback).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: -1,
          count: 1,
          before: { kind: "paragraph", text: "First" },
          after: { kind: "paragraph", text: "Second" },
        },
      ],
    });
  });

  test("tolerates a dangling blockId entry missing blockSubtree by returning totalNonEmptyBlocks null and preserving gaps", () => {
    const valid = JSON.parse(
      makeBlocksJson([
        { id: "b1", type: "text", title: "Before" },
        { id: "b2", type: "text", title: "" },
        { id: "b3", type: "text", title: "After" },
      ]),
    ) as { blocks: unknown[] };

    const plan = parseNotionBlocksEmptyPlan(
      JSON.stringify({
        blocks: [
          valid.blocks[0],
          { blockId: "dangling-missing-subtree" },
          valid.blocks[1],
          valid.blocks[2],
        ],
      }),
    );

    expect(plan).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: 0,
          count: 1,
          before: { kind: "paragraph", text: "Before" },
          after: { kind: "paragraph", text: "After" },
        },
      ],
    });

    expect(
      parseNotionBlocksEmptyPlan(
        JSON.stringify({
          blocks: [valid.blocks[1], { blockId: "dangling-missing-subtree" }],
        }),
      ),
    ).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [],
    });
  });
});

describe("parseNotionPlainEmptyPlan", () => {
  test("ignores a single blank line separating blocks", () => {
    expect(parseNotionPlainEmptyPlan("First\n\nSecond")).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [],
    });
  });

  test("counts blank lines beyond the separator as empty paragraphs", () => {
    expect(parseNotionPlainEmptyPlan("First\n\n\nSecond")).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: -1,
          count: 1,
          before: { kind: "paragraph", text: "First" },
          after: { kind: "paragraph", text: "Second" },
        },
      ],
    });

    expect(parseNotionPlainEmptyPlan("First\n\n\n\nSecond")).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: -1,
          count: 2,
          before: { kind: "paragraph", text: "First" },
          after: { kind: "paragraph", text: "Second" },
        },
      ],
    });
  });

  test("ignores blank lines inside backtick and tilde fences and inline triple backticks", () => {
    const plain = [
      "```ts",
      "const a = 1;",
      "",
      "",
      "const b = 2;",
      "```",
      "",
      "Inline ```code``` line",
      "",
      "",
      "~~~md",
      "",
      "",
      "~~~",
      "",
      "",
      "After fences",
    ].join("\n");

    expect(parseNotionPlainEmptyPlan(plain)).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: -1,
          count: 1,
          before: { kind: "paragraph", text: "Inline code line" },
          after: { kind: "code", text: "" },
        },
        {
          afterBlockIndex: -1,
          count: 1,
          before: { kind: "code", text: "" },
          after: { kind: "paragraph", text: "After fences" },
        },
      ],
    });
  });

  test("ignores blank lines inside multi-line Notion table rows while preserving gaps after tables", () => {
    const plain = [
      "| H1 | H2 |",
      "| --- | --- |",
      "| Row 1 line 1",
      "",
      "",
      "Row 1 line 2 | Value |",
      "",
      "",
      "After table",
    ].join("\n");

    expect(parseNotionPlainEmptyPlan(plain)).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [
        {
          afterBlockIndex: -1,
          count: 1,
          before: { kind: "table", text: "" },
          after: { kind: "paragraph", text: "After table" },
        },
      ],
    });
  });

  test("ignores leading and trailing blank lines", () => {
    const plain = "\n\n\nFirst\n\n\nSecond\n\n\n";
    expect(parseNotionPlainEmptyPlan(plain).gaps).toHaveLength(1);
  });

  test("strips inline markdown and classifies headings, lists, todos, quotes, and dividers", () => {
    const plain = [
      "## **Heading** with `code` and [link](https://example.com)",
      "",
      "",
      "- Bullet _not_snake_case_ **item**",
      "",
      "",
      "- [x]  Completed `task`",
      "",
      "",
      "> Quoted **line**",
      "",
      "",
      "---",
      "",
      "",
      "End",
    ].join("\n");

    expect(parseNotionPlainEmptyPlan(plain).gaps).toStrictEqual([
      {
        afterBlockIndex: -1,
        count: 1,
        before: { kind: "heading", text: "Heading with code and link" },
        after: { kind: "list-item", text: "Bullet _not_snake_case_ item" },
      },
      {
        afterBlockIndex: -1,
        count: 1,
        before: { kind: "list-item", text: "Bullet _not_snake_case_ item" },
        after: { kind: "todo", text: "Completed task" },
      },
      {
        afterBlockIndex: -1,
        count: 1,
        before: { kind: "todo", text: "Completed task" },
        after: { kind: "quote", text: "Quoted line" },
      },
      {
        afterBlockIndex: -1,
        count: 1,
        before: { kind: "quote", text: "Quoted line" },
        after: { kind: "divider", text: "" },
      },
      {
        afterBlockIndex: -1,
        count: 1,
        before: { kind: "divider", text: "" },
        after: { kind: "paragraph", text: "End" },
      },
    ]);
  });

  test("does not count indented whitespace-only lines as empty text blocks", () => {
    expect(
      parseNotionPlainEmptyPlan(["First", "", "        ", "Second"].join("\n")),
    ).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [],
    });

    const nestedPlain = [
      "- Parent item",
      "    - Nested item",
      "",
      "        ",
      "    | Col 1 | Col 2 |",
      "    | ----- | ----- |",
      "    | A     | B     |",
    ].join("\n");

    expect(parseNotionPlainEmptyPlan(nestedPlain)).toStrictEqual({
      totalNonEmptyBlocks: null,
      gaps: [],
    });
  });
});

describe("anchorMatchesSlot", () => {
  test("matches multi-line before/after anchors and mention fragments", () => {
    expect(
      anchorMatchesSlot(
        { kind: "paragraph", text: "second line" },
        { kind: "paragraph", text: "first line second line" },
        "before",
      ),
    ).toBe(true);
    expect(
      anchorMatchesSlot(
        { kind: "paragraph", text: "first line" },
        { kind: "paragraph", text: "first line second line" },
        "after",
      ),
    ).toBe(true);
    expect(
      anchorMatchesSlot(
        { kind: "paragraph", text: "Assigned to \u2023 today" },
        { kind: "paragraph", text: "Assigned to Alice today" },
        "before",
      ),
    ).toBe(true);
  });

  test("fails closed on kind mismatch or missing mention fragment", () => {
    expect(
      anchorMatchesSlot(
        { kind: "heading", text: "Title" },
        { kind: "paragraph", text: "Title" },
        "before",
      ),
    ).toBe(false);
    expect(
      anchorMatchesSlot(
        { kind: "paragraph", text: "Assigned to \u2023 tomorrow" },
        { kind: "paragraph", text: "Assigned to Alice today" },
        "before",
      ),
    ).toBe(false);
  });
});
