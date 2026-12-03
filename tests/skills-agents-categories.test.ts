import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = ["docs/SKILLS_AGENTS.md", ".ja/docs/SKILLS_AGENTS.md"];

const invocableSkills = async (dir: string): Promise<string[]> => {
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && !e.name.startsWith("_"))
    .map((e) => e.name)
    .filter((name) => existsSync(join(dir, name, "SKILL.md")));
  const out: string[] = [];
  for (const name of names) {
    const doc = await readFile(join(dir, name, "SKILL.md"), "utf8");
    if (!/^user-invocable:\s*false\s*$/m.test(doc)) out.push(name);
  }
  return out.sort();
};

const userInvocableRow = (doc: string): string[] => {
  const row = doc.split("\n").find((line) => /^\|\s*User-invocable\s*\|/.test(line));
  assert.ok(row, "the doc has a User-invocable row");
  return row
    .split("|")[2]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
};

test("a directory under skills/ with no SKILL.md is left out of the user-invocable skills instead of failing the read", async () => {
  const dir = await mkdtemp(join(tmpdir(), "skills-categories-"));
  try {
    await mkdir(join(dir, "synced"));
    await mkdir(join(dir, "dr"));
    await writeFile(join(dir, "dr", "SKILL.md"), "---\nname: dr\n---\n# /dr\n");
    await mkdir(join(dir, "use-cli-scout"));
    await writeFile(
      join(dir, "use-cli-scout", "SKILL.md"),
      "---\nname: use-cli-scout\nuser-invocable: false\n---\n# use-cli-scout\n",
    );
    assert.deepEqual(await invocableSkills(dir), ["dr"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the User-invocable row of SKILLS_AGENTS.md in both languages lists exactly the skills under skills/ not marked user-invocable: false", async () => {
  const expected = await invocableSkills(join(root, "skills"));
  assert.ok(expected.length > 0, "skills/ holds at least one user-invocable skill");
  for (const rel of DOCS) {
    const listed = userInvocableRow(await readFile(join(root, rel), "utf8"));
    assert.deepEqual(listed, expected, `${rel} User-invocable row`);
  }
});
