# AGENTS.md

## 依存の導入

作業ツリーに`node_modules`が無いときは、作業を始める前に`bun install --frozen-lockfile`を実行する。

## 変更後の確認

コードやテストを変更したら、作業を終える前に`bun run check:feedback`を実行する。失敗したら診断を読んで直し、成功するまで再実行する。assurance のテストや、影響を判断できない変更では`bun run check`も実行する。`check:feedback`の成功を全体 check の成功として報告しない。
