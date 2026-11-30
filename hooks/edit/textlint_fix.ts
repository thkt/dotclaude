#!/opt/homebrew/bin/bun
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { editedMarkdownFile, readStdin } from "../_lib/hook_payload.ts";
import { hasJapanese } from "../_lib/japanese.ts";
import { fix } from "../_lib/textlint.ts";

function main(): number {
  const path = editedMarkdownFile(readStdin());
  if (path === null) return 0;

  if (hasJapanese(readFileSync(path, "utf8"))) {
    fix(path);
  }
  return 0;
}

process.exit(main());
