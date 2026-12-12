import { describe, expect, it } from "vitest";
import type { Buff, Character, CharacterBuffs, Mindscape, Settings } from "../types";
import type { AgentStats, Enemy } from "../data/calcSchema";
import type { DiscBuild } from "../data/disc_presets";
import type { AgentSkills, SkillRow } from "../data/skillSchema";
import { collectBuffs } from "./compare";
import { CUSTOM_PREFIX, customToCharacter, customToPanel, newCustomAgent, parseCustomAgents, serializeCustomAgents, duplicateCustomAgent, type CustomAgent } from "./customAgent";
import {
  attackTypeOfKind,
  defaultCalcState,
  defaultRows,
  duplicateParty,
  evaluateParty,
  filterTypeStats,
  isDefaultVisibleSkill,
  newParty,
  parseCalcState,
  partySettings,
  ratioPct,
  serializeCalcState,
  skillHeading,
  withAttacker,
  type EvalContext,
  type Party,
} from "./party";

/** formula.md §10 / §14 の fixture と同じパネルになるデータ */
const shared: Settings = { global: { mindscape: 0, wenginePhase: 0, potential: 0, additionalAbility: true }, overrides: {} };
const ZERO_DISC: DiscBuild = { hp_flat: 0, atk_flat: 0, def_flat: 0, hp_pct: 0, atk_pct: 0, def_pct: 0, crit_rate: 0, crit_dmg: 0, anomaly_proficiency: 0, anomaly_mastery_pct: 0, pen_ratio: 0, pen_flat: 0, element_dmg_pct: 50 };
const STATS: AgentStats = {
  nameJa: "x",
  entryId: "1",
  sourceUrl: "https://example.com/s",
  level: 60,
  base: { hp: 15000, atk: 3000, def: 1000, crit_rate: 70, crit_dmg: 150, anomaly_proficiency: 300, anomaly_mastery: 100, pen_ratio: 20 },
  core: {},
};
const enemy: Enemy = {
  id: "e",
  nameJa: "e",
  nameEn: "e",
  level: 70,
  defLv70: 952.8,
  res: { physical: -20, fire: -20, ice: -20, electric: -20, ether: -20, wind: -20 },
  stunMultiplier: 150,
  anomalyTakenPct: 0,
  sourceUrl: "https://example.com/e",
};

const mk = (id: string, over: Partial<Character> = {}): Character => ({
  id,
  nameJa: id,
  nameEn: id,
  rarity: "S",
  element: "electric",
  role: "attack",
  assist: "parry",
  faction: "cunning_hares",
  wengine: { nameJa: "-", nameEn: "-" },
  releaseVersion: "1.0",
  sourceUrl: "https://example.com/c",
  ...over,
});

const lv = (f: (l: number) => number | null) => Array.from({ length: 16 }, (_, i) => f(i + 1));
const sk = (id: string, kind: SkillRow["kind"], over: Partial<SkillRow> = {}): SkillRow => ({
  id,
  group: "通常攻撃",
  heading: `見出し：${id}`,
  kind,
  label: id,
  rawLabel: `${id}ダメージ倍率`,
  // Lv12 = 100%、1 Lv ごとに +10%
  dmg: lv((l) => 100 + (l - 12) * 10),
  ...over,
});

const chars: Record<string, Character> = {
  atk: mk("atk"),
  ano: mk("ano", { role: "anomaly" }),
  fire: mk("fire", { element: "fire", role: "anomaly", faction: "sons_of_calydon" }),
  ether: mk("ether", { element: "ether", role: "anomaly", faction: "mockingbird" }),
  elec2: mk("elec2", { role: "anomaly", faction: "hollow_special_operations" }),
  sup: mk("sup", { element: "ice", role: "support", faction: "stars_of_lyra" }),
  wind: mk("wind", { element: "wind", role: "anomaly", faction: "ros_khalifa_foreign_affairs", turbulence: true }),
};
const buffs: Record<string, CharacterBuffs> = {
  sup: {
    characterId: "sup",
    buffs: [
      { id: "sup_dmg", name: "与ダメ", source: { kind: "core" }, stat: "dmg_pct", target: "team", values: { base: 10 }, maxStacks: 2, sourceUrl: "https://example.com" },
      { id: "sup_basic", name: "通常", source: { kind: "core" }, stat: "basic_dmg_pct", target: "team", values: { base: 30 }, sourceUrl: "https://example.com" },
      { id: "sup_fire_only", name: "炎限定", source: { kind: "core" }, stat: "crit_rate", target: "team", condition: { elements: ["fire"] }, values: { base: 10 }, sourceUrl: "https://example.com" },
    ],
  },
  wind: {
    characterId: "wind",
    buffs: [{ id: "wind_turb", name: "風化/乱流ダメージ上昇", source: { kind: "additional" }, stat: "anomaly_dmg_pct", target: "self", modes: ["anomaly", "turbulence"], values: { base: 25 }, sourceUrl: "https://example.com" }],
  },
};
const skills: Record<string, AgentSkills> = {
  atk: {
    characterId: "atk",
    nameJa: "atk",
    entryId: "1",
    sourceUrl: "https://example.com/k",
    skills: [
      sk("atk_s01", "basic"),
      sk("atk_s02", "dash"),
      sk("atk_s03", "dodge_counter"),
      sk("atk_s04", "quick_assist"),
      sk("atk_s05", "assist_followup"),
      sk("atk_s06", "special"),
      sk("atk_s07", "ex_special"),
      sk("atk_s08", "chain"),
      sk("atk_s09", "ultimate", { dmg: [...Array<number | null>(15).fill(null), 500], note: "確認中" }),
      sk("atk_s10", "other", { group: "支援スキル", heading: "カウンター支援：x" }),
      sk("atk_s11", "other", { group: "支援スキル", heading: "入場スキル：固有" }),
    ],
  },
  ano: { characterId: "ano", nameJa: "ano", entryId: "2", sourceUrl: "https://example.com/k", skills: [sk("ano_s01", "basic")] },
};
const customs: CustomAgent[] = [];
const ctx = (over: Partial<EvalContext> = {}): EvalContext => ({
  characterOf: (id) => chars[id],
  buffsOf: (id) => buffs[id],
  statsOf: (id) => (chars[id] ? STATS : undefined),
  skillsOf: (id) => skills[id],
  customOf: (id) => customs.find((c) => c.id === id),
  discOf: () => ZERO_DISC,
  shared,
  enemy,
  broken: true,
  miasma: false,
  fixed: [],
  ...over,
});
const party = (over: Partial<Party> = {}): Party => ({ ...newParty("p"), ...over });

