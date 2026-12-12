import { describe, expect, it } from "vitest";
import { ABLOOM_AP_COEF, ANOMALIES, anomalyKeyOf, disorderMultPct, turbulenceMultPct } from "../data/anomaly";
import { defMultiplier, type AttackerPanel, type EnemyState } from "./damage";
import { abloomHit, anomalyHit, clampSkillLevel, defaultSkillLevel, directHit, disorderHit, skillMultPct, turbulenceHit } from "./skillDamage";

/** formula.md §10 / §14 の fixture: 戦闘内攻撃力 3000 / CR 70 / CD 150 / 与ダメ +50 / 敵防御 952.8 / 貫通率 20 / 弱点 / ブレイク 150% / Lv60 */
const panel: AttackerPanel = {
  role: "attack",
  level: 60,
  baseAtk: 3000,
  atkPct: 0,
  atkFlat: 0,
  baseHp: 15000,
  hpPct: 0,
  hpFlat: 0,
  baseDef: 1000,
  defPct: 0,
  defFlat: 0,
  critRate: 70,
  critDmg: 150,
  anomalyProficiency: 300,
  anomalyMastery: 100,
  penRatio: 20,
  penFlat: 0,
  dmgPct: 50,
  sharpCritDmg: 150,
  sheerForceFlat: 0,
};
const enemy: EnemyState = { def: 952.8, res: -20, stunMultiplier: 150, broken: true, anomalyTakenPct: 0, miasma: false };

describe("skillDamage: 直接攻撃", () => {
  it("倍率 100% の 非会心 / 会心 / 期待値(fixture)", () => {
    const h = directHit(panel, enemy, {}, 100);
    expect(h.nonCrit).toBeCloseTo(4132.65, 2);
    expect(h.crit).toBeCloseTo(10331.63, 2);
    expect(h.expected).toBeCloseTo(8471.94, 2);
  });

  it("雅 通常 5 段 Lv12(258.8%)", () => {
    expect(directHit(panel, enemy, {}, 258.8).expected).toBeCloseTo(21925.38, 1);
  });

  it("会心率 100% 超はクリップ(期待値 = 会心時の値)", () => {
    const h = directHit({ ...panel, critRate: 130 }, enemy, {}, 100);
    expect(h.expected).toBeCloseTo(h.crit!, 6);
    expect(h.crit).toBeCloseTo(10331.63, 2);
  });

  it("非ブレイクは弱体倍率 1.0", () => {
    const h = directHit(panel, { ...enemy, broken: false }, {}, 100);
    expect(h.expected).toBeCloseTo(8471.94 / 1.5, 2);
  });

  it("種別限定バフは totals に入れた行だけに乗る(呼び出し側で集計)", () => {
    const withBasic = directHit(panel, enemy, { basic_dmg_pct: 30 }, 100);
    expect(withBasic.expected).toBeCloseTo((8471.94 * 1.8) / 1.5, 1);
    expect(directHit(panel, enemy, {}, 100).expected).toBeCloseTo(8471.94, 2);
  });

  it("鋭御: 防御力基準、会心率 130% は 2 段会心(期待値 4993.62、会心時は (1 + 暴傷)²)", () => {
    const a = { ...panel, role: "armorer" as const, critRate: 130 };
    const h = directHit(a, enemy, {}, 100);
    expect(h.expected).toBeCloseTo(4993.62, 1);
    expect(h.crit! / h.nonCrit).toBeCloseTo(6.25, 6);
    const single = directHit({ ...a, critRate: 60 }, enemy, {}, 100);
    expect(single.crit! / single.nonCrit).toBeCloseTo(2.5, 6);
  });

  it("命破: 透徹力基準で防御枠なし(13284.0)", () => {
    expect(directHit({ ...panel, role: "rupture" }, enemy, {}, 100).expected).toBeCloseTo(13284.0, 1);
  });

  it("倍率 0 は 0", () => {
    const h = directHit(panel, enemy, {}, 0);
    expect(h.expected).toBe(0);
    expect(h.nonCrit).toBe(0);
  });
});

