/// <reference types="node" />
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import { treeHash } from "../../../hooks/_lib/gate_record.ts";
import {
  BOTH_OPEN,
  CLEAN,
  CONFIG,
  FEATURE_TITLE,
  ISSUE,
  ISSUE_REPLY,
  PLAYWRIGHT_LAYOUT,
  PNG,
  REJECTED,
  SCREEN,
  SPEC,
  type Fixture,
  COMMIT_CHANGE,
  SESSION_REPLY,
  WRITE_PNG,
  allEnded,
  assertStopped,
  callOf,
  captureAt,
  capturing,
  commitToBase,
  fakeCapture,
  fakeClaude,
  fakeGh,
  fakeReviewer,
  fixture,
  git,
  isRunning,
  launchFile,
  signalWhileCommandWaits,
  launchRecord,
  outputOf,
  commitChange,
  pidsIn,
  prepare,
  recordedBase,
  review,
  rewriteLaunch,
  run,
  worktreeOf,
  assertIncludesAll,
} from "./_launch-fixture.ts";

const STOPPED_AFTER_START = ["action", "ok", "tree", "n", "output", "exit_code", "log_tail", "reason", "detail"];

const RECORD_KEYS = ["n", "tree", "output", "outcome", "exit_code", "log_tail", "files", "installed", "at"];

const FAILED_RECORD_KEYS = ["n", "tree", "output", "outcome", "exit_code", "log_tail", "at"];

const PASSED_FIELDS = ["action", "ok", "decision", "tree", "n", "output", "files", "installed"];

const TREE_DETAIL = /^The working tree was ([0-9a-f]{40}) before the capture and ([0-9a-f]{40}|null) after it\. A capture does not write into the checkout\.$/;

const SCREEN_EXTENSIONS = ["tsx", "jsx", "vue", "svelte", "astro", "html", "css", "scss", "sass", "less"];

const NO_PLAYWRIGHT_MARKER = "because the repository has no Playwright config file";

const outputPathOf = (f: Fixture, n: number): string => `${worktreeOf(f)}-capture-${n}`;

const callCount = (f: Fixture): number =>
  existsSync(join(f.logs, "capture-calls")) ? readFileSync(join(f.logs, "capture-calls"), "utf8").split("\n").filter(Boolean).length : 0;

const capturesOf = (f: Fixture): Record<string, unknown>[] => (launchRecord(worktreeOf(f)).captures ?? []) as Record<string, unknown>[];

