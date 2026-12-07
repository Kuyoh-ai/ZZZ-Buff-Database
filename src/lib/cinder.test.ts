import { describe, expect, it } from "vitest";
import { CINDER } from "../data/cinder";
import { cinderBaseRate, cinderFirstBonus, cinderFraction } from "./cinder";

const cfg = CINDER.sunbringer;
const WISH = { heading: "終結スキル：「この願い、万象を再構せん」", label: "「この願い、万象を再構せん」" };
const BONFIRE = { heading: "強化特殊スキル：導く灯火・永遠の篝火", label: "導く灯火・永遠の篝火" };
const BLADE = { heading: "通常攻撃：旗を手に・集刃", label: "旗を手に・集刃" };
const GRIEVOUS = { heading: "通常攻撃：旗を手に", label: "重傷" };
const BASIC = { heading: "通常攻撃：旗を手に", label: "1段" };

describe("cinderFraction (formula.md §3 の例: 100,000 ダメージの『この願い』)", () => {
  const D = 100000;
  it("M0 / M1: 60%", () => {
    expect(D * cinderFraction(cfg, 0, WISH)).toBeCloseTo(60000);
    expect(D * cinderFraction(cfg, 1, WISH)).toBeCloseTo(60000);
  });
  it("M2: 60% × 1.35 = 81%", () => expect(D * cinderFraction(cfg, 2, WISH)).toBeCloseTo(81000));
  it("M6: 81% × 1.8 = 145.8%(他の対象スキルは 81% のまま)", () => {
    expect(D * cinderFraction(cfg, 6, WISH)).toBeCloseTo(145800);
    expect(D * cinderFraction(cfg, 6, BONFIRE)).toBeCloseTo(81000);
  });
  it("重傷は 40%、M2 以上で × 1.35(30% とは重ならない)", () => {
    expect(cinderFraction(cfg, 0, GRIEVOUS)).toBeCloseTo(0.4);
    expect(cinderFraction(cfg, 2, GRIEVOUS)).toBeCloseTo(0.54);
  });
  it("対象外のスキルとカスタム行は M1 以下で 0、M2 以上で 30% × 1.35", () => {
    expect(cinderFraction(cfg, 1, BASIC)).toBe(0);
    expect(cinderFraction(cfg, 1, null)).toBe(0);
    expect(cinderFraction(cfg, 2, BASIC)).toBeCloseTo(0.405);
    expect(cinderFraction(cfg, 2, null)).toBeCloseTo(0.405);
    expect(cinderBaseRate(cfg, 2, BASIC)).toBe(0.3);
  });
});

describe("cinderFirstBonus (M4: 集刃の後の 1 回だけ蓄積量アップ +65%)", () => {
  const rows = (over: Partial<Record<"blade" | "wish" | "bonfire", number>> = {}) => [
    { id: "blade", skill: BLADE, expected: 50000, count: over.blade ?? 1 },
    { id: "wish", skill: WISH, expected: 100000, count: over.wish ?? 1 },
    { id: "bonfire", skill: BONFIRE, expected: 80000, count: over.bonfire ?? 1 },
    { id: "basic", skill: BASIC, expected: 999999, count: 1 },
  ];
  it("M3 以下は無し", () => expect(cinderFirstBonus(cfg, 3, rows())).toBeNull());
  it("M4: 上乗せ額が大きい方(この願い)に 100,000 × 60% × 65% = 39,000。通常の 81,000 と合わせて 120,000", () => {
    const b = cinderFirstBonus(cfg, 4, rows());
    expect(b?.rowId).toBe("wish");
    expect(b?.extra).toBeCloseTo(39000);
    expect(100000 * cinderFraction(cfg, 4, WISH) + b!.extra).toBeCloseTo(120000);
  });
  it("M6: 追加蓄積 80% にも乗る(120,000 × 1.8 = 216,000)", () => {
    const b = cinderFirstBonus(cfg, 6, rows());
    expect(100000 * cinderFraction(cfg, 6, WISH) + b!.extra).toBeCloseTo(216000);
  });
  it("この願いが回数 0 なら永遠の篝火に乗る", () => {
    const b = cinderFirstBonus(cfg, 4, rows({ wish: 0 }));
    expect(b?.rowId).toBe("bonfire");
    expect(b?.extra).toBeCloseTo(80000 * 0.6 * 0.65);
  });
  it("集刃が表に無い / 回数 0、または対象スキルが無ければ無し", () => {
    expect(cinderFirstBonus(cfg, 4, rows({ blade: 0 }))).toBeNull();
    expect(cinderFirstBonus(cfg, 4, rows({ wish: 0, bonfire: 0 }))).toBeNull();
  });
});
