/**
 * Lock-outs (PLAN step 99b): what a power stops its user from doing for a
 * while. Plain JavaScript, no Foundry.
 *
 * Two outcome kinds give one:
 * - noReactions: "you cannot use reactions until the start of your next
 *   turn" (Cut the deck, Point out the flaw, Lecture on tactics);
 * - lockPower: "you cannot use Songs of power until the end of your next
 *   turn" (a Ruin of Songs of power, Morphic Surge, Silver Sentence).
 *
 * In Foundry a lock-out is a small temporary item on the user, with a
 * timer like a buff's (module/timers.mjs counts it down and removes it),
 * and flags.var-borg.lockout = { reactions, power } (power: the locked
 * power's item id). It is only given in combat: outside combat there are
 * no turns, and a power is used once until the next rest anyway.
 */

const SYSTEM = "var-borg";

/** The outcome kinds that give a lock-out. */
export const LOCKOUT_KINDS = Object.freeze(["noReactions", "lockPower"]);

/** The usual length when the entry names none: until the start of your next turn. */
export const LOCKOUT_DEFAULT_DURATION = Object.freeze({ kind: "startOfTurn", rounds: "1" });

/** The lock-out an item carries, or null. */
export function lockOf(item) {
  return item?.flags?.[SYSTEM]?.lockout ?? null;
}

/** The flags for a new lock-out item. */
export function lockoutFlags(kind, powerId = "") {
  return { reactions: kind === "noReactions", power: kind === "lockPower" ? String(powerId ?? "") : "" };
}

/**
 * Is this power locked?
 * @param {object[]} items  The user's items.
 * @param {string} powerId
 */
export function powerLocked(items, powerId) {
  if (!powerId) return false;
  return (items ?? []).some(item => lockOf(item)?.power === powerId);
}

/**
 * Are the user's reactions locked?
 * At the start of the user's turn, a lock that ends "at the start of your
 * next turn" no longer counts: the turn's reaction comes back as usual.
 * @param {object[]} items  The user's items.
 * @param {object} [options]
 * @param {boolean} [options.atTurnStart]
 */
export function reactionsLocked(items, { atTurnStart = false } = {}) {
  return (items ?? []).some(item => {
    if (!lockOf(item)?.reactions) return false;
    if (!atTurnStart) return true;
    return item.flags?.[SYSTEM]?.timer?.kind !== "startOfTurn";
  });
}
