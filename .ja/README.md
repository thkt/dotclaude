# Claude AI Configuration

Claude AI のためのカスタムコマンド、開発原則、ワークフロー最適化を含む包括的な設定システム。

📌 [English version](../README.md)

## 🎯 概要

このリポジトリは Claude AI のパーソナル設定を含み、以下を提供する。

- 設計案に反論する専門 AI エージェント (1 agent)
- 品質パイプラインバイナリ 6 本。いずれも未配線
- 日本語サポート

rules と skill (`/scoping`、`/implement`、`/sweep` など) は [thkt/tack](https://github.com/thkt/tack) にある。

## 📁 構造

```text
.claude/
├── CLAUDE.md             # メイン設定 (AI が読み込む)
├── README.md             # このファイル。クイックスタートガイド
├── agents/               # 専門 AI エージェント (1 agent)
│   └── critics/          # 設計案への反論 (critic-design)
├── docs/                 # 設計ドキュメント・ガイド
├── hooks/                # Pre/Post tool-use フック
├── output-styles/        # 出力スタイル定義
└── .ja/                  # 日本語翻訳
```

## 🚀 クイックスタート

### インストール

これを個人の `.claude` 設定として使う場合。

1. リポジトリをホームディレクトリにクローンする。

   ```bash
   git clone https://github.com/thkt/dotclaude.git ~/.claude
   ```

2. 既存の `.claude` ディレクトリがある場合は先にバックアップする。

   ```bash
   mv ~/.claude ~/.claude.backup
   git clone https://github.com/thkt/dotclaude.git ~/.claude
   ```

## 📦 依存関係とセットアップ

### Sandbox 機能 (任意。推奨)

Claude Code の sandbox 機能は、自動的なパーミッション処理を伴う安全なコマンド実行を提供し、安全性を保ちつつ承認の手間を減らす。

#### システム要件

- macOS または Linux (Windows は未対応)
- Bun
- ripgrep (通常はプリインストール済み)
- jq (ステータスラインのスクリプトが使う): `brew install jq`

#### セットアップ

```bash
# 1. sandbox runtime のインストール
npm install -g @anthropic-ai/sandbox-runtime

# 2. インストール確認
srt --version

# 3. Claude Code で有効化
# Claude Code セッション内で以下を実行:
/sandbox
# Option 1: "Sandbox BashTool, with auto-allow in accept edits mode" を選択
```

#### 機能

- ファイルシステムアクセスを許可ディレクトリに制限
- プロキシ経由のネットワークアクセス制御
- 安全なコマンドを sandbox 内で自動実行
- sandbox 制限に抵触したときのみ承認を要求

#### 設定 (任意)

カスタム設定のために `~/.srt-settings.json` を作成する。

```json
{
  "sandbox": {
    "enabled": true,
    "autoAllowBashIfSandboxed": true,
    "excludedCommands": ["docker"],
    "network": {
      "allowLocalBinding": true,
      "httpProxyPort": 8080
    }
  }
}
```

macOS で sandbox を有効にしている場合、sandbox 内で `gh` を実行するには、その TLS 検証のために `~/.claude/settings.json` の `sandbox.enableWeakerNetworkIsolation: true` が必要になる。

### Hook ツール (推奨)

このファミリーのバイナリは 1 つも `settings.json` に配線されておらず、自動実行されない (DR-0121, DR-0122)。`hooks/` 配下の TypeScript hook も配線していない (DR-0123)。品質保証は CI と `thkt/tack` の `launch.ts` が持つ。インストールは任意で、下表はどのバイナリが何を担っていたかの記録である。

```bash
brew tap thkt/tap
```

| ツール     | 担っていた仕事                                        |
| ---------- | ----------------------------------------------------- |
| guardrails | Write/Edit 前の Lint (oxlint) とセキュリティチェック   |
| formatter  | 整形 (oxfmt)                                          |
| gates      | 品質ゲート (knip, tsgo, madge)                        |
| assay      | spec 文書の品質検証                                   |
| reviews    | 静的解析コマンド                                      |
| shields    | コマンドガード、ファイル ACL、secrets チェック        |

詳細は[thkt/tap](https://github.com/thkt/homebrew-tap)を参照。

### 外部 CLI ツール (任意)

一部のコマンドはデータソース連携のために外部 CLI を使う。

| ツール      | 利用コマンド                          | 用途                                                              | インストール                       |
| ----------- | ------------------------------------- | ----------------------------------------------------------------- | ---------------------------------- |
| `scout`     | use-cli-scout skill                   | Web 検索、ページ取得、GitHub リポジトリ探索、Slack メッセージ取得 | `brew install thkt/tap/scout`      |

Slack 読み込み: `scout fetch <slack-url>` で任意の Slack メッセージ/スレッド URL を直接読み込む。scout が設定済みなら追加設定は不要。

## 🔄 標準ワークフロー

機能開発とバグ修正の `/scoping` → `/implement` の流れは[thkt/tack](https://github.com/thkt/tack)にある。

## 🌏 言語サポート

- AI 処理: 内部は英語
- ユーザー出力: 日本語 (設定可能)
- ドキュメント: README.md と `docs/*.md` は英語・日本語の両方を提供

## 🛠️ 主要機能

### コア AI 原則

- Safety First: ファイル削除はゴミ箱 (`~/.Trash/`) を使用。破壊的操作は確認を要求
- User Authority: ユーザー指示が最終権威
- Output Verifiability: 正確な書式はファイルで確認し、未読コードを断定しない。検証が不可欠な知識ギャップでは作業を止める

### 開発アプローチ

- Occam's Razor: 動く中で最も簡潔な解決策を選ぶ
- Progressive Enhancement: シンプルに作り、段階的に拡張する
- TDD/RGRC: 信頼性のあるコードのための Red-Green-Refactor-Commit サイクル

## 📚 ドキュメント

### コアドキュメント

- [Design Philosophy](./docs/DESIGN.md). 設計思想・意図
- [SPEC](./docs/SPEC.md). hook, skill, agent の実行契約

## 🤝 コントリビュート

自由にこのリポジトリを fork してニーズに合わせてカスタマイズできる。改善のためのプルリクエストも歓迎する。

## 📜 ライセンス

MIT License. 自由に利用、改変できる。

## 👤 著者

thkt
