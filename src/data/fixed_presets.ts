import type { FixedBuff } from "../lib/compare";

/**
 * 危局強襲戦 / 式輿防衛戦 激変ノードのバフのプリセット(固定バフ行として追加する)。
 * 出典: wikiwiki 危局強襲戦(https://wikiwiki.jp/zenless/危局強襲戦)、式輿防衛戦(https://wikiwiki.jp/zenless/式輿防衛戦)。
 * 役割限定(「強攻の攻撃力+20%」など)や条件付き(「終結スキル後」)も上限値として収録する(既存 DB と同じ方針)。
 * 既存 stat で表現できない効果(ブレイク値 / エネルギー)は note に残し数値化しない。
 */
export interface FixedPreset {
  id: string;
  label: string;
  /** 表示のまとまり(新しい期から並べる) */
  group: `${"危局強襲戦" | "激変ノード"} Ver.${string} 第${number}期`;
  buffs: FixedBuff[];
  note: string;
  sourceUrl: string;
}

const DA = "https://wikiwiki.jp/zenless/危局強襲戦";
const DA5 = "https://wikiwiki.jp/zenless/危局強襲戦/過去データ5";
const SD = "https://wikiwiki.jp/zenless/式輿防衛戦";
const sdSeason = (n: number) => `https://wikiwiki.jp/zenless/式輿防衛戦/シーズン${n}`;

/**
 * Ver.3.3〜3.4 は 2026-12-11 に wikiwiki の原文を取得して作成(抜粋は data/wikiwiki/ に保存、git 管理外)。
 * 期の対応: 危局 Ver.3.3 = 2026年10月2期 / 11月1期 / 11月2期、Ver.3.4 第1期 = 2026/12/02〜(第2期以降のバフは未公開)。
 * 激変 Ver.3.3 = シーズン60〜62 の第五防衛線 05-1〜05-3、Ver.3.4 = 式輿防衛戦の「現Verのバフ」(05-1〜05-3 は掲載順から推定)
 */
