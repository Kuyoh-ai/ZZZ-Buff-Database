import { ENEMIES, ENEMY_BY_ID } from "../data/calcLoad";
import { RES_ELEMENTS } from "../data/calcSchema";
import { FIXED_PRESETS } from "../data/fixed_presets";
import { ELEMENT_LABEL } from "../data/labels";
import { STATS, STAT_BY_KEY } from "../data/stats";
import type { Element, Role } from "../types";
import type { FixedBuff } from "../lib/compare";
import type { AttackerPanel } from "../lib/damage";

/** プリセットを期(group)ごとにまとめる。並びは FIXED_PRESETS の順(新しい期から) */
const PRESET_GROUPS: [string, typeof FIXED_PRESETS][] = (() => {
  const m = new Map<string, typeof FIXED_PRESETS>();
  for (const p of FIXED_PRESETS) m.set(p.group, [...(m.get(p.group) ?? []), p]);
  return [...m.entries()];
})();

/** 「ダメージ比較」と「ダメージ計算」で共有する編集欄(常時ステータス / 敵と状況 / 固定バフ)。testid は prefix で切り替える */

export const PANEL_FIELDS: { key: keyof AttackerPanel; label: string; unit: "%" | ""; roles?: Role[]; hint?: string }[] = [
  { key: "baseAtk", label: "基礎攻撃力", unit: "", hint: "エージェント + コアスキル + 音動機" },
  { key: "atkPct", label: "攻撃力%(常時)", unit: "%", hint: "ディスク + 音動機上級 + コア" },
  { key: "atkFlat", label: "攻撃力+(常時)", unit: "", hint: "ディスク 2 番 + サブ" },
  { key: "critRate", label: "会心率", unit: "%" },
  { key: "critDmg", label: "会心ダメージ", unit: "%" },
  { key: "dmgPct", label: "属性ダメージ%(常時)", unit: "%", hint: "ディスク 5 番 + 2 セット" },
  { key: "anomalyProficiency", label: "異常マスタリー", unit: "" },
  { key: "anomalyMastery", label: "異常掌握", unit: "" },
  { key: "penRatio", label: "貫通率", unit: "%" },
  { key: "penFlat", label: "貫通値", unit: "" },
  { key: "baseHp", label: "基礎HP", unit: "", roles: ["rupture"] },
  { key: "hpPct", label: "HP%(常時)", unit: "%", roles: ["rupture"] },
  { key: "baseDef", label: "基礎防御力", unit: "", roles: ["armorer"] },
  { key: "defPct", label: "防御力%(常時)", unit: "%", roles: ["armorer"] },
  { key: "sharpCritDmg", label: "暴傷ダメージ", unit: "%", roles: ["armorer"] },
];

export const fmtNum = (n: number) => (Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(1)) : "-");

/** 上書きの 1 項目を更新した新しいオブジェクトを返す(空欄・非数は上書きを外す) */
export function patchOverride(o: Partial<AttackerPanel>, key: keyof AttackerPanel, raw: string): Partial<AttackerPanel> {
  const n = Number(raw);
  const next = { ...o };
  if (raw === "" || !Number.isFinite(n)) delete next[key];
  else (next as Record<string, unknown>)[key] = n;
  return next;
}

/** 常時ステータスの上書き欄(空欄 = 自動値) */
export function PanelFields({
  role,
  computedPanel,
  overrides,
  onChange,
  testIdPrefix = "calc",
}: {
  role: Role;
  computedPanel: AttackerPanel;
  overrides: Partial<AttackerPanel>;
  onChange: (key: keyof AttackerPanel, raw: string) => void;
  testIdPrefix?: string;
}) {
  return (
    <div className="fields fields--stats">
      {PANEL_FIELDS.filter((f) => !f.roles || f.roles.includes(role)).map((f) => {
        const over = overrides[f.key] !== undefined;
        return (
          <label key={f.key} className={`field ${over ? "field--over" : ""}`} title={f.hint}>
            <span className="field__label">
              {f.label}
              {f.unit && <small>{f.unit}</small>}
            </span>
            <input
              className="input input--num"
              type="number"
              step="any"
              value={over ? String(overrides[f.key]) : ""}
              placeholder={fmtNum(computedPanel[f.key] as number)}
              onChange={(e) => onChange(f.key, e.target.value)}
              data-testid={`${testIdPrefix}-field-${f.key}`}
            />
          </label>
        );
      })}
    </div>
  );
}