function writeChecked(f: Fixture, path: string, content: string | Buffer, mode = 0o644): void {
  const file = join(worktreeOf(f), path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  chmodSync(file, mode);
  commitChange(f);
}

function succeeded(f: Fixture, env: Record<string, string> = {}): Record<string, unknown> {
  const result = captureAt(f, env);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const out = outputOf(result);
  assert.equal(out.ok, true);
  return out;
}

const unchangedDecision = (f: Fixture, decision: string, n?: number): Record<string, unknown> => {
  const text = launchFile(f);
  const calls = callCount(f);
  const out = succeeded(f);
  assert.equal(out.decision, decision);
  if (n !== undefined) assert.equal(out.n, n);
  assert.equal(callCount(f), calls);
  assert.equal(launchFile(f), text);
  return out;
};

const checkCount = (f: Fixture): number =>
  existsSync(join(f.logs, "check-calls")) ? readFileSync(join(f.logs, "check-calls"), "utf8").split("\n").filter(Boolean).length : 0;

const listingOf = (f: Fixture, dir: string): string[] => readdirSync(join(worktreeOf(f), dir)).sort();

const headOf = (f: Fixture): string => git(worktreeOf(f), "rev-parse", "HEAD");

const subjectOf = (f: Fixture): string => git(worktreeOf(f), "log", "-1", "--format=%s");

const porcelainOf = (f: Fixture): string => git(worktreeOf(f), "status", "--porcelain");

const argsOf = (f: Fixture): string => readFileSync(join(f.logs, "capture-args"), "utf8");

function publishedAtHead(f: Fixture): string {
  const head = headOf(f);
  rewriteLaunch(f, (stored) => ({ ...stored, publications: [{ commit: head }] }));
  return head;
}

function baseWithSetting(f: Fixture, content: string): void {
  const head = git(f.repo, "rev-parse", "HEAD");
  writeFileSync(join(f.repo, ".dotagents.json"), content);
  git(f.repo, "add", ".dotagents.json");
  git(f.repo, "commit", "-q", "-m", "setting");
  const base = git(f.repo, "rev-parse", "HEAD");
  git(f.repo, "reset", "-q", "--hard", head);
  rewriteLaunch(f, (stored) => ({ ...stored, base }));
  git(worktreeOf(f), "reset", "-q", "--soft", base);
  commitChange(f);
}

function refusingCommits(f: Fixture): void {
  const hook = join(f.repo, ".git", "hooks", "pre-commit");
  mkdirSync(dirname(hook), { recursive: true });
  writeFileSync(hook, "#!/bin/sh\necho pre-commit refused the media\necho second line\nexit 1\n", { mode: 0o755 });
}

const reviewCallsOf = (f: Fixture): string[] =>
  existsSync(join(f.logs, "calls")) ? readFileSync(join(f.logs, "calls"), "utf8").split("\n").filter(Boolean) : [];

function assertExecute(f: Fixture, label: string): void {
  const out = assertStopped(review(f), "not-captured");
  assert.ok(String(out.detail).includes("touches capture-related files"), `${label}: ${String(out.detail)}`);
}

test("capture stops before starting the adapter and keeps launch.json when the session has not finished or the change is not committed", () => {
  const f = fixture();
  commitToBase(f, PLAYWRIGHT_LAYOUT);
  assert.equal(prepare(f).status, 0);
  fakeCapture(f, "exit 0\n");
  let text = launchFile(f);
  const early = assertStopped(captureAt(f), "not-implemented");
  assert.equal(early.detail, `launch.json of ${worktreeOf(f)} has no implement.session_id.`);
  assert.equal(launchFile(f), text);

  fakeClaude(f, COMMIT_CHANGE + SESSION_REPLY);
  assert.equal(run(f, ["implement", "--worktree", worktreeOf(f)]).status, 0);
  writeFileSync(join(worktreeOf(f), "README.md"), "edited without a commit\n");
  text = launchFile(f);
  const unchecked = assertStopped(captureAt(f), "not-done");
  assert.equal(unchecked.detail, `The worktree ${worktreeOf(f)} has uncommitted changes: M README.md`);
  assert.equal(launchFile(f), text);
  assert.equal(callCount(f), 0);
});

test("the decision and the adapter call are the same without .dotagents.json and with a base .dotagents.json that sets capture", () => {
  const settings = [null, `${JSON.stringify({ capture: { command: ["no-such-command"], destination: "elsewhere", required: false } })}\n`, "not json\n"];
  for (const content of settings) {
    const f = capturing();
    if (content !== null) baseWithSetting(f, content);
    const out = succeeded(f);
    assert.equal(out.decision, "execute", String(content));
    assert.equal(argsOf(f), `${SPEC}\n${CONFIG}\n${outputPathOf(f, 1)}\n`, String(content));
    assert.deepEqual(listingOf(f, "capture-media"), ["list.png"], String(content));
    assert.ok(!existsSync(join(worktreeOf(f), "elsewhere")), String(content));
  }
});

test("the adapter runs with the worktree as its cwd and the spec, the config, and an empty output directory as its three arguments, and one passed capture is recorded", () => {
  const f = capturing();
  const out = succeeded(f);
  assert.deepEqual(Object.keys(out), PASSED_FIELDS);
  assert.equal(out.decision, "execute");
  assert.equal(out.n, 1);
  assert.equal(out.output, outputPathOf(f, 1));
  assert.match(String(out.tree), /^[0-9a-f]{40}$/);
  assert.equal(argsOf(f), `${SPEC}\n${CONFIG}\n${outputPathOf(f, 1)}\n`);
  assert.equal(readFileSync(join(f.logs, "capture-cwd"), "utf8").trim(), worktreeOf(f));
  assert.equal(readFileSync(join(f.logs, "capture-listing"), "utf8"), "");
  const captures = capturesOf(f);
  assert.equal(captures.length, 1);
  assert.deepEqual(Object.keys(captures[0]), RECORD_KEYS);
  assert.deepEqual(
    { ...captures[0], at: undefined },
    {
      n: 1,
      tree: out.tree,
      output: outputPathOf(f, 1),
      outcome: "passed",
      exit_code: 0,
      log_tail: "",
      files: out.files,
      installed: out.installed,
      at: undefined,
    },
  );
  assert.ok(!Number.isNaN(Date.parse(String(captures[0].at))));
});

test("the spec's nearest Playwright config file going up to the root is used, and in one directory ts comes before js, mts, mjs, cts, and cjs", () => {
  const nested = capturing(WRITE_PNG, {
    "playwright.config.ts": "export default {};\n",
    "apps/web/playwright.config.ts": "export default {};\n",
    "apps/web/e2e/capture.spec.ts": "spec\n",
  });
  succeeded(nested);
  assert.equal(argsOf(nested), `apps/web/e2e/capture.spec.ts\napps/web/playwright.config.ts\n${outputPathOf(nested, 1)}\n`);

  const ordered = capturing(WRITE_PNG, {
    "playwright.config.cjs": "module.exports = {};\n",
    "playwright.config.mjs": "export default {};\n",
    "playwright.config.js": "module.exports = {};\n",
    "e2e/capture.spec.js": "spec\n",
  });
  succeeded(ordered);
  assert.equal(argsOf(ordered), `e2e/capture.spec.js\nplaywright.config.js\n${outputPathOf(ordered, 1)}\n`);
});

const LAYOUT_FAILURES: [string, Record<string, string>, string][] = [
  ["no spec", { [CONFIG]: "export default {};\n" }, "launch.ts found no capture spec."],
  [
    "two specs",
    { ...PLAYWRIGHT_LAYOUT, "e2e/capture.spec.js": "spec\n" },
    `launch.ts found these capture specs: ${SPEC}, e2e/capture.spec.js.`,
  ],
  [
    "a spec with no config above it",
    { "apps/web/playwright.config.ts": "export default {};\n", [SPEC]: "spec\n" },
    `launch.ts found these capture specs: ${SPEC}. No directory from the directory of the spec up to the repository root has a Playwright config file.`,
  ],
];

for (const [label, layout, found] of LAYOUT_FAILURES) {
  test(`with ${label}, capture starts no adapter, records a failed capture whose log_tail names the specs and the required layout, and stops with capture-failed`, () => {
    const f = capturing(WRITE_PNG, layout);
    const out = assertStopped(captureAt(f), "capture-failed");
    assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
    assert.equal(out.exit_code, null);
    assert.equal(callCount(f), 0);
    assert.ok(!existsSync(outputPathOf(f, 1)));
    assert.ok(String(out.log_tail).startsWith(found), String(out.log_tail));
    assert.ok(String(out.log_tail).includes("exactly one capture spec"), String(out.log_tail));
    assert.ok(String(out.log_tail).includes("playwright.config."), String(out.log_tail));
    const [record] = capturesOf(f);
    assert.deepEqual(Object.keys(record), FAILED_RECORD_KEYS);
    assert.equal(record.outcome, "failed");
    assert.equal(record.n, 1);
    assert.equal(record.tree, out.tree);
    assert.equal(record.log_tail, out.log_tail);
  });
}

test("with no passed capture, a change of only a .ts file, only a .md file, or nothing is not_required and starts no adapter", () => {
  for (const session of ["echo code > src.ts\n", "echo notes > notes.md\n", ""]) {
    const f = capturing(WRITE_PNG, PLAYWRIGHT_LAYOUT, session);
    const out = unchangedDecision(f, "not_required");
    assert.deepEqual(Object.keys(out), ["action", "ok", "decision", "tree"], session);
  }
});

test("a change to a .TSX file or a .tsx.bak file is not a capture-related change", () => {
  const f = capturing(WRITE_PNG, PLAYWRIGHT_LAYOUT, "echo upper > App.TSX\necho backup > app.tsx.bak\n");
  unchangedDecision(f, "not_required");
});

const ALL_RELATED: Record<string, string> = {
  ...PLAYWRIGHT_LAYOUT,
  "other/playwright.config.mjs": "export default {};\n",
  "capture-media/old.png": "old media\n",
  ...Object.fromEntries(SCREEN_EXTENSIONS.map((extension) => [`screen/a.${extension}`, "screen\n"])),
};

test("adding, changing, or deleting each of the ten screen extensions, the capture spec, a Playwright config file, or a file under capture-media is execute", () => {
  const f = capturing(WRITE_PNG, ALL_RELATED, "");
  const base = recordedBase(f);
  const worktree = worktreeOf(f);
  const existing = Object.keys(ALL_RELATED).filter((path) => path !== CONFIG);
  const added = [
    ...SCREEN_EXTENSIONS.map((extension) => `screen/new.${extension}`),
    "e2e/capture.spec.mjs",
    "more/playwright.config.cjs",
    "capture-media/new.png",
  ];
  const cases: [string, () => void][] = [
    ...existing.map((path): [string, () => void] => [`change ${path}`, () => writeFileSync(join(worktree, path), "changed\n")]),
    ...existing.map((path): [string, () => void] => [`delete ${path}`, () => rmSync(join(worktree, path))]),
    ...added.map((path): [string, () => void] => [
      `add ${path}`,
      () => {
        mkdirSync(dirname(join(worktree, path)), { recursive: true });
        writeFileSync(join(worktree, path), "added\n");
      },
    ]),
  ];
  for (const [label, apply] of cases) {
    apply();
    commitChange(f);
    assertExecute(f, label);
    git(worktree, "reset", "-q", "--hard", base);
  }
});

test("a changed .tsx file whose path has a space and Japanese characters is execute", () => {
  const f = capturing(WRITE_PNG, PLAYWRIGHT_LAYOUT, "mkdir -p '画面 一覧'\necho screen > '画面 一覧/一覧 画面.tsx'\n");
  assertExecute(f, "space and Japanese");
  assert.equal(succeeded(f).decision, "execute");
});

test("after a passed capture, the same tree is reused without starting the adapter", () => {
  const f = capturing();
  assert.equal(succeeded(f).decision, "execute");
  const out = unchangedDecision(f, "reused", 1);
  assert.deepEqual(Object.keys(out), ["action", "ok", "decision", "tree", "n"]);
  assert.equal(out.tree, capturesOf(f)[0].installed);
});

test("after a passed capture, a change with no capture-related file is reused, and a change of a screen file is execute", () => {
  const f = capturing();
  assert.equal(succeeded(f).decision, "execute");
  writeChecked(f, "notes.md", "notes\n");
  unchangedDecision(f, "reused", 1);
  writeChecked(f, "src.ts", "code\n");
  const out = unchangedDecision(f, "reused", 1);
  assert.notEqual(out.tree, capturesOf(f)[0].installed);
  writeChecked(f, SCREEN, "changed screen\n");
  assert.equal(succeeded(f).decision, "execute");
});

test("after a passed capture, changing the installed media under capture-media by hand is execute", () => {
  const f = capturing();
  succeeded(f);
  writeChecked(f, "capture-media/list.png", "changed bytes\n");
  assert.equal(succeeded(f).decision, "execute");
});

test("a passed capture before a failed last capture is not reused when the tree returns to it", () => {
  const f = capturing();
  const first = succeeded(f);
  writeChecked(f, SCREEN, "tree B\n");
  fakeCapture(f, "exit 1\n");
  assertStopped(captureAt(f), "capture-failed");
  writeChecked(f, SCREEN, "screen\n");
  fakeCapture(f, WRITE_PNG);
  const out = succeeded(f);
  assert.equal(out.tree, first.installed);
  assert.equal(out.decision, "execute");
  assert.equal(out.n, 3);
  assert.equal(out.output, outputPathOf(f, 3));
});

test("captures that is not an array counts as no captures, and a capture replaces it with a one-element array", () => {
  const f = capturing();
  rewriteLaunch(f, (stored) => ({ ...stored, captures: "not an array" }));
  const out = succeeded(f);
  assert.equal(out.n, 1);
  assert.equal(capturesOf(f).length, 1);
  assert.equal(capturesOf(f)[0].n, 1);
});

test("with a screen change and no Playwright config file, capture returns no_playwright with the detail, starts no adapter, and keeps launch.json", () => {
  const f = capturing(WRITE_PNG, {});
  const out = unchangedDecision(f, "no_playwright");
  assert.deepEqual(Object.keys(out), ["action", "ok", "decision", "tree", "detail"]);
  assert.equal(out.tree, treeHash(worktreeOf(f)));
  assertIncludesAll(String(out.detail), ["touches capture-related files", NO_PLAYWRIGHT_MARKER, "When the repository has a Playwright config file, launch.ts captures"]);
  assert.equal(launchRecord(worktreeOf(f)).captures, undefined);
});

test("a failed capture does not become the passed capture, so the same tree runs again as capture 2", () => {
  const f = capturing("exit 1\n");
  assertStopped(captureAt(f), "capture-failed");
  const out = assertStopped(captureAt(f), "capture-failed");
  assert.equal(out.n, 2);
  assert.equal(out.output, outputPathOf(f, 2));
  assert.equal(argsOf(f), `${SPEC}\n${CONFIG}\n${outputPathOf(f, 2)}\n`);
});

test("exit 1 stops with capture-failed and nine fields, and records a failed capture with both output streams", () => {
  const f = capturing("echo out-line\necho err-line >&2\nexit 1\n");
  const out = assertStopped(captureAt(f), "capture-failed");
  assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
  assert.equal(out.exit_code, 1);
  assert.equal(out.detail, "The capture command exited 1.");
  assert.ok(String(out.log_tail).includes("out-line") && String(out.log_tail).includes("err-line"), String(out.log_tail));
  const [record] = capturesOf(f);
  assert.equal(record.outcome, "failed");
  assert.equal(record.exit_code, 1);
  assert.equal(record.log_tail, out.log_tail);
});

test("log_tail keeps the last 80 lines and at most the last 6000 characters", () => {
  const f = capturing('i=1\nwhile [ $i -le 81 ]; do echo "line$i"; i=$((i+1)); done\nexit 1\n');
  const lines = assertStopped(captureAt(f), "capture-failed");
  assert.equal(lines.log_tail, Array.from({ length: 80 }, (_, index) => `line${index + 2}`).join("\n"));
  fakeCapture(f, `"$NODE" -e 'process.stdout.write("b" + "a".repeat(6999) + "\\n\\n")'\nexit 1\n`);
  const long = assertStopped(captureAt(f), "capture-failed");
  assert.equal(long.log_tail, "a".repeat(6000));
});

test("exit 78 stops with capture-unavailable and records unavailable, also when the adapter wrote into the worktree", () => {
  const f = capturing("exit 78\n");
  const out = assertStopped(captureAt(f), "capture-unavailable");
  assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
  assert.equal(out.detail, "The capture command reported that the capture cannot run here (exit 78).");
  assert.equal(out.exit_code, 78);
  fakeCapture(f, "echo written > written.txt\nexit 78\n");
  assertStopped(captureAt(f), "capture-unavailable");
  assert.deepEqual(
    capturesOf(f).map((record) => record.outcome),
    ["unavailable", "unavailable"],
  );
});

test("an adapter that writes a file git does not ignore into the worktree stops with source-changed naming both trees, whether it exits 0 or 1", () => {
  const f = capturing("echo written > written-0.txt\nexit 0\n");
  for (const exit of [0, 1]) {
    if (exit === 1) {
      commitChange(f);
      fakeCapture(f, "echo written > written-1.txt\nexit 1\n");
    }
    const out = assertStopped(captureAt(f), "source-changed");
    const match = TREE_DETAIL.exec(String(out.detail));
    assert.ok(match, String(out.detail));
    assert.equal(match[1], out.tree);
    assert.notEqual(match[2], match[1]);
    assert.equal(out.exit_code, exit);
    assert.equal(capturesOf(f).at(-1)?.outcome, "source_changed");
  }
});

test("a capture past the time limit stops with capture-timeout and leaves no adapter or child, also when it wrote into the worktree or its child ignores SIGTERM", async () => {
  const waiting = 'echo $$ >> "$LOGS/capture-pids"\nsleep 60 &\necho $! >> "$LOGS/capture-pids"\nwait\n';
  const f = capturing(waiting);
  const env = { LAUNCH_CAPTURE_TIMEOUT_MS: "2000" };
  const bodies = [
    waiting,
    `echo written > written.txt\n${waiting}`,
    `sh -c 'trap "" TERM; echo $$ >> "$LOGS/capture-pids"; sleep 60 & echo $! >> "$LOGS/capture-pids"; wait' &\n${waiting}`,
  ];
  for (const [index, body] of bodies.entries()) {
    if (index === 2) commitChange(f);
    fakeCapture(f, body);
    const started = Date.now();
    const out = assertStopped(captureAt(f, env), "capture-timeout");
    assert.ok(Date.now() - started < 20_000, `capture ${index + 1} took ${Date.now() - started} ms`);
    assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
    assert.equal(out.exit_code, null);
    assert.equal(out.detail, "The capture did not end within 2000 ms.");
    assert.equal(capturesOf(f).at(-1)?.outcome, "timed_out");
    assert.equal(capturesOf(f).at(-1)?.exit_code, null);
  }
  const pids = pidsIn(f, "capture-pids");
  assert.equal(pids.length, 8);
  assert.ok(await allEnded(pids), `still running: ${pids.filter(isRunning).join(" ")}`);
});

test("LAUNCH_CAPTURE_TIMEOUT_MS that is not a positive integer up to 2147483647 falls back to 570000 ms", () => {
  const f = capturing(`sleep 0.3\n${WRITE_PNG}`);
  for (const value of ["0", "abc", "1.5", "2147483648"]) {
    rewriteLaunch(f, (stored) => ({ ...stored, captures: [] }));
    assert.equal(succeeded(f, { LAUNCH_CAPTURE_TIMEOUT_MS: value }).decision, "execute", value);
  }
});

test("an existing output and its three sibling paths move to .stale- names with their contents, and the capture then succeeds", () => {
  const f = capturing();
  const output = outputPathOf(f, 1);
  mkdirSync(output);
  writeFileSync(join(output, "old.png"), "old output");
  mkdirSync(`${output}.artifacts`);
  writeFileSync(join(`${output}.artifacts`, "trace.zip"), "old artifacts");
  writeFileSync(`${output}.config.mjs`, "old config");
  writeFileSync(`${output}.report.json`, "old report");
  assert.equal(succeeded(f).output, output);
  assert.equal(readFileSync(join(f.logs, "capture-listing"), "utf8"), "");
  const stale = readdirSync(dirname(output)).filter((name) => name.startsWith(basename(output)) && name.includes(".stale-"));
  const staleOf = (suffix: string): string => {
    const found = stale.find((name) => name.startsWith(`${basename(output)}${suffix}.stale-`));
    assert.ok(found, `${suffix} in ${stale.join(" ")}`);
    return join(dirname(output), found);
  };
  assert.equal(stale.length, 4);
  assert.equal(readFileSync(join(staleOf(""), "old.png"), "utf8"), "old output");
  assert.equal(readFileSync(join(staleOf(".artifacts"), "trace.zip"), "utf8"), "old artifacts");
  assert.equal(readFileSync(staleOf(".config.mjs"), "utf8"), "old config");
  assert.equal(readFileSync(staleOf(".report.json"), "utf8"), "old report");
});

test("launch.ts ended by SIGTERM during a capture exits 143 with nothing on stdout, ends the adapter and its child, and keeps captures", async () => {
  const f = capturing('echo $$ >> "$LOGS/capture-pids"\nsleep 60 &\necho $! >> "$LOGS/capture-pids"\nwait\n');
  const text = launchFile(f);
  const result = await signalWhileCommandWaits(f, ["capture", "--worktree", worktreeOf(f)], "capture-pids", 2);
  assert.equal(result.code, 143);
  assert.equal(result.stdout, "");
  assert.deepEqual(result.survivors, [], `still running: ${result.survivors.join(" ")}`);
  assert.equal(launchFile(f), text);
});

test("without LAUNCH_CAPTURE_ADAPTER the bundled adapter runs, and a repository whose @playwright/test cannot be resolved stops with capture-unavailable from exit 78", () => {
  const f = capturing();
  writeChecked(f, ".gitignore", "node_modules/\n");
  const shadow = join(worktreeOf(f), "node_modules", "@playwright", "test");
  mkdirSync(shadow, { recursive: true });
  writeFileSync(join(shadow, "package.json"), `${JSON.stringify({ name: "@playwright/test", exports: {} })}\n`);
  const out = assertStopped(captureAt(f, { LAUNCH_CAPTURE_ADAPTER: "" }), "capture-unavailable");
  assert.equal(out.exit_code, 78);
  assert.equal(callCount(f), 0);
  assert.ok(String(out.log_tail).includes("Target Playwright is unavailable"), String(out.log_tail));
  assert.equal(capturesOf(f).at(-1)?.outcome, "unavailable");
});

test("capture with a flag other than --worktree prints the usage on stderr, nothing on stdout, and exits 2", () => {
  const f = capturing();
  const result = run(f, ["capture", "--worktree", worktreeOf(f), "--model", "x"]);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /^usage: /);
  assert.equal(callCount(f), 0);
});

