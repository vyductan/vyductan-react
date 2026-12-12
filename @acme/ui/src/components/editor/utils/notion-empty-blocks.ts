import { endsWithRowPipe } from "./notion-plain-table";

/** Notion signs its HTML clipboard payload with this HTML comment. */
export const NOTION_HTML_MARK = "<!-- notionvc:";

/** Notion's custom clipboard MIME holding serialized block subtrees. */
export const NOTION_BLOCKS_MIME = "text/_notion-blocks-v3-production";

export const isNotionClipboardHtml = (html: string): boolean =>
  html.includes(NOTION_HTML_MARK);

export type NotionBlockKind =
  | "paragraph"
  | "heading"
  | "list-item"
  | "todo"
  | "quote"
  | "code"
  | "table"
  | "divider"
  | "image"
  | "other";

export interface NotionBlockAnchor {
  kind: NotionBlockKind;
  text: string;
}

export interface NotionEmptyGap {
  /** Zero-based non-empty block index when known from block JSON, else -1. */
  afterBlockIndex: number;
  count: number;
  before: NotionBlockAnchor;
  after: NotionBlockAnchor;
}

export interface NotionEmptyBlockPlan {
  /** Exact top-level non-empty block count when derived from block JSON, else null. */
  totalNonEmptyBlocks: number | null;
  gaps: NotionEmptyGap[];
}

const NON_TEXT_KINDS = new Set<NotionBlockKind>([
  "table",
  "code",
  "divider",
  "image",
]);

