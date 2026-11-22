/**
 * Lasting marks on a token: shown on the ground around it for as long as a
 * state lasts. Plain JavaScript, no Foundry, so it can be tested on its
 * own. Purely for show: no rules here.
 *
 * - Cover (taken on the map, or a raised shield): a still steel-grey
 *   half-ring over the token; thin for light cover, thick for heavy.
 * - Sustaining a power or spell: a dashed ring that turns slowly, ember
 *   orange for a power, pale blue for a spell (the cast colours).
 * - Persistent damage: a soft glow at the token's edge in the damage's
 *   colour; fire flickers a little.
 *
 * Drawn by module/canvas/token.mjs; kept up to date by
 * module/token-animations.mjs.
 */

import { PERSISTENT_TYPES } from "../rules/persistent.mjs";

/** The colour of each mark (0xRRGGBB). */
export const MARK_COLOUR = {
  cover: 0xc4d0da,
  power: 0xe8873a,
  spell: 0x9fb8ff,
  fire: 0xff3018,
  bleed: 0xa01828,
  acid: 0xb4e03c,
  poison: 0x6fae4a,
  bludgeoning: 0x9c8a74,
  piercing: 0xc8ced6,
  slashing: 0xd8d0c0,
  cold: 0x8fd8ff,
  electricity: 0xfff04a,
  sonic: 0xd9b3ff,
  force: 0x6a7dff,
  light: 0xfff2c0,
  dark: 0x5a2a7a,
  spirit: 0x9ff0e0,
  mental: 0xe060c0
};

/** The persistent damage types, in the order their glows are drawn. */
const PERSISTENT_ORDER = PERSISTENT_TYPES;

/** One full turn of a sustaining ring, in milliseconds. */
export const SUSTAIN_TURN_MS = 12000;

/**
 * The cover a mark shows, from the cover's DR bonus (2 light, 4 heavy).
 * @param {number} dr
 * @returns {"light"|"heavy"|null}
 */
export function coverLevel(dr) {
  if (dr >= 4) return "heavy";
  if (dr > 0) return "light";
  return null;
}

/**
 * The marks a token shows.
 * @param {object} state
 * @param {number} [state.coverDr]          The better of cover taken and a raised shield.
 * @param {string[]} [state.sustaining]     The item types being sustained ("power", "spell").
 * @param {string[]} [state.persistent]     The persistent damage types on it.
 * @returns {{cover: "light"|"heavy"|null, sustain: string[], persistent: string[]}}
 *   Each kind once, in a fixed order.
 */
export function lastingMarks({ coverDr = 0, sustaining = [], persistent = [] } = {}) {
  return {
    cover: coverLevel(coverDr),
    sustain: ["power", "spell"].filter(kind => sustaining.includes(kind)),
    persistent: PERSISTENT_ORDER.filter(type => persistent.includes(type))
  };
}

/** Whether there are any marks to show. */
export function hasMarks(marks) {
  return Boolean(marks?.cover || marks?.sustain.length || marks?.persistent.length);
}

/** Whether the marks move, so they need redrawing every frame. */
export function marksMove(marks) {
  return Boolean(marks?.sustain.length || marks?.persistent.includes("fire"));
}

/**
 * How far a sustaining ring has turned, in radians.
 * @param {number} ms  Time in milliseconds.
 */
export function sustainAngle(ms) {
  return ((ms % SUSTAIN_TURN_MS) / SUSTAIN_TURN_MS) * 2 * Math.PI;
}

/**
 * How bright a fire glow is at a time: a gentle uneven flicker, 0.7 to 1.
 * @param {number} ms  Time in milliseconds.
 */
export function fireFlicker(ms) {
  const wave = 0.6 * Math.sin(ms * 0.011) + 0.4 * Math.sin(ms * 0.029 + 1.3);
  return 0.85 + 0.15 * wave;
}
