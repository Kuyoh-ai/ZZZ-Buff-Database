import { z } from "zod";
import type { Character, Element, Role } from "../types";
import type { AttackerPanel } from "./damage";
import type { FixedBuff } from "./compare";

/**
 * カスタムエージェント(未実装エージェントの評価用)。能力値とスキル倍率を手入力し、ブラウザに保存して呼び出す。
 * ダメージ計算ビューのアタッカーとしてのみ使う。入力値から Character / AttackerPanel 相当を直接組み立てるので、
 * 以降の計算経路(バフ条件の判定・追加能力の判定・ダメージ式)は DB のエージェントと同じ。
 */

/** アタッカー ID の接頭辞(DB のエージェント ID と区別する) */
export const CUSTOM_PREFIX = "custom:";
export const CUSTOM_AGENTS_KEY = "zzz-buff-db:custom-agents:v1";

export const ELEMENTS = ["physical", "fire", "ice", "electric", "ether", "auric_ink", "wind", "lumiflux"] as const;
const ROLES = ["attack", "stun", "anomaly", "support", "defense", "rupture", "armorer"] as const;
const ATTACK_TYPES = ["generic", "basic", "dash", "ex", "chain", "ult", "assist", "aftershock"] as const;

const num = z.number().finite();

export const CustomStatsSchema = z.object({
  /** ステータス画面の値(戦闘外)。攻撃力は基礎 + ディスク + 音動機込み */
  atk: num.nonnegative(),
  hp: num.nonnegative(),
  def: num.nonnegative(),
  critRate: num,
  critDmg: num,
  /** 異常マスタリー */
  anomalyProficiency: num.nonnegative(),
  /** 異常掌握 */
  anomalyMastery: num.nonnegative(),
  penRatio: num,
  penFlat: num,
  /** 常時の属性ダメージ%(ディスク 5 番 + 2 セットなど) */
  dmgPct: num,
  /** 鋭御の暴傷ダメージ% */
  sharpCritDmg: num,
  /** 命破の固定透徹力 */
  sheerForceFlat: num,
});
export type CustomStats = z.infer<typeof CustomStatsSchema>;

export const CustomSkillSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  attackType: z.enum(ATTACK_TYPES),
  /** ダメージ倍率% */
  multPct: num.nonnegative(),
});
export type CustomSkill = z.infer<typeof CustomSkillSchema>;

const FixedBuffSchema = z.object({ stat: z.string().min(1), value: num, element: z.enum(ELEMENTS).optional() });

export const CustomAgentSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+$/),
  name: z.string().min(1),
  element: z.enum(ELEMENTS),
  role: z.enum(ROLES),
  /** 陣営 ID(labels.ts)。空文字は「なし」 */
  faction: z.string(),
  /** 支援スキルの種類(追加能力の「パリィ支援を発動できるメンバー」の判定に使う) */
  assist: z.enum(["parry", "evasive"]),
  stats: CustomStatsSchema,
  /** 自己バフ(コアパッシブなど)。stat と値の手入力 */
  selfBuffs: z.array(FixedBuffSchema),
  skills: z.array(CustomSkillSchema),
});
export type CustomAgent = z.infer<typeof CustomAgentSchema>;

export const DEFAULT_CUSTOM_STATS: CustomStats = {
  atk: 3000,
  hp: 12000,
  def: 800,
  critRate: 50,
  critDmg: 100,
  anomalyProficiency: 100,
  anomalyMastery: 100,
  penRatio: 0,
  penFlat: 0,
  dmgPct: 40,
  sharpCritDmg: 150,
  sheerForceFlat: 0,
};

export function newCustomAgent(id: string, name = "カスタムエージェント"): CustomAgent {
  return {
    id,
    name,
    element: "physical",
    role: "attack",
    faction: "",
    assist: "parry",
    stats: { ...DEFAULT_CUSTOM_STATS },
    selfBuffs: [],
    skills: [{ id: "s1", name: "スキル 1", attackType: "generic", multPct: 100 }],
  };
}

export function isCustomId(id: string | null | undefined): id is string {
  return !!id && id.startsWith(CUSTOM_PREFIX);
}
export function customIdOf(attackerId: string): string {
  return attackerId.slice(CUSTOM_PREFIX.length);
}

/** バフ条件・追加能力の判定に使う Character 相当。陣営なしはどの陣営とも一致しない ID にする */
export function customToCharacter(a: CustomAgent): Character {
  return {
    id: CUSTOM_PREFIX + a.id,
    nameJa: a.name,
    nameEn: a.name,
    rarity: "S",
    element: a.element as Element,
    role: a.role as Role,
    assist: a.assist,
    faction: a.faction || `${CUSTOM_PREFIX}none`,
    wengine: { nameJa: "-", nameEn: "-" },
    releaseVersion: "0.0",
    sourceUrl: "",
  };
}

/**
 * ステータス画面の値をそのままパネルにする。戦闘内攻撃力 = 画面の攻撃力 × (1 + 戦闘中攻撃力%) + 固定値 なので、
 * 画面の値を baseAtk に入れ atkPct / atkFlat を 0 にすれば DB のエージェントと同じ式に乗る(HP / 防御力も同じ)
 */
export function customToPanel(a: CustomAgent): AttackerPanel {
  const s = a.stats;
  return {
    role: a.role as Role,
    level: 60,
    baseAtk: s.atk,
    atkPct: 0,
    atkFlat: 0,
    baseHp: s.hp,
    hpPct: 0,
    hpFlat: 0,
    baseDef: s.def,
    defPct: 0,
    defFlat: 0,
    critRate: s.critRate,
    critDmg: s.critDmg,
    anomalyProficiency: s.anomalyProficiency,
    anomalyMastery: s.anomalyMastery,
    penRatio: s.penRatio,
    penFlat: s.penFlat,
    dmgPct: s.dmgPct,
    sharpCritDmg: s.sharpCritDmg,
    sheerForceFlat: s.sheerForceFlat,
  };
}

export function customSelfBuffs(a: CustomAgent): FixedBuff[] {
  return a.selfBuffs.map((b) => ({ stat: b.stat, value: b.value, element: b.element as Element | undefined }));
}

/** 保存データの読み込み。壊れた JSON・形式違いは空の一覧に戻す。個々の要素が不正な場合はその要素だけ捨てる */
export function parseCustomAgents(raw: string | null | undefined): CustomAgent[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: CustomAgent[] = [];
  const seen = new Set<string>();
  for (const item of data) {
    const r = CustomAgentSchema.safeParse(item);
    if (r.success && !seen.has(r.data.id)) {
      seen.add(r.data.id);
      out.push(r.data);
    }
  }
  return out;
}

export function serializeCustomAgents(list: CustomAgent[]): string {
  return JSON.stringify(list);
}

/** 複製(新しい ID と「(コピー)」付きの名前) */
export function duplicateCustomAgent(a: CustomAgent, newId: string): CustomAgent {
  return { ...structuredCloneSafe(a), id: newId, name: `${a.name}(コピー)` };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
