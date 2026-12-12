import type { Buff, Character, CharacterBuffs, CharSetting, Element, Role, Settings } from "../types";
import type { AgentStats, Enemy } from "../data/calcSchema";
import type { DiscBuild } from "../data/disc_presets";
import { judgeAdditionalAbility } from "./activation";
import { statAppliesToRole } from "./applicability";
import { effectiveSetting, round } from "./resolve";
import { buildRow, type ResolvedBuff } from "./table";
import { anomalyKeyOf, anomalyTotalPct, disorderMaxRemain, disorderMultPct } from "../data/anomaly";
import { ATTACK_TYPE_STAT, SKILL_TYPE_STATS, combatAtk, computeDamage, type AttackerPanel, type AttackType, type BuffTotals, type DamageMode, type DamageResult, type EnemyState } from "./damage";
import { turbulenceHit } from "./skillDamage";

/** アタッカーの常時パネルを agent_stats + ディスク + 上書きから作る(式は formula.md §6〜7) */
export function buildPanel(c: Character, s: AgentStats, disc: DiscBuild, overrides: Partial<AttackerPanel> = {}): AttackerPanel {
  const base = s.base;
  const core = s.core;
  const w = s.wengine;
  const adv = (key: string) => (w && w.advStat === key ? w.advValue : 0);
  const wBase = (key: "atk" | "def" | "hp") => (w && w.baseStat === key ? w.baseValue : 0);
  const critDmgAdded = disc.crit_dmg + (core.crit_dmg ?? 0) + adv("crit_dmg");
  let critRate = base.crit_rate + (core.crit_rate ?? 0) + disc.crit_rate + adv("crit_rate");
  // クラレッタ: 開幕会心ダメージ 1% ごとに開幕会心率 +0.35%(基礎 50% 分は base.crit_rate 22.5 に含まれている)
  if (c.role === "armorer") critRate += 0.35 * critDmgAdded;
  const panel: AttackerPanel = {
    role: c.role,
    level: 60,
    baseAtk: base.atk + (core.atk ?? 0) + wBase("atk"),
    atkPct: disc.atk_pct + (core.atk_pct ?? 0) + adv("atk_pct"),
    atkFlat: disc.atk_flat,
    baseHp: base.hp + (core.hp ?? 0) + wBase("hp"),
    hpPct: disc.hp_pct + (core.hp_pct ?? 0) + adv("hp_pct"),
    hpFlat: disc.hp_flat,
    baseDef: base.def + (core.def ?? 0) + wBase("def"),
    defPct: disc.def_pct + (core.def_pct ?? 0) + adv("def_pct"),
    defFlat: disc.def_flat,
    critRate: round2(critRate),
    critDmg: base.crit_dmg + critDmgAdded,
    anomalyProficiency: (base.anomaly_proficiency ?? 0) + (core.anomaly_proficiency ?? 0) + disc.anomaly_proficiency + adv("anomaly_proficiency"),
    anomalyMastery: round2(((base.anomaly_mastery ?? 0) + (core.anomaly_mastery ?? 0)) * (1 + (disc.anomaly_mastery_pct + adv("anomaly_mastery_pct")) / 100)),
    penRatio: (base.pen_ratio ?? 0) + (core.pen_ratio ?? 0) + disc.pen_ratio + adv("pen_ratio"),
    penFlat: disc.pen_flat + (core.pen_flat ?? 0),
    dmgPct: disc.element_dmg_pct,
    sharpCritDmg: base.sharp_crit_dmg ?? 150,
    sheerForceFlat: 0,
  };
  return { ...panel, ...overrides };
}

