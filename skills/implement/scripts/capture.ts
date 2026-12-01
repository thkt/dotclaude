/// <reference types="node" />
import { spawn } from "node:child_process";
import { lstatSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { treeHash } from "../../../hooks/_lib/gate_record.ts";
import { endGroup } from "./claude-child.ts";
import { agreedIssueOf, commitOntoOf, implementedAt, isPositiveInteger, type Launch, listOf, notDoneOf, objectOf, outputOf, parseObject, type Prepared, type Problem, type Result, runQuiet, stopped, type WorktreeCall, writeLaunch } from "./launch-state.ts";
import { commitMessageOf, NO_PLAYWRIGHT_NOTE } from "./prompts.ts";

export const MEDIA_DIR = "capture-media";

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const ADAPTER = resolve(SCRIPTS, "..", "harness", "scripts", "capture", "capture.ts");
const INSTALLER = resolve(SCRIPTS, "install-media.ts");
const CAPTURE_TIMEOUT_MS = 570_000;
const CAPTURE_KILL_DELAY_MS = 2_000;
const LONGEST_TIMER_MS = 2_147_483_647;
const OUTPUT_SIBLINGS = ["", ".artifacts", ".config.mjs", ".report.json"];
const CONFIG_EXTENSIONS = ["ts", "js", "mts", "mjs", "cts", "cjs"];
const SCREEN_FILE = /\.(tsx|jsx|vue|svelte|astro|html|css|scss|sass|less)$/;
const PLAYWRIGHT_CONFIG = /(^|\/)playwright\.config\.(ts|js|mts|mjs|cts|cjs)$/;
const CAPTURE_SPEC = /(^|\/)capture\.spec\.(ts|js|mts|mjs|cts|cjs)$/;

const REQUIRED_LAYOUT = `launch.ts needs exactly one capture spec in the repository, named capture.spec. followed by one of ${CONFIG_EXTENSIONS.join(", ")}, placed in the directory of a Playwright config file (playwright.config. followed by one of the same extensions) or below it.`;

type PassedCapture = Record<string, unknown> & { installed: string };

export type CaptureDecision = "reused" | "not_required" | "no_playwright" | "execute";

interface CaptureState {
  decision: CaptureDecision;
  failed: Record<string, unknown> | null;
}

export interface CaptureLocation {
  spec: string;
  config: string;
}

interface Shot {
  code: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  text: string;
}

let captureGroup: number | null = null;

const captureTimeoutMs = (): number => {
  const text = process.env.LAUNCH_CAPTURE_TIMEOUT_MS ?? "";
  const value = /^\d+$/.test(text) ? Number(text) : 0;
  return value >= 1 && value <= LONGEST_TIMER_MS ? value : CAPTURE_TIMEOUT_MS;
};

const adapterOf = (): string => {
  const chosen = process.env.LAUNCH_CAPTURE_ADAPTER ?? "";
  return chosen === "" ? ADAPTER : chosen;
};

export const isCaptureRelated = (path: string): boolean =>
  SCREEN_FILE.test(path) || PLAYWRIGHT_CONFIG.test(path) || CAPTURE_SPEC.test(path) || path.startsWith(`${MEDIA_DIR}/`);

export const filesOf = (worktree: string, treeish: string): string[] | null => {
  const listed = runQuiet("git", ["ls-tree", "-r", "--name-only", "-z", treeish], worktree);
  return listed.status === 0 ? listed.stdout.split("\0").filter((path) => path !== "") : null;
};

export const hasPlaywrightConfig = (files: string[]): boolean => files.some((path) => PLAYWRIGHT_CONFIG.test(path));

const touchesCapture = (worktree: string, from: string, to: string): boolean => {
  const diff = runQuiet("git", ["diff-tree", "-r", "--no-renames", "--name-only", "-z", from, to], worktree);
  if (diff.status !== 0) return true;
  return diff.stdout.split("\0").some((path) => path !== "" && isCaptureRelated(path));
};

export const captureLocationOf = (files: string[]): CaptureLocation | { specs: string[] } => {
  const specs = files.filter((path) => CAPTURE_SPEC.test(path));
  if (specs.length !== 1) return { specs };
  const [spec] = specs;
  const present = new Set(files);
  const parts = spec.split("/").slice(0, -1);
  for (let depth = parts.length; depth >= 0; depth -= 1) {
    const prefix = parts.slice(0, depth).map((part) => `${part}/`).join("");
    const config = CONFIG_EXTENSIONS.map((extension) => `${prefix}playwright.config.${extension}`).find((path) => present.has(path));
    if (config !== undefined) return { spec, config };
  }
  return { specs };
};

const layoutFailureOf = (specs: string[]): string => {
  const found = specs.length === 0 ? "launch.ts found no capture spec." : `launch.ts found these capture specs: ${specs.join(", ")}.`;
  const above = specs.length === 1 ? " No directory from the directory of the spec up to the repository root has a Playwright config file." : "";
  return `${found}${above} ${REQUIRED_LAYOUT}`;
};

export const lastPassedOf = (captures: unknown[]): PassedCapture | null => {
  const last = objectOf(captures[captures.length - 1]);
  return last !== null && last.outcome === "passed" && typeof last.installed === "string" ? (last as PassedCapture) : null;
};

export const captureDecisionOf = (worktree: string, base: string, tree: string, passed: PassedCapture | null): CaptureDecision => {
  if (passed?.installed === tree) return "reused";
  if (!touchesCapture(worktree, passed?.installed ?? `${base}^{tree}`, tree)) return passed === null ? "not_required" : "reused";
  const files = filesOf(worktree, tree);
  return files !== null && !hasPlaywrightConfig(files) ? "no_playwright" : "execute";
};

export const captureStateOf = (worktree: string, { gate, stored, launch }: Prepared): CaptureState | null => {
  const tree = treeHash(gate.root);
  if (tree === null) return null;
  const captures = listOf(stored, "captures");
  const decision = captureDecisionOf(worktree, launch.base, tree, lastPassedOf(captures));
  const last = objectOf(captures[captures.length - 1]);
  const unrepaired = decision === "execute" && last !== null && last.outcome === "failed" && last.tree === tree && isPositiveInteger(last.n);
  return { decision, failed: unrepaired ? last : null };
};

const nextCaptureNumber = (captures: unknown[]): number =>
  Math.max(0, ...captures.map((entry) => objectOf(entry)?.n).filter(isPositiveInteger)) + 1;

const setAsideOutput = (output: string): string | null => {
  try {
    const stamp = `${Math.floor(Date.now() / 1000)}-${process.pid}`;
    for (const suffix of OUTPUT_SIBLINGS) {
      const path = `${output}${suffix}`;
      if (lstatSync(path, { throwIfNoEntry: false }) !== undefined) renameSync(path, `${path}.stale-${stamp}`);
    }
    mkdirSync(output);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

const runInGroup = (argv: string[], cwd: string, timeoutMs: number | null): Promise<Shot | { error: string }> =>
  new Promise((done) => {
    const [file, ...args] = argv;
    const child = spawn(file, args, { cwd, stdio: ["ignore", "pipe", "pipe"], detached: true });
    if (typeof child.pid === "number") captureGroup = child.pid;
    let text = "";
    const collect = (chunk: string) => {
      text += chunk;
    };
    child.stdout.setEncoding("utf8").on("data", collect);
    child.stderr.setEncoding("utf8").on("data", collect);
    let started = false;
    child.on("error", (error) => {
      if (started) return;
      captureGroup = null;
      done({ error: error.message });
    });
    child.once("spawn", () => {
      started = true;
      const pid = child.pid as number;
      let timedOut = false;
      let killed: Promise<void> = Promise.resolve();
      const timer = timeoutMs === null ? undefined : setTimeout(() => {
        timedOut = true;
        endGroup(pid, "SIGTERM");
        killed = new Promise((wake) =>
          setTimeout(() => {
            endGroup(pid, "SIGKILL");
            wake();
          }, CAPTURE_KILL_DELAY_MS),
        );
      }, timeoutMs);
      child.once("close", async (code, signal) => {
        clearTimeout(timer);
        await killed;
        captureGroup = null;
        done({ code, signal, timedOut, text });
      });
    });
  });

const logTailOf = (text: string): string => text.replace(/\n+$/, "").split("\n").slice(-80).join("\n").slice(-6000);

const shotOutcomeOf = (shot: Shot, tree: string, after: string | null, timeoutMs: number): { outcome: string; stop: Problem | null } => {
  if (shot.timedOut) {
    return { outcome: "timed_out", stop: { reason: "capture-timeout", detail: `The capture did not end within ${timeoutMs} ms.` } };
  }
  if (shot.code === 78) {
    const detail = "The capture command reported that the capture cannot run here (exit 78).";
    return { outcome: "unavailable", stop: { reason: "capture-unavailable", detail } };
  }
  if (after !== tree) {
    const detail = `The working tree was ${tree} before the capture and ${after} after it. A capture does not write into the checkout.`;
    return { outcome: "source_changed", stop: { reason: "source-changed", detail } };
  }
  if (shot.code !== 0) {
    return { outcome: "failed", stop: { reason: "capture-failed", detail: `The capture command exited ${shot.code ?? shot.signal}.` } };
  }
  return { outcome: "passed", stop: null };
};

const installMedia = (output: string, worktree: string): { files: unknown[] } | { outcome: string; stop: Problem } => {
  const installed = runQuiet(process.execPath, [INSTALLER, output, worktree, MEDIA_DIR], worktree);
  const result = parseObject(installed.stdout ?? "");
  if (result?.ok === true && Array.isArray(result.files)) return { files: result.files };
  if (result?.reason === "ignored") {
    const detail = `git ignores the capture destination ${MEDIA_DIR} in ${worktree}, so the media would not be in the reviewed tree.`;
    return { outcome: "media_ignored", stop: { reason: "capture-media-ignored", detail } };
  }
  const reason = typeof result?.reason === "string" ? result.reason : "Could not get the media install result.";
  return { outcome: "invalid_media", stop: { reason: "invalid-capture", detail: `The capture output ${output} was not installed: ${reason}` } };
};

const commitArgsOf = (worktree: string, launch: Launch, stored: Record<string, unknown>): string[] | Problem => {
  const head = runQuiet("git", ["rev-parse", "HEAD"], worktree);
  if (head.status !== 0) return { reason: "commit-failed", detail: outputOf(head) };
  if (head.stdout.trim() !== commitOntoOf(stored, launch)) return ["commit", "--amend", "--no-edit"];
  const agreed = agreedIssueOf(launch, worktree);
  if (!("found" in agreed)) return agreed;
  return ["commit", "-m", commitMessageOf(launch.issue, agreed.found.title)];
};

const commitMedia = (worktree: string, launch: Launch, stored: Record<string, unknown>): Problem | null => {
  const commitArgs = commitArgsOf(worktree, launch, stored);
  if ("reason" in commitArgs) return commitArgs;
  for (const args of [["add", "-A"], commitArgs]) {
    const ran = runQuiet("git", args, worktree);
    if (ran.status !== 0) return { reason: "commit-failed", detail: outputOf(ran) };
  }
  return null;
};

const takeShot = async (worktree: string, { spec, config }: CaptureLocation, output: string, timeoutMs: number): Promise<Shot | { error: string }> => {
  const adapter = adapterOf();
  if (!statSync(adapter, { throwIfNoEntry: false })?.isFile()) return { error: `The capture adapter ${adapter} does not exist.` };
  const unprepared = setAsideOutput(output);
  if (unprepared !== null) return { error: `The capture output directory ${output} could not be prepared: ${unprepared}` };
  const shot = await runInGroup([process.execPath, adapter, spec, config, output], worktree, timeoutMs);
  return "error" in shot ? { error: `The capture command could not start: ${shot.error}` } : shot;
};

export const capture = async ({ worktree }: WorktreeCall): Promise<Result> => {
  const stop = stopped.bind(null, "capture");

  const prepared = implementedAt(worktree);
  if ("reason" in prepared) return stop(prepared.reason, prepared.detail);
  const { gate, launchPath, stored, launch } = prepared;
  const notDone = notDoneOf(worktree, stored, launch);
  if (notDone !== null) return stop(notDone.reason, notDone.detail);
  const tree = treeHash(gate.root);
  if (tree === null) return stop("capture-unavailable", `The working tree of ${worktree} has no tree id.`);

  const captures = listOf(stored, "captures");
  const passed = lastPassedOf(captures);
  const decision = captureDecisionOf(worktree, launch.base, tree, passed);
  if (decision === "not_required") return { action: "capture", ok: true, decision, tree };
  if (decision === "reused") return { action: "capture", ok: true, decision, tree, n: passed?.n };
  if (decision === "no_playwright") return { action: "capture", ok: true, decision, tree, detail: NO_PLAYWRIGHT_NOTE };
  const files = filesOf(worktree, tree);
  if (files === null) return stop("capture-unavailable", `git could not list the files of the working tree ${tree} of ${worktree}.`);

  const n = nextCaptureNumber(captures);
  const output = `${worktree}-capture-${n}`;
  const record = (outcome: string, exitCode: number | null, logTail: string, extra: Record<string, unknown> = {}) => {
    const entry = { n, tree, output, outcome, exit_code: exitCode, log_tail: logTail, ...extra, at: new Date().toISOString() };
    writeLaunch(launchPath, { ...stored, captures: [...captures, entry] });
    return entry;
  };

  const location = captureLocationOf(files);
  if ("specs" in location) {
    const entry = record("failed", null, layoutFailureOf(location.specs));
    const detail = "launch.ts did not start the capture, because it could not find one capture spec under a Playwright config file.";
    return stop("capture-failed", detail, { tree, n, output, exit_code: entry.exit_code, log_tail: entry.log_tail });
  }

  const timeoutMs = captureTimeoutMs();
  const shot = await takeShot(worktree, location, output, timeoutMs);
  if ("error" in shot) return stop("capture-unavailable", shot.error);

  const exitCode = shot.timedOut ? null : shot.code;
  const stopAfterStart = (outcome: string, { reason, detail }: Problem) => {
    const entry = record(outcome, exitCode, logTailOf(shot.text));
    return stop(reason, detail, { tree, n, output, exit_code: entry.exit_code, log_tail: entry.log_tail });
  };

  const shotResult = shotOutcomeOf(shot, tree, treeHash(gate.root), timeoutMs);
  if (shotResult.stop !== null) return stopAfterStart(shotResult.outcome, shotResult.stop);
  const media = installMedia(output, worktree);
  if ("stop" in media) return stopAfterStart(media.outcome, media.stop);
  const installed = treeHash(gate.root);
  if (installed === null) {
    const detail = `The working tree of ${worktree} has no tree id after the media were installed.`;
    return stopAfterStart("unavailable", { reason: "capture-unavailable", detail });
  }
  const { files: mediaFiles } = media;
  record("passed", exitCode, "", { files: mediaFiles, installed });
  const uncommitted = installed === tree ? null : commitMedia(worktree, launch, stored);
  if (uncommitted !== null) return stop(uncommitted.reason, uncommitted.detail, { tree, n, output, files: mediaFiles, installed });
  return { action: "capture", ok: true, decision, tree, n, output, files: mediaFiles, installed };
};

export const endCapture = () => {
  if (captureGroup !== null) endGroup(captureGroup, "SIGTERM");
};
