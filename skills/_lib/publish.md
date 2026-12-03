# Publish procedure

Commit the files the calling skill wrote as one commit and open a draft PR. `/sweep`, `/dr`, and `/outcome` read this file as their last step.

## Values the caller passes

The subject opens with the prefix that `/implement` in `thkt/tack` requires of an Issue title (`[Bug]`, `[Chore]`, `[Docs]`, `[Feature]`). Write the title in the language of `language` in `~/.claude/settings.json`, and in English when it is unset.

| Value   | Contents                                                                  |
| ------- | ------------------------------------------------------------------------- |
| branch  | The name of the branch to create when the current branch is the base      |
| subject | `[<prefix>] <title>`. The commit subject and the PR title use the same one |
| body    | The commit and PR body                                                    |
| files   | The paths of the files to `git add`                                       |

## Steps

1. Confirm the target repo's root with `git rev-parse --show-toplevel`. Take the base from `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name` and use `origin` as the remote
2. When the current branch is the base, run `git switch -c` with the name the caller passed. Otherwise keep the current branch. When a branch of the same name exists either locally (`git branch --list <name>`) or on the remote (`git ls-remote --heads <remote> <name>`), append a number starting from `-2`. Check each numbered name with the same two commands
3. Run `git add` on the files the caller passed, naming each path. Do not use `git add -A`, `git add .`, or `git commit -a`
4. Write the message, the subject on line 1 and the body after a blank line, to a file under `$TMPDIR`, and commit with `git commit -F <file>`. When a pre-commit hook stops the commit, do not push; report the hook's output and stop
5. Run `git push <remote> <branch>`
6. Check for an open PR with `gh pr list --head <branch> --state open --json url`. When one exists, create none and use its URL. Otherwise write the body to a file under `$TMPDIR` and run `gh pr create --draft --base <base> --head <branch> --title <subject> --body-file <file>`
7. Report the PR URL