test("a passed capture installs its media into capture-media in place of the earlier contents, and records the files and the installed tree", () => {
  const f = capturing();
  writeChecked(f, "capture-media/old.png", PNG);
  const out = succeeded(f);
  assert.deepEqual(Object.keys(out), PASSED_FIELDS);
  assert.deepEqual(listingOf(f, "capture-media"), ["list.png"]);
  assert.deepEqual(readFileSync(join(worktreeOf(f), "capture-media/list.png")), PNG);
  const sha256 = createHash("sha256").update(PNG).digest("hex");
  assert.deepEqual(out.files, [{ name: "list.png", size: PNG.length, sha256 }]);
  const [record] = capturesOf(f);
  assert.deepEqual(Object.keys(record), RECORD_KEYS);
  assert.deepEqual(record.files, out.files);
  assert.equal(record.installed, out.installed);
  assert.match(String(out.installed), /^[0-9a-f]{40}$/);
  assert.notEqual(out.installed, out.tree);
  assert.equal(out.installed, unchangedDecision(f, "reused", 1).tree);
});

test("when the install changes the tree, capture commits the media and runs no command after the commit", () => {
  const f = capturing();
  writeChecked(f, "capture-media/old.png", PNG);
  const before = checkCount(f);
  succeeded(f);
  assert.equal(checkCount(f) - before, 0);
  assert.equal(porcelainOf(f), "");
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^"), recordedBase(f));
});