describe("party: 既定の行", () => {
  it("主要 5 種別と固有見出しだけを出し、回避反撃 / ダッシュ攻撃 / 各種支援は出さない", () => {
    const rows = defaultRows(chars.atk, skills.atk);
    expect(rows.map((r) => r.skillId)).toEqual(["atk_s01", "atk_s06", "atk_s07", "atk_s08", "atk_s09", "atk_s11"]);
    expect(rows.every((r) => r.count === 1)).toBe(true);
    expect(isDefaultVisibleSkill({ kind: "other", heading: "カウンター支援：寸鉄譲らず" })).toBe(false);
    expect(isDefaultVisibleSkill({ kind: "other", heading: "入場スキル：鏡影" })).toBe(true);
    expect(isDefaultVisibleSkill({ kind: "other", heading: "追雷" })).toBe(true);
    expect(isDefaultVisibleSkill({ kind: "other", heading: "回避：バーニング・シャドウ" })).toBe(true);
    expect(isDefaultVisibleSkill({ kind: "parry_assist", heading: "パリィ支援：x" })).toBe(false);
    expect(isDefaultVisibleSkill({ kind: "evasive_assist", heading: "回避支援：x" })).toBe(false);
  });

  it("役割が異常なら状態異常の行を 1 つ足す。非表示の行は addable に残る", () => {
    expect(defaultRows(chars.ano, skills.ano).map((r) => r.kind)).toEqual(["skill", "anomaly"]);
    expect(defaultRows(chars.atk, skills.atk).some((r) => r.kind === "anomaly")).toBe(false);
    const e = evaluateParty(party({ attackerId: "atk" }), ctx());
    expect(e.addable.map((s) => s.id)).toEqual(["atk_s02", "atk_s03", "atk_s04", "atk_s05", "atk_s10"]);
  });

  it("スキル種別 → 攻撃種別", () => {
    expect(attackTypeOfKind("basic")).toBe("basic");
    expect(attackTypeOfKind("ex_special")).toBe("ex");
    expect(attackTypeOfKind("ultimate")).toBe("ult");
    expect(attackTypeOfKind("special")).toBe("generic");
    expect(attackTypeOfKind("assist_followup")).toBe("assist");
  });
});

