import type { ElementNode, LexicalNode, PointType } from "lexical";
import { $dfs, $findMatchingParent } from "@lexical/utils";
import {
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
} from "lexical";

const $isBlock = (node: LexicalNode): node is ElementNode =>
  $isElementNode(node) && !node.isInline();

/**
 * Returns the nearest enclosing block element for `node`, or `node` itself
 * when it is already a block.
 *
 * Call inside an editor read or update.
 */
export function $findBlockOf(node: LexicalNode): ElementNode | null {
  return $isBlock(node) ? node : $findMatchingParent(node, $isBlock);
}

function $collectSubtreeText(root: LexicalNode): string {
  let text = "";
  for (const { node } of $dfs(root)) {
    if ($isLineBreakNode(node)) text += "\n";
    else if ($isTextNode(node)) text += node.getTextContent();
  }
  return text;
}

function $textBeforePointOnLine(point: PointType): string | null {
  const pointNode = point.getNode();
  const block = $findBlockOf(pointNode);
  if (!block) return null;

  let text = "";
  if (point.type === "element" && $isElementNode(pointNode)) {
    if (pointNode.is(block)) {
      for (const child of block.getChildren().slice(0, point.offset)) {
        text += $collectSubtreeText(child);
      }
      return text.slice(text.lastIndexOf("\n") + 1);
    }

    for (const { node } of $dfs(block)) {
      if (node.is(pointNode)) {
        for (const child of pointNode.getChildren().slice(0, point.offset)) {
          text += $collectSubtreeText(child);
        }
        break;
      }
      if ($isLineBreakNode(node)) text += "\n";
      else if ($isTextNode(node)) text += node.getTextContent();
    }
    return text.slice(text.lastIndexOf("\n") + 1);
  }

  for (const { node } of $dfs(block)) {
    if (node.is(pointNode)) {
      if ($isTextNode(node)) {
        text += node.getTextContent().slice(0, point.offset);
      }
      break;
    }
    if ($isLineBreakNode(node)) text += "\n";
    else if ($isTextNode(node)) text += node.getTextContent();
  }

  return text.slice(text.lastIndexOf("\n") + 1);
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
  const selection = $getSelection();
  return $isRangeSelection(selection) && selection.isCollapsed()
    ? $textBeforePointOnLine(selection.anchor)
    : null;
}

/**
 * The text between the start of the line and the earlier endpoint of the
 * current range selection (whether forward or backward), or null when there is
 * no range selection.
 *
 * Call inside an editor read or update.
 */
export function $textBeforeSelectionStartOnLine(): string | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const start = selection.isBackward() ? selection.focus : selection.anchor;
  return $textBeforePointOnLine(start);
}
