# 調査 r1: Ver.3.3〜3.4 危局強襲戦のボス・危局バフ、激変ノードバフ(2026-12-11)

## 0. 取得状況(最重要)

- 優先情報源の wikiwiki.jp/zenless は **Cloudflare に 403 で遮断**(Playwright headless、title "Attention Required! | Cloudflare")。回避策は取らなかった(ボット対策の迂回になるため中止)。よって wikiwiki の原文(日本語の期名・バフ名・防御・レベル)は **未取得**。
- HoYoWiki / game8.jp / icy-veins / game8.co は WebFetch が 403。取得できたのは topuplive.com と theclick.gg の英語記事のみ(二次情報)。
- そのため以下は英語二次情報ベース。**日本語名、レベル、基礎防御、弱体倍率、ミアズマシールド、受ける状態異常ダメージ増減は 3.3/3.4 の新ボスについて全て未確認**。
- 取れた範囲: 危局 3.3 の 1 期分(11/6〜11/20 のバフ付き)+ 3.3 全期のボス名一覧、危局 3.4 の 1 期分(12/2 開始)のボスとバフ、激変ノード 3.3 の 2 期分(第5層 10/30〜11/13 と 11/27〜12/11)。**激変ノード 3.4 は見つからない**。
- 「期ごとの Ver./第N期」の対応は不確実。危局 3.3 は theclick が Phase I〜III の 3 区分を列挙(日付なし)、topuplive の 11/6〜20 は構成が Phase II と一致。Phase I / III のバフと日付は見つからない。3.4 は topuplive の 12/2 開始の 1 期のみで、他の期は見つからない。

## 1. 出典

- S1 https://www.theclick.gg/?p=114778 (3.3 危局 全 Phase のボス名。HoYoverse 公式告知の転記と記載。弱点/耐性/バフ/日付なし)
- S2 https://www.topuplive.com/news/zzz-deadly-assault-3-3-guide.html (3.3 危局 11/6〜11/20、ボスと属性、バフ 3 種)
- S3 https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html (3.4 危局 12/2 開始、ボス・弱点/耐性・バフ 3 種)
- S4 https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide.html (激変 第5層 10/30〜11/13)
- S5 https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide-nov-27-dec-11.html (激変 第5層 11/27〜12/11)

## 2. (A) ボス

### 2.1 危局強襲戦 Ver.3.3(S1。Trial = 試練、Adversity = 逆境)

| Phase | モード | ボス(英語、S1 原文) |
|---|---|---|
| I | Trial | Blasphemer; Unknown Corruption Complex; Discordant Solo – Vesper |
| I | Adversity | Integrated – Girtablullu – Stagnant Aberrant |
| II | Trial | Blasphemer; Infernal Revenant; Autonomous Assault Unit – Typhon Destroyer |
| II | Adversity | Rewritten – Sanguine Sweeper |
| III | Trial | Infernal Revenant; Kusarikku; Phaethon of the Scorched Horizon |
| III | Adversity | Integrated – Girtablullu |

S2(11/6〜11/20、Phase II 相当)の属性表示(S2 は弱点/耐性の区別が崩れており「Listed elements」のみ):
- Blasphemer: Fire, Ice(おそらく 弱点 Fire / 耐性 Ice)
- Infernal Revenant: Ice, Wind, Physical(既存 enemies.json の ice -20 / wind -20 / physical +20 と整合)
- Autonomous Assault Unit - Typhon Destroyer: Electric, Wind, Fire(区別不明)
- Rewritten - Sanguine Sweeper: Fire, Wind, Physical(区別不明)

### 2.2 危局強襲戦 Ver.3.4(S3、12/2 開始の期)

| Stage | ボス | 弱点 | 耐性 |
|---|---|---|---|
| Trial 1 | Newborn Chain | Fire | Ice |
| Trial 2 | Phaethon of the Scorched Horizon | Ice, Wind | Physical |
| Trial 3 | Etheric Other – Truvia | Fire | Ice |
| Adversity | Integrated – Kusarikku | Fire | (記載なし) |

- Phaethon of the Scorched Horizon の弱点/耐性は既存 `scorched_horizon`(ice -20 / wind -20 / physical +20)と一致。同一ボス(焦天残火)と推定して versions に "3.3","3.4" 追記する案。
- レベル・防御・弱体倍率・ミアズマシールド・状態異常増減は記載なし。

