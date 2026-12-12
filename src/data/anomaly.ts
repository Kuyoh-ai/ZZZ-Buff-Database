import type { Character, Element } from "../types";

/**
 * 状態異常・混沌・乱流・狂咲の実値計算に使う定数。式と出典は src/data/formula.md §14。
 * 倍率は百分率の数値(713 = 713%)。
 */

/** 状態異常の種類。frost(霜烈)は星見雅の固有属性で、状態異常の本体は氷と同じ・混沌の式だけが異なる */
export type AnomalyKey = "physical" | "fire" | "ice" | "frost" | "electric" | "ether" | "wind";

export interface AnomalyDef {
  key: AnomalyKey;
  /** 状態異常の名前(強撃 / 熱傷 / 砕氷 / 感電 / 侵蝕 / 風化) */
  label: string;
  /** ダメージ計算・耐性に使う属性 */
  element: Element;
  /** 1 ヒットの倍率% */
  hitPct: number;
  /** 継続ダメージ型(熱傷 / 感電 / 侵蝕)のヒット間隔(秒)。単発型は undefined */
  interval?: number;
  /** 継続ダメージ型の持続時間(秒) */
  duration?: number;
}

/** wikiwiki 状態異常の一覧表(https://wikiwiki.jp/zenless/状態異常) */
export const ANOMALIES: Record<AnomalyKey, AnomalyDef> = {
  physical: { key: "physical", label: "強撃", element: "physical", hitPct: 713 },
  fire: { key: "fire", label: "熱傷", element: "fire", hitPct: 50, interval: 0.5, duration: 10 },
  ice: { key: "ice", label: "砕氷", element: "ice", hitPct: 500 },
  frost: { key: "frost", label: "砕氷(霜烈)", element: "ice", hitPct: 500 },
  electric: { key: "electric", label: "感電", element: "electric", hitPct: 125, interval: 1, duration: 10 },
  ether: { key: "ether", label: "侵蝕", element: "ether", hitPct: 62.5, interval: 0.5, duration: 10 },
  wind: { key: "wind", label: "風化", element: "wind", hitPct: 1250 },
};

/** 霜烈属性のエージェント(wikiwiki 星見雅: 霜烈は氷属性としてダメージを計算し、混沌の追加倍率が 600% + 霜寒の残秒数 × 75%、霜寒の持続は 20 秒) */
const FROST_AGENTS: ReadonlySet<string> = new Set(["miyabi"]);

/** エージェントが発生させる状態異常の種類。流明 / 玄墨は定数が無いので null */
export function anomalyKeyOf(c: Pick<Character, "id" | "element">): AnomalyKey | null {
  if (FROST_AGENTS.has(c.id)) return "frost";
  switch (c.element) {
    case "physical":
    case "fire":
    case "ice":
    case "electric":
    case "ether":
    case "wind":
      return c.element;
    default:
      return null;
  }
}

/** 継続ダメージ型か(熱傷 / 感電 / 侵蝕) */
export function isDot(a: AnomalyDef): boolean {
  return a.interval !== undefined && a.duration !== undefined;
}

/**
 * 状態異常 1 回分のヒット数(単発型は 1)。extendSec は持続の延長秒数(stat anomaly_duration_sec)で、
 * ヒット数 = (持続 + 延長) ÷ 間隔(熱傷 +3 秒で 20 → 26)。ヒット間隔に満たない端数の秒では増えない
 */
export function anomalyHits(a: AnomalyDef, extendSec = 0): number {
  return a.interval && a.duration ? Math.floor((a.duration + extendSec) / a.interval + 1e-9) : 1;
}

/** 状態異常 1 回分の総倍率%(1 ヒット倍率 × ヒット数。熱傷 50% × 20 = 1000% など) */
export function anomalyTotalPct(key: AnomalyKey, extendSec = 0): number {
  const a = ANOMALIES[key];
  return a.hitPct * anomalyHits(a, extendSec);
}

/** 混沌の基礎倍率%(霜烈以外。霜烈は 600%) */
export const DISORDER_BASE_PCT = 450;

