import { describe, expect, test } from "vitest";

import {
  lexicalContentToMarkdown,
  markdownToLexicalContent,
} from "../utils/lexical-converter";

interface JsonNode {
  type?: string;
  text?: string;
  indent?: number;
  checked?: boolean;
  children?: JsonNode[];
}

/** A node's words, its line breaks as "\n". */
const textOf = (node: JsonNode): string =>
  node.type === "linebreak"
    ? "\n"
    : (node.text ??
      (node.children ?? []).map((child) => textOf(child)).join(""));

/** Each top-level block: its type, indent and words; a list, its items'. */
function blocks(markdown: string): string[] {
  const root = markdownToLexicalContent(markdown).root as JsonNode;
  return (root.children ?? []).flatMap((block) =>
    block.type === "list"
      ? (block.children ?? []).map((item) => `listitem:${textOf(item)}`)
      : [`${block.type}@${block.indent ?? 0}:${textOf(block)}`],
  );
}

const roundTrip = (markdown: string) =>
  lexicalContentToMarkdown(markdownToLexicalContent(markdown));

/*
 * A continuation line: words going on the to-do above, indented with
 * spaces and no marker — how a file wraps a long line, an agent's or
 * Prettier's. Markdown reads it as the same to-do. It came in as a
 * paragraph of its own under the to-do: ticked, the to-do struck its first
 * line only, and copied to Notion it fell out as a line of its own.
 */
describe("a continuation line under a to-do", () => {
  const wrapped =
    '- [x] A Guest opens the list → one card with two rows,\n      "Shared" then "Private 5PM"; each row opens its page.\n- [ ] Next';

  test("is a line of that to-do", () => {
    expect(blocks(wrapped)).toStrictEqual([
      'check-block@0:A Guest opens the list → one card with two rows,\n"Shared" then "Private 5PM"; each row opens its page.',
      "check-block@0:Next",
    ]);
    const root = markdownToLexicalContent(wrapped).root as JsonNode;
    expect(root.children?.[0]?.checked).toBe(true);
  });

  test("is written back as the file had it", () => {
    expect(roundTrip(wrapped)).toBe(wrapped);
  });

  test("more than one goes on the same to-do", () => {
    const markdown = "- [ ] one\n  two\n  three\n- [ ] four";
    expect(blocks(markdown)).toStrictEqual([
      "check-block@0:one\ntwo\nthree",
      "check-block@0:four",
    ]);
    expect(roundTrip(markdown)).toBe(markdown);
  });

  test("under a nested to-do goes on that one", () => {
    const markdown = "- [ ] a\n\t- [ ] b\n        more of b\n- [ ] c";
    expect(blocks(markdown)).toStrictEqual([
      "check-block@0:a",
      "check-block@1:b\nmore of b",
      "check-block@0:c",
    ]);
    expect(roundTrip(markdown)).toBe(markdown);
  });

  /** A tab-indented line under a to-do is a child block, as before. */
  test("indented with a tab is a child block instead", () => {
    const markdown = "- [ ] a\n\tChild paragraph";
    expect(blocks(markdown)).toStrictEqual([
      "check-block@0:a",
      "paragraph@1:Child paragraph",
    ]);
    expect(roundTrip(markdown)).toBe(markdown);
  });

  /** Shift+Enter is markdown's line break, the backslash, as before. */
  test("keeps apart from a to-do's own Shift+Enter line", () => {
    const markdown = "- [ ] one\\\ntwo\n  three";
    expect(blocks(markdown)).toStrictEqual(["check-block@0:one\ntwo\nthree"]);
    expect(roundTrip(markdown)).toBe(markdown);
  });
});

/*
 * Under a bullet or a number the same: Lexical kept the line's indent in
 * its words, spaces showing at the start of the line on the page.
 */
describe("a continuation line under a list item", () => {
  test("under a bullet, its indent is not its words", () => {
    const markdown = "- Bullet first,\n  second line.\n- Next";
    expect(blocks(markdown)).toStrictEqual([
      "listitem:Bullet first,\nsecond line.",
      "listitem:Next",
    ]);
    expect(roundTrip(markdown)).toBe(markdown);
  });

  test("under a number, the same", () => {
    const markdown = "1. Number first,\n   second line.\n2. Next";
    expect(blocks(markdown)).toStrictEqual([
      "listitem:Number first,\nsecond line.",
      "listitem:Next",
    ]);
    expect(roundTrip(markdown)).toBe(markdown);
  });

  test("four spaces deep stays spaces", () => {
    const markdown = "- a\n\t- b\n    more of b\n- c";
    expect(roundTrip(markdown)).toBe(markdown);
  });
});