describe("party: 評価", () => {
  it("倍率 100% のスキル行は fixture と一致し、合計 = Σ 期待値 × 回数", () => {
    const p = party({ attackerId: "atk", rows: [{ id: "a", kind: "skill", skillId: "atk_s01", count: 3 }] });
    const e = evaluateParty(p, ctx());
    expect(e.rows).toHaveLength(1);
    expect(e.rows[0].hit!.nonCrit).toBeCloseTo(4132.65, 2);
    expect(e.rows[0].hit!.crit).toBeCloseTo(10331.63, 2);
    expect(e.rows[0].hit!.expected).toBeCloseTo(8471.94, 2);
    expect(e.total).toBeCloseTo(8471.94 * 3, 1);
    expect(e.maxHit!.expected).toBeCloseTo(8471.94, 2);
    expect(e.dotDps).toBeNull();
  });

  it("回数 0 の行は合計に入らない。倍率 null の行は 0 と警告", () => {
    const p = party({
      attackerId: "atk",
      rows: [
        { id: "a", kind: "skill", skillId: "atk_s01", count: 0 },
        { id: "b", kind: "skill", skillId: "atk_s09", count: 1 },
      ],
    });
    const e = evaluateParty(p, ctx());
    expect(e.total).toBe(0);
    expect(e.rows[1].hit).toBeNull();
    expect(e.rows[1].warn).toContain("倍率データ");
  });

  it("スキル Lv: 既定 12、パーティ内の心象映画 M3 で 14、M5 で 16。行ごとの上書きは範囲内に丸める", () => {
    const rows = [{ id: "a", kind: "skill" as const, skillId: "atk_s01", count: 1 }];
    const at = (m: number) => evaluateParty(party({ attackerId: "atk", rows, settings: { atk: { mindscape: m as 0 } } }), ctx());
    expect(at(0).rows[0].level).toBe(12);
    expect(at(0).rows[0].hit!.multPct).toBe(100);
    expect(at(3).rows[0].level).toBe(14);
    expect(at(3).rows[0].hit!.multPct).toBe(120);
    expect(at(5).rows[0].level).toBe(16);
    expect(at(5).rows[0].hit!.expected).toBeCloseTo(8471.94 * 1.4, 1);
    const over = evaluateParty(party({ attackerId: "atk", rows: [{ ...rows[0], level: 99 }] }), ctx());
    expect(over.rows[0].level).toBe(16);
  });

  it("倍率加算(ダメージ倍率 +X%)とカスタム行", () => {
    const p = party({
      attackerId: "atk",
      rows: [
        { id: "a", kind: "skill", skillId: "atk_s01", count: 1, multAdd: 50 },
        { id: "c", kind: "custom", name: "追加ダメージ", multPct: 300, count: 2 },
      ],
    });
    const e = evaluateParty(p, ctx());
    expect(e.rows[0].hit!.expected).toBeCloseTo(8471.94 * 1.5, 1);
    expect(e.rows[1].hit!.expected).toBeCloseTo(8471.94 * 3, 1);
    expect(e.total).toBeCloseTo(8471.94 * 7.5, 0);
  });

  it("種別限定バフは一致する行だけに乗る(DB のバフも手入力の固定バフも)", () => {
    const rows = [
      { id: "a", kind: "skill" as const, skillId: "atk_s01", count: 1 },
      { id: "b", kind: "skill" as const, skillId: "atk_s08", count: 1 },
    ];
    const off = { sup_dmg: { off: true } };
    const e = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows, buffs: off }), ctx());
    expect(e.rows[0].hit!.expected).toBeCloseTo((8471.94 * 1.8) / 1.5, 1); // 通常攻撃 +30%
    expect(e.rows[1].hit!.expected).toBeCloseTo(8471.94, 2); // 連携には乗らない
    const f = evaluateParty(party({ attackerId: "atk", rows }), ctx({ fixed: [{ stat: "chain_dmg_pct", value: 30 }] }));
    expect(f.rows[0].hit!.expected).toBeCloseTo(8471.94, 2);
    expect(f.rows[1].hit!.expected).toBeCloseTo((8471.94 * 1.8) / 1.5, 1);
    expect(filterTypeStats({ ult_dmg_pct: 20, dmg_pct: 5 }, "generic", "direct")).toEqual({ dmg_pct: 5 });
    expect(filterTypeStats({ ult_dmg_pct: 20, dmg_pct: 5 }, "ult", "anomaly")).toEqual({ dmg_pct: 5 });
  });

  it("状態異常(感電): 1 ヒット / 毎秒 / 全ヒット合計。混沌と乱流の参考行は合計に入らず、最大単発には入る", () => {
    const rows = [
      { id: "a", kind: "skill" as const, skillId: "ano_s01", count: 1 },
      { id: "anomaly", kind: "anomaly" as const, count: 1 },
    ];
    const plain = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], rows }), ctx());
    expect(plain.rows.map((r) => r.kind)).toEqual(["skill", "anomaly"]);
    expect(plain.rows[1].dot!.perSecond).toBeCloseTo(30994.9, 1);
    expect(plain.rows[1].dot!.total).toBeCloseTo(309948.98, 1);
    expect(plain.dotDps).toBeCloseTo(30994.9, 1);
    expect(plain.total).toBeCloseTo(318420.92, 1);

    const flagged = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], rows, flags: { disorder: true, disorderRemain: 10, windy: true } }), ctx());
    expect(flagged.rows.map((r) => r.kind)).toEqual(["skill", "anomaly", "turbulence", "disorder"]);
    expect(flagged.total).toBeCloseTo(318420.92, 1); // 参考行は合計に入らない
    expect(flagged.rows[2].reference).toBe(true);
    expect(flagged.rows[2].hit!.expected).toBeCloseTo(471122.45, 1); // 乱流(電気)1900%
    expect(flagged.rows[3].hit!.expected).toBeCloseTo(359540.82, 1); // 混沌(下地: 炎、残 10 秒)
    expect(flagged.maxHit!.expected).toBeCloseTo(471122.45, 1);
  });

  it("混沌は下地の異常メンバーのステータスで決まる(アタッカーのパネルを変えても変わらない)。異常メンバー 2 人なら 2 行", () => {
    const flags = { disorder: true, disorderRemain: 10, windy: false };
    const a = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", "ether"], flags }), ctx());
    const dis = a.rows.filter((r) => r.kind === "disorder");
    expect(dis).toHaveLength(2);
    expect(dis[0].label).toContain("fire");
    expect(dis[0].hit!.expected).toBeCloseTo(359540.82, 1);
    expect(dis[1].hit!.multPct).toBe(1700); // エーテル: 450 + 20 × 62.5
    const b = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", "ether"], flags, overrides: { baseAtk: 9999, anomalyProficiency: 999 } }), ctx());
    expect(b.rows.find((r) => r.kind === "disorder")!.hit!.expected).toBeCloseTo(359540.82, 1);
    // 残秒数は下地の種類の上限で頭打ち
    const c = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], flags: { ...flags, disorderRemain: 6 } }), ctx());
    expect(c.rows.find((r) => r.kind === "disorder")!.hit!.expected).toBeCloseTo(260357.14, 1);
  });

  describe("行ごとの属性", () => {
    const src = { source: { kind: "core" as const }, sourceUrl: "https://example.com" };
    const elBuffs: CharacterBuffs = {
      characterId: "sup",
      buffs: [
        { id: "el_elec", name: "電気ダメ", stat: "dmg_pct_element", element: "electric", target: "team", values: { base: 20 }, ...src },
        { id: "el_phys", name: "物理ダメ", stat: "dmg_pct_element", element: "physical", target: "team", values: { base: 30 }, ...src },
        { id: "el_phys_res", name: "物理耐性", stat: "enemy_res_down_pct", element: "physical", target: "enemy", values: { base: 10 }, ...src },
        { id: "el_cond", name: "物理ダメージの会心率", stat: "crit_rate", target: "team", condition: { elements: ["physical"] }, values: { base: 10 }, ...src },
      ],
    };
    const en2: Enemy = { ...enemy, res: { ...enemy.res, physical: 20 } };
    const c2 = ctx({ enemy: en2, buffsOf: (id) => (id === "sup" ? elBuffs : undefined) });
    const rows = [
      { id: "auto", kind: "skill" as const, skillId: "atk_s01", count: 1 },
      { id: "phys", kind: "skill" as const, skillId: "atk_s01", count: 1, element: "physical" as const },
      { id: "cust", kind: "custom" as const, name: "x", multPct: 100, count: 1, element: "physical" as const },
    ];
    it("別属性の行は、敵の耐性をその属性で引き、ディスクの属性ダメージ% を乗せない。他の行は変わらない", () => {
      const e = evaluateParty(party({ attackerId: "atk", rows }), c2);
      expect(e.rows[0].hit!.expected).toBeCloseTo(8471.94, 2);
      // 与ダメ枠 1.5 → 1.0(属性ダメージ 50% なし)、耐性枠 1.2 → 0.8
      expect(e.rows[1].hit!.expected).toBeCloseTo((8471.94 / 1.5) * (0.8 / 1.2), 2);
      expect(e.rows[2].hit!.expected).toBeCloseTo(e.rows[1].hit!.expected, 6);
      expect(e.rows.map((r) => [r.element, r.autoElement])).toEqual([["electric", "electric"], ["physical", "electric"], ["physical", "electric"]]);
      expect(e.total).toBeCloseTo(e.rows.reduce((a, r) => a + r.hit!.expected, 0), 6);
    });
    it("属性付きのバフ・属性条件のバフ・固定バフは行の属性で判定し、別属性の行だけに乗るバフも一覧に出て OFF にできる", () => {
      const fixed = [{ stat: "dmg_pct_element", value: 15, element: "electric" as const }, { stat: "dmg_pct_element", value: 5, element: "physical" as const }];
      const e = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows }), { ...c2, fixed });
      expect(e.rows[0].hit!.expected).toBeCloseTo((8471.94 / 1.5) * (1 + 0.5 + 0.2 + 0.15), 1);
      // 物理: 与ダメ 1 + 0.3 + 0.05、耐性 0.8 + 0.1、会心率 70 → 80%(会心ダメージ 150%)
      const phys = (8471.94 / 1.5) * 1.35 * (0.9 / 1.2) * (2.2 / 2.05);
      expect(e.rows[1].hit!.expected).toBeCloseTo(phys, 1);
      expect(e.buffs.filter((b) => b.forElement === "physical").map((b) => b.buff.id).sort()).toEqual(["el_cond", "el_phys", "el_phys_res"]);
      const off = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows, buffs: { el_phys: { off: true } } }), { ...c2, fixed });
      expect(off.rows[1].hit!.expected).toBeCloseTo((phys / 1.35) * 1.05, 1);
      expect(off.rows[0].hit!.expected).toBeCloseTo(e.rows[0].hit!.expected, 6);
    });
    it("スキルデータに属性の明記(elementHint)がある行は既定でその属性になり、上書きが優先される", () => {
      const hinted: AgentSkills = { ...skills.atk, skills: [sk("atk_s01", "basic", { elementHint: "physical" }), sk("atk_s02", "basic", { elementHint: "electric" })] };
      const run = (el?: "electric") =>
        evaluateParty(party({ attackerId: "atk", rows: [{ id: "a", kind: "skill", skillId: "atk_s01", count: 1, element: el }, { id: "b", kind: "skill", skillId: "atk_s02", count: 1 }] }), { ...c2, skillsOf: () => hinted }).rows;
      expect(run()[0].hit!.expected).toBeCloseTo((8471.94 / 1.5) * (0.8 / 1.2), 2);
      expect([run()[0].element, run()[0].autoElement]).toEqual(["physical", "physical"]);
      expect(run()[1].hit!.expected).toBeCloseTo(8471.94, 2);
      expect(run("electric")[0].hit!.expected).toBeCloseTo(8471.94, 2);
    });
    it("行の属性は保存され、属性の無い以前の保存データもそのまま読める", () => {
      const s = defaultCalcState("e");
      s.parties[0] = party({ id: "p1", attackerId: "atk", rows });
      expect(parseCalcState(serializeCalcState(s), "e").parties[0].rows).toEqual(rows);
      const old = [{ id: "auto", kind: "skill" as const, skillId: "atk_s01", count: 1 }];
      s.parties[0] = party({ id: "p1", attackerId: "atk", rows: old });
      expect(parseCalcState(serializeCalcState(s), "e").parties[0].rows).toEqual(old);
    });
  });

  it("混沌の残秒数の上限は、下地の味方が受ける持続の延長の分だけ伸びる", () => {
    const ext: Buff = { id: "fire_ext", name: "熱傷 +2 秒", source: { kind: "core" }, stat: "anomaly_duration_sec", element: "fire", target: "self", values: { base: 2 }, sourceUrl: "https://example.com" };
    const b2 = { ...buffs, fire: { characterId: "fire", buffs: [ext] } };
    const run = (remain: number) =>
      evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], flags: { disorder: true, disorderRemain: remain, windy: false } }), ctx({ buffsOf: (id) => b2[id as keyof typeof b2] })).rows.find((r) => r.kind === "disorder")!;
    expect(run(10).hit!.multPct).toBe(1450);
    expect(run(20).hit!.multPct).toBe(1650); // 450 + 12 × 100
    expect(run(20).label).toContain("残 12 秒");
  });

  it("混沌: アタッカーと同じ状態異常の味方・異常以外の味方は下地にならず、注記を出す", () => {
    const flags = { disorder: true, disorderRemain: 10, windy: false };
    const e = evaluateParty(party({ attackerId: "ano", allyIds: ["elec2", "sup"], flags }), ctx());
    expect(e.rows.some((r) => r.kind === "disorder")).toBe(false);
    expect(e.notes.join()).toContain("混沌の行");
  });

  it("乱流: 乱流持ちが味方にいれば自己の乱流ダメ% を加える。いなければ注記。風のアタッカーには出さない", () => {
    const flags = { disorder: false, disorderRemain: 10, windy: true };
    const withHolder = evaluateParty(party({ attackerId: "ano", allyIds: ["wind", null], flags }), ctx());
    expect(withHolder.rows.find((r) => r.kind === "turbulence")!.hit!.expected).toBeCloseTo(471122.45 * 1.25, 0);
    const off = evaluateParty(party({ attackerId: "ano", allyIds: ["wind", null], flags, buffs: { wind_turb: { off: true } } }), ctx());
    expect(off.rows.find((r) => r.kind === "turbulence")!.hit!.expected).toBeCloseTo(471122.45, 1);
    const none = evaluateParty(party({ attackerId: "ano", flags }), ctx());
    expect(none.notes.join()).toContain("乱流持ち");
    const windAtk = evaluateParty(party({ attackerId: "wind", flags }), ctx({ skillsOf: () => skills.ano }));
    expect(windAtk.rows.some((r) => r.kind === "turbulence")).toBe(false);
  });

  it("乱流: 乱流持ちの「乱流のダメージ倍率 +150%」は乱流の行の倍率に加算され、行名に出る", () => {
    const flags = { disorder: false, disorderRemain: 10, windy: true };
    const mult: Buff = { id: "wind_turb_mult", name: "乱流倍率", source: { kind: "core" }, stat: "turbulence_multiplier_pct", target: "self", modes: ["turbulence"], values: { base: 150 }, sourceUrl: "https://example.com" };
    const b2 = { ...buffs, wind: { characterId: "wind", buffs: [mult] } };
    const e = evaluateParty(party({ attackerId: "ano", allyIds: ["wind", null], flags }), ctx({ buffsOf: (id) => b2[id as keyof typeof b2] }));
    const r = e.rows.find((x) => x.kind === "turbulence")!;
    expect(r.hit!.multPct).toBe(2050);
    expect(r.label).toContain("乱流倍率 +150%");
  });

  it("乱流限定の効果(modes: turbulence)は乱流の行にだけ乗り、状態異常の行には乗らない", () => {
    const flags = { disorder: false, disorderRemain: 10, windy: true };
    const resIgnore: Buff = { id: "wind_turb_res", name: "乱流発動時の全属性耐性無視", source: { kind: "core" }, stat: "enemy_res_ignore_all_pct", target: "enemy", modes: ["turbulence"], values: { base: 20 }, sourceUrl: "https://example.com" };
    const b2 = { ...buffs, wind: { characterId: "wind", buffs: [...buffs.wind.buffs, resIgnore] } };
    const withRes = evaluateParty(party({ attackerId: "ano", allyIds: ["wind", null], flags }), ctx({ buffsOf: (id) => b2[id as keyof typeof b2] }));
    const base = evaluateParty(party({ attackerId: "ano", allyIds: ["wind", null], flags }), ctx());
    const turb = (e: typeof base) => e.rows.find((r) => r.kind === "turbulence")!.hit!.expected;
    const anom = (e: typeof base) => e.rows.find((r) => r.kind === "anomaly")!.hit!.expected;
    expect(turb(withRes)).toBeGreaterThan(turb(base));
    expect(anom(withRes)).toBeCloseTo(anom(base), 6);
  });

  it("流明 / 玄墨のアタッカーは状態異常系の行を出さない", () => {
    const lum = mk("lum", { element: "lumiflux", role: "anomaly" });
    const e = evaluateParty(party({ attackerId: "lum", flags: { disorder: true, disorderRemain: 10, windy: true }, rows: [{ id: "anomaly", kind: "anomaly", count: 1 }] }), ctx({ characterOf: (id) => (id === "lum" ? lum : chars[id]), statsOf: () => STATS, skillsOf: () => skills.ano }));
    expect(e.rows).toHaveLength(0);
    expect(e.anomalyKey).toBeNull();
  });

  it("スキルデータの読み込み中は loading で、行は空", () => {
    const e = evaluateParty(party({ attackerId: "atk" }), ctx({ skillsOf: () => undefined }));
    expect(e.loading).toBe(true);
    expect(e.rows).toHaveLength(0);
  });
});

