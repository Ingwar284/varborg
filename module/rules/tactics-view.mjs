/**
 * The tactics view: plain maths, no Foundry.
 *
 * The map is turned 45° and squashed to half its height, giving a diamond
 * board. The result is scaled up slightly so that a step along either map
 * axis keeps its length on screen: the canvas zoom level then means the same
 * thing with the view on or off.
 */

/** How much the board is squashed vertically (0.5 = classic 2:1 diamond). */
export const SQUASH = 0.5;

/** The turn of the board, in radians (before any quarter turns). */
export const TURN = Math.PI / 4;

/** How many quarter turns the board is turned by (0 to 3), set by the rotate buttons. */
let quarters = 0;

/** Turn the board to a number of quarter turns (any whole number; kept to 0 to 3). */
export function setQuarters(count) {
  quarters = ((Math.round(Number(count) || 0) % 4) + 4) % 4;
  return quarters;
}

/** The board's quarter turns now (0 to 3). */
export function getQuarters() {
  return quarters;
}

/** An extra turn, in radians, while the board is turning smoothly from one quarter to the next. */
let extraTurn = 0;

/** Set the extra turn of a smooth turn in progress (0 when still). */
export function setExtraTurn(radians) {
  extraTurn = Number(radians) || 0;
}

/** The board's whole turn now, in radians: the tilt, its quarter turns and any turn in progress. */
export function currentTurn() {
  return TURN + quarters * Math.PI / 2 + extraTurn;
}

/** How far a smooth turn has come (0 to 1) after a share of its time: easing in and out. */
export function easeTurn(share) {
  const t = Math.max(0, Math.min(1, share));
  return t * t * (3 - 2 * t);
}

/**
 * The tactics matrix as { a, b, c, d } (screen x = a·x + c·y, screen y = b·x + d·y).
 * Both columns have length 1, so the zoom level is unchanged.
 */
export function tacticsMatrix(squash = SQUASH, turn = currentTurn()) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  // Squash after turning: [1 0; 0 squash] · [cos −sin; sin cos].
  let a = cos, c = -sin, b = squash * sin, d = squash * cos;
  const k = 1 / Math.hypot(a, b);
  a *= k; b *= k; c *= k; d *= k;
  return { a, b, c, d };
}

/**
 * The matrix as the rotation and skew of a PIXI transform whose scale is 1.
 * PIXI builds a = cos(r + skewY), b = sin(r + skewY),
 * c = −sin(r − skewX), d = cos(r − skewX).
 */
export function tacticsTransform(squash = SQUASH, turn = currentTurn()) {
  const { a, b, c, d } = tacticsMatrix(squash, turn);
  const first = Math.atan2(b, a);      // r + skewY
  const second = Math.atan2(-c, d);    // r − skewX
  const rotation = (first + second) / 2;
  return { rotation, skewX: rotation - second, skewY: first - rotation };
}

/** A map point (relative to the view centre) to the screen, before zoom. */
export function toScreen({ x, y }, m = tacticsMatrix()) {
  return { x: m.a * x + m.c * y, y: m.b * x + m.d * y };
}

/** A screen offset (before zoom) back to a map offset. */
export function toMap({ x, y }, m = tacticsMatrix()) {
  const det = m.a * m.d - m.b * m.c;
  return { x: (m.d * x - m.c * y) / det, y: (-m.b * x + m.a * y) / det };
}

/** The map direction that points straight up the screen, length 1 on screen. */
export function screenUp(m = tacticsMatrix()) {
  return toMap({ x: 0, y: -1 }, m);
}

/**
 * The back-to-front order of a point on the board: things with a larger key
 * are nearer the viewer and are drawn on top.
 */
export function depthKey({ x, y }, m = tacticsMatrix()) {
  return toScreen({ x, y }, m).y;
}

/* -------------------------------------------- */
/*  Figures: standees and pegs (step 2)         */
/* -------------------------------------------- */

