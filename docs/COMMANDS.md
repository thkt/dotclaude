# Commands

How the three commands dotclaude ships, `/sweep`, `/dr`, and `/outcome`, are implemented.

📌 [日本語版](../.ja/docs/COMMANDS.md)

## The Command Flow

A change with no Issue is published up to a draft PR by `/sweep`, `/dr`, or `/outcome` themselves. The `/scoping` → `/implement` flow lives in [thkt/tack](https://github.com/thkt/tack).

## Command → Implementation Mapping

A skill executes its SKILL.md procedure in the conversation context.

| Command    | Implementation            | Form                                                                   |
| ---------- | ------------------------- | ---------------------------------------------------------------------- |
| `/sweep`   | `skills/sweep/SKILL.md`   | Skill (sweeps the codebase through one lens and fixes what is certain) |
| `/dr`      | `skills/dr/SKILL.md`      | Skill (creates a Decision Record in MADR v4 format)                    |
| `/outcome` | `skills/outcome/SKILL.md` | Skill (creates and updates `.claude/OUTCOME.md` interactively)         |

## Related

- [SKILLS_AGENTS.md](./SKILLS_AGENTS.md). Skill and agent reference
- [DESIGN.md](./DESIGN.md). Layer structure and design philosophy
