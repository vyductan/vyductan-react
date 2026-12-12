import type { ListItemNode, ListNode } from "@lexical/list";
import type { LexicalNode, ParagraphNode } from "lexical";
import { $isCodeNode } from "@lexical/code";
import { $createListNode, $isListItemNode, $isListNode } from "@lexical/list";
import { $isHorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { $isHeadingNode, $isQuoteNode } from "@lexical/rich-text";
import { $isTableNode } from "@lexical/table";
import {
  $createParagraphNode,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isTextNode,
} from "lexical";

import type {
  NotionBlockAnchor,
  NotionEmptyBlockPlan,
} from "./notion-empty-blocks";
import { $isCheckBlockNode } from "../nodes/check-block-node";
import { $isImageNode } from "../nodes/image-node";
import { $isQuoteContainerNode } from "../nodes/quote-container-node";
import {
  anchorMatchesSlot,
  classifyPlainLine,
  normalizeMatchText,
} from "./notion-empty-blocks";

type SlotInsertionPoint =
  | { mode: "after-top-level"; endNodeIndex: number }
  | { mode: "split-list"; listNodeIndex: number; afterChildIndex: number };

interface PasteSlot {
  anchor: NotionBlockAnchor;
  existingEmptyAfter: number;
  insertion: SlotInsertionPoint;
}

function $isEmptyOrBreakOnlyParagraph(
  node: LexicalNode,
): node is ParagraphNode {
  if (!$isParagraphNode(node)) return false;
  return node
    .getChildren()
    .every(
      (child) =>
        $isLineBreakNode(child) ||
        ($isTextNode(child) &&
          child.getTextContent().replaceAll("\u200b", "").trim() === ""),
    );
}

function $isWrapperListItem(node: LexicalNode): boolean {
  return (
    $isListItemNode(node) &&
    node.getChildrenSize() === 1 &&
    $isListNode(node.getFirstChild())
  );
}

function $isIndentedListWrapper(node: LexicalNode): boolean {
  return (
    $isListNode(node) &&
    node.getChildrenSize() > 0 &&
    node.getChildren().every($isWrapperListItem)
  );
}

function $isIndentedChildBlock(node: LexicalNode): boolean {
  return (
    $isIndentedListWrapper(node) ||
    ($isElementNode(node) && !$isListNode(node) && node.getIndent() > 0)
  );
}

function $slotAnchorOf(node: LexicalNode): NotionBlockAnchor {
  if ($isListItemNode(node)) {
    return {
      kind: "list-item",
      text: normalizeMatchText(node.getTextContent()),
    };
  }
  if ($isCheckBlockNode(node)) {
    return { kind: "todo", text: normalizeMatchText(node.getTextContent()) };
  }
  if ($isHeadingNode(node)) {
    return {
      kind: "heading",
      text: normalizeMatchText(node.getTextContent()),
    };
  }
  if ($isQuoteNode(node) || $isQuoteContainerNode(node)) {
    return { kind: "quote", text: normalizeMatchText(node.getTextContent()) };
  }
  if ($isCodeNode(node)) {
    return { kind: "code", text: "" };
  }
  if ($isTableNode(node)) {
    return { kind: "table", text: "" };
  }
  if ($isHorizontalRuleNode(node)) {
    return { kind: "divider", text: "" };
  }
  if ($isImageNode(node)) {
    return { kind: "image", text: "" };
  }
  if ($isParagraphNode(node)) {
    const text = normalizeMatchText(node.getTextContent());
    if (text === "" && node.getChildren().some($isImageNode)) {
      return { kind: "image", text: "" };
    }
    return { kind: "paragraph", text };
  }
  return { kind: "other", text: normalizeMatchText(node.getTextContent()) };
}

function $buildPasteSlots(nodes: LexicalNode[]): PasteSlot[] {
  const slots: PasteSlot[] = [];

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    if ($isLineBreakNode(node)) continue;

    if ($isEmptyOrBreakOnlyParagraph(node)) {
      node.clear();
      const previous = slots.at(-1);
      if (previous) {
        previous.existingEmptyAfter += 1;
        previous.insertion = { mode: "after-top-level", endNodeIndex: i };
      }
      continue;
    }

    if ($isIndentedChildBlock(node)) {
      const previous = slots.at(-1);
      if (previous && previous.existingEmptyAfter === 0) {
        previous.insertion = { mode: "after-top-level", endNodeIndex: i };
        continue;
      }
    }

    if ($isListNode(node)) {
      const children = node.getChildren();
      const groups: Array<{
        primaryItem: ListItemNode;
        endChildIndex: number;
      }> = [];

      for (let c = 0; c < children.length; c += 1) {
        const child = children[c]!;
        if (!$isListItemNode(child)) continue;
        if ($isWrapperListItem(child) && groups.length > 0) {
          groups.at(-1)!.endChildIndex = c;
        } else {
          groups.push({ primaryItem: child, endChildIndex: c });
        }
      }

      if (groups.length > 0) {
        for (let g = 0; g < groups.length; g += 1) {
          const group = groups[g]!;
          const isLastGroup = g === groups.length - 1;
          slots.push({
            anchor: $slotAnchorOf(group.primaryItem),
            existingEmptyAfter: 0,
            insertion: isLastGroup
              ? { mode: "after-top-level", endNodeIndex: i }
              : {
                  mode: "split-list",
                  listNodeIndex: i,
                  afterChildIndex: group.endChildIndex,
                },
          });
        }
        continue;
      }
    }

    slots.push({
      anchor: $slotAnchorOf(node),
      existingEmptyAfter: 0,
      insertion: { mode: "after-top-level", endNodeIndex: i },
    });
  }

  return slots;
}

