# Commands

How the commands are implemented, and the development flow centered on `/scoping` → `/implement`.

📌 [日本語版](../.ja/docs/COMMANDS.md)

## The Development Flow

Humans settle the requirements and done conditions with `/scoping` until an Issue is agreed, and `launch.ts`, which `/implement` calls, implements it headlessly up to a draft PR. A feature and a bug fix take the same path.

```mermaid
flowchart LR
    subgraph Agree["Agree (interactive)"]
        S["/scoping"] --> I["Agreed Issue"]
    end
    subgraph Build["Implement (headless)"]
        M["/implement"] --> W["launch.ts"]
    end
    I --> M
    W --> PR["draft PR"]
```

A change with no Issue is published up to a draft PR by `/sweep`, `/dr`, or `/outcome` themselves.

## /implement

`/implement <Issue number>` runs the checks before launch and calls `skills/implement/scripts/launch.ts`. The target repository needs no config file for `launch.ts`. `launch.ts` derives the repository from the URL of the remote `origin`, and uses the default branch gh returns as the base.

| Phase     | Content                                                                                    |
| --------- | ------------------------------------------------------------------------------------------ |
| Target    | Read the Issue and the target repo's remote, and confirm what the run targets                     |
| Prepare   | Cut an isolated worktree, check out submodules, and install dependencies from the lockfile |
| Implement | One implementation pass                                                                    |
| Verify    | Capture, independent review, and repair, repeated until the review is accepted             |
| Ship      | `/implement` commits once, and `launch.ts` pushes and opens a draft PR                     |
| CI        | Wait for CI on the same head. The switch to ready stays with the `/implement` skill and the human |

## Command → Implementation Mapping

A skill executes its SKILL.md procedure in the conversation context. `/implement` puts the processing that carries loops and gates into `launch.ts`, in a shape the LLM cannot skip at its discretion.

| Command      | Implementation              | Form                                         |
| ------------ | --------------------------- | -------------------------------------------- |
| `/scoping`   | `skills/scoping/SKILL.md`   | Skill (turns the agreed scope into an Issue) |
| `/implement` | `skills/implement/SKILL.md` | Skill (calls `launch.ts`)                    |

## Related

- [SKILLS_AGENTS.md](./SKILLS_AGENTS.md). Skill and agent reference
- [DESIGN.md](./DESIGN.md). Layer structure and design philosophy
