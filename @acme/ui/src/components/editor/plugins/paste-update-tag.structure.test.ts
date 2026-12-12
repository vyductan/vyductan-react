import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript";
import { describe, expect, test } from "vitest";

const PLUGINS_DIR = path.resolve(import.meta.dirname);
const ALLOWED_TAGS = new Set(["PASTE_TAG", "HISTORY_MERGE_TAG"]);
const EXPECTED_PASTE_PLUGINS = [
  "block-copy-paste-plugin.tsx",
  "drag-drop-paste-plugin.tsx",
  "markdown-paste-plugin.tsx",
  "paste-cleanup-plugin.tsx",
  "plain-text-linebreak-paste-plugin.ts",
];

function unwrapFunctionInitializer(
  node: ts.Expression,
): ts.ArrowFunction | ts.FunctionExpression | null {
  let current: ts.Expression = node;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) {
    current = current.expression;
  }
  return ts.isArrowFunction(current) || ts.isFunctionExpression(current)
    ? current
    : null;
}

function containsIdentifier(
  root: ts.Node | undefined,
  names: Set<string>,
): boolean {
  if (!root) return false;
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isIdentifier(node) && names.has(node.text)) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

function collectLocalFunctions(sourceFile: ts.SourceFile) {
  const functions = new Map<string, ts.Node[]>();
  const add = (name: string, fn: ts.Node) => {
    const existing = functions.get(name);
    if (existing) existing.push(fn);
    else functions.set(name, [fn]);
  };

  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name) {
      add(node.name.text, node);
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      const fn = unwrapFunctionInitializer(node.initializer);
      if (fn) add(node.name.text, fn);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return functions;
}

function scanPastePlugins() {
  const files = readdirSync(PLUGINS_DIR)
    .filter(
      (name) =>
        /\.[cm]?[jt]sx?$/.test(name) && !/\.test\.[cm]?[jt]sx?$/.test(name),
    )
    .toSorted();

  const inspectedFiles: string[] = [];
  const violations: string[] = [];

  for (const file of files) {
    const fullPath = path.join(PLUGINS_DIR, file);
    const sourceText = readFileSync(fullPath, "utf8");
    const sourceFile = ts.createSourceFile(
      fullPath,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    const pasteHandlers: ts.Node[] = [];
    const findHandlers = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "registerCommand" &&
        node.arguments.length >= 2 &&
        node.arguments[0] &&
        ts.isIdentifier(node.arguments[0]) &&
        node.arguments[0].text === "PASTE_COMMAND" &&
        node.arguments[1]
      ) {
        pasteHandlers.push(node.arguments[1]);
      }
      ts.forEachChild(node, findHandlers);
    };
    findHandlers(sourceFile);

    if (pasteHandlers.length === 0) continue;

    const localFunctions = collectLocalFunctions(sourceFile);
    const visited = new Set<ts.Node>();
    const queue: ts.Node[] = [];
    let sawEditorUpdate = false;

    const enqueue = (node: ts.Node) => {
      if (visited.has(node)) return;
      visited.add(node);
      queue.push(node);
    };

    for (const handler of pasteHandlers) {
      if (ts.isIdentifier(handler)) {
        for (const fn of localFunctions.get(handler.text) ?? []) {
          enqueue(fn);
        }
      } else {
        enqueue(handler);
      }
    }

    while (queue.length > 0) {
      const root = queue.pop()!;
      const walk = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          if (ts.isIdentifier(node.expression)) {
            for (const fn of localFunctions.get(node.expression.text) ?? []) {
              enqueue(fn);
            }
          }
          if (
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === "update"
          ) {
            sawEditorUpdate = true;
            if (!containsIdentifier(node.arguments[1], ALLOWED_TAGS)) {
              const { line } = sourceFile.getLineAndCharacterOfPosition(
                node.getStart(sourceFile),
              );
              violations.push(`${file}:${line + 1}`);
            }
          }
        }
        ts.forEachChild(node, walk);
      };
      walk(root);
    }

    if (sawEditorUpdate) {
      inspectedFiles.push(file);
    }
  }

  return { inspectedFiles, violations };
}

describe("PASTE_COMMAND update tags", () => {
  const { inspectedFiles, violations } = scanPastePlugins();

  test("covers all known paste plugins that call editor.update", () => {
    for (const expected of EXPECTED_PASTE_PLUGINS) {
      expect(inspectedFiles).toContain(expected);
    }
  });

  test("every editor.update reachable from a PASTE_COMMAND handler passes PASTE_TAG or HISTORY_MERGE_TAG", () => {
    expect(violations).toStrictEqual([]);
  });
});