/** 敵プリセット + 状況からアタッカー属性向けの EnemyState を作る(流明/玄墨は耐性キーが無いので 0) */
export function enemyState(e: Enemy, attacker: Character, broken: boolean, miasma: boolean, stunMultiplierMax?: number | null): EnemyState {
  const res = (e.res as Record<string, number | undefined>)[attacker.element] ?? 0;
  const creator = e.id === "the_creator";
  const cap = stunMultiplierMax === undefined ? e.stunMultiplierMax : (stunMultiplierMax ?? undefined);
  return {
    def: e.defLv70,
    res,
    stunMultiplier: e.stunMultiplier,
    stunMultiplierMax: cap,
    broken,
    anomalyTakenPct: e.anomalyTakenPct,
    miasma,
    miasmaDefUpPct: creator ? 10 : 80,
    miasmaDmgCutPct: creator ? 50 : 25,
  };
}

/** 固定バフ(危局/激変/手入力)。stat キーと値。element 付き stat はアタッカー属性に一致するときだけ有効 */
export interface FixedBuff {
  stat: string;
  value: number;
  element?: Character["element"];
}

export function fixedTotals(fixed: FixedBuff[], attacker: Character): BuffTotals {
  const t: BuffTotals = {};
  for (const f of fixed) {
    if (!f.stat || !Number.isFinite(f.value)) continue;
    if (f.element && f.element !== attacker.element && f.element !== attacker.subElement) continue;
    t[f.stat] = (t[f.stat] ?? 0) + f.value;
  }
  return t;
}

/**
 * チーム内での追加能力の発動判定。同席している他のメンバーの誰かで条件を満たせば ON、誰も満たさなければ OFF
 * (既存一覧の「出し手 + アタッカーの 2 人基準」と同じく、不在の 3 人目は当てにしない)。
 * activation データが無いキャラは null(設定値に従う)
 */
export function judgeInTeam(c: Character, team: Character[], potential: number): boolean | null {
  if (!c.additionalAbility?.activation) return null;
  for (const o of team) {
    if (o.id === c.id) continue;
    if (judgeAdditionalAbility(c, o, potential)) return true;
  }
  return false;
}

export interface Provider {
  character: Character;
  buffs: CharacterBuffs | undefined;
}

/** バフを集計する計算の種類。DamageMode に加えて turbulence(乱流のダメージ。計算は状態異常と同じ式) */
export type CollectMode = DamageMode | "turbulence";

export interface CollectOptions {
  attackType: AttackType;
  mode: CollectMode;
  /** アタッカーのパネル(scale 付きバフの実値計算に使う。未指定なら values の上限値をそのまま使う) */
  panel?: AttackerPanel;
  /** 出し手(アタッカー以外)のパネル。scale の参照先が出し手自身のステータスのため */
  panelOf?: (c: Character) => AttackerPanel | undefined;
  /** バフ個別の無効化 / スタック数の上書き(ダメージ計算ビューのパーティ設定)。未指定なら全バフを最大スタックで集計する */
  buffOverride?: (buff: Buff, provider: Character) => BuffOverride | undefined;
  /** 攻撃の属性(アタッカーの属性と変えるとき。「ダメージ計算」の行ごとの属性) */
  damageElement?: Element;
}

/** バフ個別の設定。off = 集計しない、stacks = スタック数(0〜maxStacks に丸める。未指定は最大) */
export interface BuffOverride {
  off?: boolean;
  stacks?: number;
}

/** 上書きを反映した実効スタック数 */
export function effectiveStacks(buff: Buff, ov: BuffOverride | undefined): number {
  const max = buff.maxStacks ?? 1;
  if (ov?.stacks === undefined || !Number.isFinite(ov.stacks)) return max;
  return Math.min(max, Math.max(0, Math.round(ov.stacks)));
}

