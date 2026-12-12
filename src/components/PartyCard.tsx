import { CHARACTERS } from "../data/load";
import { DISC_PRESETS, DISC_PRESET_BY_ID, defaultDiscPresetFor, type DiscPresetId } from "../data/disc_presets";
import { ELEMENT_LABEL, FACTION_COLOR, ROLE_LABEL } from "../data/labels";
import { STAT_BY_KEY } from "../data/stats";
import { ANOMALIES } from "../data/anomaly";
import type { AgentSkills } from "../data/skillSchema";
import type { Character, CharSetting, Element, Mindscape, Potential, Settings, WenginePhase } from "../types";
import { buffLabel } from "../lib/buffLabel";
import type { AttackType } from "../lib/damage";
import { CUSTOM_PREFIX, type CustomAgent } from "../lib/customAgent";
import { MAX_PARTIES, SKILL_KIND_LABEL, attackTypeOfKind, defaultRows, ratioPct, skillHeading, uniqueRowId, withAttacker, type EvalRow, type Party, type PartyEval, type PartyRow } from "../lib/party";
import { effectiveSetting } from "../lib/resolve";
import { FixedBuffEditor, PanelFields, patchOverride } from "./calcShared";
import { ATTACK_TYPE_OPTIONS, fmtDmg, fmtPct, newId } from "./dmgShared";

const MS: Mindscape[] = [0, 1, 2, 3, 4, 5, 6];
const WP: WenginePhase[] = [0, 1, 2, 3, 4, 5];
const PT: Potential[] = [0, 1, 2, 3, 4, 5, 6];
const PARTY_LABEL = ["A", "B", "C", "D"];

