#!/usr/bin/env node
/**
 * Dumps the current macOS pasteboard as JSON ({ html, plain, types, customTypes }),
 * decoding Chromium's `org.chromium.web-custom-data` MIME entries.
 *
 * Usage:
 *   pnpm -F @acme/ui clipboard:dump
 *   pnpm -F @acme/ui clipboard:dump --out /tmp/notion.json [--no-custom]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

if (process.platform !== "darwin") {
  console.error("clipboard:dump requires macOS (NSPasteboard via osascript).");
  process.exitCode = 1;
} else {
  run();
}

function parseArgs(argv) {
  let outPath;
  let includeCustom = true;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") {
      outPath = argv[i + 1];
      if (!outPath) {
        throw new Error("--out requires a file path");
      }
      i += 1;
    } else if (arg === "--include-custom") {
      includeCustom = true;
    } else if (arg === "--no-custom") {
      includeCustom = false;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { outPath, includeCustom };
}

function decodeChromiumCustomData(base64, includeValues) {
  if (!base64) return [];
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length < 8) return [];

  const readString = (state) => {
    if (state.offset + 4 > buffer.length) return null;
    const charCount = buffer.readUInt32LE(state.offset);
    state.offset += 4;
    const byteLength = charCount * 2;
    if (state.offset + byteLength > buffer.length) return null;
    const value = buffer
      .subarray(state.offset, state.offset + byteLength)
      .toString("utf16le");
    state.offset += byteLength;
    const rem = state.offset % 4;
    if (rem !== 0) state.offset += 4 - rem;
    return value;
  };

  const count = buffer.readUInt32LE(4);
  const state = { offset: 8 };
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const mime = readString(state);
    const value = readString(state);
    if (mime === null || value === null) break;
    entries.push(
      includeValues
        ? { mime, length: value.length, value }
        : { mime, length: value.length },
    );
  }
  return entries;
}

function readMacPasteboard() {
  const script = [
    'ObjC.import("AppKit");',
    "const pb = $.NSPasteboard.generalPasteboard;",
    "const rawTypes = ObjC.unwrap(pb.types) ?? [];",
    "const types = rawTypes.map((t) => {",
    "  const name = ObjC.unwrap(t);",
    "  const data = pb.dataForType(t);",
    "  const len = data && !data.isNil() ? Number(data.length) : 0;",
    "  return { type: name, length: len };",
    "});",
    'const htmlRef = pb.stringForType("public.html");',
    'const plainRef = pb.stringForType("public.utf8-plain-text");',
    'const hasCustom = types.some((item) => item.type === "org.chromium.web-custom-data");',
    'const customRef = hasCustom ? pb.dataForType("org.chromium.web-custom-data") : null;',
    "JSON.stringify({",
    "  types,",
    '  html: htmlRef && !htmlRef.isNil() ? ObjC.unwrap(htmlRef) : "",',
    '  plain: plainRef && !plainRef.isNil() ? ObjC.unwrap(plainRef) : "",',
    "  customDataBase64:",
    '    customRef && !customRef.isNil() && typeof customRef.base64EncodedStringWithOptions === "function"',
    "      ? ObjC.unwrap(customRef.base64EncodedStringWithOptions(0))",
    '      : "",',
    "});",
  ].join("\n");

  const raw = execFileSync("osascript", ["-l", "JavaScript", "-e", script], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  return JSON.parse(raw);
}

function run() {
  const { outPath, includeCustom } = parseArgs(process.argv.slice(2));
  const raw = readMacPasteboard();
  const payload = {
    html: raw.html ?? "",
    plain: raw.plain ?? "",
    types: raw.types ?? [],
    customTypes: decodeChromiumCustomData(raw.customDataBase64, includeCustom),
  };
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;

  if (outPath) {
    const resolved = path.resolve(outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, serialized, "utf8");
    const customNames = payload.customTypes.map((item) => item.mime).join(", ");
    console.log(
      `Wrote ${resolved} (html=${payload.html.length}B, plain=${payload.plain.length}B, custom=[${customNames}])`,
    );
  } else {
    process.stdout.write(serialized);
  }
}
