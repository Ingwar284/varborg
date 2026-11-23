/**
 * Standing walls and doors in the tactics view: plain maths, no Foundry.
 * Purely visual: walls block exactly what Foundry says they block.
 */

import { tacticsMatrix, toScreen, depthKey } from "./tactics-view.mjs";

/** Foundry's sense types (CONST.EDGE_SENSE_TYPES) and door types and states. */
export const SENSE = { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 };
export const DOOR = { NONE: 0, DOOR: 1, SECRET: 2 };
export const DOOR_STATE = { CLOSED: 0, OPEN: 1, LOCKED: 2 };

/**
 * How a wall stands up:
 * - "none": not drawn (it does not block sight, such as an invisible wall,
 *   or only limits it, such as a terrain wall);
 * - "solid": a full wall;
 * - "window": a low wall with see-through glass above (sight blocked only near or far);
 * - "door": a door panel (a secret door looks like a solid wall to players until opened).
 */
export function wallKind({ door = 0, ds = 0, sight = SENSE.NORMAL }, isGM = false) {
  if (door === DOOR.SECRET && ds !== DOOR_STATE.OPEN && !isGM) return "solid";
  if (door === DOOR.DOOR || door === DOOR.SECRET) return "door";
  if (sight === SENSE.NONE || sight === SENSE.LIMITED) return "none";
  if (sight === SENSE.PROXIMITY || sight === SENSE.DISTANCE) return "window";
  return "solid";
}

/** A wall split into pieces no longer than `size`, so each sorts with figures on its own. */
export function wallPieces(a, b, size) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const count = Math.max(1, Math.ceil(length / Math.max(1, size)));
  const pieces = [];
  for (let i = 0; i < count; i++) {
    const t0 = i / count, t1 = (i + 1) / count;
    pieces.push({
      a: { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 },
      b: { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 }
    });
  }
  return pieces;
}

/** Where a piece of wall sorts with figures: its middle, back to front. */
export function pieceDepth({ a, b }, m = tacticsMatrix()) {
  return depthKey({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, m);
}

/** How dark a wall face is shaded: faces running down to the right on screen are in shade. */
export function wallShade(a, b, m = tacticsMatrix()) {
  const along = toScreen({ x: b.x - a.x, y: b.y - a.y }, m);
  return (along.x * along.y >= 0) ? 0.45 : 0.25;
}

/**
 * An open door's leaf: it turns on its hinge (the wall's first end) by
 * `openness` (0 closed, 1 fully open, a quarter turn), swinging to the far
 * side of the wall so it never stands in front of what is behind it.
 * @returns {{a: {x, y}, b: {x, y}}}  The leaf on the ground, hinge first.
 */
export function doorLeaf(a, b, openness, m = tacticsMatrix()) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return { a, b };
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  let n = { x: -u.y, y: u.x };
  // Swing away from the viewer: toward the side further back on screen.
  if (depthKey(n, m) > depthKey({ x: 0, y: 0 }, m)) n = { x: -n.x, y: -n.y };
  // Up to a half turn (Foundry's strength 2); a quarter turn when fully open at strength 1.
  const angle = Math.max(0, Math.min(2, openness)) * Math.PI / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { a, b: { x: a.x + (u.x * cos + n.x * sin) * length, y: a.y + (u.y * cos + n.y * sin) * length } };
}

/** Ease a door's openness toward its target over `duration` ms. */
export function stepOpenness(current, target, deltaMS, duration = 300) {
  if (!(duration > 0)) return target;
  const step = deltaMS / duration;
  return current < target ? Math.min(target, current + step) : Math.max(target, current - step);
}

/** Whether two screen rectangles overlap ({x, y, width, height}). */
export function overlaps(p, q) {
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
}

/**
 * The flat transform that takes three map points (p0, p1, p2) to three other
 * points (q0, q1, q2): used to stretch the strip of map under a wall up its
 * face. Returned as { a, b, c, d, tx, ty } (x' = a·x + c·y + tx, y' = b·x + d·y + ty).
 */
