import { z } from "zod";
import type { Buff, Character, CharacterBuffs, CharSetting, Element, Role, Settings } from "../types";
import type { AgentStats, Enemy } from "../data/calcSchema";
import type { DiscBuild, DiscPresetId } from "../data/disc_presets";
import type { AgentSkills, SkillKind, SkillRow } from "../data/skillSchema";
import { ABLOOM_AP_COEF, ANOMALIES, anomalyKeyOf, disorderMaxRemain, type AnomalyKey } from "../data/anomaly";
import { buildPanel, calcStatApplies, collectBuffs, effectiveStacks, enemyState, fixedTotals, mergeTotals, providerSetting, statCounts, turbulenceHolderTotals, type BuffOverride, type CollectMode, type FixedBuff } from "./compare";
import { ATTACK_TYPE_STAT, SKILL_TYPE_STATS, type AttackerPanel, type AttackType, type BuffTotals } from "./damage";
import { CUSTOM_PREFIX, ELEMENTS, customIdOf, customSelfBuffs, customToCharacter, customToPanel, isCustomId, type CustomAgent } from "./customAgent";
import { effectiveSetting, round } from "./resolve";
import { abloomHit, anomalyHit, clampSkillLevel, defaultSkillLevel, directHit, disorderHit, skillMultPct, turbulenceHit, type DotValue, type HitValue } from "./skillDamage";
import { buildRow } from "./table";
import { CINDER } from "../data/cinder";
import { cinderAllyGrievousFraction, cinderFirstBonus, cinderFraction, type CinderRowInput, type CinderSkill } from "./cinder";

/**
 * ダメージ計算ビューのパーティ(アタッカー 1 人 + 味方 2 人まで)の型と評価。
 * 1 パーティにつきアタッカーの行動(スキル / 状態異常 / 混沌 / 乱流 / 狂咲 / カスタム)を行として並べ、
 * 行ごとの 非会心 / 会心 / 期待値 と、合計・最大単発・状態異常 DPS を返す。設計は .claude/wip/20261110-damage-calculator.md。
 */

export const DAMAGE_CALC_KEY = "zzz-buff-db:damage-calc:v1";
export const MAX_PARTIES = 4;

/** 保存する行(ユーザーが編集できる行)。混沌 / 乱流 の参考行はフラグから作るので保存しない */
export interface PartyRow {
  /** パーティ内で一意 */
  id: string;
  kind: "skill" | "custom" | "anomaly" | "abloom";
  /** kind = skill: スキルデータ(またはカスタムエージェントのスキル)の ID */
  skillId?: string;
  /** kind = custom: 行の名前 */
  name?: string;
  /** kind = custom: 倍率%。kind = abloom: 元の状態異常 1 ヒットに対する倍率%(未指定で係数持ちなら異常マスタリー比例) */
  multPct?: number;
  /** 回数(合計に掛ける) */
  count: number;
  /** スキル Lv の上書き(未指定は 12 / M3 で 14 / M5 で 16) */
  level?: number;
  /** 攻撃種別の上書き(未指定はスキル種別から自動) */
  attackType?: AttackType;
  /** 倍率への加算(%pt)。「ダメージ倍率 +X%」の手入力 */
  multAdd?: number;
  /** kind = skill / custom: 攻撃の属性の上書き(未指定はスキルデータの elementHint、無ければアタッカーの属性) */
  element?: Element;
}

export interface PartyFlags {
  /** パーティの別の異常メンバーが付けた状態異常を下地に、混沌が起きたときの行を出す */
  disorder: boolean;
  /** 下地の状態異常の残秒数(既定 10) */
  disorderRemain: number;
  /** 敵が風化中(アタッカーの状態異常が乱流になったときの行を出す) */
  windy: boolean;
}

export interface Party {
  id: string;
  /** DB のエージェント ID か "custom:<id>" */
  attackerId: string | null;
  /** 味方 2 枠 */
  allyIds: (string | null)[];
  /** パーティ内の段階設定(心象映画 / 音動機 / ポテンシャル / 追加能力)。無いメンバーは共有設定に従う。共有設定には書き込まない */
  settings: Record<string, Partial<CharSetting>>;
  /** アタッカーのディスク(null = 役割の既定) */
  discId: DiscPresetId | null;
  /** アタッカーの常時ステータスの上書き */
  overrides: Partial<AttackerPanel>;
  /** バフ個別の ON/OFF とスタック数(キーはバフ ID)。無いバフは ON・最大スタック */
  buffs: Record<string, BuffOverride>;
  /** パーティ固有の手入力バフ(未実装の味方のバフなど) */
  manual: FixedBuff[];
  flags: PartyFlags;
  /** 行。null = 既定(アタッカーの主要スキル行 + 異常アタッカーなら状態異常の行) */
  rows: PartyRow[] | null;
}

