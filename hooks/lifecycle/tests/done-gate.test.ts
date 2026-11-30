/// <reference types="node" />
import assert from "node:assert/strict";
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  CHECK_FILE,
  CONFIG_FILE,
  checkCommand,
  GATE_DIR_NAME,
  treeHash,
} from "../../_lib/gate_record.ts";
import { git, isolatedEnv } from "../../_lib/tests/_hook-harness.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GATE = path.join(HERE, "..", "done_gate.ts");

function repo(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "done-gate-")));
  git(dir, "init", "-q");
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), content);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--no-verify", "--allow-empty", "-m", "fixture");
  return dir;
}

function gate(cwd: string, ...args: string[]): SpawnSyncReturns<string> {
  return gateWithEnv(cwd, {}, ...args);
}

function gateWithEnv(cwd: string, extra: Record<string, string>, ...args: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [GATE, ...args], {
    cwd,
    env: { ...isolatedEnv(), ...extra },
    encoding: "utf8",
    timeout: 60_000,
  });
}

function gateDir(cwd: string): string {
  return git(cwd, "rev-parse", "--path-format=absolute", "--git-path", GATE_DIR_NAME).trim();
}

function readRecordFile(cwd: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(gateDir(cwd), name), "utf8"));
}

function snapshot(cwd: string): string {
  const dir = gateDir(cwd);
  const files = readdirSync(dir)
    .sort()
    .map((name) => `${name}\n${readFileSync(path.join(dir, name), "utf8")}`);
  return `${files.join("\n---\n")}\n===\n${git(cwd, "status", "--porcelain")}`;
}

test("on copies check from .dotagents.json and records mode record, and --mode enforce records mode enforce", () => {
  const dir = repo({ ".dotagents.json": '{"check": ["sh", "-c", "exit 0"]}' });

  const plain = gate(dir, "on");
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(readRecordFile(dir, CONFIG_FILE), {
    check: ["sh", "-c", "exit 0"],
    mode: "record",
  });

  const enforce = gate(dir, "on", "--mode", "enforce");
  assert.equal(enforce.status, 0, enforce.stderr);
  assert.deepEqual(readRecordFile(dir, CONFIG_FILE), {
    check: ["sh", "-c", "exit 0"],
    mode: "enforce",
  });
});

test("check runs the command that on copied, not one written into .dotagents.json afterwards", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 3"}' });
  assert.equal(gate(dir, "on").status, 0);
  writeFileSync(path.join(dir, ".dotagents.json"), '{"check": "exit 0"}');
  git(dir, "commit", "-q", "--no-verify", "-am", "rewrite check");

  assert.equal(gate(dir, "check").status, 3);
});

test("on exits 2 and creates no record when .dotagents.json is missing, is not JSON, carries a check of the wrong shape, or --mode names an unknown mode", () => {
  const cases: Array<[string, Record<string, string>, string[]]> = [
    ["missing .dotagents.json", { "tracked.txt": "one\n" }, []],
    ["not JSON", { ".dotagents.json": "{check: exit 0" }, []],
    ["check is a number", { ".dotagents.json": '{"check": 42}' }, []],
    ["check is an empty string", { ".dotagents.json": '{"check": ""}' }, []],
    ["check is an empty array", { ".dotagents.json": '{"check": []}' }, []],
    ["check is absent", { ".dotagents.json": '{"setup": "exit 0"}' }, []],
    ["unknown mode", { ".dotagents.json": '{"check": "exit 0"}' }, ["--mode", "block"]],
  ];
  for (const [label, files, args] of cases) {
    const dir = repo(files);
    const result = gate(dir, "on", ...args);
    assert.equal(result.status, 2, `${label}: expected exit 2, got ${result.status}`);
    assert.match(result.stderr, /\S/, `${label}: no reason on stderr`);
    assert.equal(existsSync(gateDir(dir)), false, `${label}: the record directory was created`);
  }
});

