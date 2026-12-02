import type { DOMExportOutput, DOMExportOutputMap } from "lexical";
import { LineBreakNode } from "lexical";

/**
 * A line break inside a block as HTML: a new line that `white-space:
 * pre-wrap` keeps, not a `<br>`.
 *
 * Notion drops a `<br>` inside a block and runs its two lines together
 * ("first line,second line."); a kept new line it reads as the block's own
 * line break (tried on a page: paragraphs, bullets and to-dos alike).
 * Lexical reads it back as a line break too.
 */
function exportLineBreak(): DOMExportOutput {
  const element = document.createElement("span");
  element.style.whiteSpace = "pre-wrap";
  element.textContent = "\n";
  return { element };
}

/** For the editor's `html.export`. */
export const lineBreakHtmlExportMap: DOMExportOutputMap = new Map([
  [LineBreakNode, exportLineBreak],
]);