/** 混沌の残秒数の上限(霜烈は霜寒が 20 秒、他は 10 秒)。持続の延長(extendSec)の分だけ伸びる */
export function disorderMaxRemain(key: AnomalyKey, extendSec = 0): number {
  return (key === "frost" ? 20 : 10) + extendSec;
}

/**
 * 残り 1 秒あたりの倍率%。混沌の残秒数の項と、持続の延長による乱流の倍率アップの両方に使う。
 * 継続ダメージ型は毎秒のダメージ倍率(熱傷 100 / 感電 125 / 侵蝕 125)、物理 / 氷は 7.5、霜烈は 75。
 * 乱流側の根拠は wikiwiki ヴェリナ「侵食効果3秒延長により、乱流倍率+375%」(125 × 3)「霜寒効果3秒延長により、乱流倍率+22.5%」(7.5 × 3)
 */
function perRemainSecPct(key: AnomalyKey): number {
  const a = ANOMALIES[key];
  if (a.interval) return a.hitPct / a.interval;
  return key === "frost" ? 75 : 7.5;
}

/**
 * 混沌の倍率%(下地 = 先に発動していた状態異常の種類と残秒数で決まる。wikiwiki 状態異常の混沌の表)。
 * 「混沌ダメージ倍率 +X%」(月城柳など)は基礎倍率への加算として呼び出し側で足す。
 * 風化は混沌の下地にならない(風化中に別の状態異常を付与すると乱流)ので null。
 * extendSec は持続の延長秒数で、残秒数の上限だけが伸びる(残秒数そのものは入力のまま)
 */
export function disorderMultPct(key: AnomalyKey, remainSec: number, extendSec = 0): number | null {
  if (key === "wind") return null;
  const t = Math.min(disorderMaxRemain(key, extendSec), Math.max(0, remainSec));
  return (key === "frost" ? 600 : DISORDER_BASE_PCT) + t * perRemainSecPct(key);
}

/**
 * 乱流の倍率%(風化中の敵に、風化以外の状態異常を付与したときに、その状態異常の代わりに発生する。wikiwiki 状態異常の乱流の表)。
 * 物理 875 + 強撃 713、氷 1375 + 砕氷 500、霜烈 1500 + 砕氷 500、炎 / 電気 / エーテル 1900。
 * 氷の砕氷部分は wikiwiki 状態異常の乱流の表では 450% だが、同ページの砕氷の倍率(500%)と wikiwiki ヴェリナの乱流の表(氷 総倍率 1875%、
 * 霜烈 乱流倍率 1500% / 総倍率 2000%)に合わせて 500% とする(2026-12-11 ユーザー判断。formula.md §14.4)
 *
 * addPct は「乱流のダメージ倍率 +X%」(ヴェリナのコア)。原文に加算 / 乗算の別は無く、混沌倍率アップと同じ加算と仮定する(formula.md §14.4)。
 * extendSec は元の状態異常の持続の延長秒数で、毎秒の倍率 × 延長秒数が加算される(perRemainSecPct)
 */
export function turbulenceMultPct(key: AnomalyKey, addPct = 0, extendSec = 0): number | null {
  if (key === "wind") return null;
  return TURBULENCE_BASE_PCT[key] + addPct + extendSec * perRemainSecPct(key);
}

const TURBULENCE_BASE_PCT: Record<Exclude<AnomalyKey, "wind">, number> = {
  physical: 875 + 713,
  ice: 1375 + 500,
  frost: 1500 + 500,
  fire: 1900,
  electric: 1900,
  ether: 1900,
};

/**
 * ビビアンの狂咲の係数(異常マスタリー 1Pt につき、元の状態異常 1 ヒットのダメージの X%)。
 * wikiwiki ビビアン: 侵蝕 0.615 / 感電 0.32 / 熱傷 0.8 / 強撃 0.075 / 砕氷 0.108
 */
export const ABLOOM_AP_COEF: Partial<Record<AnomalyKey, number>> = { ether: 0.615, electric: 0.32, fire: 0.8, physical: 0.075, ice: 0.108, frost: 0.108 };
