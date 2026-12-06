import { useEffect, useMemo, useState } from "react";
import { BUFFS_BY_CHARACTER, CHARACTER_BY_ID } from "../data/load";
import { AGENT_STATS, ENEMIES, ENEMY_BY_ID } from "../data/calcLoad";
import { DISC_PRESET_BY_ID, defaultDiscPresetFor } from "../data/disc_presets";
import { loadSkills } from "../data/skillsLoad";
import type { AgentSkills } from "../data/skillSchema";
import type { Settings } from "../types";
import { CUSTOM_AGENTS_KEY, isCustomId, parseCustomAgents, serializeCustomAgents, type CustomAgent } from "../lib/customAgent";
import { DAMAGE_CALC_KEY, MAX_PARTIES, duplicateParty, evaluateParty, newParty, parseCalcState, serializeCalcState, type DamageCalcState, type EvalContext, type Party } from "../lib/party";
import { EnemyFields, FixedBuffEditor } from "./calcShared";
import { CustomAgentEditor } from "./CustomAgentEditor";
import { newId } from "./dmgShared";
import { PartyCard } from "./PartyCard";

const FALLBACK_ENEMY = ENEMIES[0]?.id ?? "generic_boss";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 保存できない環境(プライベートモードなど)では画面の状態だけで動かす */
  }
}

function loadState(): DamageCalcState {
  const s = parseCalcState(readStorage(DAMAGE_CALC_KEY), FALLBACK_ENEMY);
  return ENEMY_BY_ID[s.enemyId] ? s : { ...s, enemyId: FALLBACK_ENEMY };
}

/**
 * 3 つ目のビュー「ダメージ計算」。パーティ(アタッカー + 味方 2 人まで)を横に並べ、アタッカーの攻撃の実ダメージを表で比べる。
 * 敵と固定バフは全パーティ共通。状態とカスタムエージェントはブラウザに保存する。
 */