test("a check is accepted only as a non-empty shell string or a non-empty argv array of strings", () => {
  assert.equal(checkCommand("exit 0"), "exit 0");
  assert.deepEqual(checkCommand(["sh", "-c", "exit 0"]), ["sh", "-c", "exit 0"]);
  for (const value of ["", "  ", [], [""], ["sh", 1], 42, null, undefined, { cmd: "exit 0" }]) {
    assert.equal(checkCommand(value), null, `${JSON.stringify(value)} must be rejected`);
  }
});

test("check runs a shell string and an argv array and exits with the exit code of the command it ran", () => {
  const cases: Array<[string, number]> = [
    ['"exit 0"', 0],
    ['"exit 3"', 3],
    ['["sh", "-c", "exit 0"]', 0],
    ['["sh", "-c", "exit 3"]', 3],
  ];
  for (const [check, expected] of cases) {
    const dir = repo({ ".dotagents.json": `{"check": ${check}}` });
    assert.equal(gate(dir, "on").status, 0);
    const result = gate(dir, "check");
    assert.equal(result.status, expected, `check ${check}: ${result.stderr}`);
    assert.equal(readRecordFile(dir, CHECK_FILE).exitCode, expected);
  }
});

test("status prints done and exits 0 after a passing check, and exits 1 telling to run check after a failing one", () => {
  const passing = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(passing, "on");
  gate(passing, "check");
  const done = gate(passing, "status");
  assert.equal(done.status, 0, done.stdout);
  assert.equal(done.stdout, "done\n");

  const failing = repo({ ".dotagents.json": '{"check": "exit 3"}' });
  gate(failing, "on");
  gate(failing, "check");
  const notDone = gate(failing, "status");
  assert.equal(notDone.status, 1);
  assert.match(notDone.stdout, /exited 3/);
  assert.match(notDone.stdout, /done_gate\.ts check/);

  const unchecked = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(unchecked, "on");
  const noRecord = gate(unchecked, "status");
  assert.equal(noRecord.status, 1);
  assert.match(noRecord.stdout, /No check result/);
  assert.match(noRecord.stdout, /done_gate\.ts check/);
});

test("after a passing check, a tracked edit or a new untracked file makes status exit 1, and a file .gitignore excludes leaves it at 0", () => {
  const dir = repo({
    ".dotagents.json": '{"check": "exit 0"}',
    ".gitignore": "*.log\n",
    "tracked.txt": "one\n",
  });
  gate(dir, "on");
  assert.equal(gate(dir, "check").status, 0);

  writeFileSync(path.join(dir, "tracked.txt"), "two\n");
  const edited = gate(dir, "status");
  assert.equal(edited.status, 1);
  assert.match(edited.stdout, /working tree changed/);
  assert.match(edited.stdout, /done_gate\.ts check/);
  writeFileSync(path.join(dir, "tracked.txt"), "one\n");
  assert.equal(gate(dir, "status").status, 0, "restoring the tracked file must restore done");

  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  assert.equal(gate(dir, "status").status, 1);
  rmSync(path.join(dir, "new.txt"));
  assert.equal(gate(dir, "status").status, 0);

  writeFileSync(path.join(dir, "build.log"), "ignored\n");
  const ignored = gate(dir, "status");
  assert.equal(ignored.status, 0, ignored.stdout);
});

test("after a passing check, editing a tracked file that .gitignore also matches makes status exit 1", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', ".gitignore": "*.log\n" });
  writeFileSync(path.join(dir, "forced.log"), "one\n");
  git(dir, "add", "-f", "forced.log");
  git(dir, "commit", "-q", "--no-verify", "-m", "force-add");
  gate(dir, "on");
  assert.equal(gate(dir, "check").status, 0);
  assert.equal(gate(dir, "status").status, 0);

  writeFileSync(path.join(dir, "forced.log"), "two\n");
  assert.equal(gate(dir, "status").status, 1);
});

test("a check that edits a tracked file and exits 0 makes check exit 1 saying it modified the tree, and status exit 1", () => {
  const dir = repo({
    ".dotagents.json": '{"check": "printf x >> tracked.txt"}',
    "tracked.txt": "one\n",
  });
  gate(dir, "on");
  const result = gate(dir, "check");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /modified the working tree/);
  assert.equal(gate(dir, "status").status, 1);
});

