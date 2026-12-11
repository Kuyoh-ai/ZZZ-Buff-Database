import { z } from "zod";
import { STAT_KEYS, STAT_BY_KEY } from "./stats";

export const ElementSchema = z.enum(["physical", "fire", "ice", "electric", "ether", "auric_ink", "wind", "lumiflux"]);
export const RoleSchema = z.enum(["attack", "stun", "anomaly", "support", "defense", "rupture", "armorer"]);

export const CharacterSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  nameJa: z.string().min(1),
  nameEn: z.string().min(1),
  rarity: z.enum(["S", "A"]),
  element: ElementSchema,
  subElement: ElementSchema.optional(),
  role: RoleSchema,
  assist: z.enum(["parry", "evasive"]),
  faction: z.string().min(1),
  wengine: z.object({ nameJa: z.string(), nameEn: z.string() }),
  releaseVersion: z.string().regex(/^\d+\.\d+$/),
  hasPotential: z.boolean().optional(),
  abloomApScaling: z.boolean().optional(),
  turbulence: z.boolean().optional(),
  additionalAbility: z
    .object({
      name: z.string(),
      condition: z.string(),
      conditionShort: z.string(),
      activation: z
        .object({
          sameElement: z.boolean().optional(),
          sameFaction: z.boolean().optional(),
          roles: z.array(RoleSchema).optional(),
          parrySupport: z.boolean().optional(),
          potentialRoles: z.array(RoleSchema).optional(),
        })
        .optional(),
      sourceUrl: z.string().url(),
    })
    .optional(),
  sourceUrl: z.string().url(),
});

const num = z.number().nullable().optional();

export const BUFF_SOURCE_KINDS = ["core", "additional", "mindscape", "wengine", "potential", "skill"] as const;

export const BuffSourceSchema = z.object({
  kind: z.enum(BUFF_SOURCE_KINDS),
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).optional(),
});

/** name に残してはいけない出所の接頭辞(表示時に source から付けるため) */
export const SOURCE_PREFIX_IN_NAME = /^(?:コアパッシブ|コアスキル|追加能力|心象映画|M[1-6]|ポテンシャル|専用音動機|音動機)|[(（](?:コアスキル|追加能力|専用音動機|M[1-6])[)）]/;

/** values で最初に値(null 以外)を持つ心象映画の段階。base 以外に無ければ null */
export function firstMindscapeLevel(values: Record<string, number | null | undefined>): number | null {
  for (let i = 1; i <= 6; i++) {
    const v = values[`m${i}`];
    if (v !== undefined && v !== null) return i;
  }
  return null;
}

export const BuffSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/),
    name: z.string().min(1),
    source: BuffSourceSchema,
    stat: z.string().refine((s) => STAT_KEYS.includes(s), { message: "unknown stat key" }),
    element: ElementSchema.optional(),
    target: z.enum(["self", "team", "enemy", "next_swap_in", "active", "bench"]),
    modes: z.array(z.enum(["direct", "anomaly", "abloom", "disorder", "grievous", "turbulence"])).nonempty().optional(),
    scale: z
      .object({
        stat: z.enum(["anomaly_proficiency", "anomaly_mastery", "crit_rate", "crit_dmg", "atk", "hp", "def"]),
        per: z.number().positive(),
        from: z.number().nonnegative().optional(),
        cap: z.number().positive().optional(),
      })
      .optional(),
    condition: z
      .object({
        elements: z.array(ElementSchema).optional(),
        factions: z.array(z.string()).optional(),
        roles: z.array(RoleSchema).optional(),
        excludeSelf: z.boolean().optional(),
      })
      .optional(),
    values: z.object({ base: z.number(), m1: num, m2: num, m3: num, m4: num, m5: num, m6: num }),
    wengine: z.object({ p1: z.number(), p2: z.number(), p3: z.number(), p4: z.number(), p5: z.number() }).optional(),
    potential: z.object({ t1: num, t2: num, t3: num, t4: num, t5: num, t6: num }).optional(),
    maxStacks: z.number().int().positive().optional(),
    duration: z.string().optional(),
    note: z.string().optional(),
    sourceUrl: z.string().url(),
  })
  .superRefine((b, ctx) => {
    if (STAT_BY_KEY[b.stat]?.elemental && !b.element) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `stat ${b.stat} requires element` });
    }
    // 出所(source)とフィールドの整合
    const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["source"], message });
    const { kind, level } = b.source;
    if (kind === "mindscape") {
      const first = firstMindscapeLevel(b.values);
      if (level === undefined) issue("source.kind = mindscape requires level");
      else if (b.values.base !== 0 || first !== level) issue(`mindscape level ${level} must match values (base must be 0 and m${level} the first stage with a value; got base ${b.values.base}, first m${first})`);
    } else if (level !== undefined) {
      issue(`source.level is only for mindscape (kind = ${kind})`);
    }
    if (kind === "potential" && !b.potential) issue("source.kind = potential requires potential values");
    if ((kind === "wengine") !== !!b.wengine) issue(kind === "wengine" ? "source.kind = wengine requires wengine values" : `wengine values require source.kind = wengine (got ${kind})`);
    if (SOURCE_PREFIX_IN_NAME.test(b.name)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["name"], message: `name must not contain the source prefix (it is generated from source): ${b.name}` });
    }
  });

export const CharacterBuffsSchema = z.object({
  characterId: z.string(),
  buffs: z.array(BuffSchema),
});
