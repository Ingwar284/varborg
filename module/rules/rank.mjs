/**
 * Rank (GAPS 353). Plain JavaScript, no Foundry, so it can be tested on its
 * own.
 *
 * Designer's rulings (27 and 28 November 2026):
 * - A character counts how many times it has improved (rules 2.8). Every
 *   five improvements is a rank: 0–4 Rookie, 5–9 Novice, 10–14
 *   Experienced, 15–19 Veteran, 20 or more Legend.
 * - Only the Dark Master changes the count by hand; the Improve button
 *   adds one.
 * - The rank is a record of progress; no rule reads it. (Hardened foes,
 *   whose damage grew with it, were removed on 28 November 2026 in favour
 *   of a harder HP roll when improving.)
 */

export const RANKS = ["rookie", "novice", "experienced", "veteran", "legend"];

/** Improvements per rank. */
export const IMPROVEMENTS_PER_RANK = 5;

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
