/**
 * The distance between two tokens' centres, in feet, counting their
 * elevation (playtest feedback: the range finder ignored height). Foundry
 * measures the height the same way its ruler does, with the scene's own
 * diagonal rule, so a token 10 ft up and 10 ft away is as far as the ruler
 * says. The edge-to-edge rounding is in module/rules/movement.mjs.
 */

/**
 * @param {Token|{x: number, y: number}} one  A token, or a point on the map.
 * @param {Token|{x: number, y: number}} two
 * @param {object} [options]
 * @param {number} [options.elevationA]  The first's height, when it is a point.
 * @param {number} [options.elevationB]  The second's height, when it is a point.
 * @returns {number}
 */
export function centreFeet(one, two, { elevationA, elevationB } = {}) {
  const a = waypoint(one, elevationA);
  const b = waypoint(two, elevationB);
  return canvas.grid.measurePath([a, b]).distance;
}

function waypoint(thing, elevation) {
  const point = thing?.center ?? thing;
  const height = Number(elevation ?? thing?.document?.elevation ?? 0) || 0;
  return { x: point.x, y: point.y, elevation: height };
}
