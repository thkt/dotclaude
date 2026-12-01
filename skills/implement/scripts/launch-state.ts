/// <reference types="node" />
import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type GateLocation, gateLocation, LAUNCH_FILE, readJson } from "../../../hooks/_lib/gate_record.ts";
import { type Holding } from "./holders.ts";

const DIGEST = /^[0-9a-f]{64}$/;

export const ASSESSED = ["code", "requirements", "tests", "documentation"] as const;

export type Result = Record<string, unknown> & { ok: boolean };

export interface Launch {
  issue: number;
  repository: string;
  branch: string;
  base: string;
  base_branch: string;
  issue_digest: string;
}

export const stopped = (action: string, reason: string, detail: string, extra: Record<string, unknown> = {}): Result => ({
  action,
  ok: false,
  ...extra,
  reason,
  detail,
});

export const oneLine = (text: string): string => text.trim().replace(/\s+/g, " ");

export const outputOf = (run: SpawnSyncReturns<string>): string =>
  oneLine(`${run.stdout ?? ""} ${run.stderr ?? ""} ${run.error?.message ?? ""}`);

export const runQuiet = (file: string, args: string[], cwd: string): SpawnSyncReturns<string> =>
  spawnSync(file, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

export const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

export const objectOf = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

export const parseObject = (text: string): Record<string, unknown> | null => {
  try {
    return objectOf(JSON.parse(text));
  } catch {
    return null;
  }
};

export const isDigest = (value: unknown): value is string => typeof value === "string" && DIGEST.test(value);

export const listOf = (stored: Record<string, unknown>, name: string): unknown[] => (Array.isArray(stored[name]) ? stored[name] : []);

export const writeLaunch = (path: string, value: unknown): void => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

export const gateAt = (worktree: string): GateLocation | null => (existsSync(worktree) ? gateLocation(worktree) : null);

export const isCommandArgv = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string") && value[0].trim() !== "";

const isRepoRelative =(path: unknown): boolean =>
  nonEmpty(path) && !path.startsWith("/") && !path.split("/").includes("..");

export const isCapture = (value: unknown): boolean => {
  if (value === null) return true;
  const capture = objectOf(value);
  return capture !== null && isCommandArgv(capture.command) && isRepoRelative(capture.destination) && typeof capture.required === "boolean";
};

type ViewedIssue = Record<string, unknown> & { title: string; state: string };

export const viewIssue = (issue: number, repository: string, fields: string, cwd: string): ViewedIssue | string => {
  const viewed = runQuiet("gh", ["issue", "view", String(issue), "--repo", repository, "--json", fields], cwd);
  const found = viewed.status === 0 ? parseObject(viewed.stdout) : null;
  if (!found || typeof found.title !== "string" || typeof found.state !== "string") {
    return `gh could not read Issue #${issue} of ${repository}: ${outputOf(viewed)}`;
  }
  return found as ViewedIssue;
};

export const digestOf = ({ title, body, state }: Record<string, unknown>): string =>
  createHash("sha256").update(JSON.stringify([title, body, state])).digest("hex");

export const agreedIssueOf = ({ issue, repository, issue_digest }: Launch, worktree: string): { found: ViewedIssue } | Problem => {
  const found = viewIssue(issue, repository, "title,body,state", worktree);
  if (typeof found === "string") return { reason: "issue-unreadable", detail: found };
  if (digestOf(found) === issue_digest) return { found };
  const detail = `The title, body, or state of Issue #${issue} of ${repository} changed after the agreed version was recorded.`;
  return { reason: "requirements-changed", detail };
};

const publishedCommitOf = (stored: Record<string, unknown>): string | null => {
  const publications = listOf(stored, "publications");
  const published = objectOf(publications[publications.length - 1])?.commit;
  return nonEmpty(published) ? published : null;
};

export const commitOntoOf = (stored: Record<string, unknown>, { base }: Launch): string => publishedCommitOf(stored) ?? base;

export interface HeadShape {
  head: string;
  parents: string[];
}

export const headShapeOf = (worktree: string): HeadShape | string => {
  const listed = runQuiet("git", ["rev-list", "--parents", "-n", "1", "HEAD"], worktree);
  if (listed.status !== 0) return outputOf(listed);
  const [head, ...parents] = listed.stdout.trim().split(/\s+/);
  return nonEmpty(head) ? { head, parents } : `git rev-list printed no commit for HEAD: ${outputOf(listed)}`;
};

export const isStackedOn = ({ head, parents }: HeadShape, onto: string): boolean => head === onto || (parents.length === 1 && parents[0] === onto);

export const uncommittedOf = (worktree: string): string | { unreadable: string } => {
  const status = runQuiet("git", ["status", "--porcelain"], worktree);
  if (status.status !== 0) return { unreadable: outputOf(status) };
  return status.stdout.trim();
};

export type WorktreeState = { done: true } | { done: false; unreadable: boolean; detail: string };

const unreadableOf = (worktree: string, output: string): WorktreeState => ({
  done: false,
  unreadable: true,
  detail: `git could not read the state of the worktree ${worktree}: ${output}`,
});

export const worktreeStateOf = (worktree: string, stored: Record<string, unknown>, launch: Launch): WorktreeState => {
  const uncommitted = uncommittedOf(worktree);
  if (typeof uncommitted !== "string") return unreadableOf(worktree, uncommitted.unreadable);
  if (uncommitted !== "") {
    const short = runQuiet("git", ["status", "--short"], worktree);
    const shown = short.status === 0 ? oneLine(short.stdout) : oneLine(uncommitted);
    return { done: false, unreadable: false, detail: `The worktree ${worktree} has uncommitted changes: ${shown}` };
  }
  const shape = headShapeOf(worktree);
  if (typeof shape === "string") return unreadableOf(worktree, shape);
  const published = publishedCommitOf(stored);
  const onto = published ?? launch.base;
  const { head, parents } = shape;
  if (parents.length === 1 && parents[0] === onto) return { done: true };
  if (published !== null && head === published) return { done: true };
  const detail =
    head === onto
      ? `HEAD of the worktree ${worktree} is ${head}, the commit to stack the change on, so the change is not committed.`
      : `HEAD of the worktree ${worktree} is ${head}, which is neither the commit to stack the change on (${onto}) nor a single commit on top of it.`;
  return { done: false, unreadable: false, detail };
};

export const notDoneOf = (worktree: string, stored: Record<string, unknown>, launch: Launch): Problem | null => {
  const state = worktreeStateOf(worktree, stored, launch);
  return state.done ? null : { reason: "not-done", detail: state.detail };
};

const REMOTE_LINE = /^(\S+)\s+(\S+)\s+\((fetch|push)\)$/;
const GITHUB_URL = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/;
const PUSH_PERMISSIONS = ["ADMIN", "MAINTAIN", "WRITE"];
const BRANCH_NAME = /^\w[\w./-]*$/;

export const REMOTE = "origin";

const remoteRepositoryOf = (repo: string): string | null => {
  const listed = runQuiet("git", ["-C", repo, "remote", "-v"], repo);
  const lines = (listed.status === 0 ? listed.stdout : "")
    .split("\n")
    .map((line) => REMOTE_LINE.exec(line.trim()))
    .filter((match): match is RegExpExecArray => match !== null && match[1] === REMOTE);
  const kinds = new Set(lines.map((match) => match[3]));
  const names = new Set(lines.map((match) => GITHUB_URL.exec(match[2])?.[1]));
  const [name] = names;
  return kinds.has("fetch") && kinds.has("push") && names.size === 1 && name !== undefined ? name : null;
};

export type Problem = { reason: string; detail: string };

export const remoteRepository = (repo: string): { repository: string } | Problem => {
  const host = (process.env.GH_HOST ?? "").trim();
  if (host !== "" && host !== "github.com") {
    return { reason: "gh-host", detail: `GH_HOST points at ${host}. launch.ts handles only github.com.` };
  }
  const repository = remoteRepositoryOf(repo);
  if (repository !== null) return { repository };
  const detail = `The fetch and push URLs of remote ${REMOTE} in ${repo} do not all point at one repository on github.com. Fix the remote.`;
  return { reason: "remote-mismatch", detail };
};

export const remoteProblem = (repo: string, repository: string): Problem | null => {
  const found = remoteRepository(repo);
  if ("reason" in found) return found;
  if (found.repository === repository) return null;
  const detail = `The fetch and push URLs of remote ${REMOTE} in ${repo} point at ${found.repository}, not at ${repository} on github.com. Fix the remote.`;
  return { reason: "remote-mismatch", detail };
};

export const publishTargetOf = (repository: string, repo: string): { defaultBranch: string } | Problem => {
  const viewed = runQuiet("gh", ["repo", "view", repository, "--json", "nameWithOwner,viewerPermission,defaultBranchRef"], repo);
  const found = viewed.status === 0 ? parseObject(viewed.stdout) : null;
  if (!found || typeof found.nameWithOwner !== "string") {
    return { reason: "repo-unreadable", detail: `gh could not read the repository ${repository}: ${outputOf(viewed)}` };
  }
  const { nameWithOwner, viewerPermission } = found;
  if (nameWithOwner !== repository) {
    const detail = `GitHub names the repository ${nameWithOwner}, which differs from ${repository}, the repository that remote ${REMOTE} points at.`;
    return { reason: "repository-mismatch", detail };
  }
  if (typeof viewerPermission !== "string" || !PUSH_PERMISSIONS.includes(viewerPermission)) {
    const permission = typeof viewerPermission === "string" && viewerPermission !== "" ? viewerPermission : "unknown";
    return { reason: "no-permission", detail: `The permission of the gh user on ${repository} is ${permission}, which cannot push.` };
  }
  const defaultBranch = objectOf(found.defaultBranchRef)?.name;
  if (typeof defaultBranch === "string" && BRANCH_NAME.test(defaultBranch)) return { defaultBranch };
  return { reason: "repo-unreadable", detail: `gh returned no default branch name for the repository ${repository}: ${outputOf(viewed)}` };
};

const launchOf = (value: unknown): Launch | null => {
  const fields = objectOf(value);
  if (!fields) return null;
  const { issue, repository, branch, base, base_branch, issue_digest } = fields;
  if (!Number.isInteger(issue) || !nonEmpty(repository) || !nonEmpty(branch) || !nonEmpty(base) || !nonEmpty(base_branch)) return null;
  if (!isDigest(issue_digest)) return null;
  return { issue: issue as number, repository, branch, base, base_branch, issue_digest };
};

export interface WorktreeCall {
  worktree: string;
  model: string;
  effort: string | undefined;
  fresh: boolean;
}

export interface Prepared {
  gate: GateLocation;
  launchPath: string;
  stored: Record<string, unknown>;
  launch: Launch;
}

export const preparedAt = (worktree: string): Prepared | null => {
  const gate = gateAt(worktree);
  const launchPath = gate ? join(gate.dir, LAUNCH_FILE) : "";
  const stored = gate ? objectOf(readJson(launchPath)) : null;
  const launch = launchOf(stored);
  return gate && stored && launch ? { gate, launchPath, stored, launch } : null;
};

export const notPrepared = (worktree: string): string => `${worktree} has no launch.json that prepare wrote.`;

type ImplementState = "none" | "unfinished" | "finished";

export const implementStateOf = (stored: Record<string, unknown>): ImplementState => {
  const record = objectOf(stored.implement);
  if (!nonEmpty(record?.session_id)) return "none";
  return typeof record?.at === "string" ? "finished" : "unfinished";
};

export const finishedSessionOf = (stored: Record<string, unknown>): string | null =>
  implementStateOf(stored) === "finished" ? (objectOf(stored.implement)?.session_id as string) : null;

export const notImplemented = (worktree: string, stored: Record<string, unknown>): string =>
  implementStateOf(stored) === "none"
    ? `launch.json of ${worktree} has no implement.session_id.`
    : `The implementing session of ${worktree} has not finished. Call implement or run to resume it.`;

export const implementedAt = (worktree: string): (Prepared & { implemented: string }) | Problem => {
  const prepared = preparedAt(worktree);
  if (prepared === null) return { reason: "not-prepared", detail: notPrepared(worktree) };
  const implemented = finishedSessionOf(prepared.stored);
  if (implemented === null) return { reason: "not-implemented", detail: notImplemented(worktree, prepared.stored) };
  return { ...prepared, implemented };
};

export let holding: Holding | null = null;

export const setHolding = (held: Holding | null): void => {
  holding = held;
};

export const isPositiveInteger = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
