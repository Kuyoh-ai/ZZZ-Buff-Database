import type { CinderConfig } from "../data/cinder";

/**
 * 「燼痕」の上乗せ率の計算(サンブリンガー)。式と出典は src/data/formula.md §3。
 * 行のダメージ × (1 + 上乗せ率) が燼痕込みのダメージ。蓄積・精算のタイミングは見ない。
 */

/** 行の種類を決める情報。スキル行は skills JSON の heading / label、カスタム行は null */
export type CinderSkill = { heading: string; label: string } | null;

/** M6 の追加蓄積(対象スキルの燼痕 × extra)を含めた係数 */
function m6Factor(cfg: CinderConfig, mindscape: number, skill: CinderSkill): number {
  return mindscape >= 6 && skill?.heading === cfg.m6.heading ? 1 + cfg.m6.extra : 1;
}

/** 基礎の蓄積率(蓄積量アップを掛ける前)。対象 60% / 重傷 40% / その他は M2 以上で 30% */
export function cinderBaseRate(cfg: CinderConfig, mindscape: number, skill: CinderSkill): number {
  if (skill && skill.label === cfg.grievousLabel) return cfg.grievousRate;
  if (skill && cfg.headings.includes(skill.heading)) return cfg.rate;
  return mindscape >= 2 ? cfg.m2.otherRate : 0;
}

/** 行のダメージに対する燼痕の上乗せ率(0.6 = +60%)。= 蓄積率 × (1 + 蓄積量アップ) × M6 係数 */
export function cinderFraction(cfg: CinderConfig, mindscape: number, skill: CinderSkill): number {
  const bonus = mindscape >= 2 ? cfg.m2.bonus : 0;
  return cinderBaseRate(cfg, mindscape, skill) * (1 + bonus) * m6Factor(cfg, mindscape, skill);
}

/**
 * 味方のサンブリンガーがいるときの、アタッカーの「重傷」の行への上乗せ率。「任意のメンバーが「重傷」ダメージを発生させた際も」
 * 40% 分を蓄積し、M2 以上は蓄積量 +35% が「任意のメンバーの重傷」にも効く(HoYoWiki entry 1227)。mindscape はサンブリンガーの段階
 */
export function cinderAllyGrievousFraction(cfg: CinderConfig, mindscape: number): number {
  return cinderFraction(cfg, mindscape, { heading: "", label: cfg.grievousLabel });
}

export interface CinderRowInput {
  id: string;
  skill: CinderSkill;
  /** 燼痕を乗せる前の 1 回あたり期待値 */
  expected: number;
  count: number;
}

/**
 * M4 の初回ボーナス: requires のスキルが表にあるとき、targets のいずれか 1 回分の蓄積量アップが追加で +bonus。
 * 上乗せ額が最大になる行を選び、その行 ID と上乗せ額(1 回分)を返す。該当なしは null
 */
export function cinderFirstBonus(cfg: CinderConfig, mindscape: number, rows: CinderRowInput[]): { rowId: string; extra: number } | null {
  if (mindscape < 4) return null;
  if (!rows.some((r) => r.skill?.heading === cfg.m4.requires && r.count > 0)) return null;
  let best: { rowId: string; extra: number } | null = null;
  for (const r of rows) {
    if (!r.skill || !cfg.m4.targets.includes(r.skill.heading) || r.count <= 0) continue;
    const extra = r.expected * cinderBaseRate(cfg, mindscape, r.skill) * cfg.m4.bonus * m6Factor(cfg, mindscape, r.skill);
    if (extra > 0 && (!best || extra > best.extra)) best = { rowId: r.id, extra };
  }
  return best;
}