export interface DamageCalcState {
  enemyId: string;
  broken: boolean;
  miasma: boolean;
  /** 弱体倍率の上限の上書き(undefined = プリセット値、null = 上限なし) */
  stunCap?: number | null;
  /** 全パーティ共通の固定バフ(危局 / 激変 / 手入力) */
  fixed: FixedBuff[];
  parties: Party[];
}

export function newParty(id: string): Party {
  return {
    id,
    attackerId: null,
    allyIds: [null, null],
    settings: {},
    discId: null,
    overrides: {},
    buffs: {},
    manual: [],
    flags: { disorder: false, disorderRemain: 10, windy: false },
    rows: null,
  };
}

export function defaultCalcState(enemyId: string): DamageCalcState {
  return { enemyId, broken: true, miasma: false, fixed: [], parties: [newParty("p1"), newParty("p2")] };
}

export function duplicateParty(p: Party, newId: string): Party {
  return { ...(JSON.parse(JSON.stringify(p)) as Party), id: newId };
}

/** アタッカーを変える。行・上書き・ディスクは新しいアタッカー用に初期化する(味方とバフ設定は残す) */
export function withAttacker(p: Party, attackerId: string | null): Party {
  return { ...p, attackerId, allyIds: p.allyIds.map((a) => (a && a === attackerId ? null : a)), rows: null, overrides: {}, discId: null };
}

// ---------- スキル行の既定 ----------

/** 既定で表に出すスキル種別(レビュー回答 Q12: 回避反撃 / ダッシュ攻撃 / 各種支援は既定で非表示) */
const DEFAULT_VISIBLE_KINDS: ReadonlySet<SkillKind> = new Set(["basic", "special", "ex_special", "chain", "ultimate", "core"]);
/** 種別を判定できなかった行(other。入場スキルや固有の見出し)のうち、既定で出さない見出しの接頭辞 */
const HIDDEN_OTHER_PREFIXES = ["カウンター支援"];

export function isDefaultVisibleSkill(s: Pick<SkillRow, "kind" | "heading">): boolean {
  if (s.kind === "other") return !HIDDEN_OTHER_PREFIXES.some((p) => s.heading.startsWith(p));
  return DEFAULT_VISIBLE_KINDS.has(s.kind);
}

/** スキル種別 → 種別限定バフの攻撃種別。特殊スキル(非強化)・回避反撃などは該当する種別バフが無いので汎用 */
/** スキル倍率データで鋭御の「重傷」の行に付くラベル(rawLabel「重傷ダメージ倍率」) */
export const GRIEVOUS_LABEL = "重傷";

export function attackTypeOfKind(kind: SkillKind): AttackType {
  switch (kind) {
    case "basic":
      return "basic";
    case "dash":
      return "dash";
    case "ex_special":
      return "ex";
    case "chain":
      return "chain";
    case "ultimate":
      return "ult";
    case "quick_assist":
    case "parry_assist":
    case "evasive_assist":
    case "assist_followup":
      return "assist";
    default:
      return "generic";
  }
}

export const SKILL_KIND_LABEL: Record<SkillKind, string> = {
  basic: "通常攻撃",
  dash: "ダッシュ攻撃",
  dodge_counter: "回避反撃",
  special: "特殊スキル",
  ex_special: "強化特殊",
  chain: "連携スキル",
  ultimate: "終結スキル",
  quick_assist: "クイック支援",
  parry_assist: "パリィ支援",
  evasive_assist: "回避支援",
  assist_followup: "支援突撃",
  core: "コアスキル",
  other: "その他",
};

/** 見出しの「種別：」より後ろ(スキル名)。行名と同じ / 行名が含んでいるときは空にして二重表示を避ける */
export function skillHeading(s: Pick<SkillRow, "heading" | "label">): string {
  const name = s.heading.includes("：") ? s.heading.slice(s.heading.indexOf("：") + 1) : s.heading;
  return s.label.startsWith(name) ? "" : name;
}

/** 既定の行: 主要スキル行(回数 1)。役割が異常で状態異常の定数がある属性なら状態異常の行を 1 つ足す */
export function defaultRows(attacker: Character, skills: AgentSkills | undefined, custom?: CustomAgent): PartyRow[] {
  const rows: PartyRow[] = [];
  if (custom) for (const s of custom.skills) rows.push({ id: `sk:${s.id}`, kind: "skill", skillId: s.id, count: 1 });
  else for (const s of skills?.skills ?? []) if (isDefaultVisibleSkill(s)) rows.push({ id: `sk:${s.id}`, kind: "skill", skillId: s.id, count: 1 });
  if (attacker.role === "anomaly" && anomalyKeyOf(attacker)) rows.push({ id: "anomaly", kind: "anomaly", count: 1 });
  return rows;
}

