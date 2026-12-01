#!/usr/bin/env bun
/// <reference types="node" />
import { existsSync, readFileSync, statSync } from "node:fs";
import { isMainModule } from "../../_lib/entry-point.ts";

const USAGE =
  "Usage: validate-outcome.ts <outcome-file>\n\n" +
  "stdout: JSON { file, state, flow, errors, warnings, checks }\n" +
  "  state: absent | empty | ok\n" +
  "  flow:  generate | update\n" +
  "exit: 0 if no errors (warnings allowed), 1 if errors\n";

const FILLED_SECTIONS = ["Behavior", "Non-goals", "Constraints"] as const;
const INDICATORS = ["Time", "Error rate", "Value"] as const;

const PLACEHOLDER_LINE = /^[ \t]*(\{[^{}\n]+\})[ \t]*$/gm;
const PLACEHOLDER_CELL = /\|[ \t]*(\{[^{}\n]+\})[ \t]*(?=\|)/g;

interface Results {
  errors: string[];
  warnings: string[];
  checks: string[];
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sectionBody(text: string, heading: string): string | null {
  const match = new RegExp(`^(#{2,3}) ${escapeRegExp(heading)}\\s*$`, "m").exec(text);
  if (!match) return null;
  const level = match[1].length;
  const rest = text.slice(match.index + match[0].length);
  const stop = new RegExp(`^#{1,${level}} `, "m").exec(rest);
  return stop ? rest.slice(0, stop.index) : rest;
}

function isUnfilled(body: string): boolean {
  return body.split("\n").every((line) => {
    const content = line.replace(/^\s*([-*]|\d+\.)\s*/, "").trim();
    return content === "" || content.toUpperCase() === "TBD";
  });
}

function checkPlaceholders(text: string, results: Results): void {
  let count = 0;
  let first = "";
  for (const pattern of [PLACEHOLDER_LINE, PLACEHOLDER_CELL]) {
    for (const match of text.matchAll(pattern)) {
      first ||= match[1];
      count++;
    }
  }
  if (count > 0) results.errors.push(`placeholder_left:${count} [${first}]`);
  else results.checks.push("placeholder=none");
}

function checkIndicators(text: string, results: Results): void {
  const indicators = sectionBody(text, "Indicators");
  if (indicators === null) {
    results.checks.push("indicators=omitted");
    return;
  }
  for (const label of INDICATORS) {
    const found = new RegExp(`^\\|\\s*${escapeRegExp(label)}\\s*\\|`, "m").test(indicators);
    if (found) {
      results.checks.push(`indicator:${label}=ok`);
    } else {
      results.warnings.push(`missing_indicator:${label}`);
    }
  }
}

function report(target: string, state: string, results: Results): number {
  const payload = {
    file: target,
    state,
    flow: state === "ok" ? "update" : "generate",
    ...results,
  };
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  return results.errors.length > 0 ? 1 : 0;
}

export function main(argv: readonly string[]): number {
  if (argv.length < 1) {
    process.stderr.write(USAGE);
    return 1;
  }
  const target = argv[0];

  const results: Results = { errors: [], warnings: [], checks: [] };
  if (!existsSync(target) || !statSync(target).isFile()) {
    results.checks.push("file=absent");
    return report(target, "absent", results);
  }

  const text = readFileSync(target, "utf8");

  const unfilled = new Set<string>();
  for (const section of ["Outcome state", ...FILLED_SECTIONS]) {
    const body = sectionBody(text, section);
    if (section !== "Outcome state" && isUnfilled(body ?? "")) unfilled.add(section);
    if (body === null) {
      results.errors.push(`missing_section:${section}`);
    } else {
      results.checks.push(`section:${section}=ok`);
    }
  }

  checkPlaceholders(text, results);
  const behaviorUnfilled = unfilled.has("Behavior");
  if (behaviorUnfilled) results.checks.push("behavior=unfilled");
  if (unfilled.size === FILLED_SECTIONS.length) results.checks.push("all_sections=unfilled");

  checkIndicators(text, results);

  return report(target, behaviorUnfilled ? "empty" : "ok", results);
}

if (isMainModule(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
