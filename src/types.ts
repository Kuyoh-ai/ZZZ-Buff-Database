/** 属性 */
export type Element = "physical" | "fire" | "ice" | "electric" | "ether" | "auric_ink" | "wind" | "lumiflux";
/** 役割(特性) */
export type Role = "attack" | "stun" | "anomaly" | "support" | "defense" | "rupture" | "armorer";
export type Rarity = "S" | "A";

/** 支援スキルの種類(パリィ支援 / 回避支援)。シーザーの追加能力条件の判定に使う */
export type AssistType = "parry" | "evasive";

/** 追加能力の発動条件(構造化)。いずれか 1 つでも満たせば発動(OR)。判定は src/lib/activation.ts */
export interface AdditionalAbilityActivation {
  /** 自身と同じ属性(element / subElement のいずれか)のメンバーがいる */
  sameElement?: boolean;
  /** 自身と同じ陣営(大区分で判定)のメンバーがいる */
  sameFaction?: boolean;
  /** いずれかの役割のメンバーがいる(「他の[異常]」も含む。自分以外のメンバーで判定するため同じ扱い) */
  roles?: Role[];
  /** 『パリィ支援』を発動できる他のメンバーがいる(assist === "parry") */
  parrySupport?: boolean;
  /** ポテンシャル解放(T1 以降)で条件に追加される役割(例: クレタの[鋭御])。出し手のポテンシャル設定が 1 以上のとき roles と同様に扱う */
  potentialRoles?: Role[];
}

export interface AdditionalAbility {
  name: string;
  /** 原文の発動条件(「チームに…時に発動」) */
  condition: string;
  /** 表示用の短縮形(例「同属性 / 同陣営 / [命破]」) */
  conditionShort: string;
  /** conditionShort を構造化したもの(アタッカー選択時の自動判定に使う) */
  activation?: AdditionalAbilityActivation;
  sourceUrl: string;
}

export interface Character {
  /** 英字snake_case。バフJSONのファイル名と一致させる */
  id: string;
  nameJa: string;
  nameEn: string;
  rarity: Rarity;
  element: Element;
  /** 霜烈(frost)・玄墨など複合属性の第二属性(任意) */
  subElement?: Element;
  role: Role;
  /** 支援スキルの種類(HoYoWiki の「パリィ支援：〜」/「回避支援：〜」) */
  assist: AssistType;
  /** 陣営ID(snake_case)。ラベルは factions.ts */
  faction: string;
  /** モチーフ音動機 */
  wengine: { nameJa: string; nameEn: string };
  /** 実装バージョン(例 "1.0") */
  releaseVersion: string;
  /** ポテンシャル解放(6段階)が実装されているか */
  hasPotential?: boolean;
  /** 「乱流」持ち(ヴェリナ): 味方が風化中の敵に風化以外の状態異常を付与すると、その継続ダメージの代わりに自身の乱流ダメージが発生する。比較計算(状態異常モード)ではチームの異常ダメージを乱流に換算する */
  turbulence?: boolean;
  /** 「狂咲」のダメージが異常マスタリーに比例する(ビビアン: 異常マスタリー 10Pt につき元の状態異常ダメージの X%)。狂咲モードでは異常マスタリーが 2 回乗る */
  abloomApScaling?: boolean;
  /** 追加能力の名称と発動条件(HoYoWiki 原文と短縮形)。トグルのラベルに使う */
  additionalAbility?: AdditionalAbility;
  /** キャラ一覧の参照元URL */
  sourceUrl: string;
}

/** バフの受け手 */
export type BuffTarget =
  | "self" // 自身のみ
  | "team" // チーム全員(自身含む。excludeSelfで除外)
  | "enemy" // 敵へのデバフ(全アタッカーに有効)
  | "next_swap_in" // 次に登場するキャラ(自身以外)
  | "active" // 出場中(操作中)のメンバー(出し手が控えにいる時に付与。自身以外)
  | "bench"; // 控えのメンバー(アタッカー = 出場中には乗らない)

/** ダメージ比較の計算モード(buff.modes で「狂咲のみ」「状態異常のみ」などに限定できる) */
export type CalcMode = "direct" | "anomaly" | "abloom" | "disorder" | "grievous";

