/// <reference types="node" />
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  type Fixture,
  fixture,
  git,
  implemented,
  launchFile,
  launchPathOf,
  launchRecord,
  publishedOnce,
  withMedia,
  worktreeOf,
} from "./_launch-fixture.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const ROOT_PATTERN = new RegExp(`${realpathSync(tmpdir()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/launch-[A-Za-z0-9]{6}`, "g");

function rootsMentionedIn(dir: string): { path: string; root: string }[] {
  const found: { path: string; root: string }[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = lstatSync(path);
    const text = stat.isSymbolicLink() ? readlinkSync(path) : stat.isFile() ? readFileSync(path).toString("latin1") : null;
    if (stat.isDirectory()) found.push(...rootsMentionedIn(path));
    for (const match of text?.match(ROOT_PATTERN) ?? []) found.push({ path, root: match });
  }
  return found;
}

const isUnder = (path: string, root: string): boolean => path.startsWith(`${root}/`);

const ARRANGEMENTS: [string, () => Fixture][] = [
  ["implemented()", () => implemented()],
  ["implemented() with a symlink in the worktree", () => implemented("ln -s README.md link.md\n")],
  ["publishedOnce()", () => publishedOnce()],
  ["withMedia()", () => withMedia()],
];

for (const [label, arrange] of ARRANGEMENTS) {
  test(`${label} returns separate copies that keep their own git state and name no other root`, () => {
    const first = arrange();
    const second = arrange();
    const readme = readFileSync(join(worktreeOf(first), "README.md"), "utf8");
    const launch = launchFile(first);
    writeFileSync(join(worktreeOf(first), "README.md"), "changed in the first copy\n");
    writeFileSync(launchPathOf(first), "{}\n");
    const third = arrange();

    assert.equal(new Set([first.root, second.root, third.root]).size, 3);
    for (const copy of [second, third]) {
      assert.equal(readFileSync(join(worktreeOf(copy), "README.md"), "utf8"), readme);
      assert.equal(launchFile(copy).replaceAll(copy.root, first.root), launch);
    }
    for (const copy of [first, second, third]) {
      const worktree = worktreeOf(copy);
      assert.ok(isUnder(git(worktree, "rev-parse", "--path-format=absolute", "--git-dir"), copy.root));
      assert.ok(isUnder(git(worktree, "rev-parse", "--path-format=absolute", "--git-common-dir"), copy.root));
      assert.ok(isUnder(git(copy.repo, "remote", "get-url", "origin"), copy.root));
      const foreign = rootsMentionedIn(copy.root).filter(({ root }) => root !== copy.root);
      assert.deepEqual(foreign, [], `${copy.root} names other roots`);
      if (label.includes("symlink")) assert.equal(readlinkSync(join(worktree, "link.md")), "README.md");
    }
  });
}

test("implemented() called twice carries the same implement record, so the state is built once", () => {
  const first = launchRecord(worktreeOf(implemented())).implement as Record<string, unknown>;
  const second = launchRecord(worktreeOf(implemented())).implement as Record<string, unknown>;
  assert.equal(typeof first.at, "string");
  assert.equal(second.at, first.at);
});

test("fixture() called twice writes the same fake git and fake gh scripts", () => {
  const first = fixture();
  const second = fixture();
  assert.notEqual(first.root, second.root);
  for (const name of ["git", "gh"]) {
    assert.equal(readFileSync(join(second.bin, name), "utf8"), readFileSync(join(first.bin, name), "utf8"), `bin/${name}`);
  }
});

test("a launch test file leaves no launch-* directory in its TMPDIR after its process ends", () => {
  const scratch = mkdtempSync(join(tmpdir(), "fixture-copy-"));
  try {
    const result = spawnSync(process.execPath, ["test", "--timeout=300000", "skills/implement/tests/launch-agree.test.ts"], {
      cwd: REPO_ROOT,
      env: { ...process.env, TMPDIR: scratch },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.status, 0, output);
    assert.match(output, /\b[1-9]\d* pass\b/, output);
    assert.deepEqual(
      readdirSync(scratch).filter((name) => name.startsWith("launch-")),
      [],
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
