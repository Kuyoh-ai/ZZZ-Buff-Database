/**
 * 計算結果のスナップショット(データ形式の移行や計算式の変更の回帰確認用)。
 *
 * 実データ(src/data の JSON)に対して、画面と同じ引数で
 *   - 「バフ一覧」の各セル(buildRow)
 *   - 「ダメージ比較」(compareAll)の全アタッカー × モード × 候補の比率と基準期待値
 *   - 「ダメージ計算」(evaluateParty)の単独パーティと固定編成の各行・合計
 * を計算し、キー → 値の JSON にする。キーはソート済みなので同じコードなら出力は完全一致する。
 *
 * 実行:
 *   npm run snapshot -- <出力.json>                     … 出力のみ
 *   npm run snapshot -- <出力.json> --compare <基準.json> [--limit N]
 *       … 基準との差分(変化 / 追加 / 削除)の件数を区分ごとに出し、差分行を最大 N 件(既定 200、0 で全件)表示する。差分があれば exit 1
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Character, CharacterBuffs, CharSetting, Settings } from "../src/types";
import type { AgentStats, Enemy } from "../src/data/calcSchema";
import type { AgentSkills } from "../src/data/skillSchema";
import { DISC_PRESET_BY_ID, defaultDiscPresetFor } from "../src/data/disc_presets";
import { buildPanel, compareAll, enemyState } from "../src/lib/compare";
import type { AttackType, DamageMode } from "../src/lib/damage";
import { evaluateParty, newParty, type EvalContext, type Party, type PartyFlags } from "../src/lib/party";
import { buildRow } from "../src/lib/table";
import { effectiveSetting } from "../src/lib/resolve";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "src/data");
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;

// ---------- データ読み込み(src/data/load.ts は Vite 専用の import.meta.glob を使うため、ここで直接読む) ----------
const characters = readJson<Character[]>(path.join(dataDir, "characters.json"));
const charById: Record<string, Character> = Object.fromEntries(characters.map((c) => [c.id, c]));
const buffsById: Record<string, CharacterBuffs> = {};
for (const f of fs.readdirSync(path.join(dataDir, "buffs"))) {
  const b = readJson<CharacterBuffs>(path.join(dataDir, "buffs", f));
  buffsById[b.characterId] = b;
}
const agentStats = readJson<Record<string, AgentStats>>(path.join(dataDir, "agent_stats.json"));
const enemies = readJson<{ enemies: Enemy[] }>(path.join(dataDir, "enemies.json")).enemies;
const skillsById: Record<string, AgentSkills> = {};
for (const f of fs.readdirSync(path.join(dataDir, "skills"))) {
  const s = readJson<AgentSkills>(path.join(dataDir, "skills", f));
  skillsById[s.characterId] = s;
}

// ---------- 条件 ----------
/** 共有設定のバリエーション。m0 は画面の既定(App.tsx の DEFAULT_GLOBAL) */
const SETTINGS: Record<string, CharSetting> = {
  m0: { mindscape: 0, wenginePhase: 0, potential: 6, additionalAbility: true },
  m6p5: { mindscape: 6, wenginePhase: 5, potential: 6, additionalAbility: true },
  noaa: { mindscape: 0, wenginePhase: 0, potential: 0, additionalAbility: false },
};
const settingsOf = (g: CharSetting): Settings => ({ global: g, overrides: {} });
/** 画面の既定の敵(ENEMIES[0])、ブレイク中、ミアズマなし */
const enemy = enemies[0];
const defaultPanel = (c: Character) => (agentStats[c.id] ? buildPanel(c, agentStats[c.id], DISC_PRESET_BY_ID[defaultDiscPresetFor(c.role)].build) : undefined);

const out: Record<string, unknown> = {};
const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v.toPrecision(12)));

// ---------- バフ一覧 ----------
for (const [sk, g] of Object.entries(SETTINGS)) {
  const settings = settingsOf(g);
  for (const c of characters) {
    const row = buildRow(c, buffsById[c.id], effectiveSetting(settings, c.id), null);
    out[`tbl|${sk}|${c.id}|#buffs`] = row.buffCount;
    for (const [stat, cell] of Object.entries(row.cells)) {
      out[`tbl|${sk}|${c.id}|${stat}`] = { all: num(cell.totalAll), n: cell.buffs.length };
    }
  }
}

// ---------- ダメージ比較 ----------
interface CmpCase {
  mode: DamageMode;
  type: AttackType;
  third: string | null;
}
const casesFor = (c: Character): CmpCase[] => {
  const cases: CmpCase[] = [
    { mode: "direct", type: "generic", third: null },
    { mode: "direct", type: "ult", third: null },
  ];
  if (c.role === "anomaly") {
    cases.push({ mode: "anomaly", type: "generic", third: null });
    cases.push({ mode: "abloom", type: "generic", third: null });
    cases.push({ mode: "disorder", type: "generic", third: null });
    if (c.id !== "velina" && charById.velina) cases.push({ mode: "anomaly", type: "generic", third: "velina" });
  }
  if (c.role === "armorer") cases.push({ mode: "grievous", type: "generic", third: null });
  return cases;
};
for (const sk of ["m0", "m6p5"]) {
  const settings = settingsOf(SETTINGS[sk]);
  for (const attacker of characters) {
    const panel = defaultPanel(attacker);
    if (!panel) continue;
    for (const cs of casesFor(attacker)) {
      const res = compareAll({
        attacker,
        third: cs.third ? charById[cs.third] : null,
        candidates: characters,
        buffsOf: (id) => buffsById[id],
        panelOf: defaultPanel,
        settings,
        panel,
        enemy: enemyState(enemy, attacker, true, false),
        fixed: {},
        mode: cs.mode,
        attackType: cs.type,
        anomalyCrit: false,
        includeBuildup: true,
      });
      const base = `cmp|${sk}|${attacker.id}|${cs.mode}|${cs.type}|${cs.third ?? "-"}`;
      out[`${base}|#baseline`] = num(res.baseline.expected);
      for (const r of res.rows) out[`${base}|${r.character.id}`] = num(r.ratio);
    }
  }
}

