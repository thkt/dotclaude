#!/usr/bin/env bun
/// <reference types="node" />
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { isMainModule } from "../../_lib/entry-point.ts";
import { isCaptureMedia, MEDIA_FILE } from "../harness/scripts/shared/media.ts";

function resolveDestination(
  worktree: string,
  destination: string,
  probe: string,
): { path: string } | { reason: string } {
  const root = realpathSync(worktree);
  const path = resolve(root, destination);
  const inside = relative(root, path);
  if (!inside || inside.startsWith("..") || inside.startsWith(sep))
    return { reason: "Capture destination is outside the worktree" };
  const parent = dirname(path);
  let current = root;
  for (const part of relative(root, parent).split(sep)) {
    current = resolve(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
      return { reason: "Capture destination must not resolve through a symlink" };
  }
  mkdirSync(parent, { recursive: true });
  const ignored = spawnSync("git", ["-C", root, "check-ignore", "-q", resolve(path, probe)]);
  return ignored.status === 0 ? { reason: "ignored" } : { path };
}

export function main(argv: string[]): number {
  const [output, worktree, destination] = argv;
  const fail = (reason: string) => {
    process.stdout.write(`${JSON.stringify({ ok: false, reason })}\n`);
    return 1;
  };
  if (!output || !worktree || !destination)
    return fail("Usage: install-media.ts <output> <worktree> <destination>");

  const names = readdirSync(output).sort();
  if (!names.length) return fail("Capture succeeded without required media");
  const files = [];
  for (const name of names) {
    const file = resolve(output, name);
    if (!MEDIA_FILE.test(name) || !lstatSync(file).isFile())
      return fail(`Invalid capture output: ${name}`);
    const bytes = readFileSync(file);
    if (!isCaptureMedia(name, bytes))
      return fail(`Invalid capture media: ${name}`);
    files.push({
      name,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }

  const target = resolveDestination(worktree, destination, files[0].name);
  if ("reason" in target) return fail(target.reason);
  rmSync(target.path, { recursive: true, force: true });
  cpSync(output, target.path, { recursive: true });
  process.stdout.write(`${JSON.stringify({ ok: true, files })}\n`);
  return 0;
}

if (isMainModule(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