describe("skillDamage: 状態異常", () => {
  it("感電: 1 ヒット 30994.90 / 毎秒 30994.90 / 全 10 ヒット 309948.98、会心なし", () => {
    const r = anomalyHit(panel, enemy, {}, "electric");
    expect(r.hit.expected).toBeCloseTo(30994.9, 1);
    expect(r.hit.crit).toBeNull();
    expect(r.hit.nonCrit).toBeCloseTo(r.hit.expected, 6);
    expect(r.dot!.hits).toBe(10);
    expect(r.dot!.perSecond).toBeCloseTo(30994.9, 1);
    expect(r.dot!.total).toBeCloseTo(309948.98, 1);
  });

  it("熱傷: 1 ヒット 12397.96 / 毎秒 24795.92 / 全 20 ヒット 247959.18", () => {
    const r = anomalyHit(panel, enemy, {}, "fire");
    expect(r.hit.expected).toBeCloseTo(12397.96, 1);
    expect(r.dot!.hits).toBe(20);
    expect(r.dot!.perSecond).toBeCloseTo(24795.92, 1);
    expect(r.dot!.total).toBeCloseTo(247959.18, 1);
  });

  it("侵蝕: 1 ヒット 15497.45 / 毎秒 30994.90 / 全 20 ヒット 309948.98", () => {
    const r = anomalyHit(panel, enemy, {}, "ether");
    expect(r.hit.expected).toBeCloseTo(15497.45, 1);
    expect(r.dot!.perSecond).toBeCloseTo(30994.9, 1);
    expect(r.dot!.total).toBeCloseTo(309948.98, 1);
  });

  it("強撃 713% は単発(176794.90)、砕氷 500%、風化 1250%", () => {
    const p = anomalyHit(panel, enemy, {}, "physical");
    expect(p.hit.expected).toBeCloseTo(176794.9, 1);
    expect(p.dot).toBeNull();
    expect(anomalyHit(panel, enemy, {}, "ice").hit.expected).toBeCloseTo(24795.92 * 5, 0);
    expect(anomalyHit(panel, enemy, {}, "wind").hit.expected).toBeCloseTo(24795.92 * 12.5, 0);
  });

  it("蓄積側(異常掌握・蓄積効率)は 1 回分のダメージに乗らない", () => {
    const a = anomalyHit(panel, enemy, {}, "electric").hit.expected;
    const b = anomalyHit(panel, enemy, { anomaly_mastery: 100, anomaly_buildup_pct: 50 }, "electric").hit.expected;
    expect(b).toBeCloseTo(a, 6);
  });

  it("固有の状態異常会心(ジェーンの強撃など)があるときは 非会心 / 会心 が分かれる", () => {
    const r = anomalyHit(panel, enemy, { anomaly_crit_rate: 40, anomaly_crit_dmg: 50 }, "physical").hit;
    expect(r.nonCrit).toBeCloseTo(176794.9, 1);
    expect(r.crit).toBeCloseTo(176794.9 * 1.5, 0);
    expect(r.expected).toBeCloseTo(176794.9 * 1.2, 0);
  });
});