describe("party: バフの ON/OFF とスタック", () => {
  const rows = [{ id: "a", kind: "skill" as const, skillId: "atk_s06", count: 1 }]; // 特殊スキル = 汎用
  const base = 8471.94 / 1.5; // 与ダメ枠 1.0 あたり

  it("既定は全 ON・最大スタック。一覧に適用できるバフだけが出る", () => {
    const e = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows }), ctx());
    expect(e.rows[0].hit!.expected).toBeCloseTo(base * 1.7, 1); // 50 + 10 × 2
    expect(e.buffs.map((b) => b.buff.id).sort()).toEqual(["sup_basic", "sup_dmg"]); // 炎限定は電気のアタッカーに出ない
    expect(e.buffs.find((b) => b.buff.id === "sup_dmg")).toMatchObject({ off: false, stacks: 2, maxStacks: 2, perStack: 10 });
  });

  it("OFF とスタック数を変えられる。範囲外のスタックは丸める", () => {
    const off = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows, buffs: { sup_dmg: { off: true } } }), ctx());
    expect(off.rows[0].hit!.expected).toBeCloseTo(base * 1.5, 1);
    const one = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows, buffs: { sup_dmg: { stacks: 1 } } }), ctx());
    expect(one.rows[0].hit!.expected).toBeCloseTo(base * 1.6, 1);
    const many = evaluateParty(party({ attackerId: "atk", allyIds: ["sup", null], rows, buffs: { sup_dmg: { stacks: 9 } } }), ctx());
    expect(many.rows[0].hit!.expected).toBeCloseTo(base * 1.7, 1);
  });

  it("あるパーティの変更は他のパーティと共有設定に影響しない", () => {
    const sharedBefore = JSON.stringify(shared);
    const a = party({ id: "a", attackerId: "atk", allyIds: ["sup", null], rows, buffs: { sup_dmg: { off: true } }, settings: { atk: { potential: 3 }, sup: { wenginePhase: 5 } } });
    const b = party({ id: "b", attackerId: "atk", allyIds: ["sup", null], rows });
    const c = ctx();
    expect(evaluateParty(a, c).rows[0].hit!.expected).toBeLessThan(evaluateParty(b, c).rows[0].hit!.expected);
    expect(evaluateParty(b, c).rows[0].hit!.expected).toBeCloseTo(base * 1.7, 1);
    expect(JSON.stringify(shared)).toBe(sharedBefore);
    expect(partySettings(a, shared).overrides.atk.potential).toBe(3);
    expect(shared.overrides.atk).toBeUndefined();
  });

  it("collectBuffs は buffOverride を省略すると従来と同じ結果", () => {
    const providers = [
      { character: chars.atk, buffs: undefined },
      { character: chars.sup, buffs: buffs.sup },
    ];
    const opts = { attackType: "basic" as const, mode: "direct" as const };
    const a = collectBuffs(providers, chars.atk, shared, opts);
    const b = collectBuffs(providers, chars.atk, shared, { ...opts, buffOverride: () => undefined });
    expect(a.totals).toEqual({ dmg_pct: 20, basic_dmg_pct: 30 });
    expect(b.totals).toEqual(a.totals);
  });
});

