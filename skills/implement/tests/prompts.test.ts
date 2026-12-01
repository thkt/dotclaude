/// <reference types="node" />
import assert from "node:assert/strict";
import test from "node:test";
import {
  captureFailedPrompt,
  commitMessageOf,
  continuePrompt,
  independentOpening,
  promptFor,
  repairPrompt,
  rereadPrompt,
  resumePrompt,
  reviewPrompt,
  selfOpening,
} from "../scripts/prompts.ts";

const ISSUE = 7;
const BASE = "b".repeat(40);
const ONTO = "c".repeat(40);
const NOT_DONE = "HEAD of the worktree /w is 1234567, which is neither the commit to stack the change on nor a single commit on top of it.";
const TEXT = { title: "[Feature] Add it's flag", body: "Body." };
const COMMIT = { onto: ONTO, message: commitMessageOf(ISSUE, TEXT.title) };
const LOCATION = { spec: "apps/web/e2e/capture.spec.ts", config: "apps/web/playwright.config.ts" };
const CAPTURE_TOKENS = ["capture.spec", "CAPTURE_OUTPUT", "capture-media"];

const changingPrompts: [string, string][] = [
  ["implement", promptFor(ISSUE, "o/r", TEXT, COMMIT, false)],
  ["implement with Playwright", promptFor(ISSUE, "o/r", TEXT, COMMIT, true)],
  ["resume", resumePrompt(ISSUE, "o/r", TEXT, BASE, COMMIT)],
  ["repair", repairPrompt(ISSUE, BASE, "{}", COMMIT)],
  ["reread", rereadPrompt(ISSUE, "o/r", TEXT, BASE, COMMIT)],
  ["continue", continuePrompt(ISSUE, "o/r", BASE, COMMIT, NOT_DONE)],
  [
    "capture",
    captureFailedPrompt({ issue: ISSUE, repository: "o/r", base: BASE, commit: COMMIT, how: "with exit code 1", logTail: "", location: LOCATION }),
  ],
];

test("the commit message is the Issue title followed by the Issue number", () => {
  assert.equal(commitMessageOf(12, "Title"), "Title (#12)");
});

for (const [name, prompt] of changingPrompts) {
  test(`the ${name} prompt has the session commit with the Issue title when HEAD is the commit to build on, and amend otherwise`, () => {
    assert.ok(prompt.includes("`git add -A`"), prompt);
    assert.ok(prompt.includes(`\`git commit -m '[Feature] Add it'\\''s flag (#${ISSUE})'\` when \`git rev-parse HEAD\` prints \`${ONTO}\``), prompt);
    assert.ok(prompt.includes("`git commit --amend --no-edit` otherwise"), prompt);
    assert.ok(prompt.includes("do not use `git -C`"), prompt);
    assert.ok(prompt.includes("When a hook stops the commit, read its output, fix the cause, and run the commit again."), prompt);
  });

  test(`the ${name} prompt still forbids push and pull requests and no longer forbids the commit`, () => {
    assert.ok(prompt.includes("Do not push or open a pull request."), prompt);
    assert.ok(!prompt.includes("Do not commit"), prompt);
  });

  test(`the ${name} prompt has no done_gate step and makes the commit its last numbered step`, () => {
    assert.ok(!prompt.includes("done_gate"), prompt);
    const steps = prompt.split("\n").filter((line) => /^\d+\. /.test(line));
    assert.ok(steps[steps.length - 1].includes("Commit the change in this worktree before you finish."), prompt);
  });

  test(`the ${name} prompt asks the reply for what git status --short and git rev-parse HEAD printed`, () => {
    assert.ok(prompt.includes("what `git status --short` and `git rev-parse HEAD` printed"), prompt);
  });
}

test("the continue prompt carries the not-done detail that launch.ts judged", () => {
  const prompt = continuePrompt(ISSUE, "o/r", BASE, COMMIT, NOT_DONE);
  assert.ok(prompt.includes(NOT_DONE), prompt);
});

test("the self-review and independent-review prompts forbid the commit and carry no commit command", () => {
  for (const opening of [selfOpening(ISSUE, BASE), independentOpening(ISSUE, "o/r", TEXT, BASE)]) {
    const prompt = reviewPrompt(opening, [], [], []);
    assert.ok(prompt.includes("Do not commit."), prompt);
    assert.ok(!prompt.includes("git commit"), prompt);
  }
});

test("the implement prompt has a capture step that names capture.spec, CAPTURE_OUTPUT, and capture-media only when the worktree has a Playwright config file", () => {
  const withPlaywright = promptFor(ISSUE, "o/r", TEXT, COMMIT, true);
  for (const token of CAPTURE_TOKENS) assert.ok(withPlaywright.includes(token), token);
  const steps = withPlaywright.split("\n").filter((line) => /^\d+\. /.test(line));
  assert.equal(steps.length, 4);
  assert.ok(steps[2].startsWith("3. ") && steps[2].includes("capture.spec"), steps[2]);
  const without = promptFor(ISSUE, "o/r", TEXT, COMMIT, false);
  for (const token of CAPTURE_TOKENS) assert.ok(!without.includes(token), token);
});

test("the capture prompt names the spec and config paths when launch.ts found them, says when it did not, and never names .dotagents.json", () => {
  const input = { issue: ISSUE, repository: "o/r", base: BASE, commit: COMMIT, how: "with exit code 1", logTail: "tail" };
  const found = captureFailedPrompt({ ...input, location: LOCATION });
  assert.ok(found.includes(`\`${LOCATION.spec}\``), found);
  assert.ok(found.includes(`\`${LOCATION.config}\``), found);
  assert.ok(found.includes("outside the sandbox"), found);
  assert.ok(!found.includes(".dotagents.json"), found);
  const missing = captureFailedPrompt({ ...input, location: null });
  assert.ok(missing.includes("could not find exactly one capture spec"), missing);
  assert.ok(!missing.includes(LOCATION.spec), missing);
  assert.ok(!missing.includes(".dotagents.json"), missing);
});
