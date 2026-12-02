#!/usr/bin/env bun
/// <reference types="node" />

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [repository, url, title, bodyFile] = process.argv.slice(2);
if (process.argv.length !== 6 || !title || !bodyFile) {
  throw new Error("Usage: verify-issue.ts OWNER/REPO ISSUE_URL TITLE BODY_FILE");
}

const target = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/[1-9]\d*$/.exec(url);
if (!target || target[1].toLowerCase() !== repository.toLowerCase()) {
  throw new Error(`Expected a github.com Issue URL for ${repository}.`);
}

const body = readFileSync(bodyFile, "utf8");
const reply = execFileSync("gh", ["issue", "view", url, "--json", "url,title,body,state"], { encoding: "utf8" });
const issue = JSON.parse(reply);
if (typeof issue?.url !== "string" || issue.url.toLowerCase() !== url.toLowerCase()) {
  throw new Error(`GitHub returned a different Issue URL than ${url}.`);
}
if (issue.title !== title) throw new Error(`Title mismatch for ${url}.`);
if (issue.body !== body) throw new Error(`Body mismatch for ${url}.`);
if (issue.state !== "OPEN" && issue.state !== "CLOSED") throw new Error(`Unknown Issue state for ${url}.`);
console.log(JSON.stringify({ url: issue.url, state: issue.state }));
