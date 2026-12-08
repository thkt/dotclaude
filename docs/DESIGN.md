# Design Philosophy

**Framework for AI coding assistant consistency and quality.**

📌 **[日本語版](../.ja/docs/DESIGN.md)**

## Architecture Overview

```mermaid
graph TD
    subgraph Core["Core Layer (Top Priority)"]
        OPS[OPERATION]
        PFL[PREFLIGHT]
        OUT[OUTCOME]
        BND[BOUNDARIES]
    end

    subgraph Principles["Design Principles"]
        P[PRINCIPLES.md]
    end

    subgraph Development["Development Layer"]
        TEST[TESTING]
        TIDY[TIDYINGS]
        E2E[E2E]
        SRC[SOURCING]
        PROG[PRINCIPLES.md#Progressive Enhancement]
    end

    subgraph Conventions["Conventions Layer"]
        MD[MARKDOWN]
        MIR[MIRROR]
        SKILL[SKILLS]
        SUB[SUBAGENT]
        PLUG[PLUGIN]
        PROSE[PROSE]
    end

    OPS --> PFL
    P --> Development
    Development --> Conventions
```

## Design Intentions by Layer

### 1. Core Layer - Safety & Transparency

Top-priority rules. Prevent AI runaway and keep users informed.

| File                                      | Intent                   | Key Mechanism                                                        |
| ----------------------------------------- | ------------------------ | -------------------------------------------------------------------- |
| [OPERATION](https://github.com/thkt/tack/blob/main/rules/core/OPERATION.md)   | Ensure safety            | `rm` prohibited → `mv ~/.Trash/`, destructive op confirmation        |
| [PREFLIGHT](https://github.com/thkt/tack/blob/main/rules/core/PREFLIGHT.md)   | Task check unified       | Rationalization counters, decomposition thresholds, done definitions |
| OUTCOME       | Outcome state visibility | Outcome test, update triggers                                        |
| [BOUNDARIES](https://github.com/thkt/tack/blob/main/rules/core/BOUNDARIES.md) | Principle boundaries     | Deltas from the general definition (thresholds, default corrections) |

#### Why this design

- `rm` prohibited; `mv ~/.Trash/` lets macOS Trash restore the file
- Rationalization counters prevent model self-exemption from scope checks
- Decomposition thresholds (Files ≥5, Features ≥3) prevent scope creep

### 2. Design Principles - Decision Framework

Priority order and conflict resolution for design decisions.

| File                                    | Intent                                                |
| --------------------------------------- | ----------------------------------------------------- |
| PRINCIPLES.md | Principle priority, dependencies, conflict resolution |

#### Principle Hierarchy

```text
Foundation (Outcome-driven / Backcasting)
    ↓
Critical (Occam's Razor / Progressive Enhancement / Systems Thinking)
    ↓
Default (Readable Code / TDD / DRY / YAGNI Boundary and others)
    ↓
Contextual (SOLID / Law of Demeter / TIDYINGS and others)
```

#### Conflict Resolution Examples

| Conflict           | Winner   | Reason                                       |
| ------------------ | -------- | -------------------------------------------- |
| DRY vs Readable    | Readable | Duplication over clarity-harming abstraction |
| SOLID vs Simple    | Simple   | Avoid overdesign for imagined futures        |
| Perfect vs Working | Working  | Ship if it solves real problems              |

### 3. Development Layer - Practical Standards

Concrete standards for daily development.

| File                                                            | Intent                            | Key Threshold                          |
| --------------------------------------------------------------- | --------------------------------- | -------------------------------------- |
| [TESTING](https://github.com/thkt/tack/blob/main/rules/development/TESTING.md)                      | Coverage perspectives and quality | Delta-based gate, per-area depth       |
| [TIDYINGS](https://github.com/thkt/tack/blob/main/rules/development/TIDYINGS.md)                    | Scope cleanup limits              | No behavior changes, edited files only |
| [E2E](https://github.com/thkt/tack/blob/main/rules/development/E2E.md)                              | E2E suite scope limits            | Small suite limited to primary paths   |
| [SOURCING](https://github.com/thkt/tack/blob/main/rules/development/SOURCING.md)                    | Source-backed API code            | Official docs for the pinned version   |
| PRINCIPLES.md#Progressive Enhancement | Incremental building              | CSS-First, Outcome-First               |

#### AI Failure Patterns (inline)

| Pattern              | Trigger                  | Action                   |
| -------------------- | ------------------------ | ------------------------ |
| Context Bloat        | usage >70%               | `/clear` or `/compact`   |
| Repeated Fixes       | 3rd attempt, same error  | Reframe with specificity |
| Infinite Exploration | >10 files read, no edits | Scope down with subagent |
| Wrong Direction      | "not what I wanted"      | `/rewind` to checkpoint  |

#### Why this design

- Self-detect AI patterns: infinite exploration, repeated fixes
- `TIDYINGS` scopes cleanup to prevent over-refactoring

### 4. Conventions Layer - Consistency Rules

Consistency across documentation, plugins, and translations.

| File                                           | Intent                                |
| ---------------------------------------------- | ------------------------------------- |
| [MARKDOWN](https://github.com/thkt/tack/blob/main/rules/conventions/MARKDOWN.md)   | Markdown conventions                  |
| MIRROR       | `.ja/`-canonical mirroring            |
| [SKILLS](https://github.com/thkt/tack/blob/main/rules/conventions/SKILLS.md)       | Skill definition standard             |
| SUBAGENT   | Sub-agent definition standard         |
| PLUGIN       | Plugin constraints                    |
| [PROSE](https://github.com/thkt/tack/blob/main/rules/conventions/PROSE.md)         | Term concretization and sentence flow |

#### Why this design

- Limit reference depth (Skills: 1 level, Rules: 3 levels); each extra level
  adds files to read
- Align EN/JP structure while allowing translation content differences

### 5. Commands Layer - User Interface

User-facing commands.

#### Development Flow

The flow from an agreed Issue to a draft PR lives in [thkt/tack](https://github.com/thkt/tack).

## Underlying Philosophy

| Philosophy       | Implementation                                                      |
| ---------------- | ------------------------------------------------------------------- |
| **Transparency** | Checklists, source citations, progress visualization                |
| **Safety**       | Destructive op prohibition/confirmation, Trash move, recoverability |
| **Consistency**  | Naming conventions, file structure, command system                  |
| **Learnability** | Explanatory mode, Insight display                                   |

Built on the premise that "**AI makes mistakes**":

- Make mistakes **easy to detect**
- Make mistakes **easy to fix**
- **Minimize** mistake damage

## Detailed Documentation

Refer to:

| Document                            | Content                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| [SKILLS_AGENTS](./SKILLS_AGENTS.md) | Skill/agent mechanisms and usage                                                    |
| [HOOKS](./HOOKS.md)                 | Hook system and Quality Pipeline                                                    |
| [GLOSSARY](./GLOSSARY.md)           | Ubiquitous language dictionary                                                      |

---

_For "how to use", see [README.md](../README.md)._