// ---------- 評価 ----------

export interface EvalContext {
  characterOf: (id: string) => Character | undefined;
  buffsOf: (id: string) => CharacterBuffs | undefined;
  statsOf: (id: string) => AgentStats | undefined;
  /** スキルデータ(遅延読み込み中は undefined) */
  skillsOf: (id: string) => AgentSkills | undefined;
  customOf: (id: string) => CustomAgent | undefined;
  /** ディスクの既定ビルド(id 未指定なら役割の既定) */
  discOf: (role: Role, id?: DiscPresetId | null) => DiscBuild;
  /** 共有設定(バフ一覧 / ダメージ比較と共通)。パーティ内に設定が無いメンバーの既定値として読むだけ */
  shared: Settings;
  enemy: Enemy;
  broken: boolean;
  miasma: boolean;
  stunCap?: number | null;
  fixed: FixedBuff[];
}

export type EvalRowKind = PartyRow["kind"] | "disorder" | "turbulence";

export interface EvalRow {
  id: string;
  kind: EvalRowKind;
  /** 種別ラベル(通常攻撃 / 状態異常 / 混沌 など) */
  tag: string;
  /** 見出し(スキル名)と行名 */
  heading: string;
  label: string;
  /** 1 回あたりの値。倍率データが無い行は null */
  hit: HitValue | null;
  /** 継続ダメージ型の状態異常の内訳 */
  dot: DotValue | null;
  count: number;
  /** 合計に入る値(期待値 × 回数。継続型は全ヒット合計 × 回数)。参考行は 0 */
  subtotal: number;
  /** 参考行(混沌 / 乱流)。合計に入れない */
  reference: boolean;
  attackType: AttackType;
  /** スキル行の実効 Lv */
  level?: number;
  skillKind?: SkillKind;
  /** HoYoWiki の値を等差で補正した Lv を含む */
  corrected?: boolean;
  /** この行を計算した攻撃の属性(スキル行 / カスタム行) */
  element?: Element;
  /** 上書きしないときの属性(スキル行 / カスタム行) */
  autoElement?: Element;
  warn?: string;
  /** 保存行(編集可)か */
  stored: boolean;
  /** 鋭御の「重傷」の行(重傷モードで計算。攻撃種別は選べない) */
  grievous?: boolean;
  /** 「燼痕」の上乗せ(サンブリンガー)。pct = 行のダメージに乗せた割合%、firstBonus = M4 の初回ボーナスで小計に足した額(1 回分)、ally = 味方のサンブリンガーによる上乗せの場合のその名前 */
  cinder?: { pct: number; firstBonus?: number; ally?: string };
}

export interface BuffEntry {
  provider: Character;
  buff: Buff;
  /** 1 スタックあたりの値(scale 付きは上限値) */
  perStack: number;
  maxStacks: number;
  off: boolean;
  stacks: number;
  /** 混沌の下地になる味方だけに乗るバフ(アタッカーには乗らない)の場合、その味方 */
  forAlly?: Character;
  /** アタッカーの属性には乗らず、別属性で計算する行だけに乗るバフの場合、その属性 */
  forElement?: Element;
}

export interface PartyEval {
  attacker: Character | null;
  custom: CustomAgent | null;
  members: Character[];
  /** アタッカーの常時パネル(上書き前 / 後) */
  computedPanel: AttackerPanel | null;
  panel: AttackerPanel | null;
  /** スキルデータを読み込み中(DB のアタッカーでまだ届いていない) */
  loading: boolean;
  rows: EvalRow[];
  /** 合計 = Σ subtotal(参考行は含めない) */
  total: number;
  /** 1 回あたり期待値が最大の行(参考行も対象。継続型は 1 ヒット) */
  maxHit: { label: string; expected: number; crit: number | null } | null;
  /** 継続ダメージ型の状態異常の毎秒ダメージ(該当行が無ければ null) */
  dotDps: number | null;
  /** アタッカーに適用できるバフの一覧(ON/OFF とスタックの編集用) */
  buffs: BuffEntry[];
  /** 既定で非表示のスキルなど、追加できるスキル行 */
  addable: SkillRow[];
  notes: string[];
  skillLevel: number;
  anomalyKey: AnomalyKey | null;
}

/** パーティ内の設定を共有設定に重ねた Settings(collectBuffs にそのまま渡せる形) */
export function partySettings(p: Party, shared: Settings): Settings {
  const overrides: Settings["overrides"] = { ...shared.overrides };
  for (const [id, s] of Object.entries(p.settings)) overrides[id] = { ...overrides[id], ...s };
  return { global: shared.global, overrides };
}