const V34_V33: FixedPreset[] = [
  // ---- 危局強襲戦 Ver.3.4 第1期(2026/12/02〜12/18) ----
  {
    id: "da_3_4_1_yakiire",
    label: "焼入れ(鋭御の防御力+7.5%、炎ダメ+35%、会心後の暴傷ダメ+10%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "def_pct", value: 7.5 },
      { stat: "dmg_pct_element", value: 35, element: "fire" },
      { stat: "sharp_crit_dmg", value: 10 },
    ],
    note: "防御力 +7.5% と炎ダメ +35% は[鋭御]限定、暴傷ダメ +10% は会心発生後 5 秒(上限値として収録)",
    sourceUrl: DA,
  },
  {
    id: "da_3_4_1_ryouran",
    label: "繚乱(異常の攻撃力+15%、氷/エーテルダメ+30%、混沌ダメ+35%、狂咲ダメ+20%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "atk_pct", value: 15 },
      { stat: "dmg_pct_element", value: 30, element: "ice" },
      { stat: "dmg_pct_element", value: 30, element: "ether" },
      { stat: "disorder_dmg_pct", value: 35 },
      { stat: "abloom_dmg_pct", value: 20 },
    ],
    note: "すべて[異常]エージェント限定",
    sourceUrl: DA,
  },
  {
    id: "da_3_4_1_shijun",
    label: "至純(炎ダメ+20%、炎の蓄積効率+10%、状態異常会心後の状態異常ダメ+20%)",
    group: "危局強襲戦 Ver.3.4 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 20, element: "fire" },
      { stat: "anomaly_buildup_pct", value: 10, element: "fire" },
      { stat: "anomaly_dmg_pct", value: 20 },
    ],
    note: "状態異常ダメ +20% は状態異常ダメージで会心が発生した後 15 秒(上限値として収録。状態異常の会心はフィオニーなどキャラ固有)",
    sourceUrl: DA,
  },
  // ---- 激変ノード Ver.3.4 ----
  {
    id: "cn_3_4_1_05_1",
    label: "激変 05-1(防御力+15%、鋭撃ダメ+20%、鋭御の炎耐性20%無視)",
    group: "激変ノード Ver.3.4 第1期",
    buffs: [
      { stat: "def_pct", value: 15 },
      { stat: "sharp_dmg_pct", value: 20 },
      { stat: "enemy_res_down_pct", value: 20, element: "fire" },
    ],
    note: "2026/12/11〜12/25。炎耐性無視は[鋭御]の攻撃。パリィ支援のブレイク値 5% は数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_1_05_2",
    label: "激変 05-2(異常の炎の蓄積効率+10%・炎の状態異常ダメ+10%、状態異常会心後の異常マスタリー+60)",
    group: "激変ノード Ver.3.4 第1期",
    buffs: [
      { stat: "anomaly_buildup_pct", value: 10, element: "fire" },
      { stat: "anomaly_dmg_pct", value: 10, element: "fire" },
      { stat: "anomaly_proficiency", value: 60 },
    ],
    note: "2026/12/11〜12/25。異常マスタリー +60 は状態異常ダメージで会心が発生した後 20 秒(上限値)。エネルギー回復は数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_1_05_3",
    label: "激変 05-3(強攻の風ダメ+30%・攻撃力+10%、強化特殊後の風耐性20%無視・通常ダメ+40%)",
    group: "激変ノード Ver.3.4 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "wind" },
      { stat: "atk_pct", value: 10 },
      { stat: "enemy_res_down_pct", value: 20, element: "wind" },
      { stat: "basic_dmg_pct", value: 40 },
    ],
    note: "2026/12/11〜12/25。風ダメ・攻撃力は[強攻]限定。通常攻撃ダメは攻撃種別「通常攻撃」選択時のみ有効",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_2_05_1",
    label: "激変 05-1(異常の攻撃力+15%、電気異常後の混沌ダメ+40%・異常マスタリー+40)",
    group: "激変ノード Ver.3.4 第2期",
    buffs: [
      { stat: "atk_pct", value: 15 },
      { stat: "disorder_dmg_pct", value: 40 },
      { stat: "anomaly_proficiency", value: 40 },
    ],
    note: "2026/12/25〜2027/01/08(予定)。攻撃力は[異常]限定。混沌ダメ・異常マスタリーは敵を電気の状態異常にした後 15 秒(上限値)",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_2_05_2",
    label: "激変 05-2(炎ダメ+30%、鋭御の強化特殊後の防御力+10%・鋭撃ダメ+20%)",
    group: "激変ノード Ver.3.4 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "fire" },
      { stat: "def_pct", value: 10 },
      { stat: "sharp_dmg_pct", value: 20 },
    ],
    note: "2026/12/25〜2027/01/08(予定)。防御力・鋭撃ダメは[鋭御]が強化特殊スキルを発動した後 15 秒(上限値)。チームのブレイク値 +20% は数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_2_05_3",
    label: "激変 05-3(HP+15%、透徹ダメ+30%、命破の終結後の会心ダメ+30%)",
    group: "激変ノード Ver.3.4 第2期",
    buffs: [
      { stat: "hp_pct", value: 15 },
      { stat: "sheer_dmg_pct", value: 30 },
      { stat: "crit_dmg", value: 30 },
    ],
    note: "2026/12/25〜2027/01/08(予定)。会心ダメは[命破]が終結スキルを発動した後 20 秒(上限値)",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_3_05_1",
    label: "激変 05-1(防御力+20%、鋭撃ダメ+10%、鋭御の全属性耐性15%・炎耐性15%無視)",
    group: "激変ノード Ver.3.4 第3期",
    buffs: [
      { stat: "def_pct", value: 20 },
      { stat: "sharp_dmg_pct", value: 10 },
      { stat: "enemy_res_ignore_all_pct", value: 15 },
      { stat: "enemy_res_down_pct", value: 15, element: "fire" },
    ],
    note: "2027/01/08〜01/22(予定)。耐性無視は[鋭御]の攻撃。パリィ支援のブレイク値 5% は数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_3_05_2",
    label: "激変 05-2(異常の攻撃力+10%・異常マスタリー+30、電気異常後の蓄積効率+10%・混沌ダメ+25%)",
    group: "激変ノード Ver.3.4 第3期",
    buffs: [
      { stat: "atk_pct", value: 10 },
      { stat: "anomaly_proficiency", value: 30 },
      { stat: "anomaly_buildup_pct", value: 10 },
      { stat: "disorder_dmg_pct", value: 25 },
    ],
    note: "2027/01/08〜01/22(予定)。攻撃力・異常マスタリーは[異常]限定。蓄積効率・混沌ダメは敵を電気の状態異常にした後 15 秒(上限値)",
    sourceUrl: SD,
  },
  {
    id: "cn_3_4_3_05_3",
    label: "激変 05-3(支援の強化特殊後のチーム攻撃力+20%、風ダメ+30%、風耐性20%無視)",
    group: "激変ノード Ver.3.4 第3期",
    buffs: [
      { stat: "atk_pct", value: 20 },
      { stat: "dmg_pct_element", value: 30, element: "wind" },
      { stat: "enemy_res_down_pct", value: 20, element: "wind" },
    ],
    note: "2027/01/08〜01/22(予定)。攻撃力は[支援]が強化特殊スキルを発動した後 15 秒(上限値)",
    sourceUrl: SD,
  },
  // ---- 危局強襲戦 Ver.3.3 ----
  {
    id: "da_3_3_1_insei",
    label: "隕星(異常 3 名で異常マスタリー+50、状態異常会心後の状態異常ダメ+20%・炎は+30%)",
    group: "危局強襲戦 Ver.3.3 第1期",
    buffs: [
      { stat: "anomaly_proficiency", value: 50 },
      { stat: "anomaly_dmg_pct", value: 20 },
      { stat: "anomaly_dmg_pct", value: 10, element: "fire" },
    ],
    note: "2026年10月2期。異常マスタリーは[異常] 2 名で +20 / 3 名で +50(上限値)。状態異常ダメは[異常]の状態異常ダメージで会心が発生した後 15 秒(上限値)",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_1_tenkou",
    label: "天光(特殊/強化特殊後の鋭撃ダメ+30%、電気/エーテル耐性20%無視)",
    group: "危局強襲戦 Ver.3.3 第1期",
    buffs: [
      { stat: "sharp_dmg_pct", value: 30 },
      { stat: "enemy_res_down_pct", value: 20, element: "electric" },
      { stat: "enemy_res_down_pct", value: 20, element: "ether" },
    ],
    note: "2026年10月2期。特殊スキル/強化特殊スキルの後 15 秒(上限値)。撃破のブレイク値 +20%・エネルギー獲得効率 +20% は数値化しない",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_1_gokusai",
    label: "極彩(状態異常ダメ+15%、ブレイク中はさらに+25%)",
    group: "危局強襲戦 Ver.3.3 第1期",
    buffs: [{ stat: "anomaly_dmg_pct", value: 40 }],
    note: "2026年10月2期。ブレイク中の敵への上限値 +40%(非ブレイク時は +15%)。撃破のブレイク値・ブレイク復帰速度は数値化しない",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_2_kakuyou",
    label: "赫耀(異常の攻撃力+10%・炎の蓄積効率+10%、状態異常会心後の異常マスタリー+30・状態異常ダメ+10%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "atk_pct", value: 10 },
      { stat: "anomaly_buildup_pct", value: 10, element: "fire" },
      { stat: "anomaly_proficiency", value: 30 },
      { stat: "anomaly_dmg_pct", value: 10 },
    ],
    note: "2026年11月1期。攻撃力・蓄積効率は[異常]限定。異常マスタリー・状態異常ダメは状態異常ダメージで会心が発生した後 15 秒(上限値)",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_2_retsuran",
    label: "烈嵐(風ダメ+40%、風の会心ダメ+40%、強攻の攻撃力+25%・通常ダメ+40%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 40, element: "wind" },
      { stat: "crit_dmg", value: 40, element: "wind" },
      { stat: "atk_pct", value: 25 },
      { stat: "basic_dmg_pct", value: 40 },
    ],
    note: "2026年11月1期。攻撃力・通常攻撃ダメは[強攻]限定。通常攻撃ダメは攻撃種別「通常攻撃」選択時のみ有効",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_2_eishoku",
    label: "鋭蝕(電気ダメ+30%、鋭撃ダメ+10%、強攻/鋭御の貫通率+20%・強化特殊ダメ+30%)",
    group: "危局強襲戦 Ver.3.3 第2期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "electric" },
      { stat: "sharp_dmg_pct", value: 10 },
      { stat: "pen_ratio", value: 20 },
      { stat: "ex_dmg_pct", value: 30 },
    ],
    note: "2026年11月1期。貫通率・スキルダメは[強攻]・[鋭御]限定。原文は『特殊スキル』『強化特殊スキル』の与ダメ +30%。特殊スキルの種別 stat が無いため強化特殊ダメ(攻撃種別「強化特殊スキル」選択時)として収録",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_3_sounagi",
    label: "霜凪(風ダメ+30%、風耐性30%無視、強攻の会心ダメ+40%・通常ダメ+50%)",
    group: "危局強襲戦 Ver.3.3 第3期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "wind" },
      { stat: "enemy_res_down_pct", value: 30, element: "wind" },
      { stat: "crit_dmg", value: 40 },
      { stat: "basic_dmg_pct", value: 50 },
    ],
    note: "2026年11月2期。会心ダメ・通常攻撃ダメは[強攻]限定。通常攻撃ダメは攻撃種別「通常攻撃」選択時のみ有効",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_3_honrai",
    label: "奔雷(防御力+10%、鋭撃ダメ+15%、スキル後の電気/風ダメ+20%)",
    group: "危局強襲戦 Ver.3.3 第3期",
    buffs: [
      { stat: "def_pct", value: 10 },
      { stat: "sharp_dmg_pct", value: 15 },
      { stat: "dmg_pct_element", value: 20, element: "electric" },
      { stat: "dmg_pct_element", value: 20, element: "wind" },
    ],
    note: "2026年11月2期。電気/風ダメは強化特殊・特殊・終結スキルの後 15 秒(上限値)",
    sourceUrl: DA5,
  },
  {
    id: "da_3_3_3_shijun",
    label: "至純(異常の攻撃力+10%・炎/風の蓄積効率+10%、状態異常会心後の状態異常ダメ+20%)",
    group: "危局強襲戦 Ver.3.3 第3期",
    buffs: [
      { stat: "atk_pct", value: 10 },
      { stat: "anomaly_buildup_pct", value: 10, element: "fire" },
      { stat: "anomaly_buildup_pct", value: 10, element: "wind" },
      { stat: "anomaly_dmg_pct", value: 20 },
    ],
    note: "2026年11月2期。攻撃力・蓄積効率は[異常]限定。状態異常ダメは状態異常ダメージで会心が発生した後 20 秒(上限値)。エネルギー 20Pt は数値化しない",
    sourceUrl: DA5,
  },
  // ---- 激変ノード Ver.3.3(シーズン60〜62) ----
  {
    id: "cn_3_3_1_05_1",
    label: "激変 05-1(異常の炎ダメ+20%、状態異常会心後の状態異常ダメ+30%)",
    group: "激変ノード Ver.3.3 第1期",
    buffs: [
      { stat: "dmg_pct_element", value: 20, element: "fire" },
      { stat: "anomaly_dmg_pct", value: 30 },
    ],
    note: "シーズン60(〜11/13)。炎ダメは[異常]限定。状態異常ダメは状態異常ダメージで会心が発生した後 20 秒(上限値)",
    sourceUrl: sdSeason(60),
  },
  {
    id: "cn_3_3_1_05_2",
    label: "激変 05-2(鋭撃ダメ+20%、防御力+20%)",
    group: "激変ノード Ver.3.3 第1期",
    buffs: [
      { stat: "sharp_dmg_pct", value: 20 },
      { stat: "def_pct", value: 20 },
    ],
    note: "シーズン60(〜11/13)。精鋭撃破時のエネルギー / デシベルは数値化しない",
    sourceUrl: sdSeason(60),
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
    note: "シーズン60(〜11/13)。[強攻]限定。ブレイク復帰速度は数値化しない",
    sourceUrl: sdSeason(60),
  },
  {
    id: "cn_3_3_2_05_1",
    label: "激変 05-1(強攻の攻撃力+35%・風ダメ+20%、終結命中で風耐性-15%)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "atk_pct", value: 35 },
      { stat: "dmg_pct_element", value: 20, element: "wind" },
      { stat: "enemy_res_down_pct", value: 15, element: "wind" },
    ],
    note: "シーズン61(〜11/27)。攻撃力・風ダメは[強攻]限定。風耐性ダウンは終結スキルの命中後 30 秒(上限値)",
    sourceUrl: sdSeason(61),
  },
  {
    id: "cn_3_3_2_05_2",
    label: "激変 05-2(状態異常会心後の攻撃力+10%・状態異常ダメ+20%、炎異常で炎耐性-10%)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "atk_pct", value: 10 },
      { stat: "anomaly_dmg_pct", value: 20 },
      { stat: "enemy_res_down_pct", value: 10, element: "fire" },
    ],
    note: "シーズン61(〜11/27)。攻撃力・状態異常ダメは[異常]の状態異常ダメージで会心が発生した後 15 秒、炎耐性ダウンは炎の状態異常を付与した後 15 秒(上限値)",
    sourceUrl: sdSeason(61),
  },
  {
    id: "cn_3_3_2_05_3",
    label: "激変 05-3(透徹ダメ+35%、命破の終結後の炎/氷ダメ+50%)",
    group: "激変ノード Ver.3.3 第2期",
    buffs: [
      { stat: "sheer_dmg_pct", value: 35 },
      { stat: "dmg_pct_element", value: 50, element: "fire" },
      { stat: "dmg_pct_element", value: 50, element: "ice" },
    ],
    note: "シーズン61(〜11/27)。炎/氷ダメは[命破]が終結スキルを発動した後 15 秒(上限値)",
    sourceUrl: sdSeason(61),
  },
  {
    id: "cn_3_3_3_05_1",
    label: "激変 05-1(強攻の風ダメ+30%・会心ダメ+40%、強化特殊後の風耐性20%無視)",
    group: "激変ノード Ver.3.3 第3期",
    buffs: [
      { stat: "dmg_pct_element", value: 30, element: "wind" },
      { stat: "crit_dmg", value: 40 },
      { stat: "enemy_res_down_pct", value: 20, element: "wind" },
    ],
    note: "シーズン62(〜12/11)。風ダメ・会心ダメは[強攻]限定。風耐性無視は強化特殊スキルの後 15 秒(上限値)",
    sourceUrl: sdSeason(62),
  },
  {
    id: "cn_3_3_3_05_2",
    label: "激変 05-2(鋭御の防御力+15%・鋭撃ダメ+15%、炎/電気耐性10%無視)",
    group: "激変ノード Ver.3.3 第3期",
    buffs: [
      { stat: "def_pct", value: 15 },
      { stat: "sharp_dmg_pct", value: 15 },
      { stat: "enemy_res_down_pct", value: 10, element: "fire" },
      { stat: "enemy_res_down_pct", value: 10, element: "electric" },
    ],
    note: "シーズン62(〜12/11)。防御力・鋭撃ダメは[鋭御]限定",
    sourceUrl: sdSeason(62),
  },
  {
    id: "cn_3_3_3_05_3",
    label: "激変 05-3(異常マスタリー+30、エーテルベール中の攻撃力+15%・エーテル耐性20%無視)",
    group: "激変ノード Ver.3.3 第3期",
    buffs: [
      { stat: "anomaly_proficiency", value: 30 },
      { stat: "atk_pct", value: 15 },
      { stat: "enemy_res_down_pct", value: 20, element: "ether" },
    ],
    note: "シーズン62(〜12/11)。攻撃力・エーテル耐性無視は「エーテルベール」の効果を受けている間(上限値)。ブレイク復帰速度は数値化しない",
    sourceUrl: sdSeason(62),
  },
];