### 2.3 既存 enemies.json との関係

- 再登場(versions 追記案): scorched_horizon (+3.3, +3.4)、infernal_revenant (+3.3)、kusarikku (+3.3)。S1 の "Integrated – Girtablullu" 系は既存 girtablullu / girtablullu_stagnant の異性体の可能性があるが別ボス扱いか不明(追加せず保留)。
- 新規と思われるもの(日本語名未確認): Blasphemer、Unknown Corruption Complex(「未確認複合侵蝕体」と推定。game8.jp の記事名に出現)、Discordant Solo – Vesper、Typhon Destroyer、Rewritten – Sanguine Sweeper、Newborn Chain、Etheric Other – Truvia、Integrated – Kusarikku。
- 下の JSON 案は、弱点/耐性が明確に分かるものだけを res に入れ、`defLv70` は既存の標準値 952.8 を **仮置き**(未確認)にしている。nameJa は英語名の仮置きなので採用前に wikiwiki で確認が必要。

## 3. (B) 危局バフ(原文は S2/S3 の英語。日本語原文は未取得)

### 3.1 Ver.3.3(S2、11/6〜11/20)

どのバフがどのボス段に付くかは S2 に明記なし(チーム推奨から推測)。

1. Blazing Radiance
   - "Anomaly Agents gain ATK +10% and Fire Anomaly Buildup Rate +10%"
   - "When Attribute Anomaly DMG triggers a critical hit, the whole squad gains Anomaly Proficiency +30 and Attribute Anomaly DMG +10% (15s)"
   - 対応案: atk_pct 10, anomaly_buildup_pct 10(炎のみ。note)、anomaly_proficiency 30, anomaly_dmg_pct 10
2. Storm Tribulation
   - "Wind DMG +40% and Wind CRIT DMG +40%"
   - "Attack Agents gain ATK +25% and Basic Attack DMG +40%"
   - 対応案: dmg_pct_element wind 40, crit_dmg 40(風属性限定。note)、atk_pct 25, basic_dmg_pct 40
3. Corroding Edge
   - "Electric DMG +30% and Sharp DMG +10%"
   - "Attack / Armorer Agents gain PEN Ratio +20% and Special Attack / EX Special Attack DMG +30%"
   - 対応案: dmg_pct_element electric 30, sharp_dmg_pct 10, pen_ratio 20, ex_dmg_pct 30(通常特殊と強化特殊の両方。note)

Phase I / Phase III のバフ: 見つからない。

### 3.2 Ver.3.4(S3、12/2 開始の期)

1. Temper(S3 では Newborn Chain と Adversity に推奨)
   - "Armorer specialty Agents gain DEF +7.5% and Fire DMG +35%."
   - "When an Agent triggers a critical hit, Laceration DMG increases by 10% for 5s (repeated triggers reset the duration)."
   - 対応案: def_pct 7.5, dmg_pct_element fire 35。Laceration(裂傷)ダメージ +10% は既存 stat に対応が不明確のため note(数値化しない)
2. Encircle(Phaethon に推奨)
   - "Anomaly specialty Agents gain ATK +15%, Ice DMG +30%, and Ether DMG +30%."
   - "Disorder DMG increases by 35% and Abloom DMG increases by 20%."
   - 対応案: atk_pct 15, dmg_pct_element ice 30, dmg_pct_element ether 30, disorder_dmg_pct 35, abloom_dmg_pct 20
3. Blazing Oblivion(Truvia に推奨)
   - "Agents gain Fire DMG +20% and Fire Anomaly Buildup Rate +10%."
   - "When an Agent deals Attribute Anomaly DMG and triggers a critical hit, the whole squad gains Attribute Anomaly DMG +20% for 15s (repeated triggers reset the duration)."
   - 対応案: dmg_pct_element fire 20, anomaly_buildup_pct 10(炎のみ。note)、anomaly_dmg_pct 20

他の期: 見つからない。

## 4. (B) 激変ノード(式輿防衛戦 第5層、英語名 Room Buffs)

### 4.1 Ver.3.3 10/30〜11/13(S4)

- Room 1: "Anomaly specialty Agents' Fire DMG increases by 20%." / "When an Agent deals Attribute Anomaly DMG and triggers a critical hit, the squad recovers 20 Energy, Attribute Anomaly DMG increases by 30% for 20 seconds. This effect can trigger once every 20 seconds."
  - 案: dmg_pct_element fire 20, anomaly_dmg_pct 30(エネルギー +20 は note)