/** The ways a token can stand in the tactics view. */
export const FIGURES = ["standee", "peg"];

/** A token's own choice ("" = the world default) and the world default, to the figure it shows. */
export function figureFor(own, worldDefault) {
  if (FIGURES.includes(own)) return own;
  return FIGURES.includes(worldDefault) ? worldDefault : "standee";
}

/**
 * A peg is the flat token as a coin lying on the board: its picture is cut
 * round, a little smaller than its square, raised on an edge this thick
 * (both in token widths).
 */
export const COIN_SIZE = 0.9;
export const COIN_THICKNESS = 0.12;

/** How high one unit of elevation lifts a figure, in grid squares per grid distance (5 ft → half a square). */
export const LIFT_PER_SQUARE = 0.5;

/** How far up the screen something is lifted, in map pixels, for an elevation in grid units (below 0: down). */
export function liftFor(elevation, gridDistance, gridSize, perSquare = LIFT_PER_SQUARE) {
  if (!Number.isFinite(elevation) || !elevation || !(gridDistance > 0)) return 0;
  return (elevation / gridDistance) * perSquare * gridSize;
}

/** The map direction that points straight right on the screen, length 1 on screen. */
export function screenRight(m = tacticsMatrix()) {
  return toMap({ x: 1, y: 0 }, m);
}

/**
 * The outline on the board of an upright picture: a screen rectangle
 * `width` wide and `height` tall standing on `foot`, given in map points.
 */
export function uprightOutline(foot, width, height, m = tacticsMatrix()) {
  const up = screenUp(m), right = screenRight(m);
  const half = width / 2;
  return [
    { x: foot.x - right.x * half, y: foot.y - right.y * half },
    { x: foot.x + right.x * half, y: foot.y + right.y * half },
    { x: foot.x + right.x * half + up.x * height, y: foot.y + right.y * half + up.y * height },
    { x: foot.x - right.x * half + up.x * height, y: foot.y - right.y * half + up.y * height }
  ];
}

/**
 * The side of a coin of `radius` on the board, raised `height` up the
 * screen: the band joining its bottom and top circles, as four map points.
 */
export function coinSide(centre, radius, height, m = tacticsMatrix()) {
  const up = screenUp(m);
  const length = Math.hypot(up.x, up.y);
  // Across the band: at right angles to "up" on the board.
  const across = { x: -up.y / length * radius, y: up.x / length * radius };
  const top = { x: centre.x + up.x * height, y: centre.y + up.y * height };
  return [
    { x: centre.x + across.x, y: centre.y + across.y },
    { x: top.x + across.x, y: top.y + across.y },
    { x: top.x - across.x, y: top.y - across.y },
    { x: centre.x - across.x, y: centre.y - across.y }
  ];
}

/** The convex hull of some points (Andrew's monotone chain), anticlockwise. */
export function convexHull(points) {
  const sorted = [...points].sort((p, q) => (p.x - q.x) || (p.y - q.y));
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
    lower.push(point);
  }
  for (const point of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Split a matrix into PIXI's rotation, skew and scale (as PIXI's Matrix.decompose does). */
export function decompose({ a, b, c, d }) {
  const skewX = -Math.atan2(-c, d);
  const skewY = Math.atan2(b, a);
  const delta = Math.abs(skewX + skewY);
  const scaleX = Math.hypot(a, b), scaleY = Math.hypot(c, d);
  if (delta < 1e-5 || Math.abs(2 * Math.PI - delta) < 1e-5) return { rotation: skewY, skewX: 0, skewY: 0, scaleX, scaleY };
  return { rotation: 0, skewX, skewY, scaleX, scaleY };
}

/**
 * The transform that makes a picture on the tilted board look upright and
 * flat to the screen: it undoes the tilt, then turns by `angle` (radians,
 * on screen) and scales by scaleX and scaleY.
 */