describe("skillDamage: 混沌 / 乱流 / 狂咲", () => {
  it("混沌(炎): 残 10 秒 1450% = 359540.82、残 6 秒 1050% = 260357.14", () => {
    expect(disorderHit(panel, enemy, {}, "fire", 10)!.expected).toBeCloseTo(359540.82, 1);
    expect(disorderHit(panel, enemy, {}, "fire", 6)!.expected).toBeCloseTo(260357.14, 1);
  });

  it("混沌(霜烈): 残 10 秒 600% + 750% = 334744.90。残秒数は 20 秒で頭打ち", () => {
    expect(disorderHit(panel, enemy, {}, "frost", 10)!.expected).toBeCloseTo(334744.9, 1);
    expect(disorderMultPct("frost", 30)).toBe(600 + 20 * 75);
    expect(disorderMultPct("fire", 30)).toBe(1450);
    expect(disorderMultPct("physical", -5)).toBe(450);
  });

  it("混沌の属性別の式(wikiwiki 状態異常)", () => {
    expect(disorderMultPct("physical", 10)).toBe(525);
    expect(disorderMultPct("ice", 10)).toBe(525);
    expect(disorderMultPct("electric", 10)).toBe(1700);
    expect(disorderMultPct("ether", 10)).toBe(1700);
    expect(disorderMultPct("wind", 10)).toBeNull();
    expect(disorderHit(panel, enemy, {}, "wind", 10)).toBeNull();
  });

  it("混沌倍率 +X% は基礎倍率への加算、混沌ダメ% は別枠", () => {
    const base = disorderHit(panel, enemy, {}, "fire", 10)!.expected;
    expect(disorderHit(panel, enemy, { disorder_multiplier_pct: 250 }, "fire", 10)!.expected).toBeCloseTo((base * 1700) / 1450, 1);
    expect(disorderHit(panel, enemy, { disorder_dmg_pct: 20 }, "fire", 10)!.expected).toBeCloseTo(base * 1.2, 1);
  });

  it("持続の延長(anomaly_duration_sec): 継続ダメージのヒット数と合計だけが増え、1 ヒット・毎秒・単発型は変わらない", () => {
    const base = anomalyHit(panel, enemy, {}, "fire");
    const ext = anomalyHit(panel, enemy, { anomaly_duration_sec: 3 }, "fire");
    expect(ext.dot!.hits).toBe(26); // (10 + 3) ÷ 0.5
    expect(ext.hit.expected).toBeCloseTo(base.hit.expected, 6);
    expect(ext.dot!.perSecond).toBeCloseTo(base.dot!.perSecond, 6);
    expect(ext.dot!.total).toBeCloseTo(base.dot!.total * 1.3, 4);
    expect(anomalyHit(panel, enemy, { anomaly_duration_sec: 3 }, "electric").dot!.hits).toBe(13);
    expect(anomalyHit(panel, enemy, { anomaly_duration_sec: 3 }, "ether").dot!.hits).toBe(26);
    expect(anomalyHit(panel, enemy, { anomaly_duration_sec: 2 }, "fire").dot!.hits).toBe(24);
    expect(anomalyHit(panel, enemy, { anomaly_duration_sec: 3 }, "physical")).toEqual(anomalyHit(panel, enemy, {}, "physical"));
  });

  it("持続の延長は、混沌の残秒数の上限を伸ばし(残秒数が 10 秒のままなら変わらない)、乱流の倍率に 毎秒の倍率 × 延長秒数 を足す", () => {
    expect(disorderHit(panel, enemy, { anomaly_duration_sec: 3 }, "fire", 10)!.multPct).toBe(1450);
    expect(disorderHit(panel, enemy, { anomaly_duration_sec: 3 }, "fire", 13)!.multPct).toBe(1750); // 450 + 13 × 100
    expect(disorderHit(panel, enemy, { anomaly_duration_sec: 3 }, "fire", 30)!.multPct).toBe(1750);
    expect(disorderHit(panel, enemy, {}, "fire", 13)!.multPct).toBe(1450);
    expect(disorderMultPct("electric", 13, 3)).toBe(2075);
    expect(turbulenceMultPct("ether", 0, 3)).toBe(1900 + 375); // wikiwiki ヴェリナ「侵食効果3秒延長により、乱流倍率+375%」
    expect(turbulenceMultPct("ice", 0, 3)).toBe(1875 + 22.5); // 同「霜寒効果3秒延長により、乱流倍率+22.5%」
    expect(turbulenceMultPct("wind", 150, 3)).toBeNull();
    expect(turbulenceHit(panel, enemy, { anomaly_duration_sec: 3, turbulence_multiplier_pct: 150 }, "fire")!.multPct).toBe(1900 + 300 + 150);
  });

  it("乱流: 炎 1900% = 471122.45、物理 1588% = 393759.18、氷 1875%、霜烈 2000%、風は対象外", () => {
    expect(turbulenceHit(panel, enemy, {}, "fire")!.expected).toBeCloseTo(471122.45, 1);
    expect(turbulenceHit(panel, enemy, {}, "physical")!.expected).toBeCloseTo(393759.18, 1);
    expect(turbulenceMultPct("ice")).toBe(1875);
    expect(turbulenceMultPct("frost")).toBe(2000);
    expect(turbulenceMultPct("electric")).toBe(1900);
    expect(turbulenceMultPct("ether")).toBe(1900);
    expect(turbulenceHit(panel, enemy, {}, "wind")).toBeNull();
  });

  it("「乱流のダメージ倍率 +X%」は乱流の倍率に加算(炎 1900% → 2050%)。状態異常の 1 ヒットには影響しない", () => {
    const r = turbulenceHit(panel, enemy, { turbulence_multiplier_pct: 150 }, "fire")!;
    expect(r.multPct).toBe(2050);
    expect(r.expected).toBeCloseTo((471122.45 * 2050) / 1900, 1);
    expect(turbulenceHit(panel, enemy, { turbulence_multiplier_pct: 150 }, "physical")!.multPct).toBe(1738);
    expect(turbulenceHit(panel, enemy, { turbulence_multiplier_pct: 150 }, "wind")).toBeNull();
    expect(anomalyHit(panel, enemy, { turbulence_multiplier_pct: 150 }, "fire").hit.multPct).toBe(50);
  });

  it("乱流持ち自身の乱流ダメ% は状態異常ダメ枠に加算", () => {
    expect(turbulenceHit(panel, enemy, { anomaly_dmg_pct: 10 }, "fire", 25)!.expected).toBeCloseTo(471122.45 * 1.35, 0);
  });

  it("狂咲: 元の状態異常 1 ヒット × 倍率 × 狂咲ダメ%", () => {
    const hit = anomalyHit(panel, enemy, {}, "ether").hit.expected;
    expect(abloomHit(panel, enemy, {}, "ether", 200).expected).toBeCloseTo(hit * 2, 1);
    expect(abloomHit(panel, enemy, { abloom_dmg_pct: 50 }, "ether", 200).expected).toBeCloseTo(hit * 3, 1);
  });

  it("独立検算: ビビアンの狂咲係数(異常マスタリー 1Pt あたり 侵蝕 0.615%)", () => {
    expect(ABLOOM_AP_COEF.ether).toBe(0.615);
    const hit = anomalyHit(panel, enemy, {}, "ether").hit.expected;
    // 異常マスタリー 300 → 元の 1 ヒットの 184.5%
    expect(abloomHit(panel, enemy, {}, "ether", 0, ABLOOM_AP_COEF.ether).expected).toBeCloseTo(hit * 1.845, 1);
    // 1 ヒット倍率と掛けた値は属性間でほぼ揃う(38〜54% / 100Pt)
    for (const k of ["ether", "electric", "fire", "physical", "ice"] as const) {
      const per100 = ANOMALIES[k].hitPct * ABLOOM_AP_COEF[k]!;
      expect(per100).toBeGreaterThan(38);
      expect(per100).toBeLessThan(54.1);
    }
  });
});