/** scale の参照ステータスをパネルから取る */
export function panelStat(p: AttackerPanel, stat: NonNullable<Buff["scale"]>["stat"], totals: BuffTotals): number {
  switch (stat) {
    case "anomaly_proficiency":
      return p.anomalyProficiency + (totals.anomaly_proficiency ?? 0);
    case "anomaly_mastery":
      return p.anomalyMastery + (totals.anomaly_mastery ?? 0);
    case "crit_rate":
      return p.critRate + (totals.crit_rate ?? 0);
    case "crit_dmg":
      return p.critDmg + (totals.crit_dmg ?? 0);
    case "atk":
      return combatAtk(p, totals);
    case "hp":
      return p.baseHp * (1 + (p.hpPct + (totals.hp_pct ?? 0)) / 100) + p.hpFlat + (totals.hp_flat ?? 0);
    case "def":
      return p.baseDef * (1 + (p.defPct + (totals.def_pct ?? 0)) / 100) + p.defFlat + (totals.def_flat ?? 0);
  }
}

/** scale 付きバフの実値(1 スタック)。src は出し手のステータス値 */
export function scaledValue(scale: NonNullable<Buff["scale"]>, src: number): number {
  const v = scale.per * Math.max(0, src - (scale.from ?? 0));
  return scale.cap !== undefined ? Math.min(scale.cap, v) : v;
}

/** 提供者の設定(個別/一括)に、チーム基準の追加能力判定を重ねる */
export function providerSetting(settings: Settings, c: Character, team: Character[]): CharSetting {
  const s = effectiveSetting(settings, c.id);
  const j = judgeInTeam(c, team, c.hasPotential ? s.potential : 0);
  const aa = j === null ? (s.additionalAbility ?? true) : j && (s.additionalAbility ?? true);
  return { ...s, additionalAbility: aa };
}

/** attacker に適用できるバフを提供者ごとに集め、stat ごとの合計にする。攻撃種別限定バフは種別一致時のみ(異常系モードでは含めない) */
export function collectBuffs(providers: Provider[], attacker: Character, settings: Settings, opts: CollectOptions): { totals: BuffTotals; applied: Record<string, ResolvedBuff[]> } {
  const team = providers.map((p) => p.character);
  const totals: BuffTotals = {};
  const applied: Record<string, ResolvedBuff[]> = {};
  const typeStat = opts.attackType === "generic" ? null : ATTACK_TYPE_STAT[opts.attackType];
  // 1 パス目: 固定値のバフを合算。scale 付きは 2 パス目で出し手のステータスから実値を決める
  const scaled: { provider: Character; rb: ResolvedBuff; stacks: number }[] = [];
  for (const p of providers) {
    const setting = providerSetting(settings, p.character, team);
    const row = buildRow(p.character, p.buffs, setting, attacker, false, calcStatApplies, opts.damageElement);
    const list: ResolvedBuff[] = [];
    for (const cell of Object.values(row.cells)) {
      for (const rb of cell.buffs) {
        if (!rb.applicable) continue;
        if (!statCounts(rb.buff, opts.mode, typeStat)) continue;
        const ov = opts.buffOverride?.(rb.buff, p.character);
        if (ov?.off) continue;
        const max = rb.buff.maxStacks ?? 1;
        const stacks = effectiveStacks(rb.buff, ov);
        if (rb.buff.scale && opts.panel) {
          scaled.push({ provider: p.character, rb, stacks });
          continue;
        }
        const total = stacks === max ? rb.total : round(rb.perStack * stacks);
        totals[rb.buff.stat] = (totals[rb.buff.stat] ?? 0) + total;
        if (total !== 0) list.push(stacks === max ? rb : { ...rb, total });
      }
    }
    applied[p.character.id] = list;
  }
  if (opts.panel) {
    const staticTotals = { ...totals };
    for (const { provider, rb, stacks } of scaled) {
      const scale = rb.buff.scale!;
      const isAtk = provider.id === attacker.id;
      const pnl = isAtk ? opts.panel : opts.panelOf?.(provider);
      // 出し手のパネルが無い場合は values の上限値で代用
      const per = pnl ? scaledValue(scale, panelStat(pnl, scale.stat, isAtk ? staticTotals : {})) : rb.perStack;
      const total = round(per * stacks);
      totals[rb.buff.stat] = (totals[rb.buff.stat] ?? 0) + total;
      if (total !== 0) applied[provider.id].push({ ...rb, perStack: round(per), total });
    }
  }
  return { totals, applied };
}

