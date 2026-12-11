import type { Buff, BuffSourceKind, Character } from "../types";

/** 出所の種類の表示名 */
export const SOURCE_KIND_LABEL: Record<BuffSourceKind, string> = {
  core: "コアパッシブ",
  additional: "追加能力",
  mindscape: "心象映画",
  wengine: "音動機",
  potential: "ポテンシャル",
  skill: "スキル",
};

/**
 * バフの出所の表示(例: 「心象映画 M2」「音動機「狸の七変化」」)。
 * 音動機は出し手のモチーフ音動機名を付ける(出し手が分からなければ「音動機」のみ)
 */
export function sourceLabel(buff: Pick<Buff, "source">, provider?: Pick<Character, "wengine"> | null): string {
  const { kind, level } = buff.source;
  if (kind === "mindscape") return `${SOURCE_KIND_LABEL.mindscape} M${level ?? "?"}`;
  if (kind === "wengine" && provider?.wengine?.nameJa) return `${SOURCE_KIND_LABEL.wengine}「${provider.wengine.nameJa}」`;
  return SOURCE_KIND_LABEL[kind];
}

/** バフの表示名 = 出所の表示 + 効果の説明(name) */
export function buffLabel(buff: Pick<Buff, "source" | "name">, provider?: Pick<Character, "wengine"> | null): string {
  return `${sourceLabel(buff, provider)}: ${buff.name}`;
}