/** 種別限定の stat を、行の攻撃種別とモードに合うものだけ残す(固定バフ / 手入力バフ用。DB のバフは collectBuffs が同じ規則で落とす) */
export function filterTypeStats(t: BuffTotals, attackType: AttackType, mode: CollectMode): BuffTotals {
  const keep = mode === "direct" && attackType !== "generic" ? ATTACK_TYPE_STAT[attackType] : null;
  const out: BuffTotals = {};
  for (const [k, val] of Object.entries(t)) if (!SKILL_TYPE_STATS.has(k) || k === keep) out[k] = val;
  return out;
}

/** 敵の耐性と固定バフを、キャラの属性ではなく攻撃の属性で引くための読み替え */
function withElement(c: Character, element: Element | undefined): Character {
  return element ? { ...c, element, subElement: undefined } : c;
}

const EMPTY_EVAL: Omit<PartyEval, "notes"> = {
  attacker: null,
  custom: null,
  members: [],
  computedPanel: null,
  panel: null,
  loading: false,
  rows: [],
  total: 0,
  maxHit: null,
  dotDps: null,
  buffs: [],
  addable: [],
  skillLevel: 12,
  anomalyKey: null,
};

export function evaluateParty(p: Party, ctx: EvalContext): PartyEval {
  if (!p.attackerId) return { ...EMPTY_EVAL, notes: [] };
  const custom = isCustomId(p.attackerId) ? (ctx.customOf(customIdOf(p.attackerId)) ?? null) : null;
  const attacker = custom ? customToCharacter(custom) : isCustomId(p.attackerId) ? undefined : ctx.characterOf(p.attackerId);
  if (!attacker) return { ...EMPTY_EVAL, notes: ["アタッカーが見つかりません(削除されたカスタムエージェントなど)。選び直してください"] };

  const allies = p.allyIds
    .map((id) => (id && id !== attacker.id ? ctx.characterOf(id) : undefined))
    .filter((c): c is Character => !!c)
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i);
  const members = [attacker, ...allies];
  const settings = partySettings(p, ctx.shared);
  const notes: string[] = [];

  // --- パネル ---
  const defaultPanel = (c: Character): AttackerPanel | undefined => {
    const s = ctx.statsOf(c.id);
    return s ? buildPanel(c, s, ctx.discOf(c.role)) : undefined;
  };
  let computedPanel: AttackerPanel | undefined;
  if (custom) computedPanel = customToPanel(custom);
  else {
    const s = ctx.statsOf(attacker.id);
    computedPanel = s ? buildPanel(attacker, s, ctx.discOf(attacker.role, p.discId)) : undefined;
  }
  if (!computedPanel) return { ...EMPTY_EVAL, attacker, custom, members, notes: ["このエージェントのステータスデータがありません"] };
  const panel: AttackerPanel = custom ? computedPanel : { ...computedPanel, ...p.overrides };
  const panelOf = (c: Character) => (c.id === attacker.id ? panel : defaultPanel(c));

  // --- バフ ---
  const providers = members.map((c) => ({ character: c, buffs: ctx.buffsOf(c.id) }));
  const buffOverride = (b: Buff) => p.buffs[b.id];
  const selfFixed = custom ? customSelfBuffs(custom) : [];
  const cache = new Map<string, BuffTotals>();
  /**
   * receiver が受けるバフ合計(DB のバフ + 共通の固定バフ + パーティの手入力バフ + カスタムエージェントの自己バフ)。
   * element は攻撃の属性を receiver の属性と変えるときだけ渡す
   */
  const totalsFor = (receiver: Character, rpanel: AttackerPanel, attackType: AttackType, mode: CollectMode, element?: Element): BuffTotals => {
    const key = `${receiver.id}|${attackType}|${mode}|${element ?? ""}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const db = collectBuffs(providers, receiver, settings, { attackType, mode, panel: rpanel, panelOf, buffOverride, damageElement: element }).totals;
    const by = withElement(receiver, element);
    let manual = mergeTotals(fixedTotals(ctx.fixed, by), fixedTotals(p.manual, by));
    if (receiver.id === attacker.id && selfFixed.length) manual = mergeTotals(manual, fixedTotals(selfFixed, by));
    const t = mergeTotals(db, filterTypeStats(manual, attackType, mode));
    cache.set(key, t);
    return t;
  };
  const enemyFor = (c: Character) => enemyState(ctx.enemy, c, ctx.broken && !ctx.miasma, ctx.miasma, ctx.stunCap);
  const enemy = enemyFor(attacker);
  /**
   * 直接攻撃 1 行の計算(行の属性を反映)。アタッカーと別の属性の行は、敵の耐性と属性付きのバフをその属性で引き、
   * 常時パネルの属性ダメージ%(ディスク 5 番 + 2 セット = アタッカーの属性の分)を乗せない
   */
  const directFor = (element: Element, attackType: AttackType, mode: "direct" | "grievous", multPct: number): HitValue => {
    if (element === attacker.element || element === attacker.subElement) return directHit(panel, enemy, totalsFor(attacker, panel, attackType, mode), multPct, mode);
    const offPanel = { ...panel, dmgPct: 0 };
    return directHit(offPanel, enemyFor(withElement(attacker, element)), totalsFor(attacker, offPanel, attackType, mode, element), multPct, mode);
  };

  // 編集用のバフ一覧(モードや攻撃種別で絞らず、アタッカーに適用できるものを全て)
  const team = members;
  const buffs: BuffEntry[] = [];
  for (const pr of providers) {
    const row = buildRow(pr.character, pr.buffs, providerSetting(settings, pr.character, team), attacker, false, calcStatApplies);
    for (const cell of Object.values(row.cells)) {
      for (const rb of cell.buffs) {
        if (!rb.applicable || rb.total === 0) continue;
        const ov = p.buffs[rb.buff.id];
        buffs.push({ provider: pr.character, buff: rb.buff, perStack: rb.perStack, maxStacks: rb.buff.maxStacks ?? 1, off: !!ov?.off, stacks: effectiveStacks(rb.buff, ov) });
      }
    }
  }

  // --- 行 ---
  const skills = custom ? undefined : ctx.skillsOf(attacker.id);
  const loading = !custom && !skills;
  const mindscape = custom ? 0 : effectiveSetting(settings, attacker.id).mindscape;
  const skillLevel = defaultSkillLevel(mindscape);
  const key = anomalyKeyOf(attacker);
  const stored = p.rows ?? defaultRows(attacker, skills, custom ?? undefined);
  const skillById = new Map((skills?.skills ?? []).map((s) => [s.id, s]));
  const customSkillById = new Map((custom?.skills ?? []).map((s) => [s.id, s]));
  const rows: EvalRow[] = [];
  // 「燼痕」(サンブリンガー): 蓄積させた行動のダメージ値に燼痕の分を上乗せする(蓄積・精算のタイミングは見ない)
  const cinderCfg = custom ? undefined : CINDER[attacker.id];
  const cinderInputs: CinderRowInput[] = [];
  // 味方のサンブリンガー: アタッカー(他の[鋭御])の「重傷」の行だけに燼痕の分を上乗せする
  const cinderAlly = cinderCfg ? undefined : allies.find((m) => CINDER[m.id]);
  const cinderAllyFraction = cinderAlly ? cinderAllyGrievousFraction(CINDER[cinderAlly.id], effectiveSetting(settings, cinderAlly.id).mindscape) : 0;
  const scaleHit = (h: HitValue, m: number): HitValue => ({ nonCrit: h.nonCrit * m, crit: h.crit === null ? null : h.crit * m, expected: h.expected * m, multPct: h.multPct });
  const withCinder = (rowId: string, hit: HitValue, skill: CinderSkill, count: number): { hit: HitValue; cinder?: EvalRow["cinder"] } => {
    if (!cinderCfg) return { hit };
    cinderInputs.push({ id: rowId, skill, expected: hit.expected, count });
    const f = cinderFraction(cinderCfg, mindscape, skill);
    if (f === 0) return { hit };
    return { hit: scaleHit(hit, 1 + f), cinder: { pct: f * 100 } };
  };

  for (const r of stored) {
    const count = Number.isFinite(r.count) ? Math.max(0, r.count) : 0;
    const add = r.multAdd && Number.isFinite(r.multAdd) ? r.multAdd : 0;
    if (r.kind === "skill") {
      if (custom) {
        const s = r.skillId ? customSkillById.get(r.skillId) : undefined;
        if (!s) continue;
        const attackType = r.attackType ?? s.attackType;
        const element = r.element ?? attacker.element;
        const hit = directFor(element, attackType, "direct", s.multPct + add);
        rows.push({ id: r.id, kind: "skill", tag: "スキル", heading: "", label: s.name || "(名前なし)", hit, dot: null, count, subtotal: hit.expected * count, reference: false, attackType, element, autoElement: attacker.element, stored: true });
        continue;
      }
      const s = r.skillId ? skillById.get(r.skillId) : undefined;
      if (!s) continue;
      const level = clampSkillLevel(r.level ?? skillLevel);
      // 鋭御の「重傷」の行は重傷モード: 攻撃種別限定バフを含めず、重傷ダメージ倍率アップを別枠で乗せる(formula.md §13)
      const grievous = attacker.role === "armorer" && s.label === GRIEVOUS_LABEL;
      const attackType = grievous ? "generic" : (r.attackType ?? attackTypeOfKind(s.kind));
      const base = skillMultPct(s.dmg, level);
      const autoElement: Element = s.elementHint ?? attacker.element;
      const element = r.element ?? autoElement;
      const raw = base === null ? null : directFor(element, attackType, grievous ? "grievous" : "direct", base + add);
      const cz: { hit: HitValue; cinder?: EvalRow["cinder"] } | undefined = !raw
        ? undefined
        : grievous && cinderAlly
          ? { hit: scaleHit(raw, 1 + cinderAllyFraction), cinder: { pct: cinderAllyFraction * 100, ally: cinderAlly.nameJa } }
          : withCinder(r.id, raw, { heading: s.heading, label: s.label }, count);
      const hit = cz ? cz.hit : null;
      rows.push({
        id: r.id,
        kind: "skill",
        tag: grievous ? GRIEVOUS_LABEL : SKILL_KIND_LABEL[s.kind],
        heading: skillHeading(s),
        label: s.label,
        hit,
        dot: null,
        count,
        subtotal: hit ? hit.expected * count : 0,
        reference: false,
        attackType,
        level,
        skillKind: s.kind,
        grievous: grievous || undefined,
        corrected: !!s.corrected?.some((c) => c.lv === level),
        element,
        autoElement,
        warn: base === null ? `Lv${level} の倍率データがありません(HoYoWiki で確認中)` : undefined,
        stored: true,
        cinder: cz?.cinder,
      });
    } else if (r.kind === "custom") {
      const attackType = r.attackType ?? "generic";
      const element = r.element ?? attacker.element;
      const cz = withCinder(r.id, directFor(element, attackType, "direct", (r.multPct ?? 0) + add), null, count);
      const hit = cz.hit;
      rows.push({ id: r.id, kind: "custom", tag: "カスタム", heading: "", label: r.name || "カスタム行", hit, dot: null, count, subtotal: hit.expected * count, reference: false, attackType, element, autoElement: attacker.element, stored: true, cinder: cz.cinder });
    } else if (r.kind === "anomaly") {
      if (!key) continue;
      const a = anomalyHit(panel, enemy, totalsFor(attacker, panel, "generic", "anomaly"), key);
      rows.push({
        id: r.id,
        kind: "anomaly",
        tag: "状態異常",
        heading: "",
        label: ANOMALIES[key].label,
        hit: a.hit,
        dot: a.dot,
        count,
        subtotal: (a.dot ? a.dot.total : a.hit.expected) * count,
        reference: false,
        attackType: "generic",
        stored: true,
      });
    } else {
      if (!key) continue;
      const coef = r.multPct === undefined && attacker.abloomApScaling ? ABLOOM_AP_COEF[key] : undefined;
      const hit = abloomHit(panel, enemy, totalsFor(attacker, panel, "generic", "abloom"), key, (r.multPct ?? 0) + add, coef);
      rows.push({
        id: r.id,
        kind: "abloom",
        tag: "狂咲",
        heading: "",
        label: `狂咲(元: ${ANOMALIES[key].label} 1 ヒット${coef !== undefined ? `、異常マスタリー × ${coef}%` : ""})`,
        hit,
        dot: null,
        count,
        subtotal: hit.expected * count,
        reference: false,
        attackType: "generic",
        stored: true,
      });
    }
  }

  // 別属性で計算する行にだけ乗るバフ(その属性の与ダメ・耐性ダウンなど)も ON/OFF できるよう一覧に足す
  for (const el of new Set(rows.map((r) => r.element))) {
    if (!el || el === attacker.element || el === attacker.subElement) continue;
    const listed = new Set(buffs.map((b) => b.buff.id));
    for (const pr of providers) {
      const erow = buildRow(pr.character, pr.buffs, providerSetting(settings, pr.character, team), attacker, false, calcStatApplies, el);
      for (const cell of Object.values(erow.cells)) {
        for (const rb of cell.buffs) {
          if (!rb.applicable || rb.total === 0 || listed.has(rb.buff.id)) continue;
          const ov = p.buffs[rb.buff.id];
          buffs.push({ provider: pr.character, buff: rb.buff, perStack: rb.perStack, maxStacks: rb.buff.maxStacks ?? 1, off: !!ov?.off, stacks: effectiveStacks(rb.buff, ov), forElement: el });
        }
      }
    }
  }

  if (cinderCfg) {
    // M4: 集刃の後、永遠の篝火 / この願い の 1 回だけ蓄積量アップが追加で乗る。上乗せ額が大きい行の小計に 1 回分を足す
    const fb = cinderFirstBonus(cinderCfg, mindscape, cinderInputs);
    const target = fb ? rows.find((x) => x.id === fb.rowId) : undefined;
    if (fb && target) {
      target.subtotal += fb.extra;
      target.cinder = { pct: target.cinder?.pct ?? 0, firstBonus: fb.extra };
    }
    notes.push(
      `「燼痕」の分を各行のダメージに上乗せしています(対象スキル +${round(cinderCfg.rate * 100)}%、重傷 +${round(cinderCfg.grievousRate * 100)}%${mindscape >= 2 ? `、M2 以上: 他のスキル +${round(cinderCfg.m2.otherRate * 100)}% と蓄積量 ×${1 + cinderCfg.m2.bonus}` : ""}${mindscape >= 6 ? `、M6: 終結「この願い」はさらに ×${1 + cinderCfg.m6.extra}` : ""})。「燼滅」の発動タイミングは見ていません。味方の[鋭御]が発生させた「重傷」の燼痕は、その[鋭御]をアタッカーにしたパーティの「重傷」の行に入ります`,
    );
  } else if (cinderAlly && rows.some((r) => r.cinder?.ally)) {
    notes.push(`「重傷」の行に、味方の${cinderAlly.nameJa}の「燼痕」(+${round(cinderAllyFraction * 100)}%)を上乗せしています。「燼滅」の発動タイミングは見ていません`);
  }

  // --- 参考行: 乱流(敵が風化中のとき、アタッカーの状態異常が乱流になる。アタッカーのステータスで計算) ---
  if (p.flags.windy && key && key !== "wind") {
    const holder = allies.find((m) => m.turbulence);
    const holderTotals = holder ? turbulenceHolderTotals(holder, ctx.buffsOf(holder.id), providerSetting(settings, holder, team), (b) => p.buffs[b.id]) : {};
    if (!holder) notes.push("パーティに乱流持ち(ヴェリナ)がいないため、乱流の行に乱流ダメージアップは含みません");
    const extra = holderTotals.anomaly_dmg_pct ?? 0;
    const extraMult = holderTotals.turbulence_multiplier_pct ?? 0;
    // 乱流は状態異常の一種としてアタッカーのバフを集計する(乱流限定の効果も含む)。乱流持ち自身の乱流向けの自己バフを足す
    const hit = turbulenceHit(panel, enemy, mergeTotals(totalsFor(attacker, panel, "generic", "turbulence"), holderTotals), key);
    if (hit) {
      rows.push({
        id: "ref:turbulence",
        kind: "turbulence",
        tag: "乱流",
        heading: "",
        label: `乱流(${ANOMALIES[key].label}の代わりに発生${extraMult ? `、乱流倍率 +${extraMult}%` : ""}${extra ? `、乱流ダメ +${extra}%` : ""})`,
        hit,
        dot: null,
        count: 1,
        subtotal: 0,
        reference: true,
        attackType: "generic",
        stored: false,
      });
    }
  } else if (p.flags.windy && key === "wind") {
    notes.push("アタッカーが風属性のときは乱流の行を出しません(乱流は風化ではない側の状態異常のダメージ)");
  }

  // --- 参考行: 混沌(パーティの別の異常メンバーが付けた状態異常が下地。下地のメンバーのステータスで計算) ---
  if (p.flags.disorder) {
    let n = 0;
    for (const ally of allies) {
      if (ally.role !== "anomaly") continue;
      const akey = anomalyKeyOf(ally);
      const apanel = defaultPanel(ally);
      if (!akey || akey === "wind" || !apanel) continue;
      if (akey === key) continue; // 同じ状態異常同士では混沌にならない
      const atotals = totalsFor(ally, apanel, "generic", "disorder");
      const remain = Math.min(disorderMaxRemain(akey, atotals.anomaly_duration_sec ?? 0), Math.max(0, p.flags.disorderRemain));
      const hit = disorderHit(apanel, enemyFor(ally), atotals, akey, remain);
      if (!hit) continue;
      n++;
      // 下地の味方だけに乗るバフ(その味方の自己バフ・混沌倍率アップなど)も ON/OFF できるよう一覧に足す
      const listed = new Set(buffs.map((b) => b.buff.id));
      for (const pr of providers) {
        const arow = buildRow(pr.character, pr.buffs, providerSetting(settings, pr.character, team), ally, false, calcStatApplies);
        for (const cell of Object.values(arow.cells)) {
          for (const rb of cell.buffs) {
            if (!rb.applicable || rb.total === 0 || listed.has(rb.buff.id) || !statCounts(rb.buff, "disorder", null)) continue;
            const ov = p.buffs[rb.buff.id];
            buffs.push({ provider: pr.character, buff: rb.buff, perStack: rb.perStack, maxStacks: rb.buff.maxStacks ?? 1, off: !!ov?.off, stacks: effectiveStacks(rb.buff, ov), forAlly: ally });
          }
        }
      }
      rows.push({
        id: `ref:disorder:${ally.id}`,
        kind: "disorder",
        tag: "混沌",
        heading: "",
        label: `混沌(下地: ${ally.nameJa} の ${ANOMALIES[akey].label}、残 ${remain} 秒)`,
        hit,
        dot: null,
        count: 1,
        subtotal: 0,
        reference: true,
        attackType: "generic",
        stored: false,
      });
    }
    if (n === 0) notes.push("混沌の行は、パーティにアタッカーと別の状態異常を付ける異常メンバーがいるときに出ます");
  }

  // --- 要約 ---
  let total = 0;
  let maxHit: PartyEval["maxHit"] = null;
  let dotDps: number | null = null;
  for (const r of rows) {
    total += r.subtotal;
    if (r.hit && (!maxHit || r.hit.expected > maxHit.expected)) maxHit = { label: [r.heading, r.label].filter(Boolean).join(" "), expected: r.hit.expected, crit: r.hit.crit };
    if (r.dot && !r.reference) dotDps = Math.max(dotDps ?? 0, r.dot.perSecond);
  }
  const used = new Set(stored.filter((r) => r.kind === "skill").map((r) => r.skillId));
  const addable = (skills?.skills ?? []).filter((s) => !used.has(s.id));

  return { attacker, custom, members, computedPanel, panel, loading, rows, total, maxHit, dotDps, buffs, addable, notes, skillLevel, anomalyKey: key };
}

/** 左端のパーティを 100% としたときの比率(%)。基準が 0 / 無いときは null */
export function ratioPct(base: number | null | undefined, value: number | null | undefined): number | null {
  if (!base || value === null || value === undefined || !Number.isFinite(base) || base <= 0) return null;
  return (value / base) * 100;
}

// ---------- 行の編集 ----------

/** 既定の行(rows = null)を、編集できるように実体化する */
export function materializeRows(p: Party, attacker: Character, skills: AgentSkills | undefined, custom?: CustomAgent): PartyRow[] {
  return p.rows ? p.rows : defaultRows(attacker, skills, custom);
}

export function uniqueRowId(rows: PartyRow[], base: string): string {
  if (!rows.some((r) => r.id === base)) return base;
  let i = 2;
  while (rows.some((r) => r.id === `${base}#${i}`)) i++;
  return `${base}#${i}`;
}