test("status leaves every file in the record directory and the git status --porcelain output unchanged, both when done and when not", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "tracked.txt": "one\n" });
  gate(dir, "on");
  gate(dir, "check");

  const doneBefore = snapshot(dir);
  assert.equal(gate(dir, "status").status, 0);
  assert.equal(snapshot(dir), doneBefore);

  writeFileSync(path.join(dir, "tracked.txt"), "two\n");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const notDoneBefore = snapshot(dir);
  assert.equal(gate(dir, "status").status, 1);
  assert.equal(snapshot(dir), notDoneBefore);
});

test("check and status exit 2 before on, and off removes the record directory so status exits 2 again", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  assert.equal(gate(dir, "check").status, 2);
  assert.equal(gate(dir, "status").status, 2);

  gate(dir, "on");
  gate(dir, "check");
  assert.equal(gate(dir, "status").status, 0);

  assert.equal(gate(dir, "off").status, 0);
  assert.equal(existsSync(gateDir(dir)), false);
  assert.equal(gate(dir, "status").status, 2);
  assert.equal(gate(dir, "off").status, 0, "off with no record directory must still exit 0");
});

test("a second worktree does not see the passing record of the first, and status there exits 2", () => {
  const first = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(first, "on");
  gate(first, "check");
  assert.equal(gate(first, "status").status, 0);

  const second = path.join(realpathSync(mkdtempSync(path.join(tmpdir(), "done-gate-wt-"))), "wt");
  git(first, "worktree", "add", "-q", "--detach", second);

  assert.notEqual(gateDir(second), gateDir(first));
  assert.equal(gate(second, "status").status, 2);
  assert.equal(gate(first, "status").status, 0);
});

test("outside a git working tree and with an unknown or missing action, the gate exits 2 with a one-line reason", () => {
  const outside = realpathSync(mkdtempSync(path.join(tmpdir(), "done-gate-outside-")));
  const result = spawnSync(process.execPath, [GATE, "status"], {
    cwd: outside,
    env: isolatedEnv({ GIT_CEILING_DIRECTORIES: path.dirname(outside) }),
    encoding: "utf8",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^[^\n]+\n$/);

  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  for (const args of [["nope"], [], ["toString"]]) {
    const unknown = gate(dir, ...args);
    assert.equal(unknown.status, 2, `${JSON.stringify(args)}`);
    assert.match(unknown.stderr, /^[^\n]+\n$/);
  }
});

function outsideDir(): string {
  return realpathSync(mkdtempSync(path.join(tmpdir(), "done-gate-outside-")));
}

function stopHook(input: string, cwd: string = outsideDir()): Record<string, unknown> {
  const result = spawnSync(process.execPath, [GATE, "stop"], {
    cwd,
    env: isolatedEnv({ GIT_CEILING_DIRECTORIES: path.dirname(cwd) }),
    input,
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(result.status, 0, `stop exited ${result.status}: ${result.stderr}`);
  const output: unknown = JSON.parse(result.stdout);
  assert.ok(
    typeof output === "object" && output !== null && !Array.isArray(output),
    `stop stdout is not one JSON object: ${result.stdout}`,
  );
  return output as Record<string, unknown>;
}

function stopEvent(cwd: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    session_id: "session-1",
    cwd,
    background_tasks: [],
    stop_hook_active: false,
    ...extra,
  });
}

function stopLog(cwd: string): Array<Record<string, unknown>> {
  const file = path.join(gateDir(cwd), "stop-log.jsonl");
  if (!existsSync(file)) {
    return [];
  }
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));
}

test("stop prints {} and appends nothing for stdin that is not a JSON object, a cwd outside git, a repo without on, and a non-empty background_tasks", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  assert.equal(gate(dir, "on").status, 0);
  const notOn = repo({ ".dotagents.json": '{"check": "exit 0"}' });

  assert.deepEqual(stopHook("not json", dir), {});
  assert.deepEqual(stopHook("[]", dir), {});
  assert.deepEqual(stopHook(stopEvent(outsideDir())), {});
  assert.deepEqual(stopHook(stopEvent(notOn)), {});
  assert.deepEqual(stopHook(stopEvent(dir, { background_tasks: [1] })), {});

  assert.equal(existsSync(gateDir(notOn)), false, "stop created a record directory in a repo without on");
  assert.deepEqual(stopLog(dir), []);
  assert.deepEqual(stopHook(stopEvent(dir)), {});
  assert.equal(stopLog(dir).length, 1, "an empty background_tasks must reach the gate");
});

