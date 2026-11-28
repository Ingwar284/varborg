/**
 * Pushes and pulls (PLAN step 99d): a power moves its target straight away
 * from its user ("pushed 10' away") or toward its user ("you pull the
 * enemy toward you"). Plain JavaScript, no Foundry.
 *
 * An outcome entry of kind "push" holds the distance in feet as its
 * amount: "10" pushes 10', "-10" pulls 10'. A pull stops beside the user
 * instead of passing through. In Foundry the token moves by itself when
 * the card is posted, stops before a wall, and goes back if Fortune takes
 * the result away (module/outcomes.mjs). Pushes on another creature's
 * turn cost no Move actions (GAPS 280).
 */

/** The feet an entry's amount gives: positive pushes, negative pulls; 0 when unreadable. */
export function pushFeet(amount) {
  const value = Number(String(amount ?? "").trim());
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

/** Is an amount a valid push or pull: a whole number of feet, not 0? */
export function isPushAmount(amount) {
  return /^\s*-?\d+\s*$/.test(String(amount ?? "")) && pushFeet(amount) !== 0;
}

/**
 * Where a pushed or pulled creature's centre goes, and the points on the
 * way (every half square), so the mover can stop before a wall.
 * @param {{x: number, y: number}} from  The user's centre.
 * @param {{x: number, y: number}} to    The target's centre.
 * @param {number} feet       Positive pushes, negative pulls.
 * @param {object} grid
 * @param {number} grid.size      Pixels per square.
 * @param {number} grid.distance  Feet per square.
 * @param {number} [gap]  For a pull: the closest the centres may come, in
 *   pixels (half of both creatures' widths); the pull stops there.
 * @returns {{x: number, y: number}[]}  The points along the way; the last
 *   is the end. Empty when nothing moves.
 */
export function pushPath(from, to, feet, { size, distance }, gap = 0) {
  if (!feet || !(size > 0) || !(distance > 0)) return [];
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const apart = Math.hypot(dx, dy);
  // On the same spot there is no "away": nothing moves.
  if (apart < 1e-6) return [];
  const ux = dx / apart;
  const uy = dy / apart;
  let pixels = Math.abs(feet) / distance * size;
  const sign = feet > 0 ? 1 : -1;
  // A pull never brings it closer than the gap, nor past the user.
  if (sign < 0) pixels = Math.min(pixels, Math.max(0, apart - gap));
  if (pixels < 1e-6) return [];
  const step = size / 2;
  const points = [];
  for (let done = Math.min(step, pixels); ; done = Math.min(done + step, pixels)) {
    points.push({ x: to.x + sign * ux * done, y: to.y + sign * uy * done });
    if (done >= pixels) break;
  }
  return points;
}