// ---------- 保存と読み込み ----------

const num = z.number().finite();
const FixedBuffSchema = z.object({ stat: z.string().min(1), value: num, element: z.string().optional() });
const RowSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["skill", "custom", "anomaly", "abloom"]),
  skillId: z.string().optional(),
  name: z.string().optional(),
  multPct: num.optional(),
  count: num,
  level: num.optional(),
  attackType: z.enum(["generic", "basic", "dash", "ex", "chain", "ult", "assist", "aftershock"]).optional(),
  multAdd: num.optional(),
  element: z.enum(ELEMENTS).optional(),
});
const CharSettingSchema = z
  .object({
    mindscape: z.number().int().min(0).max(6),
    wenginePhase: z.number().int().min(0).max(5),
    potential: z.number().int().min(0).max(6),
    additionalAbility: z.boolean(),
  })
  .partial();
const PartySchema = z.object({
  id: z.string().min(1),
  attackerId: z.string().nullable(),
  allyIds: z.array(z.string().nullable()).max(2),
  settings: z.record(z.string(), CharSettingSchema),
  discId: z.enum(["attack", "anomaly", "rupture", "armorer"]).nullable(),
  overrides: z.record(z.string(), num),
  buffs: z.record(z.string(), z.object({ off: z.boolean().optional(), stacks: num.optional() })),
  manual: z.array(FixedBuffSchema),
  flags: z.object({ disorder: z.boolean(), disorderRemain: num, windy: z.boolean() }),
  rows: z.array(RowSchema).nullable(),
});
const StateSchema = z.object({
  enemyId: z.string().min(1),
  broken: z.boolean(),
  miasma: z.boolean(),
  stunCap: num.nullable().optional(),
  fixed: z.array(FixedBuffSchema),
  parties: z.array(PartySchema).min(1).max(MAX_PARTIES),
});

/** 保存データの読み込み。壊れた JSON・形式違いは初期状態に戻す */
export function parseCalcState(raw: string | null | undefined, fallbackEnemyId: string): DamageCalcState {
  if (!raw) return defaultCalcState(fallbackEnemyId);
  try {
    const r = StateSchema.safeParse(JSON.parse(raw));
    if (!r.success) return defaultCalcState(fallbackEnemyId);
    const s = r.data as unknown as DamageCalcState;
    for (const p of s.parties) while (p.allyIds.length < 2) p.allyIds.push(null);
    return s;
  } catch {
    return defaultCalcState(fallbackEnemyId);
  }
}

export function serializeCalcState(s: DamageCalcState): string {
  return JSON.stringify(s);
}

export { CUSTOM_PREFIX };
