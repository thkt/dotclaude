/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  agree,
  assertStopped,
  baseOf,
  CHANGED_BODY,
  COMMIT_CHANGE,
  FEATURE_TITLE,
  type Fixture,
  fakeClaude,
  fakeGh,
  fakeRereader,
  git,
  ISSUE,
  launchRecord,
  outputOf,
  prepared,
  publicationsOf,
  publishedOnce,
  reread,
  REREAD_REPLY,
  run,
  SESSION_REPLY,
  worktreeOf,
} from "./_launch-fixture.ts";

const implementAt = (f: Fixture) => run(f, ["implement", "--worktree", worktreeOf(f)]);

const headOf = (f: Fixture, rev = "HEAD"): string => git(worktreeOf(f), "rev-parse", rev);

const SESSION_TREE = 'git rev-parse "HEAD^{tree}" > "$LOGS/session-tree"\n';

const sessionTreeOf = (f: Fixture): string => readFileSync(join(f.logs, "session-tree"), "utf8").trim();

const commitEdit = (text: string, extra = ""): string => `echo '${text}' >> README.md\ngit commit -q ${extra}-am '${text}'\n`;

const TWO_COMMITS = commitEdit("first") + commitEdit("second");

const afterAgreedChange = (): Fixture => {
  const f = publishedOnce();
  fakeGh(f, CHANGED_BODY);
  assert.equal(agree(f).status, 0);
  return f;
};

test("implement stops with not-done naming the git status --short lines when the session leaves a change uncommitted, untracked files included", () => {
  const f = prepared();
  fakeClaude(f, `echo changed >> README.md\necho new > NEW.txt\n${SESSION_REPLY}`);
  const out = assertStopped(implementAt(f), "not-done");
  assert.equal(out.detail, `The worktree ${worktreeOf(f)} has uncommitted changes: M README.md ?? NEW.txt`);
});

test("implement stops with not-done when the session commits its edit and leaves only an untracked file", () => {
  const f = prepared();
  fakeClaude(f, `echo changed >> README.md\n${COMMIT_CHANGE}echo new > NEW.txt\n${SESSION_REPLY}`);
  const out = assertStopped(implementAt(f), "not-done");
  assert.equal(out.detail, `The worktree ${worktreeOf(f)} has uncommitted changes: ?? NEW.txt`);
});

test("implement stops with not-done naming HEAD when the session commits nothing and HEAD stays at the base", () => {
  const f = prepared();
  fakeClaude(f, SESSION_REPLY);
  const out = assertStopped(implementAt(f), "not-done");
  assert.equal(out.detail, `HEAD of the worktree ${worktreeOf(f)} is ${baseOf(f)}, the commit to stack the change on, so the change is not committed.`);
});

test("implement succeeds when the session stacks exactly one commit on the base and leaves nothing uncommitted", () => {
  const f = prepared();
  fakeClaude(f, `echo changed >> README.md\n${COMMIT_CHANGE}${SESSION_REPLY}`);
  const result = implementAt(f);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(outputOf(result).ok, true);
  assert.equal(headOf(f, "HEAD^"), baseOf(f));
});

test("reread after a publication succeeds when HEAD is the published commit and nothing is uncommitted", () => {
  const f = afterAgreedChange();
  fakeRereader(f, REREAD_REPLY);
  const result = reread(f);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(headOf(f), publicationsOf(f).at(-1)?.commit);
});

test("reread after a publication stops with not-done when the session leaves a change uncommitted", () => {
  const f = afterAgreedChange();
  fakeRereader(f, `echo changed >> README.md\n${REREAD_REPLY}`);
  const out = assertStopped(reread(f), "not-done");
  assert.equal(out.detail, `The worktree ${worktreeOf(f)} has uncommitted changes: M README.md`);
});

test("implement folds two commits on the base into one commit with the Issue title, keeping the tree", () => {
  const f = prepared();
  fakeClaude(f, TWO_COMMITS + SESSION_TREE + SESSION_REPLY);
  const result = implementAt(f);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(headOf(f, "HEAD^"), baseOf(f));
  assert.equal(headOf(f, "HEAD^{tree}"), sessionTreeOf(f));
  assert.equal(git(worktreeOf(f), "log", "-1", "--format=%s"), `${FEATURE_TITLE} (#${ISSUE})`);
  assert.equal(git(worktreeOf(f), "status", "--porcelain"), "");
});

test("reread restacks an amended published commit as one commit on top of the published commit, keeping the tree", () => {
  const f = afterAgreedChange();
  const publishedCommit = String(publicationsOf(f).at(-1)?.commit);
  fakeRereader(f, commitEdit("amended", "--amend ") + SESSION_TREE + REREAD_REPLY);
  const result = reread(f);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(headOf(f, "HEAD^"), publishedCommit);
  assert.equal(headOf(f, "HEAD^{tree}"), sessionTreeOf(f));
  git(worktreeOf(f), "merge-base", "--is-ancestor", publishedCommit, "HEAD");
});

test("implement resets HEAD to the base and stops with not-done when the session's commits cancel out", () => {
  const f = prepared();
  fakeClaude(f, `${commitEdit("first")}git revert --no-edit HEAD >/dev/null\n${SESSION_TREE}${SESSION_REPLY}`);
  const out = assertStopped(implementAt(f), "not-done");
  assert.equal(headOf(f), baseOf(f));
  assert.equal(headOf(f, "HEAD^{tree}"), sessionTreeOf(f));
  assert.match(String(out.detail), /the commit to stack the change on, so the change is not committed\.$/);
});

test("implement stops with commit-failed carrying the hook output when the pre-commit hook rejects the restacked commit", () => {
  const f = prepared();
  const hook = git(worktreeOf(f), "rev-parse", "--path-format=absolute", "--git-path", "hooks/pre-commit");
  fakeClaude(f, commitEdit("first", "--no-verify ") + commitEdit("second", "--no-verify ") + SESSION_REPLY);
  writeFileSync(hook, "#!/bin/sh\necho rejected by the hook >&2\nexit 1\n", { mode: 0o755 });
  const out = assertStopped(implementAt(f), "commit-failed");
  assert.match(String(out.detail), /rejected by the hook/);
});

for (const [reason, change] of [
  ["issue-unreadable", 'rm "$LOGS/gh-reply.json"\n'],
  ["requirements-changed", `printf '%s' '${JSON.stringify(CHANGED_BODY)}' > "$LOGS/gh-reply.json"\n`],
] as const) {
  test(`implement stops with ${reason} and leaves HEAD where the session put it when the Issue cannot be matched before a restack`, () => {
    const f = prepared();
    fakeClaude(f, TWO_COMMITS + change + 'git rev-parse HEAD > "$LOGS/session-head"\n' + SESSION_REPLY);
    assertStopped(implementAt(f), reason);
    assert.equal(headOf(f), readFileSync(join(f.logs, "session-head"), "utf8").trim());
    assert.equal(git(worktreeOf(f), "rev-list", "--count", `${baseOf(f)}..HEAD`), "2");
    assert.equal(typeof (launchRecord(worktreeOf(f)).implement as Record<string, unknown>).at, "string");
  });
}