- Room 2: "Agents' Sharp DMG increases by 20%, and DEF increases by 20%." / "When an Agent defeats an Elite enemy, Agents with the Stun specialty restore 30 Energy, and the whole squad restores 500 Decibels."
  - 案: sharp_dmg_pct 20, def_pct 20(エネルギー/デシベルは note)
- Room 3: "Attack specialty Agents' Ether DMG and Ice DMG increase by 20%, and CRIT DMG increases by 40%." / "When an Agent Stuns an enemy, their Stun recovery rate decreases by 15% for 15s; repeated triggers reset the duration."
  - 案: dmg_pct_element ether 20, dmg_pct_element ice 20, crit_dmg 40(ブレイク復帰速度 -15% は note)

### 4.2 Ver.3.3 11/27〜12/11(S5、現行)

- 05-1: "Attack specialty Agents' Wind DMG increases by 30% and CRIT DMG increases by 40%." / "After an Agent uses EX Special Attack, attacks ignore 20% of the enemy's Wind RES on hit for 15 seconds."
  - 案: dmg_pct_element wind 30, crit_dmg 40, enemy_res_down_pct wind 20(既存 cn_3_2_3_05_1 の「耐性無視」と同じ表現)
- 05-2: "Armorer specialty Agents' DEF increases by 15%, and Sharp DMG increases by 15%." / "When an Agent's attack hits an enemy, it ignores 10% of the enemy's Fire RES and Electric RES."
  - 案: def_pct 15, sharp_dmg_pct 15, enemy_res_down_pct fire 10, enemy_res_down_pct electric 10
- 05-3: "Agents' Anomaly Proficiency increases by 30." / "After Stunning an enemy, their Stun recovery rate decreases by 10% for 15 seconds." / "While in Ether Veil, Agent ATK increases by 15%, and attacks ignore 20% of the enemy's Ether RES."
  - 案: anomaly_proficiency 30, atk_pct 15, enemy_res_down_pct ether 20(ブレイク復帰速度 -10% は note)

### 4.3 Ver.3.4 の激変ノード: 見つからない。

## 5. 追加案

### 5.1 enemies.json への追加 JSON 案(仮置き値を含む。note に明記)

```json
{
  "newEnemies": [
    {
      "id": "blasphemer",
      "nameJa": "Blasphemer(日本語名未確認)",
      "nameEn": "Blasphemer",
      "level": 70,
      "defLv70": 952.8,
      "res": { "fire": -20, "ice": 20 },
      "stunMultiplier": 150,
      "anomalyTakenPct": 0,
      "versions": ["3.3"],
      "note": "Ver.3.3 Phase I/II 試練。弱点/耐性は topuplive の Fire, Ice 表記からの推定(区別未確認)。レベル・防御は未確認の仮置き",
      "sourceUrl": "https://www.topuplive.com/news/zzz-deadly-assault-3-3-guide.html"
    },
    {
      "id": "newborn_chain",
      "nameJa": "Newborn Chain(日本語名未確認)",
      "nameEn": "Newborn Chain",
      "level": 70,
      "defLv70": 952.8,
      "res": { "fire": -20, "ice": 20 },
      "stunMultiplier": 150,
      "anomalyTakenPct": 0,
      "versions": ["3.4"],
      "note": "Ver.3.4 試練1。レベル・防御・弱体倍率は未確認の仮置き",
      "sourceUrl": "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html"
    },
    {
      "id": "etheric_other_truvia",
      "nameJa": "Etheric Other – Truvia(日本語名未確認)",
      "nameEn": "Etheric Other - Truvia",
      "level": 70,
      "defLv70": 952.8,
      "res": { "fire": -20, "ice": 20 },
      "stunMultiplier": 150,
      "anomalyTakenPct": 0,
      "versions": ["3.4"],
      "note": "Ver.3.4 試練3。レベル・防御・弱体倍率は未確認の仮置き",
      "sourceUrl": "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html"
    },
    {
      "id": "kusarikku_integrated",
      "nameJa": "Integrated – Kusarikku(日本語名未確認)",
      "nameEn": "Integrated - Kusarikku",
      "level": 70,
      "defLv70": 952.8,
      "res": { "fire": -20 },
      "stunMultiplier": 150,
      "anomalyTakenPct": 0,
      "versions": ["3.4"],
      "note": "Ver.3.4 逆境モード。耐性は記載なし。レベル・防御は未確認の仮置き。逆境モードは通常版と数値が異なる可能性あり",
      "sourceUrl": "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html"
    }
  ],
  "versionsAppend": {
    "scorched_horizon": ["3.3", "3.4"],
    "infernal_revenant": ["3.3"],
    "kusarikku": ["3.3"]
  }
}
```

