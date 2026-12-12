import { ANOMALIES, anomalyHits, disorderMultPct, isDot, turbulenceMultPct, type AnomalyKey } from "../data/anomaly";
import { computeDamage, type AttackerPanel, type BuffTotals, type DamageResult, type EnemyState } from "./damage";

/**
 * 実ダメージ値(絶対値)の計算。既存の computeDamage(比率用)の各枠に、スキル倍率・状態異常の基礎倍率・
 * 混沌の残秒数・乱流倍率を掛けて、1 回あたりの 非会心 / 会心 / 期待値 を返す。式と出典は src/data/formula.md §14。
 * バフ合計(totals)は呼び出し側で攻撃種別とモードに応じて集計済みのものを渡す。
 */

/** 1 回(1 ヒット)あたりのダメージ */
export interface HitValue {
  /** 会心しなかったときの値 */
  nonCrit: number;
  /** 会心したときの値。会心しない攻撃(通常の状態異常)は null */
  crit: number | null;
  /** 会心率を加味した期待値 */
  expected: number;
  /** 掛けた倍率%(表示用) */
  multPct: number;
}

/** 継続ダメージ型の状態異常(熱傷 / 感電 / 侵蝕)の内訳 */
export interface DotValue {
  /** 1 回の状態異常で発生するヒット数 */
  hits: number;
  /** 1 秒あたりのヒット数 */
  hitsPerSec: number;
  /** 毎秒ダメージ(期待値) */
  perSecond: number;
  /** 全ヒット合計(期待値) */
  total: number;
}

const v = (b: BuffTotals, k: string) => b[k] ?? 0;

function split(res: DamageResult, critHitMul: number | null, multPct: number): HitValue {
  const m = multPct / 100;
  const nonCrit = res.parts.critMul > 0 ? (res.expected / res.parts.critMul) * m : 0;
  return { nonCrit, crit: critHitMul === null ? null : nonCrit * critHitMul, expected: res.expected * m, multPct };
}

/**
 * 直接攻撃 1 ヒット。multPct はスキル倍率%(Lv 反映済み)。
 * 会心時の値: 通常は ×(1 + 会心ダメージ)。鋭御は ×(1 + 暴傷ダメージ)で、会心率が 100% を超えるときは 2 段目も発生した場合の ×(1 + 暴傷)² を返す。
 * grievous は鋭御の「重傷」(重傷倍率アップを別枠で乗せる)
 */
export function directHit(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, multPct: number, mode: "direct" | "grievous" = "direct"): HitValue {
  const res = computeDamage(panel, enemy, totals, { mode });
  const critRate = panel.critRate + v(totals, "crit_rate");
  let critHitMul: number;
  if (panel.role === "armorer") {
    const L = (panel.sharpCritDmg + v(totals, "sharp_crit_dmg")) / 100;
    critHitMul = critRate > 100 ? (1 + L) * (1 + L) : 1 + L;
  } else {
    critHitMul = 1 + (panel.critDmg + v(totals, "crit_dmg")) / 100;
  }
  return split(res, critHitMul, multPct);
}

/** 状態異常系の会心(固有の状態異常会心。anomalyCrit が ON なら通常の会心も合算)。会心しないなら null */
function anomalyCritHitMul(panel: AttackerPanel, totals: BuffTotals, anomalyCrit: boolean): number | null {
  const acr = v(totals, "anomaly_crit_rate") + (anomalyCrit ? panel.critRate + v(totals, "crit_rate") : 0);
  if (acr <= 0) return null;
  const acd = v(totals, "anomaly_crit_dmg") + (anomalyCrit ? panel.critDmg + v(totals, "crit_dmg") : 0);
  return 1 + acd / 100;
}

export interface AnomalyOptions {
  /** 状態異常に通常の会心も適用する(既定 false) */
  anomalyCrit?: boolean;
}

/** 状態異常系の共通部分: 基礎倍率 multPct% を掛けた 1 ヒット。蓄積側(発動頻度)は乗せない */
function anomalyBase(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, multPct: number, mode: "anomaly" | "abloom" | "disorder", o: AnomalyOptions): HitValue {
  const anomalyCrit = o.anomalyCrit ?? false;
  const res = computeDamage(panel, enemy, totals, { mode, anomalyCrit, includeBuildup: false, abloomApScaling: false });
  return split(res, anomalyCritHitMul(panel, totals, anomalyCrit), multPct);
}

