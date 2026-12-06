import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { BUFFS_BY_CHARACTER, CHARACTERS, CHARACTER_BY_ID } from "./data/load";
import { STATS } from "./data/stats";
import { FACTIONS, FACTION_ORDER } from "./data/labels";
import type { Character, CharSetting, Element, Role, Settings } from "./types";
import { effectiveSetting } from "./lib/resolve";
import { judgeAdditionalAbilities, judgeAdditionalAbility } from "./lib/activation";
import { multiSort, toggleSortKey, type SortKey } from "./lib/sort";
import { buildRow, cellSortValue } from "./lib/table";
import { Header } from "./components/Header";
import { SettingsPanel } from "./components/SettingsPanel";
import { AttackerPicker } from "./components/AttackerPicker";
import { Filters, type FilterState } from "./components/Filters";
import { BuffTable } from "./components/BuffTable";
import { Splash } from "./components/Splash";
import { CalcView } from "./components/CalcView";

/** ダメージ計算ビューは別チャンクにして、初期表示のバンドルを増やさない */
const DamageView = lazy(() => import("./components/DamageView").then((m) => ({ default: m.DamageView })));

type View = "table" | "calc" | "dmg";

const STORAGE_KEY = "zzz-buff-db:settings:v2";
const LEGACY_KEY = "zzz-buff-db:settings:v1";
const DEFAULT_GLOBAL: CharSetting = { mindscape: 0, wenginePhase: 0, potential: 6, additionalAbility: true };

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Settings;
      s.global.potential ??= 6;
      s.global.additionalAbility ??= true;
      return s;
    }
    // v1 からの移行: ポテンシャル解放の既定を T6 にする
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const s = JSON.parse(legacy) as Settings;
      return { ...s, global: { ...s.global, potential: 6, additionalAbility: true } };
    }
  } catch {
    /* ignore */
  }
  return { global: { ...DEFAULT_GLOBAL }, overrides: {} };
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [attackerId, setAttackerId] = useState<string | null>(null);
  /**
   * アタッカー選択中の追加能力の一時レイヤー(キャラ id → ON/OFF)。選択時にアタッカー基準で自動判定して作り、
   * その後の個別チェック変更はここに入る(保存設定は触らない)。解除で null に戻す = 元の状態に戻る
   */
  const [aaAuto, setAaAuto] = useState<Record<string, boolean> | null>(null);
  const [sortKeys, setSortKeys] = useState<SortKey[]>([]);
  const [filter, setFilter] = useState<FilterState>({ elements: [], roles: [], factions: [], rarities: [], query: "" });
  const [showEmptyCols, setShowEmptyCols] = useState(false);
  const [excludeSelfBuffs, setExcludeSelfBuffs] = useState(true);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("table");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }, [settings]);

  const attacker: Character | null = attackerId ? (CHARACTER_BY_ID[attackerId] ?? null) : null;
  /** 出し手のポテンシャル解放段階(クレタなど potentialRoles の判定に使う) */
  const potentialOf = (c: Character, s: Settings = settings) => (c.hasPotential ? effectiveSetting(s, c.id).potential : 0);
  const selectAttacker = (id: string | null) => {
    setAttackerId(id);
    const a = id ? CHARACTER_BY_ID[id] : undefined;
    setAaAuto(a ? judgeAdditionalAbilities(CHARACTERS, a, (c) => potentialOf(c)) : null);
  };

  const rows = useMemo(
    () =>
      CHARACTERS.map((c) =>
        buildRow(c, BUFFS_BY_CHARACTER[c.id], effectiveSetting(settings, c.id, aaAuto), attacker, excludeSelfBuffs),
      ),
    [settings, aaAuto, attacker, excludeSelfBuffs],
  );

  const filtered = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    return rows.filter(({ character: c }) => {
      if (filter.elements.length && !filter.elements.includes(c.element) && !(c.subElement && filter.elements.includes(c.subElement)))
        return false;
      if (filter.roles.length && !filter.roles.includes(c.role)) return false;
      if (filter.factions.length && !filter.factions.includes(c.faction)) return false;
      if (filter.rarities.length && !filter.rarities.includes(c.rarity)) return false;
      if (q && !c.nameJa.toLowerCase().includes(q) && !c.nameEn.toLowerCase().includes(q) && !c.id.includes(q)) return false;
      return true;
    });
  }, [rows, filter]);

  const visibleStats = useMemo(() => {
    if (showEmptyCols) return STATS;
    // フィルタ後に表示されているキャラの中で、その列にバフを持つキャラがいる列だけ表示
    return STATS.filter((s) => filtered.some((r) => r.cells[s.key]));
  }, [filtered, showEmptyCols]);

  const sorted = useMemo(
    () =>
      multiSort(filtered, sortKeys, (row, key) => {
        if (key === "name") return row.character.nameJa;
        if (key === "rarity") return row.character.rarity === "S" ? 1 : 0;
        if (key === "element") return row.character.element;
        if (key === "role") return row.character.role;
        if (key === "faction") return FACTION_ORDER[row.character.faction] ?? 999;
        if (key === "applicable") return row.applicableCount;
        if (key === "version") return parseFloat(row.character.releaseVersion);
        return cellSortValue(row, key, attacker);
      }),
    [filtered, sortKeys, attacker],
  );

  const setGlobal = (s: CharSetting) => {
    // アタッカー選択中に一括の追加能力を変えたら、一時レイヤーも全員その値にする
    if (aaAuto && s.additionalAbility !== settings.global.additionalAbility) {
      const v = s.additionalAbility ?? true;
      setAaAuto(Object.fromEntries(Object.keys(aaAuto).map((k) => [k, v])));
    } else if (aaAuto && attacker && s.potential !== settings.global.potential) {
      // 一括のポテンシャル変更は発動条件に影響し得る(クレタの[鋭御])ので再判定
      const next = { ...settings, global: s };
      setAaAuto(judgeAdditionalAbilities(CHARACTERS, attacker, (c) => potentialOf(c, next)));
    }
    setSettings((p) => ({ ...p, global: s }));
  };
  const setOverride = (id: string, patch: Partial<CharSetting> | null) => {
    if (aaAuto && patch && patch.additionalAbility !== undefined && Object.keys(patch).length === 1) {
      // アタッカー選択中の個別チェックは一時レイヤーだけを変える(保存設定は変えない)
      setAaAuto({ ...aaAuto, [id]: patch.additionalAbility });
      return;
    }
    if (aaAuto && attacker && (patch === null || patch.potential !== undefined)) {
      // 行リセット / 個別ポテンシャル変更: 一時レイヤーはそのキャラの自動判定値に戻す
      const c = CHARACTER_BY_ID[id];
      const overrides = { ...settings.overrides };
      if (patch === null) delete overrides[id];
      else overrides[id] = { ...overrides[id], ...patch };
      const j = judgeAdditionalAbility(c, attacker, potentialOf(c, { ...settings, overrides }));
      setAaAuto((prev) => {
        const next = { ...prev };
        if (j === null) delete next[id];
        else next[id] = j;
        return next;
      });
    }
    setSettings((p) => {
      const overrides = { ...p.overrides };
      if (patch === null) delete overrides[id];
      else overrides[id] = { ...overrides[id], ...patch };
      return { ...p, overrides };
    });
  };
  const clearOverrides = () => setSettings((p) => ({ ...p, overrides: {} }));
  /** A級キャラ全員に個別設定を上書き適用 */
  const setARank = (patch: Partial<CharSetting>) =>
    setSettings((p) => {
      const overrides = { ...p.overrides };
      for (const c of CHARACTERS) if (c.rarity === "A") overrides[c.id] = { ...overrides[c.id], ...patch };
      return { ...p, overrides };
    });

  const elements = useMemo(() => [...new Set(CHARACTERS.flatMap((c) => [c.element, c.subElement].filter(Boolean)))] as Element[], []);
  const roles = useMemo(() => [...new Set(CHARACTERS.map((c) => c.role))] as Role[], []);
  const factions = useMemo(() => {
    const present = new Set(CHARACTERS.map((c) => c.faction));
    return FACTIONS.filter((f) => present.has(f.id)).map((f) => f.id);
  }, []);

  const settingsPanel = (
    <SettingsPanel
      global={settings.global}
      overrideCount={Object.keys(settings.overrides).length}
      onChange={setGlobal}
      onClearOverrides={clearOverrides}
      onSetARank={setARank}
    />
  );

  return (
    <>
      {!ready && <Splash onDone={() => setReady(true)} />}
      <div className={`app ${ready ? "app--ready" : ""}`}>
        <Header characterCount={CHARACTERS.length} buffCount={rows.reduce((n, r) => n + r.buffCount, 0)} />
        <nav className="viewnav" aria-label="表示切替">
          {(
            [
              ["table", "バフ一覧"],
              ["calc", "ダメージ比較"],
              ["dmg", "ダメージ計算"],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={`viewnav__btn ${view === v ? "viewnav__btn--on" : ""}`}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              data-testid={`view-${v}`}
            >
              {label}
            </button>
          ))}
        </nav>
        {view === "dmg" ? (
          <Suspense fallback={<p className="calc-empty">読み込み中…</p>}>
            <DamageView settings={settings} />
          </Suspense>
        ) : view === "calc" ? (
          <CalcView settings={settings} settingsPanel={settingsPanel} />
        ) : (
        <main className="layout">
          <section className="panel panel--settings" style={{ "--delay": "0.05s" } as React.CSSProperties}>
            {settingsPanel}
          </section>
          <section className="panel panel--attacker" style={{ "--delay": "0.1s" } as React.CSSProperties}>
            <AttackerPicker characters={CHARACTERS} value={attackerId} onChange={selectAttacker} />
          </section>
          <section className="panel panel--filters" style={{ "--delay": "0.15s" } as React.CSSProperties}>
            <Filters
              state={filter}
              onChange={setFilter}
              elements={elements}
              roles={roles}
              factions={factions}
              showEmptyCols={showEmptyCols}
              onToggleEmptyCols={() => setShowEmptyCols((v) => !v)}
              excludeSelfBuffs={excludeSelfBuffs}
              onToggleExcludeSelf={() => setExcludeSelfBuffs((v) => !v)}
              sortKeys={sortKeys}
              onClearSort={() => setSortKeys([])}
            />
          </section>
          <section className="panel panel--table" style={{ "--delay": "0.2s" } as React.CSSProperties}>
            <BuffTable
              rows={sorted}
              stats={visibleStats}
              attacker={attacker}
              settings={settings}
              aaAuto={aaAuto}
              sortKeys={sortKeys}
              onSort={(key, multi) => setSortKeys((k) => toggleSortKey(k, key, multi))}
              onOverride={setOverride}
            />
          </section>
        </main>
        )}
        <footer className="footer">
          <p>
            データは HoYoWiki / Game8 / wikiwiki 等を参照して手動で整理したものです。誤りがあれば
            <code>src/data/buffs/</code> の JSON を修正してください。各バフの参照元はセルの詳細に記載しています。
          </p>
        </footer>
      </div>
    </>
  );
}