describe("party: 比率・編集・保存", () => {
  it("見出しと行名が同じ / 行名が見出しを含むときは見出しを出さない", () => {
    expect(skillHeading({ heading: "終結スキル：なごり雪", label: "なごり雪" })).toBe("");
    expect(skillHeading({ heading: "通常攻撃：槍術", label: "槍術 1段目" })).toBe("");
    expect(skillHeading({ heading: "通常攻撃：風花", label: "1段" })).toBe("風花");
    expect(skillHeading({ heading: "追雷", label: "ダメージ" })).toBe("追雷");
  });

  it("混沌の下地の味方だけに乗るバフも一覧に出て、OFF にすると混沌の行だけが変わる", () => {
    const b2 = { ...buffs, fire: { characterId: "fire", buffs: [{ id: "fire_self_dis", name: "自己:混沌", source: { kind: "core" as const }, stat: "disorder_dmg_pct", target: "self" as const, values: { base: 20 }, sourceUrl: "https://example.com" }] } };
    const c = ctx({ buffsOf: (id) => b2[id as keyof typeof b2] });
    const flags = { disorder: true, disorderRemain: 10, windy: false };
    const on = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], flags }), c);
    expect(on.buffs.find((b) => b.buff.id === "fire_self_dis")?.forAlly?.id).toBe("fire");
    expect(on.rows.find((r) => r.kind === "disorder")!.hit!.expected).toBeCloseTo(359540.82 * 1.2, 0);
    const off = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null], flags, buffs: { fire_self_dis: { off: true } } }), c);
    expect(off.rows.find((r) => r.kind === "disorder")!.hit!.expected).toBeCloseTo(359540.82, 1);
    expect(off.total).toBeCloseTo(on.total, 6);
    const noFlag = evaluateParty(party({ attackerId: "ano", allyIds: ["fire", null] }), c);
    expect(noFlag.buffs.some((b) => b.buff.id === "fire_self_dis")).toBe(false);
  });

  it("左端のパーティを 100% とした比率", () => {
    expect(ratioPct(1000, 1300)).toBeCloseTo(130, 6);
    expect(ratioPct(0, 1300)).toBeNull();
    expect(ratioPct(1000, null)).toBeNull();
  });

  it("アタッカーを変えると行・上書き・ディスクを初期化し、同じ ID の味方は外す。複製は独立", () => {
    const p = party({ attackerId: "atk", allyIds: ["sup", "ano"], rows: [], overrides: { baseAtk: 1 }, discId: "anomaly", buffs: { x: { off: true } } });
    const q = withAttacker(p, "ano");
    expect(q).toMatchObject({ attackerId: "ano", allyIds: ["sup", null], rows: null, overrides: {}, discId: null, buffs: { x: { off: true } } });
    const d = duplicateParty(p, "copy");
    d.buffs.x.off = false;
    expect(d.id).toBe("copy");
    expect(p.buffs.x.off).toBe(true);
  });

  it("保存と読み込み: 往復で一致。壊れた JSON・形式違いは初期状態に戻す", () => {
    const s = defaultCalcState("e");
    s.parties[0] = party({ id: "p1", attackerId: "atk", allyIds: ["sup", null], rows: [{ id: "a", kind: "skill", skillId: "atk_s01", count: 2, multAdd: 10 }], buffs: { sup_dmg: { stacks: 1 } }, flags: { disorder: true, disorderRemain: 6, windy: true } });
    s.fixed = [{ stat: "dmg_pct", value: 10 }];
    expect(parseCalcState(serializeCalcState(s), "e")).toEqual(s);
    expect(parseCalcState("{broken", "e")).toEqual(defaultCalcState("e"));
    expect(parseCalcState('{"parties":"x"}', "e")).toEqual(defaultCalcState("e"));
    expect(parseCalcState(null, "e")).toEqual(defaultCalcState("e"));
    expect(defaultCalcState("e").parties).toHaveLength(2);
  });
});