/**
 * 乱流持ち(ヴェリナ)自身の、乱流のダメージに乗る自己バフの合計。
 * 乱流は付与側のステータスで計算するが、ダメージは「乱流持ちが発動したもの」として扱われる(wikiwiki ヴェリナ)ので、
 * 乱流持ちの target: self かつ modes に turbulence を含むバフ(「風化/乱流ダメージ+X%」など)を付与側の乱流の計算に足す
 */
export function turbulenceHolderTotals(holder: Character, data: CharacterBuffs | undefined, setting: CharSetting, override?: (buff: Buff) => BuffOverride | undefined): BuffTotals {
  const row = buildRow(holder, data, setting, holder, false, calcStatApplies);
  const out: BuffTotals = {};
  for (const cell of Object.values(row.cells)) {
    for (const rb of cell.buffs) {
      if (!rb.applicable || rb.buff.target !== "self" || !rb.buff.modes?.includes("turbulence")) continue;
      const ov = override?.(rb.buff);
      if (ov?.off) continue;
      out[rb.buff.stat] = (out[rb.buff.stat] ?? 0) + round(rb.perStack * effectiveStacks(rb.buff, ov));
    }
  }
  return out;
}

/**
 * ダメージ比較での役割別の stat 有効判定。一覧の statAppliesToRole と違い、命破には攻撃力バフを通す
 * (透徹力 = 0.3×攻撃力 + 0.1×HP に乗る)。命破に防御枠は無いので敵防御ダウンは落とす
 */
export function calcStatApplies(stat: string, role: Role): boolean {
  if (role === "rupture") {
    if (stat === "atk_pct" || stat === "atk_flat") return true;
    if (stat === "enemy_def_down_pct") return false;
  }
  return statAppliesToRole(stat, role);
}

/**
 * そのバフの stat が計算に入るか(攻撃種別限定は一致時のみ、異常系では種別限定は不算入)。
 * 乱流(turbulence)は状態異常の一種なので、modes に anomaly か turbulence を含むバフを数える。modes が turbulence だけのバフ(乱流限定)は乱流にだけ乗る
 */
export function statCounts(buff: Buff, mode: CollectMode, typeStat: string | null): boolean {
  if (buff.modes) {
    const ok = mode === "turbulence" ? buff.modes.includes("turbulence") || buff.modes.includes("anomaly") : buff.modes.includes(mode);
    if (!ok) return false;
  }
  if (SKILL_TYPE_STATS.has(buff.stat)) return mode === "direct" && typeStat === buff.stat;
  return true;
}

export function mergeTotals(a: BuffTotals, b: BuffTotals): BuffTotals {
  const out: BuffTotals = { ...a };
  for (const [k, val] of Object.entries(b)) out[k] = (out[k] ?? 0) + (val ?? 0);
  return out;
}

export interface CompareInput {
  attacker: Character;
  third: Character | null;
  candidates: Character[];
  buffsOf: (id: string) => CharacterBuffs | undefined;
  /** 出し手(アタッカー以外)のパネル(scale 付きバフ用。未指定なら上限値で代用) */
  panelOf?: (c: Character) => AttackerPanel | undefined;
  settings: Settings;
  panel: AttackerPanel;
  enemy: EnemyState;
  fixed: BuffTotals;
  mode: DamageMode;
  attackType: AttackType;
  anomalyCrit: boolean;
  includeBuildup: boolean;
  /** 混沌モード: 下地(アタッカーの状態異常)の残秒数(既定 10)。上限は編成ごとに disorderMaxRemain(霜烈 20、他 10、持続の延長の分だけ伸びる)。混沌の基礎倍率 = anomaly.ts の disorderMultPct */
  disorderRemain?: number;
}

