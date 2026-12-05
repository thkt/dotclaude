/// <reference types="node" />
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
const HOOKS = path.resolve(HERE, "..", "..");
const REPO = path.resolve(HOOKS, "..");
const HARNESS = path.join(HERE, "_hook-harness.ts");
const CHILD_OUTPUT_LIMIT_BYTES = 64 * 1024 * 1024;
const SHOWN_OUTPUT_CHARS = 4000;
const CHILD_RUN_TIMEOUT_MS = 300_000;

function sourcesUnderHooks(): string[] {
  return readdirSync(HOOKS, { recursive: true, encoding: "utf8" })
    .filter((relative) => /\.(?:ts|js)$/.test(relative) && !relative.split(path.sep).includes("node_modules"))
    .map((relative) => path.join(HOOKS, relative))
    .sort();
}

function isTestFile(file: string): boolean {
  return /\.test\.(?:ts|js)$/.test(file);
}

function isUnderTestsDir(file: string): boolean {
  return path.relative(HOOKS, file).split(path.sep).includes("tests");
}

function removesWhatItCreates(content: string): boolean {
  return !content.includes("mkdtemp") || /\brmSync\(|\brm\(/.test(content);
}

test("every hooks test file run serially in one bun test process exits 0 and leaves its TMPDIR empty", { timeout: CHILD_RUN_TIMEOUT_MS }, () => {
  const isolatedTmp = mkdtempSync(path.join(tmpdir(), "hooks-temp-cleanup-"));
  try {
    const files = sourcesUnderHooks().filter((file) => isTestFile(file) && file !== SELF);
    assert.ok(
      files.some((file) => readFileSync(file, "utf8").includes("_hook-harness.ts")),
      "the run must include the files that import _hook-harness.ts",
    );

    const result = spawnSync(process.execPath, ["test", "--timeout=300000", ...files], {
      cwd: REPO,
      env: { ...process.env, TMPDIR: isolatedTmp },
      encoding: "utf8",
      maxBuffer: CHILD_OUTPUT_LIMIT_BYTES,
    });
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    assert.equal(result.status, 0, `the serial hooks run failed:\n${output.slice(-SHOWN_OUTPUT_CHARS)}`);
    assert.deepEqual(readdirSync(isolatedTmp).sort(), [], "entries the hooks tests left in their TMPDIR");
  } finally {
    rmSync(isolatedTmp, { recursive: true, force: true });
  }
});

test("every hooks test file and test helper that calls mkdtemp also removes a directory, and a copy of the harness stripped of its removal is flagged", () => {
  const harness = readFileSync(HARNESS, "utf8");
  const stripped = harness
    .split("\n")
    .filter((line) => !line.includes("rmSync"))
    .join("\n");
  assert.notEqual(stripped, harness, "the harness must hold removal code for the control below to strip");
  assert.equal(removesWhatItCreates(harness), true, "the harness itself must pass the predicate");
  assert.equal(removesWhatItCreates(stripped), false, "positive control: the stripped harness copy is flagged");

  const offenders = sourcesUnderHooks()
    .filter(isUnderTestsDir)
    .filter((file) => !removesWhatItCreates(readFileSync(file, "utf8")))
    .map((file) => path.relative(REPO, file));
  assert.deepEqual(offenders, [], `hooks test files calling mkdtemp without removing a directory: ${offenders.join(", ")}`);
});