export function triangleTransform([p0, p1, p2], [q0, q1, q2]) {
  const e1 = { x: p1.x - p0.x, y: p1.y - p0.y }, e2 = { x: p2.x - p0.x, y: p2.y - p0.y };
  const f1 = { x: q1.x - q0.x, y: q1.y - q0.y }, f2 = { x: q2.x - q0.x, y: q2.y - q0.y };
  const det = e1.x * e2.y - e2.x * e1.y;
  if (!det) return { a: 1, b: 0, c: 0, d: 1, tx: q0.x - p0.x, ty: q0.y - p0.y };
  // The inverse of [e1 e2].
  const ia = e2.y / det, ib = -e1.y / det, ic = -e2.x / det, id = e1.x / det;
  // [f1 f2] · inverse.
  const a = f1.x * ia + f2.x * ib, b = f1.y * ia + f2.y * ib;
  const c = f1.x * ic + f2.x * id, d = f1.y * ic + f2.y * id;
  return { a, b, c, d, tx: q0.x - (a * p0.x + c * p0.y), ty: q0.y - (b * p0.x + d * p0.y) };
}

/* -------------------------------------------- */
/*  Wall styles                                 */
/* -------------------------------------------- */

/** The scene's wall styles: the map's own art stretched up, or a drawn masonry tinted from it. */
export const WALL_STYLES = ["art", "stone", "brick", "planks"];

/** The scene's cliff styles: etched rock, or a drawn face (stone, brick, planks, or earth in layers), tinted from the map. */
export const CLIFF_STYLES = ["rock", "stone", "brick", "planks", "earth"];