export function uprightTransform(angle = 0, scaleX = 1, scaleY = 1, m = tacticsMatrix()) {
  const det = m.a * m.d - m.b * m.c;
  // The inverse of the tilt.
  const ia = m.d / det, ib = -m.b / det, ic = -m.c / det, id = m.a / det;
  // Turn and scale on screen: [cos −sin; sin cos] · [scaleX 0; 0 scaleY].
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const ra = cos * scaleX, rb = sin * scaleX, rc = -sin * scaleY, rd = cos * scaleY;
  return decompose({
    a: ia * ra + ic * rb, b: ib * ra + id * rb,
    c: ia * rc + ic * rd, d: ib * rc + id * rd
  });
}

/** Rebuild a matrix from PIXI's rotation, skew and scale (to check decompose). */
export function compose({ rotation, skewX, skewY, scaleX, scaleY }) {
  return {
    a: Math.cos(rotation + skewY) * scaleX, b: Math.sin(rotation + skewY) * scaleX,
    c: -Math.sin(rotation - skewX) * scaleY, d: Math.cos(rotation - skewX) * scaleY
  };
}

/* -------------------------------------------- */
/*  Raised ground (step 3)                      */
/* -------------------------------------------- */

/**
 * The ground height a terrain Region sets: its top elevation, when that is a
 * number (above 0 raised, 0 level, below 0 sunken). A Region with no top
 * (endless) sets nothing: null.
 */
export function regionGround(top) {
  return (typeof top === "number" && Number.isFinite(top)) ? top : null;
}

/**
 * The ground height at a point, from the terrain Regions that hold it, each
 * { height, area }: the smallest Region wins, so a tower on a plateau or a
 * pit in it sets its own ground. 0 with none.
 */
export function groundHeight(regions) {
  let best = null;
  for (const region of regions) {
    if (region?.height === null || region?.height === undefined) continue;
    if (!best || region.area < best.area) best = region;
  }
  return best ? best.height : 0;
}

/** The area of a polygon (flat list of x, y), always positive. */
export function polygonArea(points) {
  let sum = 0;
  const count = points.length / 2;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    sum += points[i * 2] * points[j * 2 + 1] - points[j * 2] * points[i * 2 + 1];
  }
  return Math.abs(sum) / 2;
}

/** The height a figure is drawn at: on the ground, or above it when its own elevation is higher. */
export function standingHeight(elevation, ground) {
  return Math.max(Number(elevation) || 0, ground);
}

/**
 * The cliff faces of a raised polygon (flat list of x, y), back to front: each
 * is an edge with how dark it is shaded. Faces running down to the right on
 * screen are in shade, the others half lit.
 */
export function cliffFaces(points, m = tacticsMatrix()) {
  const faces = [];
  const count = points.length / 2;
  for (let i = 0; i < count; i++) {
    const a = { x: points[i * 2], y: points[i * 2 + 1] };
    const j = (i + 1) % count;
    const b = { x: points[j * 2], y: points[j * 2 + 1] };
    if (a.x === b.x && a.y === b.y) continue;
    const along = toScreen({ x: b.x - a.x, y: b.y - a.y }, m);
    const shade = (along.x * along.y >= 0) ? 0.55 : 0.35;
    faces.push({ a, b, shade, depth: depthKey({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, m) });
  }
  return faces.sort((p, q) => p.depth - q.depth);
}

/**
 * The edges of some grid cells (each a list of {x, y} corners), each shared
 * edge once, so lines drawn see-through are not darker where cells meet.
 */
export function uniqueEdges(cells) {
  const key = point => `${Math.round(point.x * 10)},${Math.round(point.y * 10)}`;
  const seen = new Map();
  for (const corners of cells) {
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      const [ka, kb] = [key(a), key(b)];
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (ka !== kb && !seen.has(id)) seen.set(id, [a, b]);
    }
  }
  return [...seen.values()];
}