/** 1 パーティ分のカード: メンバー選択、要約、行動の表、ステータス / バフ / 詳細オプションの折りたたみ */
export function PartyCard({
  index,
  party,
  ev,
  base,
  count,
  customs,
  shared,
  skills,
  onChange,
  onDuplicate,
  onRemove,
}: {
  index: number;
  party: Party;
  ev: PartyEval;
  /** 左端のパーティの評価(比率の基準)。左端自身にも渡す */
  base: PartyEval;
  /** パーティの総数 */
  count: number;
  customs: CustomAgent[];
  shared: Settings;
  skills: AgentSkills | undefined;
  onChange: (next: Party) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const i = index;
  const attacker = ev.attacker;
  const set = (patch: Partial<Party>) => onChange({ ...party, ...patch });
  const used = [party.attackerId, ...party.allyIds].filter(Boolean) as string[];

  // --- 行の編集(既定の行は最初の編集で実体化する) ---
  const currentRows = (): PartyRow[] => party.rows ?? (attacker ? defaultRows(attacker, skills, ev.custom ?? undefined) : []);
  const editRow = (id: string, patch: Partial<PartyRow>) => set({ rows: currentRows().map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const removeRow = (id: string) => set({ rows: currentRows().filter((r) => r.id !== id) });
  const addRow = (value: string) => {
    const rows = currentRows();
    if (value === "anomaly") set({ rows: [...rows, { id: uniqueRowId(rows, "anomaly"), kind: "anomaly", count: 1 }] });
    else if (value === "abloom") set({ rows: [...rows, { id: uniqueRowId(rows, "abloom"), kind: "abloom", count: 1, ...(attacker?.abloomApScaling ? {} : { multPct: 100 }) }] });
    else if (value === "custom") set({ rows: [...rows, { id: `c:${newId()}`, kind: "custom", name: "追加ダメージ", multPct: 100, count: 1 }] });
    else if (value.startsWith("sk:")) set({ rows: [...rows, { id: uniqueRowId(rows, value), kind: "skill", skillId: value.slice(3), count: 1 }] });
  };
  const storedById = new Map(currentRows().map((r) => [r.id, r]));

  // --- メンバーの段階設定(パーティ内だけの上書き) ---
  const settingOf = (c: Character): CharSetting => ({ ...effectiveSetting(shared, c.id), ...party.settings[c.id] });
  const setSetting = (c: Character, patch: Partial<CharSetting>) => set({ settings: { ...party.settings, [c.id]: { ...party.settings[c.id], ...patch } } });

  const ratio = (v: number | null | undefined, b: number | null | undefined) => (i === 0 ? null : ratioPct(b, v));
  const totalRatio = ratio(ev.total, base.total);
  const maxRatio = ratio(ev.maxHit?.expected, base.maxHit?.expected);
  const dpsRatio = ratio(ev.dotDps, base.dotDps);
  const ratioCls = (r: number | null) => (r === null ? "" : r > 100.05 ? "ratio--up" : r < 99.95 ? "ratio--down" : "ratio--same");
  const disc = attacker && !ev.custom ? DISC_PRESET_BY_ID[party.discId ?? defaultDiscPresetFor(attacker.role)] : null;
  const hasAnomalyRow = ev.rows.some((r) => r.kind === "anomaly");

  return (
    <article className="party" data-testid={`dmg-party-${i}`} style={{ "--fac": attacker ? (FACTION_COLOR[attacker.faction] ?? "var(--line-2)") : "var(--line-2)" } as React.CSSProperties}>
      <header className="party__head">
        <h3 className="party__title">
          <span className="panel__num">{PARTY_LABEL[i] ?? i + 1}</span>
          パーティ {PARTY_LABEL[i] ?? i + 1}
          {i === 0 && count > 1 && <span className="tag tag--xs party__basis">比率の基準</span>}
        </h3>
        <div className="party__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onDuplicate} disabled={count >= MAX_PARTIES} data-testid={`dmg-dup-${i}`}>
            複製
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove} disabled={count <= 1} data-testid={`dmg-del-${i}`}>
            削除
          </button>
        </div>
      </header>

      <div className="party__members">
        <label className="field">
          <span className="field__label">アタッカー</span>
          <select className="select" value={party.attackerId ?? ""} onChange={(e) => onChange(withAttacker(party, e.target.value || null))} aria-label={`パーティ ${PARTY_LABEL[i]} のアタッカー`} data-testid={`dmg-attacker-${i}`}>
            <option value="">— 選択 —</option>
            {customs.length > 0 && (
              <optgroup label="カスタムエージェント">
                {customs.map((a) => (
                  <option key={a.id} value={CUSTOM_PREFIX + a.id}>
                    {a.name}({ELEMENT_LABEL[a.element]} {ROLE_LABEL[a.role]})
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="エージェント">
              {CHARACTERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameJa}({ELEMENT_LABEL[c.element]} {ROLE_LABEL[c.role]})
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {[0, 1].map((slot) => (
          <label key={slot} className="field">
            <span className="field__label">味方 {slot + 1}</span>
            <select
              className="select"
              value={party.allyIds[slot] ?? ""}
              onChange={(e) => set({ allyIds: party.allyIds.map((a, k) => (k === slot ? e.target.value || null : a)) })}
              aria-label={`パーティ ${PARTY_LABEL[i]} の味方 ${slot + 1}`}
              data-testid={`dmg-ally-${i}-${slot}`}
            >
              <option value="">— なし —</option>
              {CHARACTERS.filter((c) => c.id === party.allyIds[slot] || !used.includes(c.id)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameJa}({ELEMENT_LABEL[c.element]} {ROLE_LABEL[c.role]})
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {ev.members.some((m) => !m.id.startsWith(CUSTOM_PREFIX)) && (
        <div className="party__settings">
          {ev.members
            .filter((m) => !m.id.startsWith(CUSTOM_PREFIX))
            .map((m) => {
              const s = settingOf(m);
              const over = !!party.settings[m.id];
              return (
                <div key={m.id} className={`party__setting ${over ? "party__setting--over" : ""}`}>
                  <span className={`tag tag--xs el--${m.element}`}>{m.nameJa}</span>
                  <select className="select select--mini" value={s.mindscape} onChange={(e) => setSetting(m, { mindscape: Number(e.target.value) as Mindscape })} aria-label={`${m.nameJa} の心象映画`} data-testid={`dmg-ms-${i}-${m.id}`}>
                    {MS.map((v) => (
                      <option key={v} value={v}>
                        M{v}
                      </option>
                    ))}
                  </select>
                  <select className="select select--mini" value={s.wenginePhase} onChange={(e) => setSetting(m, { wenginePhase: Number(e.target.value) as WenginePhase })} aria-label={`${m.nameJa} の音動機`} data-testid={`dmg-wp-${i}-${m.id}`}>
                    {WP.map((v) => (
                      <option key={v} value={v}>
                        {v === 0 ? "音-" : `P${v}`}
                      </option>
                    ))}
                  </select>
                  {m.hasPotential && (
                    <select className="select select--mini" value={s.potential} onChange={(e) => setSetting(m, { potential: Number(e.target.value) as Potential })} aria-label={`${m.nameJa} のポテンシャル`}>
                      {PT.map((v) => (
                        <option key={v} value={v}>
                          T{v}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          <span className="field__hint">未変更のメンバーは「バフ一覧」の一括 / 個別設定に従います。ここでの変更はこのパーティだけに効きます</span>
        </div>
      )}

      {!attacker ? (
        <p className="calc-empty" data-testid={`dmg-empty-${i}`}>
          {ev.notes[0] ?? "アタッカーを選ぶと、スキルごとの実ダメージ(非会心 / 会心 / 期待値)を表にします。"}
        </p>
      ) : (
        <>
          <div className="party__summary">
            <div className="metric">
              <span className="metric__label">合計(期待値 × 回数)</span>
              <b className="metric__value" data-testid={`dmg-total-${i}`}>
                {fmtDmg(ev.total)}
              </b>
              {totalRatio !== null && (
                <span className={`metric__ratio ratio ${ratioCls(totalRatio)}`} data-testid={`dmg-ratio-${i}`}>
                  {fmtPct(totalRatio)}
                </span>
              )}
              <span className="metric__bar">
                <i style={{ width: `${Math.max(2, Math.min(100, ((ev.total || 0) / Math.max(ev.total, base.total, 1)) * 100))}%` }} />
              </span>
            </div>
            <div className="metric">
              <span className="metric__label">最大単発(期待値)</span>
              <b className="metric__value" data-testid={`dmg-max-${i}`}>
                {fmtDmg(ev.maxHit?.expected)}
              </b>
              {maxRatio !== null && <span className={`metric__ratio ratio ${ratioCls(maxRatio)}`}>{fmtPct(maxRatio)}</span>}
              <span className="metric__sub" title={ev.maxHit?.label}>
                {ev.maxHit ? `${ev.maxHit.label}${ev.maxHit.crit !== null ? ` / 会心時 ${fmtDmg(ev.maxHit.crit)}` : ""}` : "—"}
              </span>
            </div>
            <div className="metric">
              <span className="metric__label">状態異常 DPS(毎秒)</span>
              <b className="metric__value" data-testid={`dmg-dps-${i}`}>
                {fmtDmg(ev.dotDps)}
              </b>
              {dpsRatio !== null && <span className={`metric__ratio ratio ${ratioCls(dpsRatio)}`}>{fmtPct(dpsRatio)}</span>}
              <span className="metric__sub">{ev.dotDps === null ? "継続ダメージ型の状態異常の行なし" : "熱傷 / 感電 / 侵蝕の継続ダメージ"}</span>
            </div>
          </div>

          {ev.anomalyKey && (
            <div className="party__flags checks">
              <span className="field__label">状態異常の前提</span>
              <label className="check" title="敵が風化中のとき、アタッカーが状態異常を発生させると、その状態異常の代わりに乱流になります。アタッカーのステータスで計算します">
                <input type="checkbox" checked={party.flags.windy} onChange={(e) => set({ flags: { ...party.flags, windy: e.target.checked } })} data-testid={`dmg-flag-windy-${i}`} />
                敵が風化中(乱流の行を出す)
              </label>
              <label className="check" title="パーティの別の異常メンバーが先に付けた状態異常を下地に、混沌が起きたときのダメージ。下地を付けたメンバーのステータス(既定ビルド)で計算します">
                <input type="checkbox" checked={party.flags.disorder} onChange={(e) => set({ flags: { ...party.flags, disorder: e.target.checked } })} data-testid={`dmg-flag-disorder-${i}`} />
                味方の状態異常が付いている(混沌の行を出す)
              </label>
              {party.flags.disorder && (
                <label className="check">
                  残り
                  <input
                    className="input input--num input--cap"
                    type="number"
                    min={0}
                    max={20}
                    step="any"
                    value={party.flags.disorderRemain}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (e.target.value !== "" && Number.isFinite(n)) set({ flags: { ...party.flags, disorderRemain: Math.max(0, n) } });
                    }}
                    aria-label="下地の状態異常の残秒数"
                    data-testid={`dmg-disorder-remain-${i}`}
                  />
                  秒
                </label>
              )}
            </div>
          )}

          {ev.loading ? (
            <p className="calc-empty">スキルデータを読み込み中…</p>
          ) : (
            <div className="tablewrap tablewrap--dmg">
              <table className="grid dmg-table" data-testid={`dmg-table-${i}`}>
                <thead>
                  <tr>
                    <th className="th th--name">行動</th>
                    <th className="th th--num">倍率</th>
                    <th className="th th--num">非会心</th>
                    <th className="th th--num">会心</th>
                    <th className="th th--num">期待値</th>
                    <th className="th th--num">回数</th>
                    <th className="th th--num">小計</th>
                    <th className="th" aria-label="操作" />
                  </tr>
                </thead>
                <tbody>
                  {ev.rows.map((r) => (
                    <ActionRow key={r.id} partyIndex={i} row={r} attackerElement={attacker.element} onCount={(n) => editRow(r.id, { count: n })} onRemove={() => removeRow(r.id)} />
                  ))}
                  {ev.rows.length === 0 && (
                    <tr>
                      <td className="td" colSpan={8}>
                        行がありません。「行を追加」から選んでください。
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="party__rowtools">
            <select className="select" value="" onChange={(e) => e.target.value && addRow(e.target.value)} aria-label="行を追加" data-testid={`dmg-add-row-${i}`}>
              <option value="">+ 行を追加…</option>
              {ev.anomalyKey && !hasAnomalyRow && <option value="anomaly">状態異常({ANOMALIES[ev.anomalyKey].label})</option>}
              {ev.anomalyKey && <option value="abloom">狂咲(元の状態異常 1 ヒット × 倍率)</option>}
              <option value="custom">カスタム行(倍率を手入力)</option>
              {ev.addable.length > 0 && (
                <optgroup label="スキル(非表示の行)">
                  {ev.addable.map((s) => (
                    <option key={s.id} value={`sk:${s.id}`}>
                      [{SKILL_KIND_LABEL[s.kind]}] {[skillHeading(s), s.label].filter(Boolean).join(" ")}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {party.rows !== null && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ rows: null })} data-testid={`dmg-rows-reset-${i}`}>
                行を既定に戻す
              </button>
            )}
            <span className="field__hint">
              合計は回数を掛けた期待値の和です。既定は主要スキルを 1 回ずつなので、パーティ間の合計の比率は回数を実際の回し方に合わせてから見てください。混沌 / 乱流は参考行で合計に入りません。
            </span>
          </div>
          {ev.notes.length > 0 && (
            <ul className="party__notes" data-testid={`dmg-notes-${i}`}>
              {ev.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}

          <details className="fold" data-testid={`dmg-fold-buffs-${i}`}>
            <summary>
              バフ / デバフ({ev.buffs.filter((b) => !b.off).length} / {ev.buffs.length} 件 ON)
              {Object.keys(party.buffs).length > 0 && <span className="tag tag--xs tag--enable">変更あり</span>}
            </summary>
            <div className="fold__body">
              <div className="calc-sub__actions">
                <span className="field__hint">既定は全て ON・最大スタック(常時発動・上限値)。種別限定のバフは該当する行にだけ乗ります。</span>
                {Object.keys(party.buffs).length > 0 && (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ buffs: {} })} data-testid={`dmg-buffs-reset-${i}`}>
                    全て最大に戻す
                  </button>
                )}
              </div>
              <div className="bufflist">
                {ev.buffs.map((b) => {
                  const st = STAT_BY_KEY[b.buff.stat];
                  const val = Math.round(b.perStack * b.stacks * 100) / 100;
                  return (
                    <div key={b.buff.id} className={`bufflist__row ${b.off ? "bufflist__row--off" : ""}`}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={!b.off}
                          onChange={(e) => set({ buffs: { ...party.buffs, [b.buff.id]: { ...party.buffs[b.buff.id], off: !e.target.checked } } })}
                          aria-label={`${buffLabel(b.buff, b.provider)} を適用`}
                          data-testid={`dmg-buff-${i}-${b.buff.id}`}
                        />
                        <span className="tag tag--xs">{b.provider.nameJa}</span>
                        {b.forAlly && (
                          <span className="tag tag--xs tag--k-disorder" title={`${b.forAlly.nameJa} が付けた状態異常を下地にした混沌の行にだけ効きます`}>
                            混沌の下地向け
                          </span>
                        )}
                        {b.forElement && (
                          <span className="tag tag--xs" title={`${ELEMENT_LABEL[b.forElement]}属性で計算する行にだけ乗ります`}>
                            別属性の行向け
                          </span>
                        )}
                        <span className="bufflist__stat">
                          {st?.label ?? b.buff.stat}
                          {b.buff.element && <span className={`tag tag--xs el--${b.buff.element}`}>{ELEMENT_LABEL[b.buff.element]}</span>}
                        </span>
                      </label>
                      <span className="bufflist__val">
                        {val > 0 ? "+" : ""}
                        {val}
                        <small>{st?.unit}</small>
                        {b.buff.scale && <small> 上限</small>}
                      </span>
                      {b.maxStacks > 1 ? (
                        <label className="bufflist__stacks">
                          <input
                            className="input input--num"
                            type="number"
                            min={0}
                            max={b.maxStacks}
                            step={1}
                            value={b.stacks}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (e.target.value !== "" && Number.isFinite(n)) set({ buffs: { ...party.buffs, [b.buff.id]: { ...party.buffs[b.buff.id], stacks: Math.min(b.maxStacks, Math.max(0, Math.round(n))) } } });
                            }}
                            aria-label={`${buffLabel(b.buff, b.provider)} のスタック数`}
                            data-testid={`dmg-stacks-${i}-${b.buff.id}`}
                          />
                          <small>/ {b.maxStacks} 重</small>
                        </label>
                      ) : (
                        <span />
                      )}
                      <span className="bufflist__name" title={b.buff.note}>
                        {buffLabel(b.buff, b.provider)}
                      </span>
                    </div>
                  );
                })}
                {ev.buffs.length === 0 && <p className="field__hint">適用できるバフはありません。</p>}
              </div>
              <FixedBuffEditor fixed={party.manual} onChange={(next) => set({ manual: next })} defaultElement={attacker.element} title="このパーティだけの手入力バフ(未実装の味方のバフなど)" presets={false} testIdPrefix={`dmg-manual-${i}`} />
            </div>
          </details>

          {!ev.custom && ev.computedPanel && disc && (
            <details className="fold" data-testid={`dmg-fold-stats-${i}`}>
              <summary>
                アタッカーのステータス
                {Object.keys(party.overrides).length > 0 && <span className="tag tag--xs tag--enable">上書きあり</span>}
              </summary>
              <div className="fold__body">
                <label className="field field--wide">
                  <span className="field__label">ディスク(平均ビルド)</span>
                  <select className="select" value={disc.id} onChange={(e) => set({ discId: e.target.value as DiscPresetId })} data-testid={`dmg-disc-${i}`}>
                    {DISC_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <span className="field__hint">
                    {disc.mains} / サブ: {disc.subs} / 2 セット: {disc.sets}
                  </span>
                </label>
                <div className="calc-sub">
                  <span className="calc-sub__title">常時ステータス(Lv60 + モチーフ音動機 + ディスク)。空欄にすると自動値に戻ります</span>
                  {Object.keys(party.overrides).length > 0 && (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => set({ overrides: {} })}>
                      上書きをリセット
                    </button>
                  )}
                </div>
                <PanelFields role={attacker.role} computedPanel={ev.computedPanel} overrides={party.overrides} onChange={(key, raw) => set({ overrides: patchOverride(party.overrides, key, raw) })} testIdPrefix={`dmg-${i}`} />
              </div>
            </details>
          )}
          {ev.custom && <p className="field__hint">カスタムエージェントのステータスとスキルは、上の「カスタムエージェント」欄で編集します。</p>}

          <details className="fold" data-testid={`dmg-fold-detail-${i}`}>
            <summary>詳細オプション(行ごとの Lv / 攻撃種別 / 属性 / 倍率加算、カスタム行)</summary>
            <div className="fold__body">
              <p className="field__hint">
                スキル Lv の既定は {ev.skillLevel}(12、アタッカーの心象映画 M3 で 14、M5 で 16)。「倍率加算」は「ダメージ倍率 +X%」のように倍率へ足す効果の手入力です(DB には収録していません)。「属性」を変えた行は、敵の耐性と属性付きのバフをその属性で引き、ディスクの属性ダメージ% を乗せません。
              </p>
              <div className="detailrows">
                {ev.rows
                  .filter((r) => r.stored && r.kind !== "anomaly")
                  .map((r) => {
                    const st = storedById.get(r.id);
                    if (!st) return null;
                    return (
                      <div key={r.id} className="detailrows__row" data-testid={`dmg-detail-${i}-${r.id}`}>
                        {r.kind === "custom" ? (
                          <input className="input" value={st.name ?? ""} onChange={(e) => editRow(r.id, { name: e.target.value })} aria-label="行の名前" />
                        ) : (
                          <span className="detailrows__name">
                            <span className="tag tag--xs">{r.tag}</span> {[r.heading, r.label].filter(Boolean).join(" ")}
                          </span>
                        )}
                        {r.kind === "skill" && !ev.custom ? (
                          <label className="detailrows__f">
                            Lv
                            <input className="input input--num" type="number" min={1} max={16} step={1} value={st.level ?? ""} placeholder={String(ev.skillLevel)} onChange={(e) => editRow(r.id, { level: e.target.value === "" ? undefined : Number(e.target.value) })} aria-label="スキル Lv" />
                          </label>
                        ) : r.kind === "custom" || r.kind === "abloom" ? (
                          <label className="detailrows__f">
                            倍率%
                            <input
                              className="input input--num"
                              type="number"
                              min={0}
                              step="any"
                              value={st.multPct ?? ""}
                              placeholder={r.kind === "abloom" ? "AP 比例" : "0"}
                              onChange={(e) => editRow(r.id, { multPct: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
                              aria-label="倍率%"
                              data-testid={`dmg-detail-mult-${i}-${r.id}`}
                            />
                          </label>
                        ) : (
                          <span />
                        )}
                        {r.kind === "skill" || r.kind === "custom" ? (
                          <label className="detailrows__f">
                            種別
                            <select className="select" value={r.grievous ? "" : (st.attackType ?? "")} disabled={r.grievous} title={r.grievous ? "「重傷」の行は攻撃種別限定のバフを含めず、重傷ダメージ倍率アップを乗せて計算します" : undefined} onChange={(e) => editRow(r.id, { attackType: (e.target.value || undefined) as AttackType | undefined })} aria-label="攻撃種別">
                              <option value="">{r.grievous ? "重傷(種別バフなし)" : `自動(${ATTACK_TYPE_OPTIONS.find((t) => t.id === (r.skillKind ? attackTypeOfKind(r.skillKind) : r.attackType))?.label ?? "汎用"})`}</option>
                              {ATTACK_TYPE_OPTIONS.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <span />
                        )}
                        {r.autoElement ? (
                          <label className="detailrows__f">
                            属性
                            <select className="select" value={st.element ?? ""} onChange={(e) => editRow(r.id, { element: (e.target.value || undefined) as Element | undefined })} aria-label="攻撃の属性" data-testid={`dmg-detail-element-${i}-${r.id}`}>
                              <option value="">自動({ELEMENT_LABEL[r.autoElement]})</option>
                              {(Object.keys(ELEMENT_LABEL) as Element[]).map((el) => (
                                <option key={el} value={el}>
                                  {ELEMENT_LABEL[el]}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <span />
                        )}
                        <label className="detailrows__f">
                          倍率加算
                          <input
                            className="input input--num"
                            type="number"
                            step="any"
                            value={st.multAdd ?? ""}
                            placeholder="0"
                            onChange={(e) => editRow(r.id, { multAdd: e.target.value === "" ? undefined : Number(e.target.value) })}
                            aria-label="倍率加算(%pt)"
                            data-testid={`dmg-detail-add-${i}-${r.id}`}
                          />
                        </label>
                      </div>
                    );
                  })}
              </div>
            </div>
          </details>
        </>
      )}
    </article>
  );
}

function ActionRow({ partyIndex, row, attackerElement, onCount, onRemove }: { partyIndex: number; row: EvalRow; attackerElement: Element | undefined; onCount: (n: number) => void; onRemove: () => void }) {
  const h = row.hit;
  const name = [row.heading, row.label].filter(Boolean).join(" ");
  return (
    <tr className={`row row--dmg row--${row.kind} ${row.reference ? "row--ref" : ""}`} data-testid={`dmg-row-${partyIndex}-${row.id}`} data-kind={row.kind}>
      <td className="td td--action">
        <span className={`tag tag--xs tag--k-${row.kind}`}>{row.tag}</span> <span className="dmg-name">{name}</span>
        {row.level !== undefined && <small className="dmg-lv"> Lv{row.level}</small>}
        {row.corrected && (
          <span className="tag tag--xs tag--enable" title="HoYoWiki の値が等差から外れていたため、等差の値に補正しています">
            補正
          </span>
        )}
        {row.element && row.element !== attackerElement && (
          <span className={`tag tag--xs el--${row.element}`} title="アタッカーと別の属性で計算しています。敵の耐性と属性付きのバフはこの属性で引き、ディスクの属性ダメージ% は乗せていません(詳細オプションで変更できます)" data-testid={`dmg-element-${partyIndex}-${row.id}`}>
            {ELEMENT_LABEL[row.element]}
          </span>
        )}
        {row.cinder && row.cinder.pct > 0 && (
          <span className="tag tag--xs tag--cinder" title={`「燼痕」として蓄積され「燼滅」で与えるダメージを、この行の値に上乗せしています${row.cinder.ally ? `(味方の${row.cinder.ally}のコアパッシブ。任意のメンバーの「重傷」が対象)` : ""}`} data-testid={`dmg-cinder-${partyIndex}-${row.id}`}>
            燼痕{row.cinder.ally && `(${row.cinder.ally})`} +{Math.round(row.cinder.pct * 10) / 10}%
          </span>
        )}
        {row.cinder?.firstBonus !== undefined && (
          <div className="dmg-dot" data-testid={`dmg-cinder-first-${partyIndex}-${row.id}`}>
            M4 初回ボーナス(1 回分) <b>+{fmtDmg(row.cinder.firstBonus)}</b>
            <small>(小計に加算)</small>
          </div>
        )}
        {row.warn && <div className="dmg-warn">{row.warn}</div>}
        {row.dot && h && (
          <div className="dmg-dot">
            毎秒(DPS) <b data-testid={`dmg-dot-persec-${partyIndex}`}>{fmtDmg(row.dot.perSecond)}</b> ・ 全 {row.dot.hits} ヒット <b data-testid={`dmg-dot-total-${partyIndex}`}>{fmtDmg(row.dot.total)}</b>
            <small>(表の値は 1 ヒット)</small>
          </div>
        )}
      </td>
      <td className="td td--num">{h ? `${Math.round(h.multPct * 10) / 10}%` : "—"}</td>
      <td className="td td--num">{h ? fmtDmg(h.nonCrit) : "—"}</td>
      <td className="td td--num">{h ? (h.crit === null ? <small className="dmg-nocrit">会心なし</small> : fmtDmg(h.crit)) : "—"}</td>
      <td className="td td--num td--expected" data-testid={`dmg-expected-${partyIndex}-${row.id}`}>
        {h ? fmtDmg(h.expected) : "—"}
      </td>
      <td className="td td--num">
        {row.reference ? (
          "—"
        ) : (
          <input
            className="input input--num input--count"
            type="number"
            min={0}
            step={1}
            value={row.count}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (e.target.value !== "" && Number.isFinite(n) && n >= 0) onCount(n);
            }}
            aria-label={`${name} の回数`}
            data-testid={`dmg-count-${partyIndex}-${row.id}`}
          />
        )}
      </td>
      <td className="td td--num">{row.reference ? <small className="dmg-nocrit">参考</small> : fmtDmg(row.subtotal)}</td>
      <td className="td">
        {row.stored && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onRemove} aria-label={`${name} を表から外す`} data-testid={`dmg-remove-${partyIndex}-${row.id}`}>
            ×
          </button>
        )}
      </td>
    </tr>
  );
}