/** 敵プリセットと状況(ブレイク / 弱体倍率の上限 / ミアズマシールド)。.fields グリッドの子として 2 要素を返す */
export function EnemyFields({
  enemyId,
  onEnemy,
  broken,
  onBroken,
  miasma,
  onMiasma,
  stunCapOverride,
  onStunCap,
  attackerElement,
  testIdPrefix = "calc",
}: {
  enemyId: string;
  /** 敵を変えたとき(弱体倍率の上限の上書きは呼び出し側でリセットする) */
  onEnemy: (id: string) => void;
  broken: boolean;
  onBroken: (v: boolean) => void;
  miasma: boolean;
  onMiasma: (v: boolean) => void;
  /** undefined = プリセット値、null = 上限なし */
  stunCapOverride: number | null | undefined;
  onStunCap: (v: number | null) => void;
  attackerElement?: Element;
  testIdPrefix?: string;
}) {
  const enemy = ENEMY_BY_ID[enemyId] ?? ENEMIES[0];
  const weak = RES_ELEMENTS.filter((k) => (enemy.res[k] ?? 0) < 0).map((k) => ELEMENT_LABEL[k as Element]);
  const resist = RES_ELEMENTS.filter((k) => (enemy.res[k] ?? 0) > 0).map((k) => ELEMENT_LABEL[k as Element]);
  const resLabel = `弱点: ${weak.length ? weak.join("・") : "なし"} / 耐性: ${resist.length ? resist.join("・") : "なし"}`;
  return (
    <>
      <label className="field field--wide">
        <span className="field__label">敵プリセット(危局強襲戦 Ver.3.x)</span>
        <select className="select" value={enemyId} onChange={(e) => onEnemy(e.target.value)} data-testid={`${testIdPrefix}-enemy`}>
          {ENEMIES.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nameJa}
              {e.versions ? `(Ver.${e.versions.join("/")})` : ""}
            </option>
          ))}
        </select>
        <span className="field__hint">
          Lv{enemy.level} / 防御 {enemy.defLv70} / 弱体倍率 {enemy.stunMultiplier}% / {resLabel}
          {enemy.anomalyTakenPct ? ` / 受ける状態異常ダメ ${enemy.anomalyTakenPct}%` : ""}
          {attackerElement && ` / ${ELEMENT_LABEL[attackerElement]}耐性 ${(enemy.res as Record<string, number | undefined>)[attackerElement] ?? 0}%`}
        </span>
        {enemy.note && <span className="field__hint">{enemy.note}</span>}
      </label>
      <div className="field field--wide checks">
        <label className="check">
          <input type="checkbox" checked={broken && !miasma} disabled={miasma} onChange={(e) => onBroken(e.target.checked)} data-testid={`${testIdPrefix}-broken`} />
          ブレイク中(弱体倍率を適用)
        </label>
        <label className="check" title="弱体倍率バフを加算した合計(3 枠目・固定バフ・比較対象の分を含む)がこの値を超えないようカットします。空欄なら上限なし">
          弱体倍率の上限
          <input
            className="input input--num input--cap"
            type="number"
            step="any"
            value={stunCapOverride === undefined ? (enemy.stunMultiplierMax ?? "") : (stunCapOverride ?? "")}
            placeholder="なし"
            onChange={(e) => {
              const v = e.target.value;
              if (v === "") onStunCap(null);
              else if (Number.isFinite(Number(v))) onStunCap(Number(v));
            }}
            data-testid={`${testIdPrefix}-stun-cap`}
          />
          %
        </label>
        <label className="check">
          <input type="checkbox" checked={miasma} onChange={(e) => onMiasma(e.target.checked)} data-testid={`${testIdPrefix}-miasma`} />
          ミアズマシールド中(防御+80%、被ダメ-25%、ブレイク不可)
        </label>
      </div>
    </>
  );
}

/** 固定バフ(stat と値の手入力リスト)。presets = true で危局 / 激変のプリセット追加も出す */
export function FixedBuffEditor({
  fixed,
  onChange,
  defaultElement,
  title = "固定バフ(危局強襲戦 / 激変ノード / 手入力)",
  presets = true,
  testIdPrefix = "calc",
}: {
  fixed: FixedBuff[];
  onChange: (next: FixedBuff[]) => void;
  /** 属性付き stat を選んだときの既定の属性(アタッカーの属性) */
  defaultElement?: Element;
  title?: string;
  presets?: boolean;
  testIdPrefix?: string;
}) {
  const update = (i: number, patch: Partial<FixedBuff>) => onChange(fixed.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const addPreset = (id: string) => {
    const p = FIXED_PRESETS.find((x) => x.id === id);
    if (p) onChange([...fixed, ...p.buffs.map((b) => ({ ...b }))]);
  };
  return (
    <>
      <div className="calc-sub">
        <span className="calc-sub__title">{title}</span>
        <div className="calc-sub__actions">
          {presets && (
            <select className="select select--mini" value="" onChange={(e) => e.target.value && addPreset(e.target.value)} aria-label="プリセットを追加" data-testid={`${testIdPrefix}-preset`}>
              <option value="">プリセットを追加…</option>
              {PRESET_GROUPS.map(([group, list]) => (
                <optgroup key={group} label={group}>
                  {list.map((p) => (
                    <option key={p.id} value={p.id} title={p.note}>
                      {p.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange([...fixed, { stat: "dmg_pct", value: 10 }])} data-testid={`${testIdPrefix}-fixed-add`}>
            + 行を追加
          </button>
        </div>
      </div>
      {fixed.length > 0 && (
        <div className="fixed-list" data-testid={`${testIdPrefix}-fixed-list`}>
          {fixed.map((b, i) => (
            <div key={i} className="fixed-row">
              <select className="select" value={b.stat} onChange={(e) => update(i, { stat: e.target.value, element: STAT_BY_KEY[e.target.value]?.elemental ? (b.element ?? defaultElement) : undefined })}>
                {STATS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              {STAT_BY_KEY[b.stat]?.elemental && (
                <select className="select select--mini" value={b.element ?? ""} onChange={(e) => update(i, { element: (e.target.value || undefined) as Element | undefined })} aria-label="属性">
                  {(Object.keys(ELEMENT_LABEL) as Element[]).map((el) => (
                    <option key={el} value={el}>
                      {ELEMENT_LABEL[el]}
                    </option>
                  ))}
                </select>
              )}
              <input className="input input--num" type="number" step="any" value={b.value} onChange={(e) => update(i, { value: Number(e.target.value) })} aria-label="値" />
              <span className="fixed-row__unit">{STAT_BY_KEY[b.stat]?.unit}</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange(fixed.filter((_, j) => j !== i))} aria-label="削除">
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