// ---------- ダメージ計算 ----------
const ctxFor = (settings: Settings): EvalContext => ({
  characterOf: (id) => charById[id],
  buffsOf: (id) => buffsById[id],
  statsOf: (id) => agentStats[id],
  skillsOf: (id) => skillsById[id],
  customOf: () => undefined,
  discOf: (role, id) => DISC_PRESET_BY_ID[id ?? defaultDiscPresetFor(role)].build,
  shared: settings,
  enemy,
  broken: true,
  miasma: false,
  fixed: [],
});
const party = (attackerId: string, allies: string[], flags: Partial<PartyFlags> = {}): Party => {
  const p = newParty("snap");
  return { ...p, attackerId, allyIds: [allies[0] ?? null, allies[1] ?? null], flags: { ...p.flags, ...flags } };
};
/** 参考行(乱流 / 混沌)や燼痕・重傷が出る固定編成。存在しないキャラを含む編成は飛ばす */
const FIXED_PARTIES: { label: string; party: Party }[] = [
  { label: "jane_doe+velina(windy,disorder)", party: party("jane_doe", ["velina"], { windy: true, disorder: true }) },
  { label: "yanagi+miyabi(disorder)", party: party("yanagi", ["miyabi"], { disorder: true }) },
  { label: "miyabi+yanagi+lycaon(disorder6)", party: party("miyabi", ["yanagi", "lycaon"], { disorder: true, disorderRemain: 6 }) },
  { label: "vivian+yanagi(disorder)", party: party("vivian", ["yanagi"], { disorder: true }) },
  { label: "sunbringer+claretta", party: party("sunbringer", ["claretta"]) },
  { label: "claretta+sunbringer", party: party("claretta", ["sunbringer"]) },
  { label: "burnice+velina+astra(windy)", party: party("burnice", ["velina", "astra"], { windy: true }) },
];
for (const sk of ["m0", "m6p5"]) {
  const ctx = ctxFor(settingsOf(SETTINGS[sk]));
  const parties: { label: string; party: Party }[] = characters.filter((c) => skillsById[c.id]).map((c) => ({ label: `solo:${c.id}`, party: party(c.id, []) }));
  for (const fp of FIXED_PARTIES) {
    const ids = [fp.party.attackerId, ...fp.party.allyIds].filter((x): x is string => !!x);
    if (ids.every((id) => charById[id])) parties.push(fp);
    else console.warn(`skip fixed party ${fp.label}: unknown character`);
  }
  for (const { label, party: p } of parties) {
    const ev = evaluateParty(p, ctx);
    const base = `pty|${sk}|${label}`;
    out[`${base}|#total`] = num(ev.total);
    for (const r of ev.rows) {
      out[`${base}|${r.id}`] = {
        kind: r.kind,
        nc: num(r.hit?.nonCrit),
        cr: num(r.hit?.crit),
        ex: num(r.hit?.expected),
        dot: num(r.dot?.total),
        sub: num(r.subtotal),
        ref: r.reference,
        cinder: r.cinder ? num(r.cinder.pct) : undefined,
      };
    }
  }
}

// ---------- 出力 / 比較 ----------
const args = process.argv.slice(2);
const outPath = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!outPath) {
  console.error("usage: npm run snapshot -- <out.json> [--compare <base.json>] [--limit N]");
  process.exit(2);
}
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
fs.writeFileSync(outPath, JSON.stringify(sorted, null, 0).replace(/,"/g, ',\n"') + "\n");
console.log(`snapshot: ${Object.keys(sorted).length} keys -> ${outPath}`);

const cmpIdx = args.indexOf("--compare");
if (cmpIdx >= 0) {
  const basePath = args[cmpIdx + 1];
  const limIdx = args.indexOf("--limit");
  const limit = limIdx >= 0 ? Number(args[limIdx + 1]) : 200;
  const base = readJson<Record<string, unknown>>(basePath);
  const diffs: string[] = [];
  const byCat: Record<string, { changed: number; added: number; removed: number }> = {};
  const cat = (k: string) => k.split("|").slice(0, 2).join("|");
  const bump = (k: string, f: "changed" | "added" | "removed") => ((byCat[cat(k)] ??= { changed: 0, added: 0, removed: 0 })[f] += 1);
  for (const k of Object.keys(sorted)) {
    if (!(k in base)) {
      bump(k, "added");
      diffs.push(`+ ${k} = ${JSON.stringify(sorted[k])}`);
    } else if (JSON.stringify(base[k]) !== JSON.stringify(sorted[k])) {
      bump(k, "changed");
      diffs.push(`~ ${k}: ${JSON.stringify(base[k])} -> ${JSON.stringify(sorted[k])}`);
    }
  }
  for (const k of Object.keys(base)) {
    if (!(k in sorted)) {
      bump(k, "removed");
      diffs.push(`- ${k} = ${JSON.stringify(base[k])}`);
    }
  }
  console.log(`compare with ${basePath}: ${diffs.length} diff(s)`);
  for (const [c, n] of Object.entries(byCat).sort()) console.log(`  ${c}: changed ${n.changed} / added ${n.added} / removed ${n.removed}`);
  for (const d of limit === 0 ? diffs : diffs.slice(0, limit)) console.log(d);
  if (limit !== 0 && diffs.length > limit) console.log(`... ${diffs.length - limit} more (--limit 0 で全件)`);
  process.exit(diffs.length ? 1 : 0);
}
