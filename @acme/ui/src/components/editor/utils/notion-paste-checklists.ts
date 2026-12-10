import type { ListItemNode, ListNode } from "@lexical/list";
import type { ElementNode, LexicalNode } from "lexical";
import {
  $createListItemNode,
  $createListNode,
  $isListItemNode,
  $isListNode,
} from "@lexical/list";
import { $isTableCellNode, $isTableNode } from "@lexical/table";
import { $isElementNode, $isTextNode } from "lexical";

import { $createCheckBlockNode } from "../nodes/check-block-node";

const NOTION_TODO_PREFIX = /^\[([ xX])\](?:\s+|$)/;

const $isWalkableContainer = (node: LexicalNode): node is ElementNode =>
  $isElementNode(node) && !$isTableNode(node) && !$isTableCellNode(node);

function $matchNotionTodo(
  item: ListItemNode,
): { checked: boolean; prefixLength: number } | null {
  const first = item.getFirstChild();
  if (!$isTextNode(first) || first.hasFormat("code")) return null;
  const match = NOTION_TODO_PREFIX.exec(first.getTextContent());
  if (!match) return null;
  return {
    checked: match[1]!.toLowerCase() === "x",
    prefixLength: match[0].length,
  };
}

function $hasNotionTodo(list: ListNode): boolean {
  const isBullet = list.getListType() === "bullet";
  for (const child of list.getChildren()) {
    if (!$isListItemNode(child)) continue;
    const first = child.getFirstChild();
    if (child.getChildrenSize() === 1 && $isListNode(first)) {
      if ($hasNotionTodo(first)) return true;
      continue;
    }
    if (isBullet && $matchNotionTodo(child) !== null) return true;
  }
  return false;
}

function $wrapListAtDepth(list: ListNode, depth: number): ListNode {
  let wrapped = list;
  for (let d = 0; d < depth; d++) {
    wrapped = $createListNode(list.getListType()).append(
      $createListItemNode().append(wrapped),
    );
  }
  return wrapped;
}

function $convertNotionList(list: ListNode, depth = 0): LexicalNode[] | null {
  if (!$hasNotionTodo(list)) return null;

  const listType = list.getListType();
  let nextNumber = list.getStart();
  const out: LexicalNode[] = [];
  let pendingList: ListNode | null = null;
  let lastWasTodo = false;

  const ensurePending = () =>
    (pendingList ??= $createListNode(
      listType,
      listType === "number" ? nextNumber : undefined,
    ));

  const flushPending = () => {
    if (!pendingList) return;
    out.push(depth > 0 ? $wrapListAtDepth(pendingList, depth) : pendingList);
    pendingList = null;
  };

  for (const child of list.getChildren()) {
    if (!$isListItemNode(child)) continue;
    const first = child.getFirstChild();
    if (child.getChildrenSize() === 1 && $isListNode(first)) {
      const converted = $convertNotionList(first, depth + 1);
      if (converted) {
        flushPending();
        out.push(...converted);
      } else if (lastWasTodo) {
        flushPending();
        out.push($wrapListAtDepth(first, depth + 1));
      } else {
        ensurePending().append(child);
      }
      continue;
    }

    const todo = listType === "bullet" ? $matchNotionTodo(child) : null;
    if (todo) {
      flushPending();
      if ($isTextNode(first)) {
        const remaining = first.getTextContent().slice(todo.prefixLength);
        if (remaining.length > 0) first.setTextContent(remaining);
        else first.remove();
      }
      const checkBlock = $createCheckBlockNode(todo.checked);
      if (depth > 0) checkBlock.setIndent(depth);
      checkBlock.append(...child.getChildren());
      out.push(checkBlock);
      lastWasTodo = true;
    } else {
      ensurePending().append(child);
      nextNumber += 1;
      lastWasTodo = false;
    }
  }

  flushPending();
  return out;
}

function $visitChecklistNode(
  node: LexicalNode,
  replaceWith: (replacement: LexicalNode[]) => void,
) {
  if ($isListNode(node)) {
    const replacement = $convertNotionList(node);
    if (replacement) replaceWith(replacement);
  } else if ($isWalkableContainer(node)) {
    let child = node.getFirstChild();
    while (child) {
      const current = child;
      const next = current.getNextSibling();
      $visitChecklistNode(current, (replacement) => {
        for (const each of replacement) current.insertBefore(each);
        current.remove();
      });
      child = next;
    }
  }
}

/**
 * Notion puts to-dos on its HTML clipboard as `<ul><li>[ ]  ...</li></ul>`
 * instead of checkbox inputs, so Lexical imports them as bullet items. Convert
 * those items — including to-dos nested under bullets or numbers — into
 * CheckBlockNodes before insertion.
 */
export function $convertNotionChecklists(nodes: LexicalNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    $visitChecklistNode(node, (replacement) => {
      nodes.splice(i, 1, ...replacement);
      i += replacement.length - 1;
    });
  }
}