test("when the install leaves the tree unchanged, capture runs no command after it, installed equals tree, and HEAD stays", () => {
  const f = capturing();
  writeChecked(f, "capture-media/list.png", PNG);
  const head = headOf(f);
  const before = checkCount(f);
  const out = succeeded(f);
  assert.equal(out.installed, out.tree);
  assert.equal(checkCount(f) - before, 0);
  assert.equal(headOf(f), head);
});

test("a passed capture without installed is not the last passed capture, so the capture executes even on its tree", () => {
  const f = capturing();
  const first = succeeded(f);
  rewriteLaunch(f, (stored) => {
    const captures = [...(stored.captures as Record<string, unknown>[])];
    const { installed, ...rest } = captures[captures.length - 1];
    captures[captures.length - 1] = { ...rest, tree: installed };
    return { ...stored, captures };
  });
  assert.equal(first.installed, capturesOf(f).at(-1)?.tree);
  const out = succeeded(f);
  assert.equal(out.decision, "execute");
  assert.equal(out.n, 2);
});

test("a passed capture without installed is not the last passed capture, so a .md-only change from the base is not_required", () => {
  const f = capturing();
  succeeded(f);
  rmSync(join(worktreeOf(f), "capture-media"), { recursive: true, force: true });
  rmSync(join(worktreeOf(f), SCREEN));
  writeChecked(f, "notes.md", "notes\n");
  rewriteLaunch(f, (stored) => {
    const captures = [...(stored.captures as Record<string, unknown>[])];
    const { installed, ...rest } = captures[captures.length - 1];
    captures[captures.length - 1] = { ...rest, tree: installed };
    return { ...stored, captures };
  });
  unchangedDecision(f, "not_required");
});

