#!/opt/homebrew/bin/bun
/// <reference types="node" />
import { spawnSync } from "node:child_process";
import { editedMarkdownFile, notify, readStdin } from "../_lib/hook_payload.ts";

function main(): number {
  const path = editedMarkdownFile(readStdin());
  if (path === null) return 0;

  const result = spawnSync("rumdl", ["check", path], { encoding: "utf8" });
  if (result.status === null) return 0;

  const output = (result.stdout ?? "").trim();
  if (result.status !== 0 && output) notify(output);
  return 0;
}

process.exit(main());