/**
 * バフが乗る計算の種類(buff.modes)。CalcMode に加えて turbulence(乱流のダメージ)を持つ。
 * 乱流の計算では modes に anomaly か turbulence を含むバフを数える(未指定のバフは全てに乗る)
 */
export type BuffMode = CalcMode | "turbulence";

export interface BuffCondition {
  /** 受け手の属性がいずれかに一致する必要がある */
  elements?: Element[];
  /** 受け手の陣営がいずれかに一致 */
  factions?: string[];
  /** 受け手の役割がいずれかに一致 */
  roles?: Role[];
  /** 自身を対象から外す */
  excludeSelf?: boolean;
}

/** バフの出所の種類 */
export type BuffSourceKind =
  | "core" // コアパッシブ(コアスキル)
  | "additional" // 追加能力
  | "mindscape" // 心象映画(level = 1〜6)
  | "wengine" // モチーフ音動機
  | "potential" // ポテンシャル覚醒
  | "skill"; // スキル(特殊スキル・強化特殊スキルなどの効果)

/** バフの出所。表示名の接頭辞(「心象映画 M2」など)と追加能力の判定はこれから決める */
export interface BuffSource {
  kind: BuffSourceKind;
  /** kind = mindscape のときの段階(1〜6)。values で最初に値を持つ段階と一致する */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
}

/** 心象映画段階ごとの実効値。null/未定義は「前段階から変化なし」 */
export interface MindscapeValues {
  base: number;
  m1?: number | null;
  m2?: number | null;
  m3?: number | null;
  m4?: number | null;
  m5?: number | null;
  m6?: number | null;
}

/** ポテンシャル解放段階ごとの実効値。null/未定義は「前段階から変化なし」。心象映画の解決後に上書きする */
export interface PotentialValues {
  t1?: number | null;
  t2?: number | null;
  t3?: number | null;
  t4?: number | null;
  t5?: number | null;
  t6?: number | null;
}

/** モチーフ音動機装備時に加算される値(凸=phase 1〜5) */
export interface WengineValues {
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  p5: number;
}

/** 出し手のステータスに比例して値が決まる効果。実値 = min(cap, per × max(0, 出し手の stat − from))。values はテーブル表示用の上限値 */
export interface BuffScale {
  /** 参照する出し手のステータス */
  stat: "anomaly_proficiency" | "anomaly_mastery" | "crit_rate" | "crit_dmg" | "atk" | "hp" | "def";
  /** 1Pt あたりの効果量 */
  per: number;
  /** この値を超えた分だけ数える(既定 0) */
  from?: number;
  /** 効果量の上限(未指定なら上限なし) */
  cap?: number;
}

export interface Buff {
  id: string;
  /** 効果の説明(出所の接頭辞は含めない。表示時に source から付ける) */
  name: string;
  source: BuffSource;
  stat: string;
  /** dmg_pct_element / enemy_res_down_pct など属性付きstatの対象属性 */
  element?: Element;
  target: BuffTarget;
  condition?: BuffCondition;
  /** この効果が乗る計算モード(未指定 = 全モード)。例: 狂咲ダメージ限定の耐性無視は ["abloom"]、強撃(物理異常)限定は ["anomaly"] */
  modes?: BuffMode[];
  /** 出し手のステータス比例(ダメージ比較では実値を計算し、values は上限値の表示に使う) */
  scale?: BuffScale;
  /** 1スタックあたりの値 */
  values: MindscapeValues;
  wengine?: WengineValues;
  /** ポテンシャル解放で値が変わる/追加される場合 */
  potential?: PotentialValues;
  /** 最大スタック数(既定1) */
  maxStacks?: number;
  duration?: string;
  note?: string;
  sourceUrl: string;
}

export interface CharacterBuffs {
  characterId: string;
  buffs: Buff[];
}

export type Mindscape = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** 0 = 未装備 */
export type WenginePhase = 0 | 1 | 2 | 3 | 4 | 5;

export type Potential = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface CharSetting {
  mindscape: Mindscape;
  wenginePhase: WenginePhase;
  /** ポテンシャル解放段階(未実装キャラでは無視) */
  potential: Potential;
  /** 追加能力由来のバフ(source.kind = additional)を含めるか(既定 true) */
  additionalAbility?: boolean;
}

export interface Settings {
  global: CharSetting;
  overrides: Record<string, Partial<CharSetting>>;
}
