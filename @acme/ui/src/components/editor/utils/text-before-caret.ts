import type { ElementNode, LexicalNode, PointType } from "lexical";
import { $dfs, $findMatchingParent } from "@lexical/utils";
import {
  $getSelection,
  $isDecoratorNode,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
} from "lexical";

/**
 * Position and surrounding text of a point on its visual line within a block
 * (where a soft LineBreakNode starts a new line index).
 */
export interface LineContext {
  blockKey: string;
  lineIndex: number;
  textBefore: string;
  hasTextAfter: boolean;
}

const $isBlock = (node: LexicalNode): node is ElementNode =>
  $isElementNode(node) && !node.isInline();

function $findBlockOf(node: LexicalNode): ElementNode | null {
  return $isBlock(node) ? node : $findMatchingParent(node, $isBlock);
}

function $lineContextAtPoint(point: PointType): LineContext | null {
  const pointNode = point.getNode();
  const block = $findBlockOf(pointNode);
  if (!block) return null;

  const isElementPoint = point.type === "element" && $isElementNode(pointNode);
  const splitChild = isElementPoint
    ? pointNode.getChildAtIndex(point.offset)
    : null;

  let lineIndex = 0;
  let textBefore = "";
  let hasTextAfter = false;
  let afterPoint = false;
  let endOfElementDepth: number | null = null;

  for (const { depth, node } of $dfs(block)) {
    if (
      !afterPoint &&
      endOfElementDepth !== null &&
      depth <= endOfElementDepth
    ) {
      afterPoint = true;
    }

    if (!afterPoint) {
      if (isElementPoint) {
        if (splitChild !== null && node.is(splitChild)) {
          afterPoint = true;
        } else if (splitChild === null && node.is(pointNode)) {
          endOfElementDepth = depth;
          continue;
        }
      } else if (node.is(pointNode)) {
        if ($isTextNode(node)) {
          const content = node.getTextContent();
          textBefore += content.slice(0, point.offset);
          if (point.offset < content.length) {
            hasTextAfter = true;
            break;
          }
        }
        afterPoint = true;
        continue;
      }
    }

    if (afterPoint) {
      if ($isLineBreakNode(node)) break;
      if (
        ($isTextNode(node) && node.getTextContentSize() > 0) ||
        ($isDecoratorNode(node) && node.isInline())
      ) {
        hasTextAfter = true;
        break;
      }
      continue;
    }

    if ($isLineBreakNode(node)) {
      lineIndex += 1;
      textBefore = "";
    } else if ($isTextNode(node)) {
      textBefore += node.getTextContent();
    }
  }

  return {
    blockKey: block.getKey(),
    lineIndex,
    textBefore,
    hasTextAfter,
  };
}

/**
 * The visual line context (block key, line index, text before, and whether
 * inline content follows on the same line) for a collapsed range selection,
 * or null otherwise.
 *
 * Call inside an editor read or update.
 */
export function $caretLineContext(): LineContext | null {
  const selection = $getSelection();
  return $isRangeSelection(selection) && selection.isCollapsed()
    ? $lineContextAtPoint(selection.anchor)
    : null;
}

/**
 * The visual line context for the earlier endpoint of the current range
 * selection (whether forward or backward), or null when there is no range
 * selection.
 *
 * Call inside an editor read or update.
 */
export function $selectionStartLineContext(): LineContext | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const start = selection.isBackward() ? selection.focus : selection.anchor;
  return $lineContextAtPoint(start);
}

/**
 * The text between the start of the caret's line and the caret, or null when
 * there is no collapsed range selection.
 *
 * "Line" is the visual line inside the block: a soft break (Shift+Enter)
 * starts a new one. Read across every text node of the block rather than the
 * anchor node alone — a line split into runs by formatting (bold text, then a
 * plain "/") has its "/" at offset 0 of the second node, not at the line start.
 *
 * Call inside an editor read or update.
 */
export function $textBeforeCaretOnLine(): string | null {
  return $caretLineContext()?.textBefore ?? null;
}
