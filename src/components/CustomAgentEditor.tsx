import { useState } from "react";
import { ELEMENT_LABEL, FACTIONS, ROLE_LABEL } from "../data/labels";
import type { Element, Role } from "../types";
import type { AttackType } from "../lib/damage";
import { duplicateCustomAgent, newCustomAgent, type CustomAgent, type CustomStats } from "../lib/customAgent";
import { FixedBuffEditor } from "./calcShared";
import { ATTACK_TYPE_OPTIONS, newId } from "./dmgShared";

const STAT_FIELDS: { key: keyof CustomStats; label: string; unit: "%" | ""; roles?: Role[]; hint?: string }[] = [
  { key: "atk", label: "攻撃力", unit: "", hint: "ステータス画面の値(戦闘外)" },
  { key: "critRate", label: "会心率", unit: "%" },
  { key: "critDmg", label: "会心ダメージ", unit: "%" },
  { key: "dmgPct", label: "属性ダメージ", unit: "%", hint: "ディスク 5 番 + 2 セットなど常時の分" },
  { key: "penRatio", label: "貫通率", unit: "%" },
  { key: "penFlat", label: "貫通値", unit: "" },
  { key: "anomalyProficiency", label: "異常マスタリー", unit: "" },
  { key: "anomalyMastery", label: "異常掌握", unit: "" },
  { key: "hp", label: "HP", unit: "", hint: "命破の透徹力(0.3 × 攻撃力 + 0.1 × HP)に使う" },
  { key: "sheerForceFlat", label: "透徹力+(固定)", unit: "", roles: ["rupture"] },
  { key: "def", label: "防御力", unit: "", hint: "鋭御は防御力でダメージを計算する" },
  { key: "sharpCritDmg", label: "暴傷ダメージ", unit: "%", roles: ["armorer"] },
];

