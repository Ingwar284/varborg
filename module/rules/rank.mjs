/**
 * Rank and Hardened foes (GAPS 353). Plain JavaScript, no Foundry, so it
 * can be tested on its own.
 *
 * Designer's rulings (27 November 2026):
 * - A character counts how many times it has improved (rules 2.8). Every
 *   five improvements is a rank: 0–4 Rookie, 5–9 Novice, 10–14
 *   Experienced, 15–19 Veteran, 20 or more Legend.
 * - A foe or NPC can be marked Hardened. Its HP and damage are multiplied
 *   by the multiplier of a rank, and characters defend against it, or test
 *   against its gloom abilities, with Bane. Rookie ×1.5, Novice ×2,
 *   Experienced ×2.5, Veteran ×3, Legend ×3.5 (from the balance
 *   simulation: ×2 at 5 improvements and ×2.5 at 10 brought back the
 *   danger fresh characters face).
 * - Damage uses the rank of the character it hits, so a fresh character
 *   who joins a veteran party is not crushed. HP uses the party's average
 *   number of improvements (rounded down), taken when the box is ticked.
 * - Provisional: multiplied HP and damage are rounded down, and never
 *   below 1 when there was any.
 */

export const RANKS = ["rookie", "novice", "experienced", "veteran", "legend"];

/** Improvements per rank. */
export const IMPROVEMENTS_PER_RANK = 5;

/** The Hardened multiplier at each rank. */
export const HARDENED_MULTIPLIERS = { rookie: 1.5, novice: 2, experienced: 2.5, veteran: 3, legend: 3.5 };

/** A count of improvements made safe: a whole number, 0 or more. */
export function cleanImprovements(count) {
  const n = Math.floor(Number(count));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The rank for a number of improvements.
 * @param {number} improvements
 * @returns {string} One of RANKS.
 */
export function rankFor(improvements) {
  const step = Math.floor(cleanImprovements(improvements) / IMPROVEMENTS_PER_RANK);
  return RANKS[Math.min(step, RANKS.length - 1)];
}

/** How many more improvements reach the next rank, or null at the top. */
export function toNextRank(improvements) {
  const n = cleanImprovements(improvements);
  if (rankFor(n) === RANKS.at(-1)) return null;
  return IMPROVEMENTS_PER_RANK - (n % IMPROVEMENTS_PER_RANK);
}

/** The Hardened multiplier for a number of improvements. */
export function hardenedMultiplier(improvements) {
  return HARDENED_MULTIPLIERS[rankFor(improvements)];
}

/**
 * The party's average number of improvements, rounded down; 0 with no one.
 * @param {number[]} counts
 */
export function averageImprovements(counts) {
  const list = (counts ?? []).map(cleanImprovements);
  if (!list.length) return 0;
  return Math.floor(list.reduce((sum, n) => sum + n, 0) / list.length);
}

/**
 * A number times the multiplier, rounded down, never below 1 when it was
 * above 0 (provisional).
 */
export function multiplied(value, multiplier) {
  const n = Number(value) || 0;
  if (n <= 0) return 0;
  return Math.max(1, Math.floor(n * multiplier));
}

/**
 * HP when the Hardened box is ticked.
 * @param {{value: number, max: number}} hp  HP before.
 * @param {number} multiplier
 * @returns {{value: number, max: number}}
 */
export function hardenHp({ value, max }, multiplier) {
  return { max: multiplied(max, multiplier), value: multiplied(value, multiplier) };
}

/**
 * HP when the Hardened box is unticked: max HP goes back to what it was,
 * and HP keeps the same share of it (rounded up, so a living foe stays alive).
 * @param {{value: number, max: number}} hp  Hardened HP now.
 * @param {number} baseMax  Max HP before it was hardened.
 * @returns {{value: number, max: number}}
 */
export function unhardenHp({ value, max }, baseMax) {
  const base = Math.max(0, Number(baseMax) || 0);
  if (!(max > 0) || value <= 0) return { max: base, value: 0 };
  return { max: base, value: Math.min(base, Math.ceil(value * base / max)) };
}
