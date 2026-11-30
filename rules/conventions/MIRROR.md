# Mirror Conventions

Conventions for how `.ja/` and the English files correspond.

## Canonical side and mirroring

`.ja/` is for reading Japanese documentation. Edit translated documents there first and update the English side in the same commit. The English path omits the `.ja/` prefix.

| Subject        | Rule                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direction      | Never let a phrasing that exists only for the English side flow back into `.ja/`. Split the test per language when per-language assertions are needed |
| Test placement | Keep tests with the runtime. Check translated instructions and values against that same implementation                                  |
| Prose language | Japanese under `.ja/`, English everywhere else. Covers comments, test names, and assertion messages                                                   |
| Exceptions     | Data a test matches against keeps its original language. What decides it is the path                                                                  |

## Mirroring form

The form is decided by content. Never sync translated files with `cp`.

| File | Treatment |
| --- | --- |
| Document | Translate the prose and preserve identifiers, JSON keys, and schemas in code examples |
| TypeScript | Keep scripts, including embedded prompts, at their runtime paths only. Commands in Japanese documents use those paths |
| Configuration without prose | Keep any mirrored copies identical |
