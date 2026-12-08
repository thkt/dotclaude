import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("settings.json grants Bash(ast-grep *)", async () => {
  const settings = JSON.parse(await readFile(join(root, "settings.json"), "utf8"));
  const allow = settings.permissions.allow;

  assert.ok(allow.includes("Bash(ast-grep *)"), "permissions.allow lists Bash(ast-grep *)");
});