/** 状態異常 1 ヒット(強撃 713% / 熱傷 50% / 砕氷 500% / 感電 125% / 侵蝕 62.5% / 風化 1250%)。継続型は dot に毎秒と合計を返す(持続の延長 anomaly_duration_sec の分だけヒット数が増える) */
export function anomalyHit(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, key: AnomalyKey, o: AnomalyOptions = {}): { hit: HitValue; dot: DotValue | null } {
  const a = ANOMALIES[key];
  const hit = anomalyBase(panel, enemy, totals, a.hitPct, "anomaly", o);
  if (!isDot(a)) return { hit, dot: null };
  const hits = anomalyHits(a, v(totals, "anomaly_duration_sec"));
  const hitsPerSec = 1 / (a.interval ?? 1);
  return { hit, dot: { hits, hitsPerSec, perSecond: hit.expected * hitsPerSec, total: hit.expected * hits } };
}

/**
 * 混沌 1 回。panel / totals は「下地(先に発動していた状態異常)を付与したエージェント」のもの、key はその状態異常の種類。
 * 倍率 = 基礎(450% / 霜烈 600%)+ 残秒数の項 + 混沌ダメージ倍率アップ(disorder_multiplier_pct)。混沌ダメ% は別枠。
 * 残秒数の上限は持続の延長(anomaly_duration_sec)の分だけ伸びる。風化は下地にならないので null
 */
export function disorderHit(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, key: AnomalyKey, remainSec: number, o: AnomalyOptions = {}): HitValue | null {
  const base = disorderMultPct(key, remainSec, v(totals, "anomaly_duration_sec"));
  if (base === null) return null;
  // computeDamage の混沌モードは「混沌倍率 +X%」を (450 + X) / 450 の相対値で掛けるので、ここでは外して実倍率に足す
  const add = v(totals, "disorder_multiplier_pct");
  const rest: BuffTotals = { ...totals, disorder_multiplier_pct: 0 };
  return anomalyBase(panel, enemy, rest, base + add, "disorder", o);
}

/**
 * 乱流 1 回。風化中の敵に、風化以外の状態異常を付与したエージェント(panel / totals)のステータスで計算する。
 * extraAnomalyDmgPct は乱流持ち(ヴェリナ)自身の「乱流ダメージ +X%」の合計(状態異常ダメ枠に加算)。
 * totals の turbulence_multiplier_pct(「乱流のダメージ倍率 +X%」)は乱流の倍率に加算する。元の状態異常の持続の延長(anomaly_duration_sec)も倍率に入る。「ダメージ比較」の乱流換算もこの関数を使う
 */
export function turbulenceHit(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, key: AnomalyKey, extraAnomalyDmgPct = 0, o: AnomalyOptions = {}): HitValue | null {
  const mult = turbulenceMultPct(key, v(totals, "turbulence_multiplier_pct"), v(totals, "anomaly_duration_sec"));
  if (mult === null) return null;
  const t: BuffTotals = extraAnomalyDmgPct ? { ...totals, anomaly_dmg_pct: v(totals, "anomaly_dmg_pct") + extraAnomalyDmgPct } : totals;
  return anomalyBase(panel, enemy, t, mult, "anomaly", o);
}

/**
 * 狂咲 1 回 = 元の状態異常 1 ヒット × 倍率 multPct% × (1 + 狂咲ダメ%)。
 * apCoefPct を渡すと倍率を「異常マスタリー × 係数%」で決める(ビビアン: 侵蝕なら 1Pt につき 0.615%)
 */
export function abloomHit(panel: AttackerPanel, enemy: EnemyState, totals: BuffTotals, key: AnomalyKey, multPct: number, apCoefPct?: number, o: AnomalyOptions = {}): HitValue {
  const ap = panel.anomalyProficiency + v(totals, "anomaly_proficiency");
  const rate = apCoefPct !== undefined ? ap * apCoefPct : multPct;
  return anomalyBase(panel, enemy, totals, (ANOMALIES[key].hitPct * rate) / 100, "abloom", o);
}

/** スキル Lv の既定値: 12、心象映画 M3 で +2、M5 で +2(最大 16) */
export function defaultSkillLevel(mindscape: number): number {
  return 12 + (mindscape >= 3 ? 2 : 0) + (mindscape >= 5 ? 2 : 0);
}

/** Lv を 1〜16 に丸める */
export function clampSkillLevel(level: number): number {
  if (!Number.isFinite(level)) return 12;
  return Math.min(16, Math.max(1, Math.round(level)));
}

/** スキル行の倍率%(Lv 1〜16)。値が無い(確認中)場合は null */
export function skillMultPct(dmg: readonly (number | null)[], level: number): number | null {
  return dmg[clampSkillLevel(level) - 1] ?? null;
}
