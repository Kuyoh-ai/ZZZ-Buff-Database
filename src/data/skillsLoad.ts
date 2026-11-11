import type { AgentSkills } from "./skillSchema";

/**
 * スキル倍率データ(src/data/skills/<characterId>.json)の遅延読み込み。
 * 61 体分で約 0.9MB あるので、ダメージ計算ビューでアタッカーに選ばれたエージェントの分だけ読み込む。
 * スキーマ検証は scripts/validate-data.ts で行う。
 */
const loaders = import.meta.glob<{ default: AgentSkills }>("./skills/*.json");
const cache = new Map<string, Promise<AgentSkills | undefined>>();

export function hasSkills(characterId: string): boolean {
  return `./skills/${characterId}.json` in loaders;
}

export function loadSkills(characterId: string): Promise<AgentSkills | undefined> {
  let p = cache.get(characterId);
  if (!p) {
    const loader = loaders[`./skills/${characterId}.json`];
    p = loader ? loader().then((m) => m.default) : Promise.resolve(undefined);
    cache.set(characterId, p);
  }
  return p;
}
