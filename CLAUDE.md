# zzz-buff-database

ゼンレスゾーンゼロのキャラクターが与えるバフ/デバフ効果量を一覧するWebサイト(Vite + React + TypeScript、静的サイト)。

## 開発

- `npm run dev` 開発サーバー / `npm run build` ビルド / `npm test` ユニットテスト
- `npm run validate-data` データJSONのスキーマ検証 / `npm run check-anim` CSSアニメーション時間(0.5s以内)の検証
- `npm run snapshot -- <出力.json> [--compare <基準.json>]` 実データに対する一覧・比較・計算の結果のスナップショットと差分。データ形式や計算式を変える前後で取り、意図しない差分が無いことを確認する

## データ

- キャラ基本情報: `src/data/characters.json`
- バフ/デバフ: `src/data/buffs/<characterId>.json`(各バフに `sourceUrl` と `source`(出所: core / additional / mindscape + level / wengine / potential / skill)必須。`name` は効果の説明だけで、出所の接頭辞は書かない)
- ステータス定義: `src/data/stats.ts`
- スキル倍率: `src/data/skills/<characterId>.json`(`python scripts/fetch-agent-skills.py` で HoYoWiki API から生成。手で編集しない)
- 状態異常・混沌・乱流の定数: `src/data/anomaly.ts`(式と出典は `src/data/formula.md` §14)

## WIP(作業計画)の規約

- 置き場所: `.claude/wip/<YYYYMMDD>-<task-slug>.md`
- 完了後も削除せず保持する
- `explainer/` はレビュー資料の生成先で git 管理外
