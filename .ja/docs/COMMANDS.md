# Commands

dotclaude が配る `/sweep`、`/dr`、`/outcome` の 3 つのコマンドの実装。

📌 [English version](../../docs/COMMANDS.md)

## コマンドの流れ

Issue を経ない変更は `/sweep`、`/dr`、`/outcome` が自分で draft PR まで公開する。`/scoping` → `/implement` の流れは[thkt/tack](https://github.com/thkt/tack)にある。

## Command → 実装マッピング

skill は SKILL.md の手順を会話の文脈で実行する。

| コマンド   | 実装                      | 形態                                                |
| ---------- | ------------------------- | --------------------------------------------------- |
| `/sweep`   | `skills/sweep/SKILL.md`   | skill (1 つの観点で全体を点検し、確かなものを直す)  |
| `/dr`      | `skills/dr/SKILL.md`      | skill (MADR v4 形式の Decision Record を作る)       |
| `/outcome` | `skills/outcome/SKILL.md` | skill (`.claude/OUTCOME.md` を対話で作り、更新する) |

## 関連

- [SKILLS_AGENTS.md](./SKILLS_AGENTS.md). Skill とエージェントのリファレンス
- [DESIGN.md](./DESIGN.md). レイヤー構造と設計哲学