/** A steady "random" number from 0 to 1 for a whole number (the same every time). */
function steady(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Etched hatching down a cliff face: lines from its top edge downward, every
 * `spacing` along it, of varied length (the same every time it is drawn).
 * @param {{x, y}} a  One end of the face's top edge.
 * @param {{x, y}} b  The other end.
 * @param {{x, y}} drop  From the top edge down to the foot (map offset).
 * @param {number} spacing  The gap between lines (map units).
 * @returns {Array<[{x, y}, {x, y}]>}
 */
export function hatchLines(a, b, drop, spacing) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const count = Math.floor(length / Math.max(1, spacing));
  const lines = [];
  for (let i = 1; i <= count; i++) {
    const t = (i - 0.5 + (steady(i + a.x) - 0.5) * 0.4) / count;
    const start = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const reach = 0.35 + 0.65 * steady(i * 7 + a.y);
    lines.push([start, { x: start.x + drop.x * reach, y: start.y + drop.y * reach }]);
  }
  return lines;
}

/**
 * A direction meant on screen (degrees, 0 = right, 90 = down), as the
 * direction on the tilted board that looks that way on screen. Used to turn
 * drifting weather particles so they still fall down the screen.
 */
export function screenAngleToMap(degrees, m = tacticsMatrix()) {
  const radians = degrees * Math.PI / 180;
  const along = toMap({ x: Math.cos(radians), y: Math.sin(radians) }, m);
  return Math.atan2(along.y, along.x) * 180 / Math.PI;
}

/**
 * A particle angle (a number, or [min, max] in degrees) turned with
 * screenAngleToMap, keeping a range in order (max above min).
 */
export function turnParticleAngle(angle, m = tacticsMatrix()) {
  if (typeof angle === "number") return screenAngleToMap(angle, m);
  if (!Array.isArray(angle) || angle.length !== 2) return angle;
  const low = screenAngleToMap(angle[0], m);
  let high = screenAngleToMap(angle[1], m);
  while (high < low) high += 360;
  return [low, high];
}

/**
 * Back to front, things on the same spot of the board stack in this order:
 * a square of raised ground, its cliff face, a wall, a figure's shadow, a
 * coin's edge, the figure. Added to each piece's depth (depthKey) as a tiny
 * nudge, far smaller than the gap between neighbouring squares.
 */
export const SORT_NUDGE = { tile: 0, face: 0.01, wall: 0.02, shadow: 0.025, edge: 0.028, figure: 0.03 };

/** Whether a cliff face along an edge (outward from a square's centre) faces the viewer. */
export function facesViewer(centre, middle, m = tacticsMatrix()) {
  return depthKey({ x: middle.x - centre.x, y: middle.y - centre.y }, m) > 0;
}

/* -------------------------------------------- */
/*  Facing                                      */
/* -------------------------------------------- */

/** Actions that face the way they go (toward a target), and those that face back (away from an attacker). */
export const FACE_TOWARD = ["attack", "triumph", "fumble", "power", "spell", "recoil"];
export const FACE_BACK = ["dodge", "stumble"];

/**
 * Which way a standee faces (1 as drawn, -1 mirrored), after moving or
 * acting a screen distance sideways: right is as drawn, left mirrored. A
 * move straight up or down the screen keeps the facing it had.
 */
export function faceToward(screenDx, current = 1, threshold = 0.5) {
  if (screenDx > threshold) return 1;
  if (screenDx < -threshold) return -1;
  return current;
}

/**
 * Points spread over a rectangle on the map (x, y, width, height; a negative
 * width or height is flipped), to read the ground under all of it: one per
 * `step` in each direction, kept `inset` in from the edges (so a thing whose
 * edge just touches a cliff still counts as on one height), at most
 * `maxPerSide` along each side. A rectangle too small for that gives its centre.
 */
