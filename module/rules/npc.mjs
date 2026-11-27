/**
 * NPCs (actor type "npc", step 95, GAPS 343–346). Plain rules maths, no
 * Foundry.
 *
 * An NPC has a description, personality traits, and sometimes a physical
 * mark or an idiosyncrasy: less often than a character, who always has
 * both (GAPS 343).
 */

/** The Details fields an NPC has (no call to adventure, no history). */
export const NPC_DETAIL_FIELDS = ["personality", "physicalMark", "idiosyncrasy"];

/** The fields a new NPC only gets on a lucky d6 (GAPS 343). */
export const NPC_CHANCE_FIELDS = ["physicalMark", "idiosyncrasy"];

/** The chance of each: a d6 of 1–2, so 1 in 3 (GAPS 343). */
export const NPC_DETAIL_CHANCE = { die: 6, max: 2 };

/**
 * Whether a new NPC gets a physical mark (or an idiosyncrasy) on this d6.
 * @param {number} roll  The d6, 1 … 6.
 * @returns {boolean}
 */
export function npcGetsDetail(roll) {
  return Number.isInteger(roll) && roll >= 1 && roll <= NPC_DETAIL_CHANCE.max;
}

/**
 * Affinity towards the party (GAPS 344): 2d6, rolled once when the NPC is
 * made, or set by the Dark Master. Each band has a name and a meaning
 * (VARBORG.Npc.Affinity.<key> and <key>Hint).
 */
export const AFFINITY_MIN = 2;
export const AFFINITY_MAX = 12;
export const AFFINITY_FORMULA = "2d6";

/** The five bands, lowest first. */
export const AFFINITY_BANDS = [
  { key: "kill", min: 2, max: 3 },
  { key: "angered", min: 4, max: 6 },
  { key: "indifferent", min: 7, max: 8 },
  { key: "almostFriendly", min: 9, max: 10 },
  { key: "helpful", min: 11, max: 12 }
];

/**
 * The band an affinity falls in. A number outside 2 … 12 is held to the
 * nearest end; anything not a number is Indifferent.
 * @param {number} affinity
 * @returns {{key: string, min: number, max: number}}
 */
export function affinityBand(affinity) {
  if (!Number.isFinite(affinity)) return AFFINITY_BANDS.find(band => band.key === "indifferent");
  const value = Math.min(AFFINITY_MAX, Math.max(AFFINITY_MIN, Math.round(affinity)));
  return AFFINITY_BANDS.find(band => value >= band.min && value <= band.max);
}

/**
 * A foe dropped on an NPC sheet gives the NPC its statistics (GAPS 346):
 * these fields of the foe's data, copied over the NPC's. Its name, art,
 * description, details, affinity, silver and loot are the NPC's own.
 */
export const FOE_STAT_FIELDS = ["tier", "category", "hp", "morale", "armour", "armourName", "initiative", "mook", "movement"];

/** The item types that are a foe's attacks (weapons), gloom abilities (powers) and passives (feats). */
export const FOE_STAT_ITEM_TYPES = ["weapon", "power", "feat"];

/**
 * The update that gives an NPC a foe's statistics.
 * @param {object} foeSystem  The foe's system data (its source, as plain data).
 * @returns {object}  Such as { "system.tier": "strong", "system.hp": { value: 12, max: 12 } }.
 */
export function foeStatsUpdate(foeSystem) {
  const update = {};
  for (const field of FOE_STAT_FIELDS) {
    if (foeSystem?.[field] === undefined) continue;
    update[`system.${field}`] = structuredClone(foeSystem[field]);
  }
  return update;
}