export const FIXED_PRESETS: FixedPreset[] = [
  ...V34_V33,
  {
    id: "da_3_2_3_hagyo",
    label: "破御(強攻の攻撃力+20%、終結後の会心ダメ+50%)",
    group: "危局強襲戦 Ver.3.2 第3期",
    buffs: [
      { stat: "atk_pct", value: 20 },
      { stat: "crit_dmg", value: 50 },
    ],
    note: "ブレイク値+20% は数値化しない。攻撃力+20% は強攻限定、会心ダメ+50% は終結スキル後(上限値として収録)",
    sourceUrl: DA,
  },
  {
    id: "da_3_2_3_rinretsu",
    label: "凛冽(氷ダメ+15%、異常マスタリー+60、狂咲/混沌後の異常・混沌ダメ+25%)",
    group: "危局強襲戦 Ver.3.2 第3期",
    buffs: [
      { stat: "dmg_pct_element", value: 15, element: "ice" },
      { stat: "anomaly_proficiency", value: 60 },
      { stat: "anomaly_dmg_pct", value: 25 },
      { stat: "disorder_dmg_pct", value: 25 },
      { stat: "anomaly_buildup_pct", value: 15 },
    ],
    note: "狂咲/混沌発動後のチーム効果は上限値として常時扱い",
    sourceUrl: DA,
  },
  {
    id: "da_3_2_3_eijin",
    label: "鋭刃(防御力+15%、鋭撃ダメ+15%、特殊/強化特殊後の電気・風ダメ+30%)",
    group: "危局強襲戦 Ver.3.2 第3期",
    buffs: [
      { stat: "def_pct", value: 15 },
      { stat: "sharp_dmg_pct", value: 15 },
      { stat: "dmg_pct_element", value: 30, element: "electric" },
      { stat: "dmg_pct_element", value: 30, element: "wind" },
    ],
    note: "撃破の強化特殊ブレイク値+20% は数値化しない",
    sourceUrl: DA,
  },
  {
    id: "cn_3_2_3_05_1",
    label: "激変 05-1(鋭撃ダメ+20%、スキル命中で貫通率+10%、ブレイク中の敵の電気耐性15%無視)",
    group: "激変ノード Ver.3.2 第3期",
    buffs: [
      { stat: "sharp_dmg_pct", value: 20 },
      { stat: "pen_ratio", value: 10 },
      { stat: "enemy_res_down_pct", value: 15, element: "electric" },
    ],
    note: "撃破のエネルギー+15 は数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_2_3_05_2",
    label: "激変 05-2(異常特性 3 名で状態異常ダメ+60%)",
    group: "激変ノード Ver.3.2 第3期",
    buffs: [{ stat: "anomaly_dmg_pct", value: 60 }],
    note: "異常特性 2 名なら +10%(現行ステージ表記。予定表は +50%)。入場時デシベルは数値化しない",
    sourceUrl: SD,
  },
  {
    id: "cn_3_2_3_05_3",
    label: "激変 05-3(炎/エーテルダメ+15%、透徹ダメ+15%、終結ダメ+30%、全属性耐性10%無視)",
    group: "激変ノード Ver.3.2 第3期",
    buffs: [
      { stat: "dmg_pct_element", value: 15, element: "fire" },
      { stat: "dmg_pct_element", value: 15, element: "ether" },
      { stat: "sheer_dmg_pct", value: 15 },
      { stat: "ult_dmg_pct", value: 30 },
      { stat: "enemy_res_ignore_all_pct", value: 10 },
    ],
    note: "終結スキル関連は攻撃種別「終結スキル」選択時のみ有効",
    sourceUrl: SD,
  },
];