export interface CompareRow {
  character: Character;
  /** 基準比(基準 = 1.0) */
  ratio: number;
  result: DamageResult;
  /** この候補が提供したバフ(適用分) */
  contributions: ResolvedBuff[];
  /** 候補の追加能力の判定結果(null = データなし) */
  aaJudged: boolean | null;
  /** この候補を加えることで追加能力が発動するようになる基準メンバー(アタッカー / 3 枠目) */
  enablesAa: Character[];
  /** 乱流換算で計算した行(乱流持ちがチームにいる状態異常モード) */
  turbulence: boolean;
}

export interface CompareOutput {
  baseline: DamageResult;
  baselineTotals: BuffTotals;
  /** 基準編成(アタッカー + 3 枠目)での各メンバーの追加能力の判定(null = データなし) */
  baselineAa: Record<string, boolean | null>;
  /** 基準が乱流換算(3 枠目が乱流持ち)か */
  baselineTurbulence: boolean;
  /** 混沌モード: 基準の基礎倍率%と、残秒数として意味のある最大値(基準と全候補のうち、持続の延長が最も長い編成の上限)。下地にならない属性では null */
  disorder: { basePct: number; maxRemain: number } | null;
  rows: CompareRow[];
}

/**
 * 乱流換算(状態異常モード): チームに乱流持ち(ヴェリナ)がいると、アタッカーの状態異常は乱流(炎/電気/エーテル 1900% 等)になる。
 * 乱流は付与側(アタッカー)のステータスと属性で計算し、乱流持ちの乱流向け自己バフと乱流限定の効果(modes: turbulence)を含める(wikiwiki ヴェリナ)。
 * 返り値は「状態異常 1 回あたりのチーム異常ダメージ」の相対値。乱流持ちがいない場合はアタッカーの異常ダメージ × 元の異常の総倍率。
 * 発動頻度(蓄積側)はアタッカーの蓄積倍率を使う。
 */
export function teamAnomalyExpected(
  input: Pick<CompareInput, "attacker" | "settings" | "panel" | "enemy" | "fixed" | "attackType" | "anomalyCrit" | "includeBuildup" | "panelOf" | "buffsOf">,
  members: Character[],
  attackerResult: DamageResult,
  /** アタッカーが受けるバフの合計(状態異常モード)。持続の延長でアタッカーの状態異常 1 回分の総倍率が増える */
  attackerTotals: BuffTotals,
): { expected: number; turbulence: boolean } {
  const { attacker } = input;
  const key = anomalyKeyOf(attacker);
  const normal = key && key !== "wind" ? anomalyTotalPct(key, attackerTotals.anomaly_duration_sec ?? 0) : undefined;
  const holder = members.find((m) => m.turbulence && m.id !== attacker.id);
  // 風化と、状態異常の定数が無い属性(流明 / 玄墨)は乱流にならない(normal が undefined)
  if (!holder || !key || normal === undefined) {
    return { expected: attackerResult.expected * ((normal ?? 100) / 100), turbulence: false };
  }
  // 乱流は付与側(アタッカー)のステータスで計算し、乱流持ちが発動したものとして乱流持ちの乱流向け自己バフも乗る(formula.md §14.4。「ダメージ計算」の乱流の行と同じ式)
  const providers = members.map((c) => ({ character: c, buffs: input.buffsOf(c.id) }));
  const attackerTurb = collectBuffs(providers, attacker, input.settings, { attackType: "generic", mode: "turbulence", panel: input.panel, panelOf: input.panelOf }).totals;
  const holderTurb = turbulenceHolderTotals(holder, input.buffsOf(holder.id), providerSetting(input.settings, holder, members));
  const totals = mergeTotals(mergeTotals(attackerTurb, input.fixed), holderTurb);
  const hit = turbulenceHit(input.panel, input.enemy, totals, key, 0, { anomalyCrit: input.anomalyCrit });
  // 発生回数(蓄積側)はアタッカーの状態異常の蓄積で決まる
  const freq = input.includeBuildup ? attackerResult.parts.buildupMul : 1;
  return { expected: (hit?.expected ?? 0) * freq, turbulence: true };
}

