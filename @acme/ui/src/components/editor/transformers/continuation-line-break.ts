import type { TextMatchTransformer } from "@lexical/markdown";
import { $getState, $isLineBreakNode, createState } from "lexical";

/*
 * A continuation line: words going on the to-do or list item above,
 * indented with spaces and no marker of their own — how a file wraps a long
 * line (an agent's, Prettier's). Markdown reads it as the same block; on the
 * page it is a line break inside it, as the file shows it.
 *
 * It is not the block's own Shift+Enter line, which a to-do writes as
 * markdown's line break (a backslash). Read from a file, the break keeps the
 * line's indent, and is written back as the file had it: a new line and
 * that indent, no backslash.
 */

/** The indent of the continuation line after this line break. */
export const continuationIndentState = createState("vdContinuationIndent", {
  parse: (value) =>
    typeof value === "string" && /^ +$/.test(value) ? value : "",
});

/**
 * Stands for a continuation line's break in an export until the block
 * writing it turns it into a new line: a to-do writes its other line breaks
 * as backslashes, a list nested four spaces deep as tabs, and neither must
 * touch this one. Private use: never typed, never produced otherwise.
 */
export const CONTINUATION_BREAK = "";

/** An export with its continuation breaks written as new lines. */
export const writeContinuationBreaks = (markdown: string): string =>
  markdown.replaceAll(CONTINUATION_BREAK, "\n");

// Never matches: continuation lines are read by CONTINUATION, a line at a
// time.
const NEVER = /(?!)/;

/** A continuation line's break, written as its marker and indent. */
export const CONTINUATION_LINE_BREAK: TextMatchTransformer = {
  dependencies: [],
  export: (node) => {
    if (!$isLineBreakNode(node)) return null;
    const indent = $getState(node, continuationIndentState);
    return indent ? CONTINUATION_BREAK + indent : null;
  },
  importRegExp: NEVER,
  regExp: NEVER,
  replace: () => undefined,
  type: "text-match",
};
