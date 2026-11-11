import { z } from "zod";
import { RES_ELEMENTS } from "./calcSchema";

/** スキル倍率データ(src/data/skills/<characterId>.json)のスキーマ。scripts/fetch-agent-skills.py が HoYoWiki から生成する */

/** スキル種別(見出し「種別：名前」の接頭辞から判定。接頭辞が無い場合はタブ名で判定) */
export const SKILL_KINDS = [
  "basic",
  "dash",
  "dodge_counter",
  "special",
  "ex_special",
  "chain",
  "ultimate",
  "quick_assist",
  "parry_assist",
  "evasive_assist",
  "assist_followup",
  "core",
  "other",
] as const;
export type SkillKind = (typeof SKILL_KINDS)[number];

/** Lv.1〜16 の倍率(%)。ソースに値が無い(「確認中」)レベルは null */
const lv16 = z.array(z.number().nonnegative().nullable()).length(16);

export const SkillRowSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+_s\d{2,3}$/),
  /** タブ名(通常攻撃/回避/支援スキル/特殊スキル/連携スキル/コアスキル) */
  group: z.string().min(1),
  /** サブスキルの見出し(例: 通常攻撃：風花)。無ければ空文字 */
  heading: z.string(),
  kind: z.enum(SKILL_KINDS),
  /** 表示用ラベル(rawLabel から「ダメージ倍率」を除いたもの) */
  label: z.string().min(1),
  rawLabel: z.string().min(1),
  /** ダメージ倍率(%) Lv.1〜16 */
  dmg: lv16.refine((a) => a.some((v) => v !== null), { message: "dmg must have at least one non-null value" }),
  /** ブレイク倍率(%) Lv.1〜16。対応する行が無ければ省略 */
  daze: lv16.optional(),
  elementHint: z.enum(RES_ELEMENTS).optional(),
  /** 等差数列への当てはめで補正した転記ミス(元の文字列と補正後の値) */
  corrected: z.array(z.object({ lv: z.number().int().min(1).max(16), from: z.string(), to: z.number() })).optional(),
  note: z.string().optional(),
});
export type SkillRow = z.infer<typeof SkillRowSchema>;

export const AgentSkillsSchema = z.object({
  characterId: z.string().regex(/^[a-z0-9_]+$/),
  nameJa: z.string().min(1),
  entryId: z.string().regex(/^\d+$/),
  sourceUrl: z.string().url(),
  skills: z.array(SkillRowSchema).min(1),
});
export type AgentSkills = z.infer<typeof AgentSkillsSchema>;