describe("customAgent", () => {
  const ca: CustomAgent = {
    ...newCustomAgent("c1", "テスト"),
    element: "fire",
    role: "attack",
    stats: { atk: 3000, hp: 15000, def: 1000, critRate: 70, critDmg: 150, anomalyProficiency: 300, anomalyMastery: 100, penRatio: 20, penFlat: 0, dmgPct: 50, sharpCritDmg: 150, sheerForceFlat: 0 },
    skills: [
      { id: "s1", name: "斬撃", attackType: "generic", multPct: 100 },
      { id: "s2", name: "通常", attackType: "basic", multPct: 200 },
    ],
  };

  it("同じパネル値なら DB のエージェントと同じ結果(倍率 100% → 8471.94)", () => {
    const e = evaluateParty(party({ attackerId: `${CUSTOM_PREFIX}c1` }), ctx({ customOf: () => ca }));
    expect(e.custom?.name).toBe("テスト");
    expect(e.loading).toBe(false);
    expect(e.rows.map((r) => r.label)).toEqual(["斬撃", "通常"]);
    expect(e.rows[0].hit!.expected).toBeCloseTo(8471.94, 2);
    expect(e.rows[1].hit!.expected).toBeCloseTo(8471.94 * 2, 1);
    expect(customToPanel(ca)).toMatchObject({ baseAtk: 3000, atkPct: 0, atkFlat: 0, critRate: 70, dmgPct: 50, level: 60 });
  });

  it("属性・役割に応じて味方のバフ条件が判定され、種別限定バフは攻撃種別が一致するスキルに乗る", () => {
    const e = evaluateParty(party({ attackerId: `${CUSTOM_PREFIX}c1`, allyIds: ["sup", null], buffs: { sup_dmg: { off: true } } }), ctx({ customOf: () => ca }));
    expect(e.buffs.map((b) => b.buff.id).sort()).toEqual(["sup_basic", "sup_dmg", "sup_fire_only"]); // 炎限定が乗る
    // 会心率 70 → 80
    expect(e.rows[0].hit!.expected).toBeCloseTo((8471.94 * (1 + 0.8 * 1.5)) / 2.05, 1);
    expect(e.rows[1].hit!.expected).toBeCloseTo(((8471.94 * 2 * (1 + 0.8 * 1.5)) / 2.05) * (1.8 / 1.5), 0);
  });

  it("自己バフと追加能力の判定(陣営・支援の種類)", () => {
    const self = evaluateParty(party({ attackerId: `${CUSTOM_PREFIX}c1` }), ctx({ customOf: () => ({ ...ca, selfBuffs: [{ stat: "dmg_pct", value: 50 }] }) }));
    expect(self.rows[0].hit!.expected).toBeCloseTo((8471.94 * 2) / 1.5, 1);
    expect(customToCharacter(ca)).toMatchObject({ id: "custom:c1", element: "fire", role: "attack", assist: "parry" });
    expect(customToCharacter(ca).faction).not.toBe("");
    expect(customToCharacter({ ...ca, faction: "cunning_hares", assist: "evasive" })).toMatchObject({ faction: "cunning_hares", assist: "evasive" });
  });

  it("削除されたカスタムエージェントを参照するパーティは注記を返す", () => {
    const e = evaluateParty(party({ attackerId: `${CUSTOM_PREFIX}gone` }), ctx());
    expect(e.attacker).toBeNull();
    expect(e.notes.join()).toContain("見つかりません");
  });

  it("保存と読み込み: 往復で一致。壊れたデータは空の一覧、不正な要素だけ捨てる。複製は新しい ID", () => {
    expect(parseCustomAgents(serializeCustomAgents([ca]))).toEqual([ca]);
    expect(parseCustomAgents("{broken")).toEqual([]);
    expect(parseCustomAgents('{"a":1}')).toEqual([]);
    expect(parseCustomAgents(null)).toEqual([]);
    expect(parseCustomAgents(JSON.stringify([ca, { id: "bad" }, ca]))).toEqual([ca]);
    const d = duplicateCustomAgent(ca, "c2");
    expect(d.id).toBe("c2");
    expect(d.name).toContain("コピー");
    d.skills[0].multPct = 1;
    expect(ca.skills[0].multPct).toBe(100);
  });
});

