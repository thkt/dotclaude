# SPEC

This document collects the execution contract of every harness component in one place: inputs, outputs, stop conditions, and behavior on failure. It does not repeat design intent. `settings.json` and the hooks it registers live in [thkt/tack](https://github.com/thkt/tack) as `global/settings.json` and `hooks/`, and this repository tracks neither.

## Where to look

The document you want depends on the question. This one answers what happens; the others answer why it was built that way.

| Question                                  | Where                                       |
| ----------------------------------------- | ------------------------------------------- |
| Contract (input, output, stop, failure)   | This document                               |
| Role of each external CLI                 | [CLI_TOOLS.md](./CLI_TOOLS.md)              |
| Term definitions                          | [GLOSSARY.md](./GLOSSARY.md)                |

## System boundary

This repository holds scripts and Markdown, nothing else. Most binaries invoked at runtime live outside it.

| Component                                   | Implementation                          | Supplied by                     |
| ------------------------------------------- | --------------------------------------- | ------------------------------- |
| Agent definitions                           | `agents/`                               | This repository                 |
| `scout`, `recall`, `sae`, `xr`              | Rust CLIs                               | `brew install thkt/tap/{tool}`  |
| `ast-grep`                                  | Rust binary                             | `brew install ast-grep`. The CI lint installs the devDependency through `bun install` |
| `codegraph`                                 | Binary behind a mise shim               | mise                            |
| `textlint`, `oxlint`, `oxfmt`, `biome`      | devDependencies                         | `bun install`                   |
| `rumdl`                                     | Markdown linter                         | pipx (CI pins the versions)     |

## Components and responsibilities

The directory is the unit of responsibility. The runner column names who reads the file and drives it.

| Directory     | Responsibility                             | Runner               |
| ------------- | ------------------------------------------ | -------------------- |
| `agents/`     | Specialist definitions run in a fork       | Agent tool           |
| `docs/`       | Human-facing design docs     | Humans               |
| `tests/`      | Cross-cutting tests that enforce rules     | `bun test`           |

## Agent contract

### Frontmatter and output

An agent always runs in a fork and carries none of the caller's conversation. Only the tools listed in `tools` are available, and a parenthesized entry such as `Bash(git:*)` narrows down to the subcommand.

| Key           | Role                                             |
| ------------- | ------------------------------------------------ |
| `name`        | The name passed as the Agent tool's `subagent_type` |
| `description` | The material for the decision to invoke          |
| `tools`       | The tools permitted                              |
| `model`       | The model it runs on                             |

### Catalog

| Category | Agent           | Model |
| -------- | --------------- | ----- |
| critics  | `critic-design` | opus  |

## Quality gates

### CI

`.github/workflows/test.yml` runs on push to main and on pull requests. It has one job, whose steps run in this order. rumdl is absent from the JS dependencies, so its version is pinned directly.

| Step          | Command                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------- |
| Test classification | `bun run check:classification`. Compares the collection globs and the assurance entries in `.feedback-loop.json` with the tests `bun test` collects |
| Bun tests     | `bun run test`. `package.json`'s `scripts.test` runs the tests under `./tests` and `./agents`, 4 in parallel, with a 300-second limit per test |
| Shell tests   | `find sandbox -name '*.test.sh'`, one file per bash invocation                                |
| oxlint        | `bunx oxlint --format=github`                                                                  |
| biome         | `bunx biome lint --reporter=github`                                                            |
| ast-grep scan | `bunx ast-grep scan`                                                                           |
| ast-grep rule tests | `bunx ast-grep test --skip-snapshot-tests`                                               |
| rumdl         | `pipx run --spec rumdl==0.2.58 rumdl check .`                                                 |

### Configuration files

The lint targets and thresholds live in configuration files. This document does not restate their numbers.

| File                  | What it decides                                                         |
| --------------------- | ----------------------------------------------------------------------- |
| `.textlintrc.json`    | Japanese sentence-length cap, comma cap, dearu unification, spacing between half and full width |
| `.rumdl.toml`         | Which Markdown rules are disabled                                       |
| `.oxlintrc.json`      | JavaScript static checks                                                |
| `biome.json`          | The cognitive-complexity cap. That one rule only; the formatter and every other rule are off |
| `.feedback-loop.json` | The feedback-loop settings. The tests `check:affected` selects from, the quality and assurance split, and which files each test reads |
| `sgconfig.yml`        | Where the ast-grep rules (`ast-grep/rules/`) and their tests (`ast-grep/rule-tests/`) live. The rules report a comment in `.ts`, `.js`, or `.sh` that matches none of the permitted forms |

### Cross-cutting tests

`tests/` binds conventions in code. What a document alone failed to hold ended up here.

Each test's name states the convention it binds.

## What to touch when adding

Here are the files a new component touches, and the command that confirms the addition took effect.

| Adding   | Files to touch                                                          | Confirmation                                |
| -------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| An agent | `agents/<category>/<name>.md`                                           | `bun test --timeout=300000 ./agents` |
| A document | `docs/<NAME>.md`                                                        | `rumdl check .` |