/** カスタムエージェント(未実装エージェントの評価用)の一覧と編集欄。変更はその場で保存される */
export function CustomAgentEditor({ agents, onChange }: { agents: CustomAgent[]; onChange: (next: CustomAgent[]) => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = agents.find((a) => a.id === editingId) ?? null;
  const patch = (p: Partial<CustomAgent>) => editing && onChange(agents.map((a) => (a.id === editing.id ? { ...a, ...p } : a)));
  const setStat = (key: keyof CustomStats, raw: string) => {
    const n = Number(raw);
    if (editing && raw !== "" && Number.isFinite(n)) patch({ stats: { ...editing.stats, [key]: n } });
  };
  const create = () => {
    const a = newCustomAgent(newId(), `カスタム ${agents.length + 1}`);
    onChange([...agents, a]);
    setEditingId(a.id);
  };
  const duplicate = (a: CustomAgent) => {
    const d = duplicateCustomAgent(a, newId());
    onChange([...agents, d]);
    setEditingId(d.id);
  };
  const remove = (a: CustomAgent) => {
    onChange(agents.filter((x) => x.id !== a.id));
    if (editingId === a.id) setEditingId(null);
  };

  return (
    <div className="custom">
      <h2 className="panel__title">
        <span className="panel__num">02</span>カスタムエージェント
      </h2>
      <p className="field__hint">
        未実装のエージェントなどを手入力で作り、アタッカーとして選べます。内容はこのブラウザに保存されます。味方としては選べないので、未実装の味方のバフは各パーティの「手入力バフ」に入れてください。
      </p>
      <div className="custom__list" data-testid="dmg-custom-list">
        {agents.map((a) => (
          <div key={a.id} className={`custom__item ${a.id === editingId ? "custom__item--on" : ""}`} data-testid={`dmg-custom-item-${a.id}`}>
            <span className={`tag el--${a.element}`}>{ELEMENT_LABEL[a.element as Element]}</span>
            <span className="tag">{ROLE_LABEL[a.role as Role]}</span>
            <b className="custom__name">{a.name}</b>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingId(a.id === editingId ? null : a.id)} data-testid={`dmg-custom-edit-${a.id}`}>
              {a.id === editingId ? "閉じる" : "編集"}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => duplicate(a)}>
              複製
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => remove(a)} aria-label={`${a.name} を削除`} data-testid={`dmg-custom-del-${a.id}`}>
              削除
            </button>
          </div>
        ))}
        <button type="button" className="btn btn--sm" onClick={create} data-testid="dmg-custom-new">
          + 新規作成
        </button>
      </div>

      {editing && (
        <div className="custom__form" data-testid="dmg-custom-form">
          <div className="fields">
            <label className="field field--wide">
              <span className="field__label">名前</span>
              <input className="input" value={editing.name} onChange={(e) => patch({ name: e.target.value || "(名前なし)" })} data-testid="dmg-custom-name" />
            </label>
            <label className="field">
              <span className="field__label">属性</span>
              <select className="select" value={editing.element} onChange={(e) => patch({ element: e.target.value as CustomAgent["element"] })} data-testid="dmg-custom-element">
                {(Object.keys(ELEMENT_LABEL) as Element[]).map((el) => (
                  <option key={el} value={el}>
                    {ELEMENT_LABEL[el]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">役割(特性)</span>
              <select className="select" value={editing.role} onChange={(e) => patch({ role: e.target.value as CustomAgent["role"] })} data-testid="dmg-custom-role">
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">陣営(味方のバフ条件・追加能力の判定用)</span>
              <select className="select" value={editing.faction} onChange={(e) => patch({ faction: e.target.value })}>
                <option value="">なし / 不明</option>
                {FACTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">支援スキルの種類</span>
              <select className="select" value={editing.assist} onChange={(e) => patch({ assist: e.target.value as CustomAgent["assist"] })}>
                <option value="parry">パリィ支援</option>
                <option value="evasive">回避支援</option>
              </select>
            </label>
          </div>

          <div className="calc-sub">
            <span className="calc-sub__title">ステータス(ステータス画面の値を直接入力。Lv60 として計算)</span>
          </div>
          <div className="fields fields--stats">
            {STAT_FIELDS.filter((f) => !f.roles || f.roles.includes(editing.role as Role)).map((f) => (
              <label key={f.key} className="field" title={f.hint}>
                <span className="field__label">
                  {f.label}
                  {f.unit && <small>{f.unit}</small>}
                </span>
                <input className="input input--num" type="number" step="any" value={editing.stats[f.key]} onChange={(e) => setStat(f.key, e.target.value)} data-testid={`dmg-custom-stat-${f.key}`} />
              </label>
            ))}
          </div>

          <FixedBuffEditor
            fixed={editing.selfBuffs}
            onChange={(next) => patch({ selfBuffs: next })}
            defaultElement={editing.element as Element}
            title="自己バフ(コアパッシブなど。常時・最大値で入力)"
            presets={false}
            testIdPrefix="dmg-custom"
          />

          <div className="calc-sub">
            <span className="calc-sub__title">スキル(名前 / 攻撃種別 / ダメージ倍率%)</span>
            <div className="calc-sub__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => patch({ skills: [...editing.skills, { id: newId(), name: `スキル ${editing.skills.length + 1}`, attackType: "generic", multPct: 100 }] })}
                data-testid="dmg-custom-skill-add"
              >
                + スキルを追加
              </button>
            </div>
          </div>
          <div className="fixed-list">
            {editing.skills.map((s, i) => (
              <div key={s.id} className="custom__skill">
                <input className="input" value={s.name} onChange={(e) => patch({ skills: editing.skills.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) })} aria-label="スキル名" data-testid={`dmg-custom-skill-name-${i}`} />
                <select className="select" value={s.attackType} onChange={(e) => patch({ skills: editing.skills.map((x) => (x.id === s.id ? { ...x, attackType: e.target.value as AttackType } : x)) })} aria-label="攻撃種別">
                  {ATTACK_TYPE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  className="input input--num"
                  type="number"
                  step="any"
                  min={0}
                  value={s.multPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (e.target.value !== "" && Number.isFinite(n) && n >= 0) patch({ skills: editing.skills.map((x) => (x.id === s.id ? { ...x, multPct: n } : x)) });
                  }}
                  aria-label="ダメージ倍率%"
                  data-testid={`dmg-custom-skill-mult-${i}`}
                />
                <span className="fixed-row__unit">%</span>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => patch({ skills: editing.skills.filter((x) => x.id !== s.id) })} aria-label="スキルを削除">
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