describe("燼痕の上乗せ(サンブリンガー、formula.md §3)", () => {
  const sbSkills = (cid: string): AgentSkills => ({
    characterId: cid,
    nameJa: cid,
    entryId: "9",
    sourceUrl: "https://example.com/k",
    skills: [
      sk(`${cid}_s01`, "basic", { heading: "通常攻撃：旗を手に", label: "1段" }),
      sk(`${cid}_s02`, "basic", { heading: "通常攻撃：旗を手に", label: "重傷" }),
      sk(`${cid}_s03`, "basic", { heading: "通常攻撃：旗を手に・集刃", label: "旗を手に・集刃" }),
      sk(`${cid}_s04`, "ex_special", { heading: "強化特殊スキル：導く灯火・永遠の篝火", label: "導く灯火・永遠の篝火" }),
      sk(`${cid}_s05`, "ultimate", { heading: "終結スキル：「この願い、万象を再構せん」", label: "「この願い、万象を再構せん」", dmg: lv((l) => 200 + (l - 12) * 10) }),
    ],
  });
  chars.sunbringer = mk("sunbringer", { element: "fire", role: "armorer", faction: "ros_khalifa_sunbringer" });
  chars.armx = mk("armx", { element: "fire", role: "armorer", faction: "ros_khalifa_sunbringer" });
  skills.sunbringer = sbSkills("sunbringer");
  skills.armx = sbSkills("armx");
  const run = (id: string, mindscape: Mindscape = 0, rows: Party["rows"] = null) =>
    evaluateParty({ ...newParty("p"), attackerId: id, settings: { [id]: { mindscape } }, rows }, ctx());
  const by = (ev: ReturnType<typeof run>, n: number) => ev.rows.find((r) => r.id.endsWith(`_s0${n}`))!;

  it("サンブリンガー以外の鋭御には乗らない", () => {
    const ev = run("armx");
    expect(ev.rows.every((r) => r.cinder === undefined)).toBe(true);
    expect(ev.notes.some((n) => n.includes("燼痕"))).toBe(false);
  });

  it("M0: 対象スキル +60%、重傷 +40%、その他は 0。合計は上乗せ後の小計の和", () => {
    const base = run("armx");
    const ev = run("sunbringer");
    expect(by(ev, 1).hit!.expected).toBeCloseTo(by(base, 1).hit!.expected);
    expect(by(ev, 1).cinder).toBeUndefined();
    expect(by(ev, 2).hit!.expected).toBeCloseTo(by(base, 2).hit!.expected * 1.4);
    expect(by(ev, 3).hit!.expected).toBeCloseTo(by(base, 3).hit!.expected * 1.6);
    expect(by(ev, 5).hit!.nonCrit).toBeCloseTo(by(base, 5).hit!.nonCrit * 1.6);
    expect(by(ev, 5).hit!.crit).toBeCloseTo(by(base, 5).hit!.crit! * 1.6);
    expect(by(ev, 5).hit!.multPct).toBe(by(base, 5).hit!.multPct);
    expect(by(ev, 5).cinder?.pct).toBeCloseTo(60);
    expect(ev.total).toBeCloseTo(ev.rows.reduce((a, r) => a + r.subtotal, 0));
    expect(ev.total).toBeGreaterThan(base.total);
    expect(ev.notes.some((n) => n.includes("燼痕"))).toBe(true);
  });

  it("M2: 蓄積量 ×1.35、その他のスキルにも 30% × 1.35", () => {
    // M3 未満なのでスキル Lv は 12 のまま(基準の armx と同じ)
    const base = run("armx", 2);
    const ev = run("sunbringer", 2);
    expect(by(ev, 1).hit!.expected).toBeCloseTo(by(base, 1).hit!.expected * 1.405);
    expect(by(ev, 2).hit!.expected).toBeCloseTo(by(base, 2).hit!.expected * 1.54);
    expect(by(ev, 5).hit!.expected).toBeCloseTo(by(base, 5).hit!.expected * 1.81);
  });

  it("M4: 集刃があれば『この願い』の小計に 1 回分の初回ボーナス(基礎 × 60% × 65%)が足される。回数 2 でも 1 回分", () => {
    const base = run("armx", 4);
    const ev = run("sunbringer", 4);
    const b5 = by(base, 5).hit!.expected;
    expect(by(ev, 5).cinder?.firstBonus).toBeCloseTo(b5 * 0.6 * 0.65);
    expect(by(ev, 5).subtotal).toBeCloseTo(b5 * 1.81 + b5 * 0.6 * 0.65);
    expect(by(ev, 4).cinder?.firstBonus).toBeUndefined();
    const rows2 = defaultRows(chars.sunbringer, skills.sunbringer).map((r) => (r.skillId === "sunbringer_s05" ? { ...r, count: 2 } : r));
    const ev2 = run("sunbringer", 4, rows2);
    expect(by(ev2, 5).subtotal).toBeCloseTo(b5 * 1.81 * 2 + b5 * 0.6 * 0.65);
    // 集刃を表から外すと初回ボーナスは乗らない
    const noBlade = defaultRows(chars.sunbringer, skills.sunbringer).filter((r) => r.skillId !== "sunbringer_s03");
    expect(by(run("sunbringer", 4, noBlade), 5).cinder?.firstBonus).toBeUndefined();
  });

  it("M6: 『この願い』は燼痕が ×1.8(初回ボーナス込みで基礎の 216% 上乗せ)", () => {
    const base = run("armx", 6);
    const ev = run("sunbringer", 6);
    const b5 = by(base, 5).hit!.expected;
    expect(by(ev, 5).subtotal).toBeCloseTo(b5 * (1 + 2.16));
    expect(by(ev, 4).hit!.expected).toBeCloseTo(by(base, 4).hit!.expected * 1.81);
  });

  it("味方のサンブリンガー: 他の[鋭御]の「重傷」の行だけに +40%(サンブリンガーが M2 以上なら +54%)。他の行と M4 の初回ボーナスは乗らない", () => {
    const withAlly = (ms: Mindscape) =>
      evaluateParty({ ...newParty("p"), attackerId: "armx", allyIds: ["sunbringer", null], settings: { sunbringer: { mindscape: ms } } }, ctx());
    const base = run("armx");
    for (const [ms, f] of [[0, 0.4], [2, 0.54], [6, 0.54]] as const) {
      const ev = withAlly(ms);
      expect(by(ev, 2).hit!.expected).toBeCloseTo(by(base, 2).hit!.expected * (1 + f));
      expect(by(ev, 2).cinder?.pct).toBeCloseTo(f * 100);
      expect(by(ev, 2).cinder?.ally).toBe("sunbringer");
      for (const n of [1, 3, 4, 5]) {
        expect(by(ev, n).subtotal).toBeCloseTo(by(base, n).subtotal);
        expect(by(ev, n).cinder).toBeUndefined();
      }
      expect(ev.notes.some((x) => x.includes("味方のsunbringerの「燼痕」"))).toBe(true);
    }
    // 重傷の無いアタッカー([鋭御]以外)には乗らず、注記も出ない
    const atk = evaluateParty({ ...newParty("p"), attackerId: "atk", allyIds: ["sunbringer", null] }, ctx());
    expect(atk.rows.every((r) => r.cinder === undefined)).toBe(true);
    expect(atk.notes.some((x) => x.includes("燼痕"))).toBe(false);
  });

  it("カスタム行は M1 以下で上乗せなし、M2 以上で 30% × 1.35", () => {
    const custom: Party["rows"] = [{ id: "c1", kind: "custom", name: "x", multPct: 100, count: 1 }];
    const b = run("armx", 2, custom).rows[0].hit!.expected;
    expect(run("sunbringer", 0, custom).rows[0].hit!.expected).toBeCloseTo(b);
    expect(run("sunbringer", 2, custom).rows[0].hit!.expected).toBeCloseTo(b * 1.405);
  });
});

