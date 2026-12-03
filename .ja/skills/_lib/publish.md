# 公開の手順

呼び出し元の skill が書いたファイルを 1 つの commit にまとめ、draft PR にする。`/sweep`、`/dr`、`/outcome` が最後の手順でこのファイルを読む。

## 呼び出し元が渡す値

件名は `thkt/tack` の `/implement` が Issue title に求める接頭辞 (`[Bug]`、`[Chore]`、`[Docs]`、`[Feature]`) で始める。題は `~/.claude/settings.json` の `language` の言語で書き、未設定なら英語で書く。

| 値       | 中身                                                         |
| -------- | ------------------------------------------------------------ |
| branch   | 今の branch が base のときに作る branch の名前               |
| 件名     | `[<接頭辞>] <題>`。commit の件名と PR の title に同じものを使う |
| 本文     | commit と PR の本文                                          |
| ファイル | `git add` するファイルのパスの一覧                           |

## 手順

1. `git rev-parse --show-toplevel` で対象 repo の root を確かめる。base を `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name` で取り、remote を `origin` にする
2. 今の branch が base なら、呼び出し元が渡した名前で `git switch -c` する。base でなければ今の branch をそのまま使う。同じ名前の branch が local (`git branch --list <名前>`) か remote (`git ls-remote --heads <remote> <名前>`) のどちらかにあれば、末尾に `-2` から順に数字を付ける。数字を付けた名前も同じ 2 つで確かめる
3. 呼び出し元が渡したファイルだけを、パスを挙げて `git add` する。`git add -A`、`git add .`、`git commit -a` は使わない
4. 1 行目に件名、空行の後に本文を書いたメッセージを `$TMPDIR` のファイルに書き、`git commit -F <ファイル>` で commit する。commit の前の hook が commit を止めたら、push をせずに、hook の出力を報告して終える
5. `git push <remote> <branch>` を実行する
6. `gh pr list --head <branch> --state open --json url` で open な PR を確かめる。あれば新しく作らず、その URL を使う。無ければ本文を `$TMPDIR` のファイルに書き、`gh pr create --draft --base <base> --head <branch> --title <件名> --body-file <ファイル>` を実行する
7. PR の URL を報告する