export function DamageView({ settings }: { settings: Settings }) {
  const [state, setState] = useState<DamageCalcState>(loadState);
  const [customs, setCustoms] = useState<CustomAgent[]>(() => parseCustomAgents(readStorage(CUSTOM_AGENTS_KEY)));
  const [skills, setSkills] = useState<Record<string, AgentSkills>>({});

  useEffect(() => writeStorage(DAMAGE_CALC_KEY, serializeCalcState(state)), [state]);
  useEffect(() => writeStorage(CUSTOM_AGENTS_KEY, serializeCustomAgents(customs)), [customs]);

  // アタッカーに選ばれたエージェントのスキルデータだけ読み込む
  const attackerIds = state.parties.map((p) => p.attackerId).filter((id): id is string => !!id && !isCustomId(id));
  const missing = attackerIds.filter((id) => !skills[id]).join(",");
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    for (const id of missing.split(",")) {
      void loadSkills(id).then((s) => {
        if (alive && s) setSkills((prev) => (prev[id] ? prev : { ...prev, [id]: s }));
      });
    }
    return () => {
      alive = false;
    };
  }, [missing]);

  const enemy = ENEMY_BY_ID[state.enemyId] ?? ENEMIES[0];
  const ctx: EvalContext = useMemo(
    () => ({
      characterOf: (id) => CHARACTER_BY_ID[id],
      buffsOf: (id) => BUFFS_BY_CHARACTER[id],
      statsOf: (id) => AGENT_STATS[id],
      skillsOf: (id) => skills[id],
      customOf: (id) => customs.find((c) => c.id === id),
      discOf: (role, id) => DISC_PRESET_BY_ID[id ?? defaultDiscPresetFor(role)].build,
      shared: settings,
      enemy,
      broken: state.broken,
      miasma: state.miasma,
      stunCap: state.stunCap,
      fixed: state.fixed,
    }),
    [skills, customs, settings, enemy, state.broken, state.miasma, state.stunCap, state.fixed],
  );
  const evals = useMemo(() => state.parties.map((p) => evaluateParty(p, ctx)), [state.parties, ctx]);

  const setParty = (i: number, next: Party) => setState((s) => ({ ...s, parties: s.parties.map((p, j) => (j === i ? next : p)) }));
  const addParty = () => setState((s) => (s.parties.length >= MAX_PARTIES ? s : { ...s, parties: [...s.parties, newParty(newId())] }));
  const dupParty = (i: number) =>
    setState((s) => {
      if (s.parties.length >= MAX_PARTIES) return s;
      const parties = [...s.parties];
      parties.splice(i + 1, 0, duplicateParty(s.parties[i], newId()));
      return { ...s, parties };
    });
  const removeParty = (i: number) => setState((s) => (s.parties.length <= 1 ? s : { ...s, parties: s.parties.filter((_, j) => j !== i) }));
  const firstAttacker = evals.find((e) => e.attacker)?.attacker ?? null;

  return (
    <main className="layout layout--dmg">
      <section className="panel panel--dmg-common" style={{ "--delay": "0.05s" } as React.CSSProperties}>
        <h2 className="panel__title">
          <span className="panel__num">01</span>共通条件(全パーティ共通)
        </h2>
        <div className="fields">
          <EnemyFields
            enemyId={state.enemyId}
            onEnemy={(id) => setState((s) => ({ ...s, enemyId: id, stunCap: undefined }))}
            broken={state.broken}
            onBroken={(v) => setState((s) => ({ ...s, broken: v }))}
            miasma={state.miasma}
            onMiasma={(v) => setState((s) => ({ ...s, miasma: v }))}
            stunCapOverride={state.stunCap}
            onStunCap={(v) => setState((s) => ({ ...s, stunCap: v }))}
            testIdPrefix="dmg"
          />
        </div>
        <p className="field__hint">属性耐性は各パーティのアタッカーの属性で引きます。ブレイク中は全ての行に弱体倍率を適用します。</p>
        <FixedBuffEditor fixed={state.fixed} onChange={(next) => setState((s) => ({ ...s, fixed: next }))} defaultElement={firstAttacker?.element} testIdPrefix="dmg" />
      </section>

      <section className="panel panel--dmg-custom" style={{ "--delay": "0.1s" } as React.CSSProperties}>
        <CustomAgentEditor agents={customs} onChange={setCustoms} />
      </section>

      <section className="panel panel--dmg-parties" style={{ "--delay": "0.15s" } as React.CSSProperties}>
        <div className="parties__head">
          <h2 className="panel__title">
            <span className="panel__num">03</span>パーティ比較
          </h2>
          <span className="field__hint">
            パーティごとにアタッカーの攻撃の実ダメージ(非会心 / 会心 / 期待値)を並べます。バフは常時発動・最大スタックが既定で、パーティごとに個別の ON/OFF とスタック数を変えられます。比率は左端のパーティを 100% とした値です。
          </span>
          <button type="button" className="btn btn--sm" onClick={addParty} disabled={state.parties.length >= MAX_PARTIES} data-testid="dmg-add-party">
            + パーティを追加
          </button>
        </div>
        <div className="parties" data-testid="dmg-parties" style={{ "--n": state.parties.length } as React.CSSProperties}>
          {state.parties.map((p, i) => (
            <PartyCard
              key={p.id}
              index={i}
              party={p}
              ev={evals[i]}
              base={evals[0]}
              count={state.parties.length}
              customs={customs}
              shared={settings}
              skills={p.attackerId ? skills[p.attackerId] : undefined}
              onChange={(next) => setParty(i, next)}
              onDuplicate={() => dupParty(i)}
              onRemove={() => removeParty(i)}
            />
          ))}
        </div>
        <p className="field__hint parties__foot">
          状態異常・混沌・乱流の値は wikiwiki の式による計算値で、ゲーム内での検証はしていません。状態異常の発生回数は入力(既定 1)で、蓄積値からの自動算出はしません。式と出典は <code>src/data/formula.md</code> §14。
        </p>
      </section>
    </main>
  );
}
