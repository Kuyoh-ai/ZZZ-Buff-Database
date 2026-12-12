import { factionGroupOf } from "../data/labels";
import type { Buff, Character, Element, Role } from "../types";

/**
 * 役割ごとに「効果が乗らない」ステータス。
 * - 命破(rupture): 攻撃力/貫通率/貫通値が無効
 * - 鋭御(armorer): 攻撃力/HP/会心ダメージが無効(防御力を基にダメージ計算し、会心ダメージの代わりに暴傷ダメージが適用される)
 * - 透徹力/透徹ダメージは命破のみ、暴傷ダメージ/鋭撃ダメージは鋭御のみ有効
 */
const ROLE_INAPPLICABLE_STATS: Partial<Record<Role, ReadonlySet<string>>> = {
  rupture: new Set(["atk_pct", "atk_flat", "pen_ratio", "pen_flat"]),
  armorer: new Set(["atk_pct", "atk_flat", "hp_pct", "hp_flat", "crit_dmg"]),
};
const ROLE_ONLY_STATS: ReadonlyArray<[Role, ReadonlySet<string>]> = [
  ["rupture", new Set(["sheer_force_pct", "sheer_force_flat", "sheer_dmg_pct"])],
  ["armorer", new Set(["sharp_crit_dmg", "sharp_dmg_pct", "grievous_multiplier_pct"])],
];

/** 受け手の役割に対してそのステータスが意味を持つか */
export function statAppliesToRole(stat: string, role: Role): boolean {
  if (ROLE_INAPPLICABLE_STATS[role]?.has(stat)) return false;
  for (const [onlyRole, stats] of ROLE_ONLY_STATS) {
    if (role !== onlyRole && stats.has(stat)) return false;
  }
  return true;
}

/**
 * provider が持つ buff が attacker に適用されるか。
 * attacker が未指定(null)の場合は常に true(強調なし)。
 */
export function appliesTo(
  buff: Buff,
  provider: Character,
  attacker: Character | null,
  /** 受け手の役割に対する stat の有効判定(既定は一覧用の statAppliesToRole。ダメージ比較では命破の攻撃力を透徹力に変換するため差し替える) */
  statFilter: (stat: string, role: Role) => boolean = statAppliesToRole,
  /**
   * 攻撃の属性(「ダメージ計算」で行の属性をアタッカーの属性と変えたとき)。属性付きの stat はこの属性で判定する。
   * condition.elements は、target: self では「〇属性の装備者」のような受け手の属性、それ以外では「〇属性ダメージに対して」の意味で
   * 使っているので、self 以外だけこの属性で判定する
   */
  damageElement?: Element,
): boolean {
  if (!attacker) return true;
  if (!statFilter(buff.stat, attacker.role)) return false;
  const isSelf = provider.id === attacker.id;

  switch (buff.target) {
    case "self":
      if (!isSelf) return false;
      break;
    case "next_swap_in":
    case "active":
      // 次に登場する / 出場中のメンバー向け: 出し手自身には乗らない
      if (isSelf) return false;
      break;
    case "bench":
      // 控えのメンバー向け: アタッカーは出場中なので乗らない
      return false;
    case "team":
    case "enemy":
      break;
  }

  const own = [attacker.element, attacker.subElement].filter(Boolean);
  const dmg = damageElement ? [damageElement] : own;
  // 属性付きバフ(属性ダメージ/属性耐性ダウン)は攻撃の属性(既定は受け手の属性)が一致する必要がある
  if (buff.element && !dmg.includes(buff.element)) return false;

  const c = buff.condition;
  if (!c) return true;
  if (c.excludeSelf && isSelf) return false;
  if (c.elements && c.elements.length > 0) {
    const els = buff.target === "self" ? own : dmg;
    if (!c.elements.some((e) => els.includes(e))) return false;
  }
  // 同陣営は大区分(防衛軍/治安局/ロスカリファ)単位で判定する
  if (c.factions && c.factions.length > 0) {
    const g = factionGroupOf(attacker.faction);
    if (!c.factions.some((f) => factionGroupOf(f) === g)) return false;
  }
  if (c.roles && c.roles.length > 0 && !c.roles.includes(attacker.role)) return false;
  return true;
}
