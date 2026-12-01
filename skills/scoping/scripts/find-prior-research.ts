#!/usr/bin/env bun
/// <reference types="node" />

import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import { isMainModule } from "../../_lib/entry-point.ts";

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}-/;

export interface Candidate {
  file: string;
  shared: number;
  path?: string;
  aliases?: string[];
}

function words(text: string): Set<string> {
  return new Set(text.split("-").filter((w) => w !== ""));
}

function withinRepository(path: string, repositoryRoot: string): boolean {
  const resolved = relative(repositoryRoot, realpathSync(path));
  return resolved !== ".." && !resolved.startsWith(`..${sep}`) && !isAbsolute(resolved);
}

function entries(directory: string, recursive: boolean, repositoryRoot: string, prefix = ""): string[] {
  try {
    if (!lstatSync(directory).isDirectory() || !withinRepository(directory, repositoryRoot))
      return [];
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const name = prefix ? join(prefix, entry.name) : entry.name;
      return recursive && entry.isDirectory()
        ? entries(join(directory, entry.name), true, repositoryRoot, name)
        : [name];
    });
  } catch {
    return [];
  }
}

function candidateFor(
  root: string,
  file: string,
  all: boolean,
  slugWords: Set<string>,
  aliasesByIdentity: Map<string, string[]> | null,
): Candidate | null {
  if (!file.endsWith(".md") || (all && basename(file) === "README.md")) return null;
  const path = join(root, file);
  try {
    if (!lstatSync(path).isFile()) return null;
  } catch {
    return null;
  }

  let shared = 0;
  if (!all) {
    const terms = words(file.slice(0, -".md".length).replace(DATE_PREFIX, ""));
    for (const word of slugWords) if (terms.has(word)) shared++;
    if (shared === 0) return null;
  }
  if (aliasesByIdentity === null) return { file, shared };

  const identity = `${file}\0${readFileSync(path, "utf8")}`;
  const prior = aliasesByIdentity.get(identity);
  if (prior) {
    prior.push(path);
    return null;
  }
  const aliases = [path];
  aliasesByIdentity.set(identity, aliases);
  return { file, shared, path, aliases };
}

export function main(argv: readonly string[]): number {
  const all = argv[0] === "--all";
  const slugWords = words(all ? "" : (argv[0] ?? ""));
  const roots = argv.length > 1 ? argv.slice(1).map((root) => root || ".") : ["."];
  const aliasesByIdentity = roots.length > 1 || all ? new Map<string, string[]>() : null;
  const candidates: Candidate[] = [];
  const repositoryRoot = realpathSync(".");
  for (const root of roots) {
    for (const name of entries(root, all, repositoryRoot)) {
      const row = candidateFor(root, name, all, slugWords, aliasesByIdentity);
      if (row) candidates.push(row);
    }
  }
  candidates.sort((a, b) => b.shared - a.shared || a.file.localeCompare(b.file));
  process.stdout.write(`${JSON.stringify({ candidates, slug_words: slugWords.size }, null, 2)}\n`);
  return 0;
}

if (isMainModule(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