test("in mode record, stop prints {} and appends one line saying done after a passing check, and one saying not done with reason no-record before any check", () => {
  const passing = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(passing, "on");
  assert.equal(gate(passing, "check").status, 0);
  assert.deepEqual(stopHook(stopEvent(passing)), {});
  const [done, ...restDone] = stopLog(passing);
  assert.deepEqual(restDone, []);
  assert.equal(typeof done.at, "string");
  assert.deepEqual(
    { session_id: done.session_id, tree: done.tree, done: done.done, reason: done.reason },
    { session_id: "session-1", tree: treeHash(passing), done: true, reason: undefined },
  );

  const unchecked = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(unchecked, "on");
  assert.deepEqual(stopHook(stopEvent(unchecked)), {});
  const [notDone, ...restNotDone] = stopLog(unchecked);
  assert.deepEqual(restNotDone, []);
  assert.equal(typeof notDone.at, "string");
  assert.deepEqual(
    { session_id: notDone.session_id, tree: notDone.tree, done: notDone.done, reason: notDone.reason },
    { session_id: "session-1", tree: treeHash(unchecked), done: false, reason: "no-record" },
  );
});

test("in mode enforce, stop prints {} after a passing check and blocks with the text status prints once the tree changes", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on", "--mode", "enforce");
  assert.equal(gate(dir, "check").status, 0);
  assert.deepEqual(stopHook(stopEvent(dir)), {});

  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const blocked = stopHook(stopEvent(dir));
  const status = gate(dir, "status");
  assert.equal(status.status, 1);
  assert.deepEqual(blocked, { decision: "block", reason: status.stdout.replace(/\n$/, "") });
  assert.deepEqual(stopLog(dir), [], "mode enforce must not append to stop-log.jsonl");
});

test("in mode enforce, the same not-done event blocks 8 stops, allows the 9th with a systemMessage and no decision, and blocks the 10th again", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on", "--mode", "enforce");
  const event = stopEvent(dir);

  for (let call = 1; call <= 8; call++) {
    assert.equal(stopHook(event).decision, "block", `call ${call}`);
  }
  const ninth = stopHook(event);
  assert.equal(ninth.decision, undefined);
  assert.equal(typeof ninth.systemMessage, "string");
  assert.equal(stopHook(event).decision, "block", "call 10");
});

test("in mode enforce, a new check exit code or a new file restarts the count, so the next stop blocks and 8 stops block before one is allowed", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 3"}' });
  gate(dir, "on", "--mode", "enforce");
  const event = stopEvent(dir);
  const blockRun = (label: string, calls: number) => {
    for (let call = 1; call <= calls; call++) {
      assert.equal(stopHook(event).decision, "block", `${label} call ${call}`);
    }
  };

  blockRun("no record", 8);
  assert.equal(gate(dir, "check").status, 3);
  blockRun("after check exited 3", 8);
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  blockRun("after a new file", 8);
  const allowed = stopHook(event);
  assert.equal(allowed.decision, undefined);
  assert.equal(typeof allowed.systemMessage, "string");
});

test("stop leaves the tree hash and git status --porcelain unchanged in mode record and in mode enforce", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "tracked.txt": "one\n" });
  writeFileSync(path.join(dir, "tracked.txt"), "two\n");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const before = { tree: treeHash(dir), porcelain: git(dir, "status", "--porcelain") };
  const current = () => ({ tree: treeHash(dir), porcelain: git(dir, "status", "--porcelain") });

  gate(dir, "on");
  assert.deepEqual(stopHook(stopEvent(dir)), {});
  assert.equal(stopLog(dir).length, 1);
  assert.deepEqual(current(), before);

  gate(dir, "on", "--mode", "enforce");
  assert.equal(stopHook(stopEvent(dir)).decision, "block");
  assert.deepEqual(current(), before);
});