test("an empty output stops with invalid-capture, records invalid_media without files or installed, leaves capture-media, and runs no command after it", () => {
  const f = capturing("exit 0\n");
  writeChecked(f, "capture-media/old.png", PNG);
  const before = checkCount(f);
  const out = assertStopped(captureAt(f), "invalid-capture");
  assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
  assert.equal(out.detail, `The capture output ${outputPathOf(f, 1)} was not installed: Capture succeeded without required media`);
  const [record] = capturesOf(f);
  assert.equal(record.outcome, "invalid_media");
  assert.deepEqual(Object.keys(record), FAILED_RECORD_KEYS);
  assert.deepEqual(listingOf(f, "capture-media"), ["old.png"]);
  assert.equal(checkCount(f) - before, 0);
});

test("media whose first bytes do not match the extension stop with invalid-capture naming the file", () => {
  const f = capturing('echo "not a png file" > "$last/list.png"\nexit 0\n');
  const out = assertStopped(captureAt(f), "invalid-capture");
  assert.ok(String(out.detail).includes("list.png"), String(out.detail));
  assert.equal(capturesOf(f).at(-1)?.outcome, "invalid_media");
});

test("a capture-media directory git ignores stops with capture-media-ignored and records media_ignored", () => {
  const f = capturing();
  writeChecked(f, ".gitignore", "capture-media/\n");
  const out = assertStopped(captureAt(f), "capture-media-ignored");
  assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
  assert.equal(out.detail, `git ignores the capture destination capture-media in ${worktreeOf(f)}, so the media would not be in the reviewed tree.`);
  assert.equal(capturesOf(f).at(-1)?.outcome, "media_ignored");
});