/** A steady "random" number from 0 to 1 for two whole numbers (the same every time). */
function steady(a, b) {
  const x = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The drawn pattern of a wall face, in shares of the face (u along it from 0
 * to 1, v up it from 0 at the foot to 1 at the top):
 * - lines: the joints, as [u0, v0, u1, v1];
 * - blocks: the stones, bricks or boards, as {u0, u1, v0, v1, shade}, shade
 *   from -1 (darker) to 1 (lighter), for a little variety.
 * Sizes are in map pixels; `size` is a grid square.
 * @param {string} style  stone, brick or planks ("art" has no pattern).
 */
export function wallPattern(style, length, height, size) {
  const lines = [], blocks = [];
  if (!(length > 0) || !(height > 0) || !["stone", "brick", "planks", "earth"].includes(style)) return { lines, blocks };
  if (style === "earth") {
    // Layers of soil: uneven bands across the face, with pebbles scattered in them.
    let v = 0, layer = 0;
    while (v < 1) {
      const thick = Math.max(0.08, (size * (0.1 + 0.18 * steady(layer, 5))) / height);
      const v1 = Math.min(1, v + thick);
      blocks.push({ u0: 0, u1: 1, v0: v, v1, shade: steady(layer, 9) * 2 - 1 });
      if (v1 < 1) lines.push([0, v1, 1, v1]);
      const pebbles = Math.round((length / size) * 3 * steady(layer, 13));
      for (let k = 0; k < pebbles; k++) {
        const u = steady(layer * 17 + k, 21), at = v + (v1 - v) * steady(layer * 17 + k, 23);
        const w = (size * 0.05) / length, h = (size * 0.035) / height;
        blocks.push({ u0: Math.max(0, u - w), u1: Math.min(1, u + w), v0: Math.max(0, at - h), v1: Math.min(1, at + h), shade: 0.9 });
      }
      v = v1;
      layer++;
    }
    return { lines, blocks };
  }
  if (style === "planks") {
    const count = Math.max(1, Math.round(length / (size * 0.16)));
    for (let i = 0; i < count; i++) {
      const u0 = i / count, u1 = (i + 1) / count;
      blocks.push({ u0, u1, v0: 0, v1: 1, shade: steady(i, 7) * 2 - 1 });
      if (i) lines.push([u0, 0, u0, 1]);
    }
    // Two rails across the boards.
    for (const v of [0.18, 0.82]) lines.push([0, v, 1, v]);
    return { lines, blocks };
  }
  const course = size * (style === "brick" ? 0.11 : 0.24);
  const unit = size * (style === "brick" ? 0.24 : 0.42);
  const rows = Math.max(1, Math.round(height / course));
  for (let row = 0; row < rows; row++) {
    const v0 = row / rows, v1 = (row + 1) / rows;
    if (row) lines.push([0, v0, 1, v0]);
    // Joints staggered: bricks by half a brick each row, stones by a steady random amount.
    const offset = style === "brick" ? (row % 2) * 0.5 : steady(row, 3);
    let u = -offset * unit / length;
    let index = 0;
    while (u < 1) {
      const span = (style === "brick" ? unit : unit * (0.7 + 0.6 * steady(row, index))) / length;
      const u0 = Math.max(0, u), u1 = Math.min(1, u + span);
      if (u1 > u0) blocks.push({ u0, u1, v0, v1, shade: steady(row * 31 + index, 11) * 2 - 1 });
      if (u + span < 1 && u + span > 0) lines.push([u + span, v0, u + span, v1]);
      u += span;
      index++;
    }
  }
  return { lines, blocks };
}

/** A colour lightened (amount above 0) or darkened (below 0), as 0xRRGGBB. */
export function shadeColour(colour, amount) {
  const channel = shift => {
    const value = (colour >> shift) & 0xff;
    const target = amount >= 0 ? 255 : 0;
    return Math.round(value + (target - value) * Math.abs(amount));
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/**
 * Whether a corner post stands where walls end: at a corner, a junction, a
 * free end or a door frame; not where exactly two walls meet in a straight
 * line (a long wall drawn in pieces, or a secret door hidden in a wall, which
 * a post there would give away).
 * @param {Array<{x: number, y: number}>} directions  From the point along each wall ending there (unit vectors).
 * @param {boolean} door  Whether a door (seen as a door) ends there.
 */
export function needsPost(directions, door = false) {
  if (door || directions.length !== 2) return true;
  const [p, q] = directions;
  return (p.x * q.x + p.y * q.y) > -0.98;
}

/* -------------------------------------------- */
/*  Door animations (Foundry's door settings)   */
/* -------------------------------------------- */

/** Foundry's door animation types (Wall config, Animation). */
export const DOOR_MOTIONS = ["swing", "slide", "swivel", "ascend", "descend", "none"];

/**
 * A door's motion from Foundry's door animation: never set means swing (the
 * default); Foundry's "None" means the door simply vanishes when opened.
 */
export function doorMotion(animation) {
  if (!animation) return "swing";
  if (!animation.type) return "none";
  return DOOR_MOTIONS.includes(animation.type) ? animation.type : "swing";
}

/**
 * Where each leaf of a door is while it opens, following Foundry's door
 * animation settings, at an openness from 0 (shut) to 1 (open):
 * - swing: turns on its hinge (a quarter turn at strength 1), away from the viewer;
 * - slide: slides into the wall beside it;
 * - swivel: turns about its middle;
 * - ascend: rises up out of its frame, fading;
 * - descend: sinks into the floor;
 * - none: fades away as it opens, and is gone when open.
 * direction -1 hinges (or slides) toward the wall's other end; a double door
 * has two leaves that open from the middle.
 * @returns {Array<{a: {x, y}, b: {x, y}, rise: number, height: number, alpha: number}>}
 *   Each leaf on the ground, how far it has risen (a share of the wall's
 *   height), how much of the height it still fills, and how see-through it is.
 */
export function doorLeaves(a, b, openness, { type = "swing", direction = 1, double = false, strength = 1 } = {}, m = tacticsMatrix()) {
  const t = Math.max(0, Math.min(1, Number(openness) || 0));
  const s = Number.isFinite(strength) ? strength : 1;
  const motion = DOOR_MOTIONS.includes(type) ? type : "swing";
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const halves = double ? [[a, middle], [b, middle]] : [direction === -1 ? [b, a] : [a, b]];
  return halves.map(([hinge, far]) => {
    const leaf = { a: hinge, b: far, rise: 0, height: 1, alpha: 1 };
    if (motion === "swing") {
      const turned = doorLeaf(hinge, far, t * s, m);
      return { ...leaf, a: turned.a, b: turned.b };
    }
    if (motion === "slide") {
      // Into the wall past the hinge end.
      const k = Math.min(1, t * s);
      const back = { x: (hinge.x - far.x) * k, y: (hinge.y - far.y) * k };
      return { ...leaf, a: { x: hinge.x + back.x, y: hinge.y + back.y }, b: { x: far.x + back.x, y: far.y + back.y } };
    }
    if (motion === "swivel") {
      const centre = { x: (hinge.x + far.x) / 2, y: (hinge.y + far.y) / 2 };
      const half = doorLeaf(centre, far, t * s, m);
      const out = { x: half.b.x - centre.x, y: half.b.y - centre.y };
      return { ...leaf, a: { x: centre.x - out.x, y: centre.y - out.y }, b: half.b };
    }
    if (motion === "ascend") return { ...leaf, rise: Math.min(0.95, t * s * 0.9), alpha: 1 - 0.5 * t };
    if (motion === "none") return { ...leaf, alpha: 1 - t };
    return { ...leaf, height: 1 - Math.min(0.95, t * s * 0.95) };
  });
}

/** Whether a door is drawn in the tactics view: its own setting, else every wall that blocks sight. */
export function drawsTacticsWall(own, kind) {
  if (typeof own === "boolean") return own;
  return kind !== "none";
}