test("running on again after a passing check makes status exit 1 and leaves stop-log.jsonl as it was", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on");
  assert.equal(gate(dir, "check").status, 0);
  stopHook(stopEvent(dir));
  const logFile = path.join(gateDir(dir), "stop-log.jsonl");
  const log = readFileSync(logFile, "utf8");
  assert.notEqual(log, "");

  assert.equal(gate(dir, "on").status, 0);
  assert.equal(gate(dir, "status").status, 1);
  assert.equal(readFileSync(logFile, "utf8"), log);
});

test("when stop cannot write its record, it prints {} and one stderr line and exits 0", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on");
  mkdirSync(path.join(gateDir(dir), "stop-log.jsonl"));
  const result = spawnSync(process.execPath, [GATE, "stop"], {
    cwd: dir,
    env: isolatedEnv(),
    input: stopEvent(dir),
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "{}\n");
  assert.match(result.stderr, /^[^\n]+\n$/);
});

test("on records only check and mode from .dotagents.json, and exits 2 for a repeated --mode, a --mode without a value, or any other flag", () => {
  const dir = repo({
    ".dotagents.json": JSON.stringify({ remote: "origin", baseBranch: "main", setup: "exit 0", check: "exit 0" }),
  });
  assert.equal(gate(dir, "on", "--mode", "enforce").status, 0);
  assert.deepEqual(readRecordFile(dir, CONFIG_FILE), { check: "exit 0", mode: "enforce" });

  for (const args of [["--mode"], ["--mode", "record", "--mode", "record"], ["--require", "red"]]) {
    assert.equal(gate(dir, "on", ...args).status, 2, JSON.stringify(args));
  }
});

test("check exits 1 and records exit code 1 when its argv command cannot start", () => {
  const dir = repo({ ".dotagents.json": '{"check": ["no-such-binary-xyz"]}' });
  assert.equal(gate(dir, "on").status, 0);
  const result = gate(dir, "check");
  assert.equal(result.status, 1, result.stderr);
  assert.equal(readRecordFile(dir, CHECK_FILE).exitCode, 1);
});

test("check passes a check that reads a new untracked file from the index, and status prints done", () => {
  const dir = repo({ ".dotagents.json": '{"check": "git ls-files --error-unmatch new.txt"}' });
  gate(dir, "on");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");

  const result = gate(dir, "check");
  assert.equal(result.status, 0, result.stderr);
  const status = gate(dir, "status");
  assert.equal(status.stdout, "done\n");
});

test("after check, a new untracked file shows as intent-to-add and nothing is staged", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");

  assert.equal(gate(dir, "check").status, 0);
  const line = git(dir, "status", "--porcelain")
    .split("\n")
    .find((entry) => entry.endsWith("new.txt"));
  assert.equal(line, " A new.txt");
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
});

test("check leaves an edit to a tracked file unstaged", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "tracked.txt": "one\n" });
  gate(dir, "on");
  writeFileSync(path.join(dir, "tracked.txt"), "two\n");

  assert.equal(gate(dir, "check").status, 0);
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
});

test("check leaves a file .gitignore excludes out of the index and puts a new file in a subdirectory into it", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', ".gitignore": "*.log\n" });
  gate(dir, "on");
  writeFileSync(path.join(dir, "build.log"), "ignored\n");
  mkdirSync(path.join(dir, "sub", "deeper"), { recursive: true });
  writeFileSync(path.join(dir, "sub", "deeper", "nested.txt"), "untracked\n");

  assert.equal(gate(dir, "check").status, 0);
  const indexed = git(dir, "ls-files").split("\n");
  assert.equal(indexed.includes("build.log"), false);
  assert.equal(indexed.includes("sub/deeper/nested.txt"), true);
});

test("check run twice in a row with a new untracked file exits 0 both times", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");

  const first = gate(dir, "check");
  assert.equal(first.status, 0, first.stderr);
  const second = gate(dir, "check");
  assert.equal(second.status, 0, second.stderr);
});