export function footprintPoints(rect, step, inset = 0, maxPerSide = 12) {
  let { x, y, width, height } = rect;
  if (width < 0) { x += width; width = -width; }
  if (height < 0) { y += height; height = -height; }
  const spread = (start, length) => {
    const from = start + Math.min(inset, length / 2);
    const to = start + length - Math.min(inset, length / 2);
    const count = Math.min(maxPerSide, Math.max(1, Math.ceil((to - from) / step) + 1));
    if (count === 1) return [(from + to) / 2];
    return Array.from({ length: count }, (_, i) => from + ((to - from) * i / (count - 1)));
  };
  const points = [];
  for (const py of spread(y, height)) for (const px of spread(x, width)) points.push({ x: px, y: py });
  return points;
}

/** The one height all of a list share, or null when they differ (or the list is empty). */
export function commonHeight(heights) {
  if (!heights.length) return null;
  const first = heights[0];
  return heights.every(height => Math.abs(height - first) < 0.001) ? first : null;
}

/**
 * The map point that, drawn lifted, shows under the mouse: step back down by
 * the lift there, a few times until it settles. `liftAt(point)` gives the
 * lift ({x, y}, or null for none) of something at a map point.
 */
export function pointUnderLift(pointer, liftAt, steps = 4) {
  let point = { x: pointer.x, y: pointer.y };
  for (let i = 0; i < steps; i++) {
    const lift = liftAt(point) ?? { x: 0, y: 0 };
    point = { x: pointer.x - lift.x, y: pointer.y - lift.y };
  }
  return point;
}

/**
 * The height a flat thing (tile, drawing, pin, Region) is drawn at in the
 * tactics view, from the ground heights under it and its own elevation:
 * - its own elevation, when that is above all the ground under it (a roof,
 *   a canopy, a banner on a wall);
 * - else the ground, when all of it is on one height;
 * - else null: it spans a cliff edge or ground of several heights, so it is
 *   drawn flat.
 */
export function drawnHeight(groundHeights, ownElevation = null) {
  if (Number.isFinite(ownElevation) && groundHeights.length
    && groundHeights.every(height => ownElevation > height + 0.001)) return ownElevation;
  return commonHeight(groundHeights);
}

/**
 * A tile's area on the map (Foundry v14): its x and y are its anchor point
 * (the middle by default, anchor 0.5), not its top-left corner. Width or
 * height may be negative (a flipped tile). Rotation is not taken into account.
 */
export function tileRect({ x = 0, y = 0, width = 0, height = 0, anchorX = 0.5, anchorY = 0.5 } = {}) {
  const w = Math.abs(width), h = Math.abs(height);
  return { x: x - (anchorX * w), y: y - (anchorY * h), width: w, height: h };
}

/** A tile's middle on the map (from its anchor point). */
export function tileCentre(tile) {
  const rect = tileRect(tile);
  return { x: rect.x + (rect.width / 2), y: rect.y + (rect.height / 2) };
}


/**
 * The map spot whose ground is drawn under the mouse. Raised ground is drawn
 * further up the screen, so behind a block two spots can be drawn under the
 * same point (the block's top, and lower ground hidden behind it). Each ground
 * height of the scene is tried: the spot that would be drawn under the mouse
 * at that height, kept if its ground really is that height. Of those, the one
 * drawn in front (the one seen) wins. Null when there is none (the mouse is
 * on a cliff face).
 * @param {{x: number, y: number}} pointer    The flat map point under the mouse.
 * @param {number[]} heights                  The scene's ground heights.
 * @param {(point) => number} groundAt         The ground height at a map point.
 * @param {(height: number) => ({x: number, y: number}|null)} liftOf  How far a height is drawn up the screen.
 * @param {(point) => number} depthOf          Back-to-front order (bigger is in front).
 */
export function groundSpotUnder(pointer, heights, groundAt, liftOf, depthOf) {
  let best = null;
  for (const height of new Set(heights)) {
    const lift = liftOf(height) ?? { x: 0, y: 0 };
    const spot = { x: pointer.x - lift.x, y: pointer.y - lift.y };
    if (Math.abs(groundAt(spot) - height) > 0.001) continue;
    const depth = depthOf(spot);
    if (!best || depth > best.depth) best = { spot, depth };
  }
  return best?.spot ?? null;
}