test("an install result that cannot be read stops with invalid-capture whose detail ends with the unreadable result sentence", () => {
  const f = capturing('rmdir "$last"\nexit 0\n');
  const out = assertStopped(captureAt(f), "invalid-capture");
  assert.deepEqual(Object.keys(out), STOPPED_AFTER_START);
  assert.ok(String(out.detail).endsWith("Could not get the media install result."), String(out.detail));
  assert.equal(capturesOf(f).at(-1)?.outcome, "invalid_media");
});

const INSTALLED = "capture-media/: capture-media/list.png";

const FIRST_EARLIER_KEY = '{"key":"1-self-1"';

function assertBothPrompts(f: Fixture, check: (stdin: string, name: string) => void): void {
  for (const name of ["self", "independent"]) check(callOf(f, name).stdin, name);
}

function reviewed(f: Fixture): Record<string, unknown> {
  const result = review(f);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const out = outputOf(result);
  assert.equal(out.ok, true);
  return out;
}

test("review stops with not-captured naming the current tree, starts no review, and keeps launch.json, before any capture and after a screen change following a passed capture", () => {
  const f = capturing();
  fakeReviewer(f, CLEAN);
  const arrangements: [string, () => void][] = [
    ["no capture", () => {}],
    [
      "a screen change after a passed capture",
      () => {
        succeeded(f);
        writeChecked(f, SCREEN, "changed\n");
      },
    ],
  ];
  for (const [label, arrange] of arrangements) {
    arrange();
    const text = launchFile(f);
    const out = assertStopped(review(f), "not-captured");
    assert.equal(
      out.detail,
      `The change in the working tree ${treeHash(worktreeOf(f))} of ${worktreeOf(f)} touches capture-related files and has not been captured. Call capture, then review again.`,
      label,
    );
    assert.equal(launchFile(f), text, label);
    assert.deepEqual(reviewCallsOf(f), [], label);
  }
});