describe("鋭御の「重傷」の行は重傷モードで計算する(formula.md §13)", () => {
  const sks = (cid: string): AgentSkills => ({
    characterId: cid,
    nameJa: cid,
    entryId: "9",
    sourceUrl: "https://example.com/g",
    skills: [sk(`${cid}_s01`, "basic", { heading: "通常攻撃：テスト", label: "1段" }), sk(`${cid}_s02`, "basic", { heading: "通常攻撃：テスト", label: "重傷" })],
  });
  chars.armg = mk("armg", { element: "fire", role: "armorer", faction: "ros_khalifa_sunbringer" });
  chars.atkg = mk("atkg", { element: "fire", role: "attack", faction: "ros_khalifa_sunbringer" });
  skills.armg = sks("armg");
  skills.atkg = sks("atkg");
  buffs.armg = { characterId: "armg", buffs: [{ id: "armg_gr", name: "重傷倍率", source: { kind: "core" }, stat: "grievous_multiplier_pct", target: "self", modes: ["grievous"], values: { base: 30 }, sourceUrl: "https://example.com" }] };
  const run = (id: string, ally: string | null, off: string[] = []) =>
    evaluateParty({ ...newParty("p"), attackerId: id, allyIds: [ally, null], buffs: Object.fromEntries(off.map((b) => [b, { off: true }])) }, ctx());
  const row = (ev: ReturnType<typeof run>, n: number) => ev.rows.find((r) => r.id.endsWith(`_s0${n}`))!;

  it("通常攻撃ダメージ% は 1段 にだけ乗り、重傷の行には乗らない", () => {
    const solo = run("armg", null);
    const withSup = run("armg", "sup", ["sup_dmg", "sup_fire_only"]);
    expect(row(withSup, 1).hit!.expected).toBeGreaterThan(row(solo, 1).hit!.expected);
    expect(row(withSup, 2).hit!.expected).toBeCloseTo(row(solo, 2).hit!.expected);
    expect(row(solo, 2).grievous).toBe(true);
    expect(row(solo, 2).tag).toBe("重傷");
    expect(row(solo, 1).grievous).toBeUndefined();
  });

  it("重傷ダメージ倍率アップは重傷の行にだけ ×1.3 で乗る", () => {
    const on = run("armg", null);
    const off = run("armg", null, ["armg_gr"]);
    expect(row(on, 2).hit!.expected).toBeCloseTo(row(off, 2).hit!.expected * 1.3);
    expect(row(on, 1).hit!.expected).toBeCloseTo(row(off, 1).hit!.expected);
  });

  it("鋭御以外は「重傷」というラベルでも通常の行のまま", () => {
    const ev = run("atkg", null);
    expect(row(ev, 2).grievous).toBeUndefined();
    expect(row(ev, 2).hit!.expected).toBeCloseTo(row(ev, 1).hit!.expected);
  });
});
