import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CharacterSchema, CharacterBuffsSchema, ElementSchema } from "../src/data/schema";
import { STAT_BY_KEY, STAT_KEYS } from "../src/data/stats";
import { FIXED_PRESETS } from "../src/data/fixed_presets";
import { FACTION_LABEL, isFactionId } from "../src/data/labels";
import { CINDER } from "../src/data/cinder";
import { AgentStatsFileSchema, EnemiesFileSchema } from "../src/data/calcSchema";
import { AgentSkillsSchema } from "../src/data/skillSchema";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const charsPath = path.join(root, "src/data/characters.json");
const buffsDir = path.join(root, "src/data/buffs");
const MIN_CHARS = 40;

let errors = 0;
const err = (m: string) => {
  errors++;
  console.error("ERROR:", m);
};

const chars = JSON.parse(fs.readFileSync(charsPath, "utf8")) as unknown[];
const ids = new Set<string>();
for (const c of chars) {
  const r = CharacterSchema.safeParse(c);
  if (!r.success) {
    const id = JSON.stringify((c as { id?: string }).id);
    err(`character ${id}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    continue;
  }
  if (ids.has(r.data.id)) err(`duplicate character id ${r.data.id}`);
  ids.add(r.data.id);
  if (!(r.data.faction in FACTION_LABEL)) err(`character ${r.data.id}: unknown faction ${r.data.faction}`);
  // 追加能力の構造化条件(activation)は conditionShort の「/」区切りの項目数と一致していること
  const aa = r.data.additionalAbility;
  if (aa) {
    const act = aa.activation;
    if (!act) err(`character ${r.data.id}: additionalAbility.activation missing`);
    else {
      const n = (act.sameElement ? 1 : 0) + (act.sameFaction ? 1 : 0) + (act.parrySupport ? 1 : 0) + (act.roles?.length ?? 0) + (act.potentialRoles?.length ?? 0);
      const m = aa.conditionShort ? aa.conditionShort.split("/").length : 0;
      if (n !== m) err(`character ${r.data.id}: activation has ${n} item(s) but conditionShort has ${m}`);
    }
  }
}
console.log(`characters: ${ids.size}`);
if (ids.size < MIN_CHARS) err(`expected at least ${MIN_CHARS} characters`);

let buffCount = 0;
const buffIds = new Set<string>();
const files = fs.existsSync(buffsDir) ? fs.readdirSync(buffsDir).filter((f) => f.endsWith(".json")) : [];
for (const f of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(buffsDir, f), "utf8"));
  const r = CharacterBuffsSchema.safeParse(raw);
  if (!r.success) {
    err(`${f}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    continue;
  }
  if (r.data.characterId !== path.basename(f, ".json")) err(`${f}: characterId mismatch (${r.data.characterId})`);
  if (!ids.has(r.data.characterId)) err(`${f}: unknown characterId ${r.data.characterId}`);
  for (const b of r.data.buffs) {
    if (buffIds.has(b.id)) err(`${f}: duplicate buff id ${b.id}`);
    buffIds.add(b.id);
    for (const fac of b.condition?.factions ?? []) {
      if (!isFactionId(fac)) err(`${f}/${b.id}: unknown faction ${fac}`);
    }
    buffCount++;
  }
}
// ダメージ比較用データ: agent_stats.json(全キャラ分)と enemies.json
{
  const asPath = path.join(root, "src/data/agent_stats.json");
  const r = AgentStatsFileSchema.safeParse(JSON.parse(fs.readFileSync(asPath, "utf8")));
  if (!r.success) err(`agent_stats.json: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  else {
    const noStats = [...ids].filter((id) => !(id in r.data));
    if (noStats.length) err(`agent_stats.json: missing ${noStats.join(", ")}`);
    const extra = Object.keys(r.data).filter((id) => !ids.has(id));
    if (extra.length) err(`agent_stats.json: unknown characterId ${extra.join(", ")}`);
    console.log(`agent stats: ${Object.keys(r.data).length}`);
  }
  const enPath = path.join(root, "src/data/enemies.json");
  const e = EnemiesFileSchema.safeParse(JSON.parse(fs.readFileSync(enPath, "utf8")));
  if (!e.success) err(`enemies.json: ${e.error.issues.slice(0, 5).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  else {
    const eids = new Set<string>();
    for (const en of e.data.enemies) {
      if (eids.has(en.id)) err(`enemies.json: duplicate id ${en.id}`);
      eids.add(en.id);
    }
    console.log(`enemies: ${e.data.enemies.length}`);
  }
}

// スキル倍率データ: src/data/skills/<characterId>.json(全キャラ分)
{
  const skillsDir = path.join(root, "src/data/skills");
  const sFiles = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).filter((f) => f.endsWith(".json")) : [];
  let rowCount = 0;
  for (const f of sFiles) {
    const r = AgentSkillsSchema.safeParse(JSON.parse(fs.readFileSync(path.join(skillsDir, f), "utf8")));
    if (!r.success) {
      err(`skills/${f}: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
      continue;
    }
    if (r.data.characterId !== path.basename(f, ".json")) err(`skills/${f}: characterId mismatch (${r.data.characterId})`);
    if (!ids.has(r.data.characterId)) err(`skills/${f}: unknown characterId ${r.data.characterId}`);
    const sids = new Set<string>();
    for (const s of r.data.skills) {
      if (sids.has(s.id)) err(`skills/${f}: duplicate skill id ${s.id}`);
      sids.add(s.id);
      rowCount++;
    }
  }
  const noSkills = [...ids].filter((id) => !sFiles.includes(`${id}.json`));
  if (noSkills.length) err(`skills: missing ${noSkills.join(", ")}`);
  console.log(`skills: ${sFiles.length} (rows: ${rowCount})`);

  // 燼痕の定数(src/data/cinder.ts): 見出しがスキル倍率データに存在すること(スキルの再生成で見出しが変わると上乗せが外れるため)
  for (const [cid, cfg] of Object.entries(CINDER)) {
    const file = path.join(skillsDir, `${cid}.json`);
    if (!fs.existsSync(file)) {
      err(`cinder: no skills file for ${cid}`);
      continue;
    }
    const sk = JSON.parse(fs.readFileSync(file, "utf8")) as { skills: { heading: string; label: string }[] };
    const headings = new Set(sk.skills.map((x) => x.heading));
    for (const h of new Set([...cfg.headings, cfg.m4.requires, ...cfg.m4.targets, cfg.m6.heading])) {
      if (!headings.has(h)) err(`cinder: ${cid} heading not found in skills: ${h}`);
    }
    for (const h of [cfg.m4.requires, ...cfg.m4.targets, cfg.m6.heading]) if (!cfg.headings.includes(h)) err(`cinder: ${cid} ${h} is not in headings`);
    if (!sk.skills.some((x) => x.label === cfg.grievousLabel)) err(`cinder: ${cid} has no row labelled ${cfg.grievousLabel}`);
  }
}

const missing = [...ids].filter((id) => !files.includes(`${id}.json`));
console.log(`buff files: ${files.length}, buffs: ${buffCount}`);

// 危局 / 激変の固定バフのプリセット: id の重複、stat キー、属性付き stat の element、値、出典
const presetIds = new Set<string>();
for (const p of FIXED_PRESETS) {
  if (presetIds.has(p.id)) err(`preset: duplicate id ${p.id}`);
  presetIds.add(p.id);
  if (!/^https:\/\//.test(p.sourceUrl)) err(`preset ${p.id}: sourceUrl must be https`);
  if (!p.buffs.length) err(`preset ${p.id}: no buffs`);
  for (const b of p.buffs) {
    if (!STAT_KEYS.includes(b.stat)) err(`preset ${p.id}: unknown stat ${b.stat}`);
    else if (STAT_BY_KEY[b.stat].elemental && !b.element) err(`preset ${p.id}: stat ${b.stat} requires element`);
    if (!Number.isFinite(b.value) || b.value === 0) err(`preset ${p.id}: invalid value ${b.value} for ${b.stat}`);
    if (b.element && !ElementSchema.safeParse(b.element).success) err(`preset ${p.id}: unknown element ${b.element}`);
  }
}
console.log(`fixed presets: ${FIXED_PRESETS.length}`);
if (missing.length) console.warn(`WARN: characters without buff file: ${missing.join(", ")}`);

if (errors) {
  console.error(`${errors} error(s)`);
  process.exit(1);
}
console.log("OK");
