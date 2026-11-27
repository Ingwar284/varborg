/**
 * Hazards and traps (actor type "hazard", PLAN step 96, GAPS 347).
 *
 * A hazard is placed on the map as a token with a trigger area. A creature
 * entering the area sets it off. It may be spotted (a passive Presence
 * test), defended against (Agility DR12 by default, results as lingering
 * areas, GAPS 284) and disabled (its own ability, DR and method).
 *
 * Plain maths, no Foundry.
 */

import { ABILITIES } from "./abilities.mjs";
import { DR_TABLE } from "./test-roll.mjs";

/** How often a hazard can go off. */
export const HAZARD_FREQUENCIES = ["entry", "once", "round", "day"];

/** What happens to the hazard's token after it goes off. */
export const HAZARD_AFTER = ["stay", "show", "remove"];

/**
 * The trigger area's shape: a square of tiles, a circle (radius), or a
 * line, which runs from the hazard's tile the way its token is turned and
 * is 5' wide (rules: Areas of Effect, Line).
 */
export const HAZARD_SHAPES = ["square", "circle", "line"];

/** The defaults (GAPS 347): spot Presence DR14 (the Bear trap's), defend Agility DR12, disable Agility DR12. */
export const HAZARD_DEFAULTS = Object.freeze({
  spot: Object.freeze({ ability: "presence", dr: 14 }),
  defend: Object.freeze({ ability: "agility", dr: 12 }),
  disable: Object.freeze({ ability: "agility", dr: 12 })
});

/** The abilities a hazard test can use. */
export const HAZARD_ABILITIES = ABILITIES;

/** The DRs a hazard test can use. */
export const HAZARD_DRS = DR_TABLE;

/**
 * Whether the hazard can go off now.
 * @param {object} hazard
 * @param {string} hazard.frequency     One of HAZARD_FREQUENCIES.
 * @param {boolean} [hazard.disabled]   A disabled hazard never goes off.
 * @param {object} [state]              What it remembers of its last time.
 * @param {boolean} [state.sprung]      It went off ("once").
 * @param {string} [state.round]        The combat round it last went off in, as "combatId.round".
 * @param {number} [state.day]          The calendar day it last went off on.
 * @param {object} now
 * @param {string|null} [now.round]     This combat round, as "combatId.round"; null outside combat.
 * @param {number} [now.day]            Today's calendar day.
 * @returns {boolean}
 */
export function hazardMayTrigger({ frequency, disabled = false }, state = {}, now = {}) {
  if (disabled) return false;
  switch (frequency) {
    case "once": return !state.sprung;
    // Outside combat there are no rounds: it goes off each time.
    case "round": return !now.round || state.round !== now.round;
    case "day": return state.day === undefined || state.day === null || state.day !== now.day;
    // "entry": each time a creature enters (no more than once per turn per creature, handled by the area).
    default: return true;
  }
}

/**
 * The trigger area's size in feet, for drawing it.
 * @param {string} shape  "square", "circle" or "line".
 * @param {number} size   A square's side, a circle's radius or a line's length, in feet.
 * @param {number} [gridFeet=5]  One grid tile.
 * @returns {{shape: string, feet: number}}  At least one tile.
 */
export function hazardAreaFeet(shape, size, gridFeet = 5) {
  const feet = Math.max(gridFeet, Number(size) || 0);
  return { shape: HAZARD_SHAPES.includes(shape) ? shape : "square", feet };
}

/**
 * What an attempt to disable a hazard does (GAPS 347): Triumph or Success
 * disables it, Failure does nothing (they may try again), Ruin sets it
 * off on the one trying.
 * @param {string} tier  "triumph", "success", "failure" or "ruin".
 * @returns {"disabled"|"nothing"|"setOff"}
 */
export function disableOutcome(tier) {
  switch (tier) {
    case "triumph":
    case "success": return "disabled";
    case "failure": return "nothing";
    case "ruin": return "setOff";
  }
  throw new RangeError(`Unknown tier ${tier}`);
}

/**
 * Passive spotting (GAPS 347): a Triumph or Success on the secret
 * Presence test spots the hazard.
 * @param {string} tier
 */
export function spotsHazard(tier) {
  return tier === "triumph" || tier === "success";
}

/**
 * Whether a character still gets a secret Spot test against this hazard:
 * only while it is hidden and working, and only once per character.
 * @param {{hidden: boolean, disabled: boolean}} hazard
 * @param {string[]} checked  The actors that already tested.
 * @param {string} actorId
 */
export function needsSpotTest({ hidden, disabled }, checked, actorId) {
  return Boolean(hidden) && !disabled && !(checked ?? []).includes(actorId);
}

/**
 * Whether a character is asked before stepping into a hazard: once it is
 * revealed (shown on the map) and still working (GAPS 347).
 * @param {{hidden: boolean, disabled: boolean}} hazard
 */
export function asksBeforeEntering({ hidden, disabled }) {
  return !hidden && !disabled;
}
