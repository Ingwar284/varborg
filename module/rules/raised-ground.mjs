/**
 * Raised ground: plain maths, no Foundry (GAPS 338, 339).
 *
 * A Region with a top elevation above 0 is raised ground. A token on the
 * ground follows it as it moves: its elevation becomes the ground height of
 * each square it enters. Moves are never blocked (GAPS 338): stepping up 5
 * ft (one grid distance) or less is free; a higher step by a creature with a
 * climb speed is climbing, paid at that speed; without one the Dark Master
 * decides (Tested movement, GAPS 279). Stepping down is free (GAPS 339).
 * A token above the ground (flying, or lifted by hand) keeps its own height
 * as it moves, but never goes below the ground under it; it lands when its
 * movement is switched from flying (module/raised-ground.mjs). Nothing ends a
 * step below the ground on the token's own Level.
 */

/** Movement actions that keep their own elevation instead of following the ground. */
export const OFF_GROUND_ACTIONS = ["fly", "displace"];

/** A small tolerance for comparing elevations. */
const EPSILON = 1e-6;

/**
 * The elevation and action of each step of a move, following the ground.
 * @param {Array<{ground: number, elevation: number, action: string, moved: boolean, otherLevel?: boolean}>} steps
 *   Each step in order: the ground height there, the elevation and action
 *   Foundry planned, whether it moves across the map (not only up or down),
 *   and whether it is on another Level (Change Level: left as planned).
 * @param {object} start
 * @param {number} start.elevation  The token's elevation before the move.
 * @param {number} start.ground  The ground height where it starts.
 * @param {number} start.gridDistance  One square in feet (5): the free step.
 * @param {boolean} start.canClimb  Whether the creature has a climb speed.
 * @returns {Array<{elevation: number, action: string}>}
 */
export function followGround(steps, { elevation, ground, gridDistance, canClimb }) {
  // A token below the ground stands on it (one placed inside a block stands on its top).
  let current = Math.max(Number(elevation) || 0, ground);
  // Standing on the ground, or above it (flying, or lifted by hand): only a token on the ground follows it.
  let onGround = current <= ground + EPSILON;
  return steps.map(step => {
    let result;
    if (step.otherLevel) {
      // Onto another Level (Change Level): as Foundry planned.
      result = { elevation: step.elevation, action: step.action };
    } else if (!step.moved || OFF_GROUND_ACTIONS.includes(step.action) || !onGround) {
      // Only going up or down, flying, or already above the ground: its own height, never below the ground.
      result = { elevation: Math.max(step.elevation, step.ground), action: step.action };
    } else {
      // On the ground: onto the ground there; a high step is climbing for a creature that can climb.
      const rise = step.ground - current;
      const climbs = (rise > gridDistance + EPSILON) && canClimb;
      result = { elevation: step.ground, action: climbs ? "climb" : step.action };
    }
    current = result.elevation;
    // Reaching ground as high as it is (a raised token walking onto a ledge), it stands on it from then on.
    if (!step.otherLevel) onGround = current <= step.ground + EPSILON;
    return result;
  });
}

/** Whether a movement action keeps a token off the ground (flying, or placed by the Dark Master). */
export function offGround(action) {
  return OFF_GROUND_ACTIONS.includes(action);
}

/**
 * What one step costs in distance on raised ground. Walking, crawling and
 * swimming up or down a step cost only the distance across the map (the
 * height is free); climbing and flying are measured with the height. No
 * step is ever blocked (GAPS 338).
 * @param {object} step
 * @param {string} step.action
 * @param {number} step.distance  Foundry's measured distance, with the height.
 * @param {number} step.flatDistance  The distance across the map only.
 * @param {number} step.fromElevation
 * @param {number} step.toElevation
 * @param {number} step.toGround  The ground height where the step ends.
 */
export function groundStepDistance({ action, distance, flatDistance, fromElevation, toElevation }) {
  if (OFF_GROUND_ACTIONS.includes(action) || action === "climb") return distance;
  if (Math.abs(toElevation - fromElevation) > EPSILON) return flatDistance;
  return distance;
}