登場するが res の区別が不明のため JSON 案から除外: Typhon Destroyer、Sanguine Sweeper、Unknown Corruption Complex、Vesper、Integrated - Girtablullu 系。

### 5.2 fixed_presets.ts への追加 TS 案

`FixedPreset.group` の型リテラルに下記 4 つを追加する必要がある。日本語バフ名は未確認のため label は英語名。

```ts
// group 型に追加: "危局強襲戦 Ver.3.3 第2期" | "危局強襲戦 Ver.3.4 第1期" | "激変ノード Ver.3.3 第1期" | "激変ノード Ver.3.3 第2期"
// ※ 期の番号は不確実(3.3 は topuplive の 11/6〜20 を Phase II 相当と推定、激変は 10/30〜11/13 と 11/27〜12/11 の 2 期)
  {
    id: "da_3_3_2_blazing_radiance",
    label: "Blazing Radiance(異常 ATK+10%、蓄積+10%、属性異常会心後の異常マスタリー+30・異常ダメ+10%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "atk_pct", value: 10 },
      { stat: "anomaly_buildup_pct", value: 10 },
      { stat: "anomaly_proficiency", value: 30 },
      { stat: "anomaly_dmg_pct", value: 10 },
    ],
    note: "攻撃力は異常特性限定、蓄積効率は炎属性異常のみ、後半は属性異常会心後(上限値として収録)",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-3-guide.html",
  },
  {
    id: "da_3_3_2_storm_tribulation",
    label: "Storm Tribulation(風ダメ+40%、風会心ダメ+40%、強攻の ATK+25%・通常攻撃ダメ+40%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 40, element: "wind" },
      { stat: "crit_dmg", value: 40 },
      { stat: "atk_pct", value: 25 },
      { stat: "basic_dmg_pct", value: 40 },
    ],
    note: "会心ダメ+40% は風属性攻撃のみ。ATK/通常攻撃ダメは強攻限定",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-3-guide.html",
  },
  {
    id: "da_3_3_2_corroding_edge",
    label: "Corroding Edge(電気ダメ+30%、鋭撃ダメ+10%、強攻/防護の貫通率+20%・特殊/強化特殊ダメ+30%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "electric" },
      { stat: "sharp_dmg_pct", value: 10 },
      { stat: "pen_ratio", value: 20 },
      { stat: "ex_dmg_pct", value: 30 },
    ],
    note: "貫通率/特殊ダメは強攻・防護限定。ex_dmg_pct は特殊と強化特殊の両方を指す(通常特殊用 stat なし)",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-3-guide.html",
  },
  {
    id: "da_3_4_1_temper",
    label: "Temper(防護の DEF+7.5%・炎ダメ+35%、会心時に裂傷ダメ+10%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "def_pct", value: 7.5 },
      { stat: "dmg_pct_element", value: 35, element: "fire" },
    ],
    note: "裂傷ダメージ+10%(会心時 5 秒)は既存 stat で表せないため数値化しない。DEF/炎ダメは防護限定",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html",
  },
  {
    id: "da_3_4_1_encircle",
    label: "Encircle(異常の ATK+15%・氷/エーテルダメ+30%、混沌ダメ+35%、狂咲ダメ+20%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "atk_pct", value: 15 },
      { stat: "dmg_pct_element", value: 30, element: "ice" },
      { stat: "dmg_pct_element", value: 30, element: "ether" },
      { stat: "disorder_dmg_pct", value: 35 },
      { stat: "abloom_dmg_pct", value: 20 },
    ],
    note: "ATK/氷/エーテルダメは異常特性限定(上限値として収録)",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html",
  },
  {
    id: "da_3_4_1_blazing_oblivion",
    label: "Blazing Oblivion(炎ダメ+20%、炎蓄積+10%、属性異常会心後の異常ダメ+20%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 20, element: "fire" },
      { stat: "anomaly_buildup_pct", value: 10 },
      { stat: "anomaly_dmg_pct", value: 20 },
    ],
    note: "蓄積効率は炎属性異常のみ。異常ダメは属性異常会心後 15 秒(上限値として収録)",
    sourceUrl: "https://www.topuplive.com/news/zzz-deadly-assault-3-4-guide.html",
  },
  {
    id: "cn_3_3_2_05_1",
    label: "激変 05-1(強攻の風ダメ+30%・会心ダメ+40%、強化特殊後に風耐性20%無視)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "wind" },
      { stat: "crit_dmg", value: 40 },
      { stat: "enemy_res_down_pct", value: 20, element: "wind" },
    ],
    note: "強攻限定。耐性無視は強化特殊後 15 秒(上限値として収録)",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide-nov-27-dec-11.html",
  },
  {
    id: "cn_3_3_2_05_2",
    label: "激変 05-2(防護の DEF+15%・鋭撃ダメ+15%、命中で炎/電気耐性10%無視)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "def_pct", value: 15 },
      { stat: "sharp_dmg_pct", value: 15 },
      { stat: "enemy_res_down_pct", value: 10, element: "fire" },
      { stat: "enemy_res_down_pct", value: 10, element: "electric" },
    ],
    note: "DEF/鋭撃ダメは防護限定",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide-nov-27-dec-11.html",
  },
  {
    id: "cn_3_3_2_05_3",
    label: "激変 05-3(異常マスタリー+30、エーテルベール中 ATK+15%・エーテル耐性20%無視)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "anomaly_proficiency", value: 30 },
      { stat: "atk_pct", value: 15 },
      { stat: "enemy_res_down_pct", value: 20, element: "ether" },
    ],
    note: "撃破後のブレイク復帰速度 -10% は数値化しない。ATK/耐性無視はエーテルベール中(上限値として収録)",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide-nov-27-dec-11.html",
  },
  {
    id: "cn_3_3_1_05_1",
    label: "激変 05-1(異常の炎ダメ+20%、属性異常会心後の異常ダメ+30%)",
    group: "激変ノード Ver.3.3 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 20, element: "fire" },
      { stat: "anomaly_dmg_pct", value: 30 },
    ],
    note: "エネルギー+20 は数値化しない。炎ダメは異常特性限定。異常ダメは 20 秒に 1 回の発動",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide.html",
  },
  {
    id: "cn_3_3_1_05_2",
    label: "激変 05-2(鋭撃ダメ+20%、DEF+20%)",
    group: "激変ノード Ver.3.3 第1期",
    buffs: [
      { stat: "sharp_dmg_pct", value: 20 },
      { stat: "def_pct", value: 20 },
    ],
    note: "エリート撃破時のエネルギー+30 / デシベル+500 は数値化しない",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide.html",
  },
  {
    id: "cn_3_3_1_05_3",
    label: "激変 05-3(強攻のエーテル/氷ダメ+20%・会心ダメ+40%)",
    group: "激変ノード Ver.3.3 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 20, element: "ether" },
      { stat: "dmg_pct_element", value: 20, element: "ice" },
      { stat: "crit_dmg", value: 40 },
    ],
    note: "強攻限定。ブレイク復帰速度 -15% は数値化しない",
    sourceUrl: "https://www.topuplive.com/news/zzz-3-3-shiyu-defense-floor-5-guide.html",
  },
```

注: 激変の「第1期/第2期」は 3.3 内の便宜上の呼称(日付は 10/30〜11/13 と 11/27〜12/11)。S4 の部屋番号は "Room 1〜3" のみで 05-x の表記は S5 にしかない(5 層の 3 部屋と仮定)。

## 6. 調べたが分からなかったこと

- wikiwiki の原文(日本語のバフ名・ボス名・防御・レベル): Cloudflare 403 で未取得。
- 危局 3.3 Phase I / III のバフ、各期の日付、3.4 の 2 期目以降。
- 新ボスの基礎防御、弱体倍率、ミアズマシールド、状態異常ダメージ増減、固有ギミック。
- 激変ノード Ver.3.4。
- Temper の "Laceration" が日本語で何か(裂傷=鋭御の重傷系かは未確認)。