function kindsCompatible(
  before: NotionBlockAnchor,
  slot: NotionBlockAnchor,
): boolean {
  return (
    before.kind === "other" ||
    slot.kind === "other" ||
    before.kind === slot.kind
  );
}

function anchorMatchesPasteSlot(
  anchor: NotionBlockAnchor,
  slot: NotionBlockAnchor,
  position: "before" | "after",
  allowLiteralParagraph: boolean,
): boolean {
  if (anchorMatchesSlot(anchor, slot, position)) return true;
  if (!allowLiteralParagraph || slot.kind !== "paragraph") return false;
  return anchorMatchesSlot(anchor, classifyPlainLine(slot.text), position);
}

function resolveGapInsertions(
  slots: PasteSlot[],
  plan: NotionEmptyBlockPlan,
): Map<number, number> {
  const insertions = new Map<number, number>();
  if (plan.gaps.length === 0 || slots.length < 2) return insertions;

  const canUseExactPositions =
    plan.totalNonEmptyBlocks !== null &&
    plan.totalNonEmptyBlocks === slots.length &&
    plan.gaps.every((gap) => {
      const idx = gap.afterBlockIndex;
      if (idx < 0 || idx >= slots.length - 1) return false;
      return (
        kindsCompatible(gap.before, slots[idx]!.anchor) &&
        kindsCompatible(gap.after, slots[idx + 1]!.anchor)
      );
    });

  if (canUseExactPositions) {
    for (const gap of plan.gaps) {
      const needed = Math.max(
        0,
        gap.count - slots[gap.afterBlockIndex]!.existingEmptyAfter,
      );
      if (needed > 0) {
        insertions.set(
          gap.afterBlockIndex,
          (insertions.get(gap.afterBlockIndex) ?? 0) + needed,
        );
      }
    }
    return insertions;
  }

  const allowLiteralParagraph = plan.totalNonEmptyBlocks === null;
  let cursor = 0;
  for (const gap of plan.gaps) {
    for (let j = cursor; j <= slots.length - 2; j += 1) {
      if (
        anchorMatchesPasteSlot(
          gap.before,
          slots[j]!.anchor,
          "before",
          allowLiteralParagraph,
        ) &&
        anchorMatchesPasteSlot(
          gap.after,
          slots[j + 1]!.anchor,
          "after",
          allowLiteralParagraph,
        )
      ) {
        const needed = Math.max(0, gap.count - slots[j]!.existingEmptyAfter);
        if (needed > 0) {
          insertions.set(j, (insertions.get(j) ?? 0) + needed);
        }
        cursor = j + 1;
        break;
      }
    }
  }

  return insertions;
}

function $createEmptyParagraphs(count: number): LexicalNode[] {
  return Array.from({ length: count }, () => $createParagraphNode());
}

function $splitListWithGaps(
  list: ListNode,
  splitCounts: Map<number, number>,
): LexicalNode[] {
  const listType = list.getListType();
  const start = list.getStart();
  const children = list.getChildren();
  const out: LexicalNode[] = [];
  let currentChildren: LexicalNode[] = [];
  let chunkIndex = 0;

  const flushChunk = () => {
    if (currentChildren.length === 0) return;
    const chunkList = $createListNode(
      listType,
      chunkIndex === 0 && listType === "number" ? start : undefined,
    );
    chunkList.append(...currentChildren);
    out.push(chunkList);
    currentChildren = [];
    chunkIndex += 1;
  };

  for (let c = 0; c < children.length; c += 1) {
    currentChildren.push(children[c]!);
    const gapCount = splitCounts.get(c);
    if (gapCount !== undefined && c < children.length - 1) {
      flushChunk();
      out.push(...$createEmptyParagraphs(gapCount));
    }
  }

  flushChunk();
  return out;
}

function $applyGapInsertions(
  nodes: LexicalNode[],
  slots: PasteSlot[],
  insertions: Map<number, number>,
): void {
  if (insertions.size === 0) return;

  const afterTopLevel = new Map<number, number>();
  const splitList = new Map<number, Map<number, number>>();

  for (const [slotIndex, count] of insertions) {
    if (count <= 0) continue;
    const target = slots[slotIndex]?.insertion;
    if (!target) continue;

    if (target.mode === "after-top-level") {
      afterTopLevel.set(
        target.endNodeIndex,
        (afterTopLevel.get(target.endNodeIndex) ?? 0) + count,
      );
    } else {
      let byChild = splitList.get(target.listNodeIndex);
      if (!byChild) {
        byChild = new Map<number, number>();
        splitList.set(target.listNodeIndex, byChild);
      }
      byChild.set(
        target.afterChildIndex,
        (byChild.get(target.afterChildIndex) ?? 0) + count,
      );
    }
  }

  const output: LexicalNode[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    const splitCounts = splitList.get(i);
    if (splitCounts && $isListNode(node)) {
      output.push(...$splitListWithGaps(node, splitCounts));
    } else {
      output.push(node);
    }

    const trailingCount = afterTopLevel.get(i);
    if (trailingCount !== undefined && trailingCount > 0) {
      output.push(...$createEmptyParagraphs(trailingCount));
    }
  }

  nodes.splice(0, nodes.length, ...output);
}

/**
 * Restores empty paragraphs omitted from Notion's HTML clipboard export using
 * the parsed block/plain-text gap plan, and clears stray `<br>` children inside
 * any existing empty Notion paragraphs so markdown persistence keeps them intact.
 */
export function $restoreNotionEmptyBlocks(
  nodes: LexicalNode[],
  plan: NotionEmptyBlockPlan,
): void {
  const slots = $buildPasteSlots(nodes);
  if (plan.gaps.length === 0) return;
  const insertions = resolveGapInsertions(slots, plan);
  $applyGapInsertions(nodes, slots, insertions);
}