test("after a passed capture, review succeeds and both prompts carry the captured paragraph listing the installed media", () => {
  const f = capturing();
  succeeded(f);
  fakeReviewer(f, CLEAN);
  reviewed(f);
  assertBothPrompts(f, (stdin, name) => {
    assertIncludesAll(stdin, [INSTALLED], name);
    assert.ok(!stdin.includes("This repository configures a capture"), `${name}: ${stdin}`);
    assert.ok(!stdin.includes("no capture-related file changed"), `${name}: ${stdin}`);
  });
});

test("when only a .md file changed after a passed capture, the captured paragraph says no capture-related file changed", () => {
  const f = capturing();
  succeeded(f);
  writeChecked(f, "notes.md", "notes\n");
  fakeReviewer(f, CLEAN);
  reviewed(f);
  assertBothPrompts(f, (stdin, name) => assertIncludesAll(stdin, [INSTALLED, "no capture-related file changed"], name));
});

test("when the change touches no capture-related file, review succeeds and both prompts carry the not-captured paragraph naming capture-media and the base of launch.json", () => {
  const f = capturing(WRITE_PNG, PLAYWRIGHT_LAYOUT, "echo notes > notes.md\n");
  fakeReviewer(f, CLEAN);
  reviewed(f);
  assertBothPrompts(f, (stdin, name) => {
    const marker = stdin.indexOf("did not capture this change");
    assert.ok(marker >= 0, `${name}: ${stdin}`);
    assertIncludesAll(stdin.slice(marker), ["touches no capture-related file", "capture-media/", `commit ${recordedBase(f)}`], name);
  });
});