describe("skillDamage: 独立検算と補助", () => {
  it("wikiwiki の防御補正表(敵防御 952.8)", () => {
    expect(defMultiplier(60, 952.8, 0, 24, 0)).toBeCloseTo(0.523, 3);
    expect(defMultiplier(60, 952.8, 40, 0, 0)).toBeCloseTo(0.581, 3);
    expect(defMultiplier(60, 952.8, 0, 70.5, 0)).toBeCloseTo(0.739, 3);
  });

  it("スキル Lv: 既定 12、M3 で 14、M5 で 16。範囲外は 1〜16 に丸める", () => {
    expect(defaultSkillLevel(0)).toBe(12);
    expect(defaultSkillLevel(2)).toBe(12);
    expect(defaultSkillLevel(3)).toBe(14);
    expect(defaultSkillLevel(4)).toBe(14);
    expect(defaultSkillLevel(5)).toBe(16);
    expect(defaultSkillLevel(6)).toBe(16);
    expect(clampSkillLevel(0)).toBe(1);
    expect(clampSkillLevel(99)).toBe(16);
    expect(clampSkillLevel(Number.NaN)).toBe(12);
  });

  it("倍率 null の行(確認中)は null を返す", () => {
    const dmg = [...Array<number | null>(15).fill(null), 500];
    expect(skillMultPct(dmg, 12)).toBeNull();
    expect(skillMultPct(dmg, 16)).toBe(500);
    expect(skillMultPct(dmg, 20)).toBe(500);
  });

  it("状態異常の種類: 雅は霜烈、流明 / 玄墨は定数なし", () => {
    expect(anomalyKeyOf({ id: "miyabi", element: "ice" })).toBe("frost");
    expect(anomalyKeyOf({ id: "ellen", element: "ice" })).toBe("ice");
    expect(anomalyKeyOf({ id: "x", element: "lumiflux" })).toBeNull();
    expect(anomalyKeyOf({ id: "x", element: "auric_ink" })).toBeNull();
  });
});
