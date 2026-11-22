/**
 * Relief on the flat map: plain maths, no Foundry.
 *
 * Raised and sunken ground (terrain Regions) are shown the way engraved maps
 * show hills: hachures (short strokes down the slope from each edge) and a
 * cast shadow, with the light from the top left.
 */

/** Where the light comes from: the top left, so shadows fall to the bottom right. */
export const SHADOW_DIRECTION = { x: Math.SQRT1_2, y: Math.SQRT1_2 };

/** The signed area of a polygon (flat x, y list): above 0 when it runs clockwise on screen (y down). */
export function signedArea(points) {
  let sum = 0;
  const count = points.length / 2;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    sum += points[i * 2] * points[j * 2 + 1] - points[j * 2] * points[i * 2 + 1];
  }
  return sum / 2;
}

/**
 * The edges of a polygon with the direction pointing out of the shape across
 * each (a unit vector), whichever way the polygon runs. For a hole, "out of
 * the shape" is into the hole, so pass `hole` to turn it round.
 * @returns {Array<{a: {x, y}, b: {x, y}, outward: {x, y}}>}
 */
export function edgesOutward(points, hole = false) {
  const clockwise = signedArea(points) > 0;
  const flip = (clockwise ? 1 : -1) * (hole ? -1 : 1);
  const edges = [];
  const count = points.length / 2;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const a = { x: points[i * 2], y: points[i * 2 + 1] };
    const b = { x: points[j * 2], y: points[j * 2 + 1] };
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    edges.push({ a, b, outward: { x: dy * flip, y: -dx * flip } });
  }
  return edges;
}

/** How much an edge faces away from the light (above 0) or toward it (below 0), from -1 to 1. */
export function awayFromLight(outward) {
  return outward.x * SHADOW_DIRECTION.x + outward.y * SHADOW_DIRECTION.y;
}

/**
 * Hachures along an edge: strokes from the edge in a direction, every
 * `spacing`, long and short in turn (as engravers drew them).
 * @returns {Array<[{x, y}, {x, y}]>}
 */
export function hachures(a, b, direction, length, spacing) {
  const edge = Math.hypot(b.x - a.x, b.y - a.y);
  const count = Math.floor(edge / Math.max(1, spacing));
  const strokes = [];
  for (let i = 0; i < count; i++) {
    const share = (i + 0.5) / count;
    const from = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
    const reach = length * (i % 2 ? 0.6 : 1);
    strokes.push([from, { x: from.x + direction.x * reach, y: from.y + direction.y * reach }]);
  }
  return strokes;
}

/** How long hachures are for a drop (in grid units), in squares: longer for bigger drops, within bounds. */
export function hachureLength(drop, gridDistance) {
  const squares = Math.abs(drop) / (gridDistance || 5);
  return Math.min(0.5, Math.max(0.12, squares * 0.12));
}