test("when untracked files cannot be marked intent-to-add, check exits 2 with one stderr line, does not run the check and leaves check.json as it was", () => {
  const dir = repo({ ".dotagents.json": '{"check": "touch ran.marker"}', ".gitignore": "*.marker\n" });
  gate(dir, "on");
  assert.equal(gate(dir, "check").status, 0);
  rmSync(path.join(dir, "ran.marker"));
  const recordBefore = readFileSync(path.join(gateDir(dir), CHECK_FILE), "utf8");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const lock = path.resolve(dir, git(dir, "rev-parse", "--git-path", "index.lock").trim());
  writeFileSync(lock, "");

  const result = gate(dir, "check");
  rmSync(lock);
  assert.equal(result.status, 2, result.stdout);
  assert.equal(result.stderr, "done_gate: could not mark untracked files as intent-to-add\n");
  assert.equal(existsSync(path.join(dir, "ran.marker")), false);
  assert.equal(readFileSync(path.join(gateDir(dir), CHECK_FILE), "utf8"), recordBefore);
});

test("check leaves the deletion of a tracked file unstaged", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "tracked.txt": "one\n" });
  gate(dir, "on");
  rmSync(path.join(dir, "tracked.txt"));
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");

  assert.equal(gate(dir, "check").status, 0);
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
  const line = git(dir, "status", "--porcelain")
    .split("\n")
    .find((entry) => entry.endsWith("tracked.txt"));
  assert.match(line ?? "", /^ D /);
  assert.equal(git(dir, "ls-files", "new.txt"), "new.txt\n");
});

test("check leaves the index entries of a file with an unresolved merge conflict as they were and marks a new file", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "conflict.txt": "base\n" });
  git(dir, "checkout", "-q", "-b", "other");
  writeFileSync(path.join(dir, "conflict.txt"), "other\n");
  git(dir, "commit", "-q", "--no-verify", "-am", "other side");
  git(dir, "checkout", "-q", "-");
  writeFileSync(path.join(dir, "conflict.txt"), "main\n");
  git(dir, "commit", "-q", "--no-verify", "-am", "main side");
  const merge = spawnSync("git", ["merge", "-q", "other"], { cwd: dir, env: isolatedEnv(), encoding: "utf8" });
  assert.notEqual(merge.status, 0, "the merge must stop on a conflict");
  gate(dir, "on");
  writeFileSync(path.join(dir, "new.txt"), "untracked\n");
  const unmergedBefore = git(dir, "ls-files", "-u");
  assert.notEqual(unmergedBefore, "");

  gate(dir, "check");
  assert.equal(git(dir, "ls-files", "-u"), unmergedBefore);
  assert.equal(git(dir, "ls-files", "new.txt"), "new.txt\n");
});

test("check marks an untracked file whose name contains a space", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}' });
  gate(dir, "on");
  writeFileSync(path.join(dir, "with space.txt"), "untracked\n");

  assert.equal(gate(dir, "check").status, 0);
  assert.equal(git(dir, "ls-files", "with space.txt"), "with space.txt\n");
});

test("with no untracked file, check exits with the exit code of the configured check", () => {
  for (const expected of [0, 3]) {
    const dir = repo({ ".dotagents.json": `{"check": "exit ${expected}"}` });
    gate(dir, "on");
    assert.equal(git(dir, "ls-files", "--others", "--exclude-standard"), "");

    const result = gate(dir, "check");
    assert.equal(result.status, expected, result.stderr);
    assert.equal(readRecordFile(dir, CHECK_FILE).exitCode, expected);
  }
});

test("an untracked file named * is marked by name only and leaves the deletion of a tracked file unstaged", () => {
  const dir = repo({ ".dotagents.json": '{"check": "exit 0"}', "tracked.txt": "one\n" });
  gate(dir, "on");
  rmSync(path.join(dir, "tracked.txt"));
  writeFileSync(path.join(dir, "*"), "untracked\n");

  assert.equal(gate(dir, "check").status, 0);
  assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
  assert.equal(git(dir, "ls-files").split("\n").includes("*"), true);
});
