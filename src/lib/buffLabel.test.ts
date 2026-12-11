import { describe, expect, it } from "vitest";
import { buffLabel, sourceLabel } from "./buffLabel";

const provider = { wengine: { nameJa: "狸の七変化", nameEn: "x" } };

describe("buffLabel", () => {
  it("心象映画は段階を付ける", () => {
    expect(buffLabel({ source: { kind: "mindscape", level: 2 }, name: "与ダメージアップ" })).toBe("心象映画 M2: 与ダメージアップ");
  });
  it("音動機は出し手のモチーフ音動機名を付ける", () => {
    expect(buffLabel({ source: { kind: "wengine" }, name: "異常掌握アップ" }, provider)).toBe("音動機「狸の七変化」: 異常掌握アップ");
  });
  it("出し手が分からない音動機は種類名だけ", () => {
    expect(sourceLabel({ source: { kind: "wengine" } })).toBe("音動機");
  });
  it("その他の種類は種類名", () => {
    expect(sourceLabel({ source: { kind: "core" } })).toBe("コアパッシブ");
    expect(sourceLabel({ source: { kind: "additional" } })).toBe("追加能力");
    expect(sourceLabel({ source: { kind: "potential" } })).toBe("ポテンシャル");
    expect(sourceLabel({ source: { kind: "skill" } })).toBe("スキル");
  });
});