test("with a screen change and no Playwright config file, review does not stop with not-captured, and both prompts say that launch.ts did not capture", () => {
  const f = capturing(WRITE_PNG, {});
  fakeReviewer(f, CLEAN);
  reviewed(f);
  assertBothPrompts(f, (stdin, name) => assertIncludesAll(stdin, ["touches capture-related files", NO_PLAYWRIGHT_MARKER], name));
  assert.equal(callCount(f), 0);
});

test("in a round that judges earlier findings, the captured paragraph sits before the earlier findings", () => {
  const f = capturing();
  succeeded(f);
  fakeReviewer(f, REJECTED);
  assert.equal(reviewed(f).verdict, "rejected");
  fakeReviewer(f, BOTH_OPEN);
  reviewed(f);
  assertBothPrompts(f, (stdin, name) => {
    const installed = stdin.indexOf(INSTALLED);
    assert.ok(installed >= 0, `${name}: ${stdin}`);
    assert.ok(installed < stdin.indexOf(FIRST_EARLIER_KEY), `${name}: ${stdin}`);
  });
});

test("when the install changes the tree and HEAD is a commit on the base, capture amends HEAD so its parent stays the base and its tree is the installed tree", () => {
  const f = capturing();
  writeChecked(f, "capture-media/old.png", PNG);
  const out = succeeded(f);
  assert.notEqual(out.installed, out.tree);
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^"), recordedBase(f));
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^{tree}"), out.installed);
  assert.equal(subjectOf(f), "change");
  assert.equal(porcelainOf(f), "");
});

test("when the install changes the tree and HEAD is the published commit, capture adds one commit titled with the Issue title and number", () => {
  const f = capturing();
  const publishedCommit = publishedAtHead(f);
  const out = succeeded(f);
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^"), publishedCommit);
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^{tree}"), out.installed);
  assert.equal(subjectOf(f), `${FEATURE_TITLE} (#${ISSUE})`);
  assert.equal(porcelainOf(f), "");
});

test("a commit refused by a hook stops with commit-failed and the git output on one line, keeps the passed record and HEAD, and runs no command after it", () => {
  const f = capturing();
  refusingCommits(f);
  const head = headOf(f);
  const before = checkCount(f);
  const out = assertStopped(captureAt(f), "commit-failed");
  assert.deepEqual(Object.keys(out), ["action", "ok", "tree", "n", "output", "files", "installed", "reason", "detail"]);
  assert.ok(String(out.detail).includes("pre-commit refused the media second line"), String(out.detail));
  assert.ok(!String(out.detail).includes("\n"), String(out.detail));
  const [record] = capturesOf(f);
  assert.equal(record.outcome, "passed");
  assert.equal(record.installed, out.installed);
  assert.equal(headOf(f), head);
  assert.equal(checkCount(f) - before, 0);
});

for (const [reason, reply] of [
  ["issue-unreadable", null],
  ["requirements-changed", { ...ISSUE_REPLY, body: "changed after the agreement" }],
] as const) {
  test(`when the Issue title is needed for the commit and the Issue gives ${reason}, capture stops with ${reason}, keeps the passed record, and commits nothing`, () => {
    const f = capturing();
    const head = publishedAtHead(f);
    fakeGh(f, reply);
    const before = checkCount(f);
    const out = assertStopped(captureAt(f), reason);
    const [record] = capturesOf(f);
    assert.equal(record.outcome, "passed");
    assert.equal(record.installed, out.installed);
    assert.equal(headOf(f), head);
    assert.notEqual(porcelainOf(f), "");
    assert.equal(checkCount(f) - before, 0);
  });
}

test("when HEAD is a commit on the base, capture amends without reading the Issue", () => {
  const f = capturing();
  writeChecked(f, "src.ts", "change\n");
  fakeGh(f, null);
  succeeded(f);
  assert.equal(subjectOf(f), "change");
  assert.equal(git(worktreeOf(f), "rev-parse", "HEAD^"), recordedBase(f));
});
