import type { AttackType } from "../lib/damage";

/** ダメージ計算ビューの小物(攻撃種別の選択肢、ID 生成、数値の表示) */

export const ATTACK_TYPE_OPTIONS: { id: AttackType; label: string }[] = [
  { id: "generic", label: "汎用(種別限定バフなし)" },
  { id: "basic", label: "通常攻撃" },
  { id: "dash", label: "ダッシュ攻撃" },
  { id: "ex", label: "強化特殊スキル" },
  { id: "chain", label: "連携スキル" },
  { id: "ult", label: "終結スキル" },
  { id: "assist", label: "支援攻撃" },
  { id: "aftershock", label: "追加攻撃" },
];

/** 英小文字と数字だけの短い ID(パーティ / カスタムエージェント / 行) */
export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** ダメージ値の表示(整数、3 桁区切り) */
export function fmtDmg(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("ja-JP");
}

export function fmtPct(n: number | null | undefined, d = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${n.toFixed(d)}%`;
}