const ROW_START = /^\s*\|/;
const BACKTICK_FENCE_OPEN = /^\s*(`{3,})[^`]*$/;
const TILDE_FENCE_OPEN = /^\s*(~{3,})[^~]*$/;
const BACKTICK_FENCE_CLOSE = /^`+$/;
const TILDE_FENCE_CLOSE = /^~+$/;

const PLAIN_HEADING = /^#{1,6}\s+(.*)$/;
const PLAIN_TODO = /^\s*[-*+]\s+\[[ xX]\]\s*(.*)$/;
const PLAIN_LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const PLAIN_QUOTE = /^\s*>\s?(.*)$/;
const PLAIN_DIVIDER = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const PLAIN_IMAGE = /^!\[[^\]]*\]\([^)]+\)\s*$/;
const INDENTED_LIST_LINE = /^\s+(?:[-*+]|\d+[.)])\s/;

interface RawNotionBlockValue {
  type?: unknown;
  content?: unknown;
  properties?: {
    title?: unknown;
  };
  value?: RawNotionBlockValue;
}

interface RawNotionBlockEntry {
  blockId?: unknown;
  blockSubtree?: {
    block?: Record<string, { value?: RawNotionBlockValue } | undefined>;
  };
}

/** Normalizes block text so Notion block titles, plain text, and Lexical text compare evenly. */
export function normalizeMatchText(text: string): string {
  return text.replaceAll("\u200b", "").replaceAll(/\s+/g, " ").trim();
}

function stripInlineMarkdown(line: string): string {
  return line
    .replaceAll(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replaceAll(/\*\*([^*]+)\*\*/g, "$1")
    .replaceAll(/__([^_]+)__/g, "$1")
    .replaceAll(/~~([^~]+)~~/g, "$1")
    .replaceAll(/\*([^*]+)\*/g, "$1")
    .replaceAll(/`+([^`]+)`+/g, "$1")
    .replaceAll(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1");
}

function containsOrderedFragments(text: string, fragments: string[]): boolean {
  let cursor = 0;
  for (const fragment of fragments) {
    const at = text.indexOf(fragment, cursor);
    if (at === -1) return false;
    cursor = at + fragment.length;
  }
  return true;
}

/** Checks whether a parsed Notion block anchor matches a candidate Lexical paste slot. */
export function anchorMatchesSlot(
  anchor: NotionBlockAnchor,
  slot: NotionBlockAnchor,
  position: "before" | "after",
): boolean {
  if (
    anchor.kind !== "other" &&
    slot.kind !== "other" &&
    anchor.kind !== slot.kind
  ) {
    return false;
  }
  if (NON_TEXT_KINDS.has(anchor.kind)) {
    return true;
  }
  if (anchor.text === "" || slot.text === "") {
    return anchor.text === slot.text;
  }
  if (slot.text === anchor.text) {
    return true;
  }
  if (anchor.text.includes("‣")) {
    const fragments = anchor.text
      .split("‣")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    return containsOrderedFragments(slot.text, fragments);
  }
  return position === "before"
    ? slot.text.endsWith(anchor.text)
    : slot.text.startsWith(anchor.text);
}

function unwrapBlockValue(
  entry: RawNotionBlockEntry,
): RawNotionBlockValue | null {
  if (typeof entry.blockId !== "string" || entry.blockId === "") return null;
  const record = entry.blockSubtree?.block?.[entry.blockId];
  const raw = record?.value;
  if (!raw || typeof raw !== "object") return null;
  const nested = raw.value;
  if (nested && typeof nested === "object" && typeof nested.type === "string") {
    return nested;
  }
  return typeof raw.type === "string" ? raw : null;
}

function extractNotionTitle(value: RawNotionBlockValue): string {
  const title = value.properties?.title;
  if (!Array.isArray(title)) return "";
  let out = "";
  for (const chunk of title) {
    if (Array.isArray(chunk) && typeof chunk[0] === "string") {
      out += chunk[0];
    }
  }
  return out;
}

function toNotionBlockKind(notionType: string): NotionBlockKind {
  switch (notionType) {
    case "text":
      return "paragraph";
    case "header":
    case "sub_header":
    case "sub_sub_header":
      return "heading";
    case "bulleted_list":
    case "numbered_list":
      return "list-item";
    case "to_do":
      return "todo";
    case "quote":
      return "quote";
    case "code":
      return "code";
    case "table":
      return "table";
    case "divider":
      return "divider";
    case "image":
      return "image";
    default:
      return "other";
  }
}

/**
 * Extracts empty-block gaps between non-empty top-level blocks from Notion's
 * `text/_notion-blocks-v3-production` clipboard payload. Returns null if the
 * JSON is missing, malformed, or incomplete so callers can fall back to plain text.
 */
export function parseNotionBlocksEmptyPlan(
  blocksJson: string,
): NotionEmptyBlockPlan | null {
  if (!blocksJson.trim()) return null;

  let parsed: { blocks?: unknown };
  try {
    parsed = JSON.parse(blocksJson) as { blocks?: unknown };
  } catch {
    return null;
  }
  if (!Array.isArray(parsed.blocks)) return null;

  const items: Array<
    { empty: true } | { empty: false; anchor: NotionBlockAnchor }
  > = [];
  let resolvedCount = 0;
  let hasUnresolvedBlock = false;

  for (const entry of parsed.blocks) {
    if (!entry || typeof entry !== "object") return null;
    const value = unwrapBlockValue(entry as RawNotionBlockEntry);
    if (!value || typeof value.type !== "string") {
      hasUnresolvedBlock = true;
      continue;
    }
    resolvedCount += 1;

    const title = extractNotionTitle(value);
    const hasChildren =
      Array.isArray(value.content) && value.content.length > 0;
    const isEmptyText =
      value.type === "text" &&
      !hasChildren &&
      title.replaceAll("\u200b", "").trim() === "";

    if (isEmptyText) {
      items.push({ empty: true });
      continue;
    }

    const kind = toNotionBlockKind(value.type);
    items.push({
      empty: false,
      anchor: {
        kind,
        text: NON_TEXT_KINDS.has(kind) ? "" : normalizeMatchText(title),
      },
    });
  }

  if (parsed.blocks.length > 0 && resolvedCount === 0) {
    return null;
  }

  let firstContent = 0;
  while (firstContent < items.length && items[firstContent]!.empty) {
    firstContent += 1;
  }
  let lastContent = items.length - 1;
  while (lastContent >= firstContent && items[lastContent]!.empty) {
    lastContent -= 1;
  }

  if (firstContent > lastContent) {
    return {
      totalNonEmptyBlocks: hasUnresolvedBlock ? null : 0,
      gaps: [],
    };
  }

  const nonEmptyBlocks: NotionBlockAnchor[] = [];
  const gaps: NotionEmptyGap[] = [];
  let pendingEmptyCount = 0;

  for (let i = firstContent; i <= lastContent; i += 1) {
    const item = items[i]!;
    if (item.empty) {
      pendingEmptyCount += 1;
      continue;
    }

    if (pendingEmptyCount > 0 && nonEmptyBlocks.length > 0) {
      gaps.push({
        afterBlockIndex: nonEmptyBlocks.length - 1,
        count: pendingEmptyCount,
        before: nonEmptyBlocks.at(-1)!,
        after: item.anchor,
      });
    }
    pendingEmptyCount = 0;
    nonEmptyBlocks.push(item.anchor);
  }

  return {
    totalNonEmptyBlocks: hasUnresolvedBlock ? null : nonEmptyBlocks.length,
    gaps,
  };
}

/** Classifies a single plain-text markdown line as a block anchor for fallback matching. */
export function classifyPlainLine(line: string): NotionBlockAnchor {
  if (ROW_START.test(line)) {
    return { kind: "table", text: "" };
  }
  const heading = PLAIN_HEADING.exec(line);
  if (heading) {
    return {
      kind: "heading",
      text: normalizeMatchText(stripInlineMarkdown(heading[1]!)),
    };
  }
  const todo = PLAIN_TODO.exec(line);
  if (todo) {
    return {
      kind: "todo",
      text: normalizeMatchText(stripInlineMarkdown(todo[1]!)),
    };
  }
  const listItem = PLAIN_LIST_ITEM.exec(line);
  if (listItem) {
    return {
      kind: "list-item",
      text: normalizeMatchText(stripInlineMarkdown(listItem[1]!)),
    };
  }
  const quote = PLAIN_QUOTE.exec(line);
  if (quote) {
    return {
      kind: "quote",
      text: normalizeMatchText(stripInlineMarkdown(quote[1]!)),
    };
  }
  if (PLAIN_DIVIDER.test(line)) {
    return { kind: "divider", text: "" };
  }
  if (PLAIN_IMAGE.test(line)) {
    return { kind: "image", text: "" };
  }
  return {
    kind: "paragraph",
    text: normalizeMatchText(stripInlineMarkdown(line)),
  };
}

function matchFenceOpen(
  line: string,
): { char: "`" | "~"; length: number } | null {
  const backtick = BACKTICK_FENCE_OPEN.exec(line);
  if (backtick) return { char: "`", length: backtick[1]!.length };
  const tilde = TILDE_FENCE_OPEN.exec(line);
  if (tilde) return { char: "~", length: tilde[1]!.length };
  return null;
}

function isFenceClose(
  line: string,
  fence: { char: "`" | "~"; length: number },
): boolean {
  const trimmed = line.trim();
  const re = fence.char === "`" ? BACKTICK_FENCE_CLOSE : TILDE_FENCE_CLOSE;
  return re.test(trimmed) && trimmed.length >= fence.length;
}

/**
 * Fallback parser deriving empty-block gaps from Notion's plain-text markdown
 * copy when `text/_notion-blocks-v3-production` is unavailable.
 */
export function parseNotionPlainEmptyPlan(plain: string): NotionEmptyBlockPlan {
  const gaps: NotionEmptyGap[] = [];
  let fence: { char: "`" | "~"; length: number } | null = null;
  let inTableRow = false;
  let blankLines = 0;
  let lastAnchor: NotionBlockAnchor | undefined;

  const recordBlock = (anchor: NotionBlockAnchor) => {
    if (lastAnchor !== undefined && blankLines >= 2) {
      gaps.push({
        afterBlockIndex: -1,
        count: blankLines - 1,
        before: lastAnchor,
        after: anchor,
      });
    }
    blankLines = 0;
    lastAnchor = anchor;
  };

  for (const line of plain.replaceAll(/\r\n?/g, "\n").split("\n")) {
    if (fence) {
      if (isFenceClose(line, fence)) {
        fence = null;
        blankLines = 0;
        lastAnchor = { kind: "code", text: "" };
      }
      continue;
    }

    if (inTableRow) {
      if (endsWithRowPipe(line)) {
        inTableRow = false;
        blankLines = 0;
        lastAnchor = { kind: "table", text: "" };
      }
      continue;
    }

    if (line === "") {
      blankLines += 1;
      continue;
    }

    if (line.trim() === "") {
      continue;
    }

    const openingFence = matchFenceOpen(line);
    if (openingFence) {
      recordBlock({ kind: "code", text: "" });
      fence = openingFence;
      continue;
    }

    if (ROW_START.test(line)) {
      recordBlock({ kind: "table", text: "" });
      inTableRow = !endsWithRowPipe(line);
      continue;
    }

    if (
      blankLines < 2 &&
      lastAnchor &&
      (lastAnchor.kind === "list-item" || lastAnchor.kind === "todo") &&
      INDENTED_LIST_LINE.test(line)
    ) {
      blankLines = 0;
      continue;
    }

    recordBlock(classifyPlainLine(line));
  }

  return {
    totalNonEmptyBlocks: null,
    gaps,
  };
}

/** Builds an empty-block restoration plan, preferring Notion's block JSON over plain text. */
export function buildNotionEmptyBlockPlan(clipboard: {
  blocksJson?: string;
  plain: string;
}): NotionEmptyBlockPlan {
  if (clipboard.blocksJson) {
    const fromBlocks = parseNotionBlocksEmptyPlan(clipboard.blocksJson);
    if (fromBlocks) return fromBlocks;
  }
  return parseNotionPlainEmptyPlan(clipboard.plain);
}
