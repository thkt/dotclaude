# 撮影と Issue の必要媒体

`launch.ts` は、対象 repo の設定を読まずに、撮影するかを変更の中身で決める。Issue の必要媒体は、この動きに合わせて書く。Issue の要求と `launch.ts` の動きが食い違うと、レビューが必須の指摘を返し、修理とレビューが進まずに止まる。

撮影は、この repo が同梱する Playwright の adapter を、`launch.ts` が sandbox の外で走らせる。macOS では、Claude Code の sandbox の中で Chromium を起動できない (Mach service の登録が拒否され、許可する設定も無い)。`launch.ts` を sandbox の中で呼ぶと、撮影は `capture-unavailable` で止まる。

対象 repo の準備は、Playwright を入れて、設定ファイル (`playwright.config.ts` など) を commit することだけである。撮影の spec は、実装の session が書く。spec の名前は `capture.spec.ts` か `capture.spec.js` などで、repo に 1 つだけ置く。spec は、媒体を環境変数 `CAPTURE_OUTPUT` の directory に書く。`launch.ts` は、撮った媒体で repo の根の `capture-media/` の中身を置き換える。`capture-media/` には、媒体だけを置く。撮った媒体は、受理された tree に入り、PR の本文の節 `## Media` に載る。

撮影に関わるファイルは、次の 4 種類である。画面のファイル、撮影の spec、Playwright の設定ファイル、`capture-media/` の下のファイル。画面のファイルは、拡張子が `.tsx`、`.jsx`、`.vue`、`.svelte`、`.astro`、`.html`、`.css`、`.scss`、`.sass`、`.less` のファイルである。画面のファイルを変えずに画面を変える Issue では、必要媒体を書く。実装の session が spec を直すので、撮影される。

| repo と変更 | `launch.ts` の動き | Issue に書くこと |
| --- | --- | --- |
| Playwright の設定ファイルが無い | 撮影しない。変更が撮影に関わるファイルを含むときは、撮らなかったことを PR の本文に書く | 媒体が要らないという合意。媒体が要る Issue は、先に Playwright を入れる |
| 設定ファイルがあり、変更が撮影に関わるファイルを含む | 撮影し、`capture-media/` の媒体を置き換える | 撮る画面と操作、`capture-media/` の媒体が置き換わること |
| 設定ファイルがあり、変更が撮影に関わるファイルを含まない | 撮影しない。既存の媒体を残す | 媒体が要らないという合意 |
