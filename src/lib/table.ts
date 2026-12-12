import type { Buff, Character, CharacterBuffs, CharSetting, Element, Role } from "../types";
import { appliesTo, statAppliesToRole } from "./applicability";
import { resolveBuffTotal, round } from "./resolve";

export interface ResolvedBuff {
  buff: Buff;
  /** 最大スタック時の効果量 */
  total: number;
  /** 1スタックあたり */
  perStack: number;
  applicable: boolean;
}

export interface CellData {
  /** 適用可能なバフの合計(アタッカー未指定時は全バフ)。自バフ(target: self)は含めない。属性違いのバフは足さず最大の属性を採る(sumExclusive) */
  total: number;
  /** 自バフ(target: self)のみの合計(適用可能分) */
  totalSelf: number;
  /** 適用可能バフが1つもない場合でも、参考として全バフの合計 */
  totalAll: number;
  buffs: ResolvedBuff[];
  applicableCount: number;
}

export interface Row {
  character: Character;
  cells: Record<string, CellData>;
  /** アタッカーに適用可能なバフの総数 */
  applicableCount: number;
  buffCount: number;
}

/** 追加能力由来のバフか */
export function isAdditionalAbility(buff: Buff): boolean {
  return buff.source.kind === "additional";
}

export function buildRow(
  character: Character,
  data: CharacterBuffs | undefined,
  setting: CharSetting,
  attacker: Character | null,
  /** 自身のみが対象のバフ(target: self)を除外する */
  excludeSelfBuffs = false,
  /** 受け手の役割に対する stat の有効判定(既定は一覧用) */
  statFilter: (stat: string, role: Role) => boolean = statAppliesToRole,
  /** 攻撃の属性(アタッカーの属性と変えるとき。appliesTo を参照) */
  damageElement?: Element,
): Row {
  const cells: Record<string, CellData> = {};
  let applicableCount = 0;
  const includeAdditional = setting.additionalAbility ?? true;
  const buffs = (data?.buffs ?? []).filter(
    (b) => !(excludeSelfBuffs && b.target === "self") && (includeAdditional || !isAdditionalAbility(b)),
  );
  for (const buff of buffs) {
    const total = resolveBuffTotal(buff, setting);
    const perStack = round(total / (buff.maxStacks ?? 1));
    const applicable = appliesTo(buff, character, attacker, statFilter, damageElement);
    if (applicable) applicableCount++;
    const cell = (cells[buff.stat] ??= { total: 0, totalSelf: 0, totalAll: 0, buffs: [], applicableCount: 0 });
    cell.buffs.push({ buff, total, perStack, applicable });
    if (applicable) cell.applicableCount++;
  }
  for (const cell of Object.values(cells)) {
    const party = cell.buffs.filter((b) => b.buff.target !== "self");
    cell.totalAll = sumExclusive(party);
    cell.total = sumExclusive(party.filter((b) => b.applicable));
    cell.totalSelf = sumExclusive(cell.buffs.filter((b) => b.buff.target === "self" && b.applicable));
  }
  return { character, cells, applicableCount, buffCount: buffs.length };
}

/**
 * セルの合計値。属性付きバフ(炎耐性ダウン / 氷耐性ダウン など)は 1 回の攻撃に同時には乗らないので足さず、
 * 「属性なしの合計 + 属性ごとの合計のうち最大」を返す(例: ライトの炎 15% + 氷 15% は 30% ではなく 15%)
 */
export function sumExclusive(buffs: ResolvedBuff[]): number {
  let common = 0;
  const byElement = new Map<string, number>();
  for (const b of buffs) {
    const e = b.buff.element;
    if (e) byElement.set(e, (byElement.get(e) ?? 0) + b.total);
    else common += b.total;
  }
  return round(common + (byElement.size ? Math.max(...byElement.values()) : 0));
}

/** セル内の効果数。属性違いで並ぶ同じ効果(炎 / 氷)は 1 つと数える */
export function effectCount(buffs: ResolvedBuff[]): number {
  const byElement = new Map<string, number>();
  let common = 0;
  for (const b of buffs) {
    const e = b.buff.element;
    if (e) byElement.set(e, (byElement.get(e) ?? 0) + 1);
    else common++;
  }
  return common + (byElement.size ? Math.max(...byElement.values()) : 0);
}

/** 表示用: パーティ向け値と自バフ値を分けて返す */
export function cellDisplay(c: CellData, attacker: Character | null): { party: number; self: number } {
  if (!attacker) {
    return { party: c.totalAll, self: sumExclusive(c.buffs.filter((b) => b.buff.target === "self")) };
  }
  return { party: c.total, self: c.totalSelf };
}

/** ソート/表示用のセル値(パーティ/敵向けの合計。自バフは含めない)。アタッカー指定時は適用可能分、なければ undefined */
export function cellSortValue(row: Row, stat: string, attacker: Character | null): number | undefined {
  const c = row.cells[stat];
  if (!c) return undefined;
  if (!attacker) return c.totalAll;
  return c.applicableCount > 0 ? c.total : undefined;
}