export function compareAll(input: CompareInput): CompareOutput {
  const { attacker, third, settings, panel, enemy, fixed } = input;
  // 混沌: 下地 = アタッカーの状態異常として、種類(霜烈は 600% の式)と残秒数から基礎倍率を決める(風化は下地にならないので既定の 450%)
  const akey = anomalyKeyOf(attacker);
  // 残秒数の上限は持続の延長で編成ごとに変わるので、編成のバフ合計から求める
  const disorderBaseOf = (t: BuffTotals) => (input.mode === "disorder" && akey ? (disorderMultPct(akey, input.disorderRemain ?? 10, t.anomaly_duration_sec ?? 0) ?? undefined) : undefined);
  const evaluate = (t: BuffTotals) =>
    computeDamage(panel, enemy, t, { mode: input.mode, anomalyCrit: input.anomalyCrit, includeBuildup: input.includeBuildup, abloomApScaling: !!attacker.abloomApScaling, disorderBasePct: disorderBaseOf(t) });
  const collect = (extra: Character | null) => {
    const members = [attacker, third, extra].filter((c): c is Character => !!c);
    const providers = members.map((c) => ({ character: c, buffs: input.buffsOf(c.id) }));
    return collectBuffs(providers, attacker, settings, { attackType: input.attackType, mode: input.mode, panel, panelOf: input.panelOf });
  };
  const base = collect(null);
  const baselineTotals = mergeTotals(base.totals, fixed);
  const baseline = evaluate(baselineTotals);
  const baseDisorder = disorderBaseOf(baselineTotals);
  let maxExtend = baselineTotals.anomaly_duration_sec ?? 0;
  const baseTeam = [attacker, third].filter((c): c is Character => !!c);
  const useTurb = input.mode === "anomaly";
  const baseTeamAnomaly = useTurb ? teamAnomalyExpected(input, baseTeam, baseline, baselineTotals) : { expected: baseline.expected, turbulence: false };
  const baselineAa: Record<string, boolean | null> = {};
  for (const c of baseTeam) baselineAa[c.id] = judgeInTeam(c, baseTeam, c.hasPotential ? effectiveSetting(settings, c.id).potential : 0);
  const rows: CompareRow[] = [];
  for (const c of input.candidates) {
    if (c.id === attacker.id || c.id === third?.id) continue;
    const col = collect(c);
    const totals = mergeTotals(col.totals, fixed);
    const result = evaluate(totals);
    maxExtend = Math.max(maxExtend, totals.anomaly_duration_sec ?? 0);
    // computeDamage は基礎倍率そのものを掛けない(比率では打ち消されるため)ので、編成で基礎倍率が違う分をここで掛ける
    const disorderRatio = baseDisorder ? (disorderBaseOf(totals) ?? baseDisorder) / baseDisorder : 1;
    const team = [attacker, third, c].filter((x): x is Character => !!x);
    const s = effectiveSetting(settings, c.id);
    const enablesAa = baseTeam.filter((m) => baselineAa[m.id] === false && judgeInTeam(m, team, m.hasPotential ? effectiveSetting(settings, m.id).potential : 0) === true);
    const teamAnomaly = useTurb ? teamAnomalyExpected(input, team, result, totals) : { expected: result.expected * disorderRatio, turbulence: false };
    rows.push({
      character: c,
      ratio: baseTeamAnomaly.expected > 0 ? teamAnomaly.expected / baseTeamAnomaly.expected : 1,
      result,
      contributions: col.applied[c.id] ?? [],
      aaJudged: judgeInTeam(c, team, c.hasPotential ? s.potential : 0),
      enablesAa,
      turbulence: teamAnomaly.turbulence,
    });
  }
  const disorder = akey && baseDisorder ? { basePct: baseDisorder, maxRemain: disorderMaxRemain(akey, maxExtend) } : null;
  return { baseline, baselineTotals, baselineAa, baselineTurbulence: baseTeamAnomaly.turbulence, disorder, rows };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
