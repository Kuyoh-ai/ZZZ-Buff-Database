/**
 * サンブリンガーの「燼痕 / 燼滅」の定数。式と出典は src/data/formula.md §3。
 * 対象スキルが与えた実ダメージの一定割合が「燼痕」として蓄積され、「燼滅」で同量の HP を直接減らす。
 * ダメージ計算ビューでは蓄積・精算のタイミングは見ず、蓄積させた行動のダメージ値に燼痕の分を上乗せする(2026-12-07 ユーザー指示)。
 * スキルは skills JSON の heading(生の見出し)で照合する(スキル id は位置依存で、再生成時にずれるため)。validate-data が存在を検証する。
 */
export interface CinderConfig {
  /** 対象スキルの見出し(実ダメージの rate 分を蓄積) */
  headings: string[];
  /** 対象スキルの蓄積率(0.6 = 60%) */
  rate: number;
  /** 「重傷」の行(label がこの値)の蓄積率 */
  grievousLabel: string;
  grievousRate: number;
  /** M2: 対象外のスキルの鋭撃ダメージも otherRate 分を蓄積。蓄積量アップ +bonus */
  m2: { otherRate: number; bonus: number };
  /** M4: requires のスキルを使った後、targets のいずれか 1 回の蓄積量アップが追加で +bonus(1 回のみ) */
  m4: { bonus: number; requires: string; targets: string[] };
  /** M6: heading のスキルが蓄積させた燼痕の extra 分を追加で蓄積 */
  m6: { heading: string; extra: number };
  sourceUrl: string;
}

export const CINDER: Record<string, CinderConfig> = {
  sunbringer: {
    headings: [
      "通常攻撃：旗を手に・集刃",
      "強化特殊スキル：焼ける夜・永夜の終焉",
      "強化特殊スキル：導く灯火・永遠の篝火",
      "終結スキル：「この歩みは、未来へ進む」",
      "終結スキル：「この願い、万象を再構せん」",
    ],
    rate: 0.6,
    grievousLabel: "重傷",
    grievousRate: 0.4,
    m2: { otherRate: 0.3, bonus: 0.35 },
    m4: {
      bonus: 0.65,
      requires: "通常攻撃：旗を手に・集刃",
      targets: ["強化特殊スキル：導く灯火・永遠の篝火", "終結スキル：「この願い、万象を再構せん」"],
    },
    m6: { heading: "終結スキル：「この願い、万象を再構せん」", extra: 0.8 },
    sourceUrl: "https://wiki.hoyolab.com/pc/zzz/entry/1227",
  },
};
