/// <reference types="node" />
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runCli, withTempHome } from "../../_lib/tests/_cli-fixture.ts";

test("issue readback checks the repository, URL, title and exact draft through gh issue view", () => {
  withTempHome((home) => {
    const url = "https://github.com/owner/repo/issues/12";
    const title = "[Docs] 日本語の題";
    const body = "First line\n\n本文\n";
    const file = join(home, "issue body.md");
    const script = join(import.meta.dirname, "../scripts/verify-issue.ts");
    writeFileSync(file, body);
    writeFileSync(join(home, "gh"), `#!/bin/sh
[ "$#" = 5 ] && [ "$1" = issue ] && [ "$2" = view ] && [ "$3" = "$ISSUE_URL" ] && [ "$4" = --json ] && [ "$5" = url,title,body,state ] || exit 2
printf '%s' "$REPLY"
exit "$GH_STATUS"
`, { mode: 0o755 });
    const issue = { url, title, body, state: "CLOSED" };
    const run = (reply: typeof issue, repository = "owner/repo", status = "0") =>
      runCli(script, home, "", [repository, url, title, file], {
        env: { PATH: home, ISSUE_URL: url, REPLY: JSON.stringify(reply), GH_STATUS: status },
      });
    const result = run(issue);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { url, state: "CLOSED" });
    for (const failure of [
      run(issue, "owner/other"),
      run({ ...issue, url: url.replace("/12", "/21") }),
      run({ ...issue, title: "Other" }),
      run({ ...issue, body: body.trimEnd() }),
      run(issue, "owner/repo", "1"),
    ]) {
      assert.notEqual(failure.status, 0);
      assert.equal(failure.stdout, "");
    }
  });
});
