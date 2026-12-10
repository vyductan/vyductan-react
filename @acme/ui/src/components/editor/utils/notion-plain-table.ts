/**
 * A table row in Notion's plain-text copy: its cells, each one markdown cell
 * (lines joined with `<br>`, as a cell is written here), and how many lines
 * of the copy it took.
 */
export interface PlainTableRow {
  cells: string[];
  lines: number;
}

const ROW_START = /^\s*\|/;
const SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const UNESCAPED_PIPE = /(?<!\\)\|/;
const FENCE_OPEN = /^\s*(`{3,})[^`]*$/;
const FENCE_CLOSE = /^`+$/;

export const CELL_BULLET_CHARS = "•◦▪";
const BULLET_LINE = new RegExp(`^(\\s*)[${CELL_BULLET_CHARS}](?:\\s|$)`);

export const endsWithRowPipe = (text: string): boolean =>
  /(?<!\\)\|\s*$/.test(text);

/**
 * The tables of Notion's plain-text copy, each a list of rows.
 *
 * Notion writes a cell of several lines with the lines as they are, so a row
 * runs on over lines until one ends with `|`. Its HTML copy does worse: each
 * of those lines is a row of its own, the cell's bullets rows too. The plain
 * text is the one that still knows which lines are one cell.
 */
export function notionPlainTables(text: string): PlainTableRow[][] {
  const tables: PlainTableRow[][] = [];
  let table: PlainTableRow[] | undefined;
  let open: string[] | undefined;
  let fenceLength = 0;

  for (const line of text.split(/\r?\n/)) {
    if (fenceLength > 0) {
      const trimmed = line.trim();
      if (FENCE_CLOSE.test(trimmed) && trimmed.length >= fenceLength) {
        fenceLength = 0;
      }
      continue;
    }
    if (!open) {
      const fence = FENCE_OPEN.exec(line);
      if (fence) {
        fenceLength = fence[1]!.length;
        table = undefined;
        continue;
      }
      if (ROW_START.test(line)) {
        open = [line];
      } else {
        table = undefined;
        continue;
      }
    } else {
      open.push(line);
    }
    if (!endsWithRowPipe(line)) continue;
    const row = open;
    open = undefined;
    if (row.length === 1 && SEPARATOR.test(row[0]!)) continue;
    if (!table) tables.push((table = []));
    table.push({
      cells: cellsOf(row),
      lines: row.filter((each) => each.trim() !== "").length,
    });
  }
  return tables;
}

const leadingSpaces = (line: string) => line.length - line.trimStart().length;

function formatCell(cell: string): string {
  const rawLines = cell.split("\n");
  if (rawLines.length > 0 && rawLines[0]!.startsWith(" ")) {
    rawLines[0] = rawLines[0]!.slice(1);
  }
  const nonEmpty = rawLines
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "");

  const bulletIndents = nonEmpty
    .map((line) => BULLET_LINE.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => match[1]!.length);

  if (bulletIndents.length === 0) {
    return nonEmpty.map((line) => line.trim()).join("<br>");
  }

  const baseIndent = Math.min(...bulletIndents);
  return nonEmpty
    .map((line) => line.slice(Math.min(leadingSpaces(line), baseIndent)))
    .join("<br>");
}

function cellsOf(lines: string[]): string[] {
  const joined = lines.join("\n").trim();
  return joined.slice(1, -1).split(UNESCAPED_PIPE).map(formatCell);
}

/** Whether any row of this table ran over lines: one Notion's HTML split. */
export const hasSplitRows = (rows: PlainTableRow[]): boolean =>
  rows.some((row) => row.lines > 1);
