/**
 * Standing walls and doors in the tactics view (step 4).
 *
 * Every wall on the scene stands up as an upright face, built from Foundry's
 * walls with no extra work: its face shows the strip of map under it,
 * stretched up and shaded. Doors stand as panels that swing open and shut;
 * a secret door looks like wall to players until it is opened. Pieces of
 * wall sort back to front with the figures, and a piece that would hide a
 * token fades to see-through. Purely visual: walls block exactly what
 * Foundry says they block.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { liftOffset, mapPicture, viewFloor, drawFootShadow, raisedGroundPatches, mapColour, raisedTops } from "./tactics-terrain.mjs";
import { groundHeightAt } from "../terrain-elevation.mjs";
import { standingProps } from "./tactics-props.mjs";
import { depthKey, SORT_NUDGE, facesViewer, screenUp } from "../rules/tactics-view.mjs";
import {
  wallKind, wallPieces, pieceDepth, wallShade, doorLeaf, doorLeaves, doorMotion, drawsTacticsWall, stepOpenness, overlaps, triangleTransform,
  DOOR_STATE, DOOR, SENSE,
  wallPattern, shadeColour, WALL_STYLES, needsPost
} from "../rules/tactics-walls.mjs";

const SYSTEM = "var-borg";
/** The world setting: how tall walls stand, in grid units (feet). */
export const WALL_HEIGHT = "tacticsWallHeight";
/** A wall's own choice (flag): drawn standing in the tactics view or not; unset follows its kind. */
export const DRAW_FLAG = "tacticsDraw";
/** The height a wall stands when neither it nor the world says otherwise, in feet. */
const DEFAULT_WALL_HEIGHT = 10;

/** A wall's own height (flag), in grid units; empty for the world setting. */
export const WALL_HEIGHT_FLAG = "tacticsHeight";

/** Colours of the parts drawn without the map. */
const COLOUR = {
  plain: 0x5a554e,
  outline: 0x15120f,
  cap: 0xd8d0c0,
  wood: 0x6b4a2b,
  woodDark: 0x3a271a,
  iron: 0x2f2f33,
  glass: 0xa9c1d6,
  secret: 0x9b7fd1
};
/** How see-through a wall is when it would hide a token (the "fade" cut-away). */
const FADED = 0.3;
/** How tall a wall stays when cut down in front of a token (a share of its height). */
const CUT_HEIGHT = 0.2;
/** The client setting: walls in front of a token are cut down ("cut") or faded ("fade"). */
export const WALL_CUTAWAY = "tacticsWallCutaway";

/** How this user's walls clear the view of a token: "cut" or "fade". */
function cutaway() {
  try { return game.settings.get(SYSTEM, WALL_CUTAWAY) === "fade" ? "fade" : "cut"; }
  catch { return "cut"; }
}
/** The scene flag: how walls look (WALL_STYLES: the map's art, stone, brick or planks). */
export const WALL_STYLE = "wallStyle";
/** How thick a wall is, and its corner posts, in squares. */
const WALL_THICKNESS = 0.12;
const POST_SIZE = 0.2;
/** How far a corner post's top stands above the walls, in squares (on screen). */
const POST_ABOVE = 0.1;

/** How deep a wall's art is on a top-down map, in squares: the strip stretched up its face. */
const ART_DEPTH = 0.2;

/**
 * Every piece drawn: its graphics, wall id, depth, how see-through it is
 * normally, its face on screen (four map points) and its foot on the ground.
 */
let pieces = [];
/** Each door's openness now and where it is heading: wall id → { current, target }. */
const doors = new Map();
/** The ticker that swings doors, while one is moving. */
let swinging = null;
/** A fade check is waiting for the next frame. */
let fadeQueued = false;

/** Whether the computer asks for reduced motion. */
function reducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/** How tall a wall stands, in grid units. */
function heightOf(wall) {
  const own = Number(wall.getFlag?.(SYSTEM, WALL_HEIGHT_FLAG));
  if (Number.isFinite(own) && own > 0) return own;
  try { return Number(game.settings.get(SYSTEM, WALL_HEIGHT)) || DEFAULT_WALL_HEIGHT; }
  catch { return DEFAULT_WALL_HEIGHT; }
}

/** Remove every drawn piece. */
function clearPieces(wallId = null) {
  const keep = [];
  for (const piece of pieces) {
    if (wallId && piece.wallId !== wallId) {
      keep.push(piece);
      continue;
    }
    if (!piece.graphics.destroyed) piece.graphics.destroy();
  }
  pieces = keep;
}

/** Fill a face with the map strip under its wall, stretched up; or a plain colour. */
function fillFace(graphics, picture, ground, face) {
  if (!picture) return graphics.beginFill(COLOUR.plain, 1);
  const [a, b] = ground;
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const depth = canvas.grid.size * ART_DEPTH;
  // The map strip: along the wall, and a little across it (the wall's own art).
  const across = { x: a.x - (b.y - a.y) / length * depth, y: a.y + (b.x - a.x) / length * depth };
  const t = triangleTransform([a, b, across], [face[0], face[1], face[3]]);
  const stretch = new PIXI.Matrix(t.a, t.b, t.c, t.d, t.tx, t.ty);
  return graphics.beginTextureFill({ texture: picture.texture, matrix: stretch.append(picture.matrix) });
}

/** The four corners of an upright face on ground points a and b, from base lift to top lift. */
function faceOf(a, b, base, top) {
  return [
    { x: a.x + base.x, y: a.y + base.y }, { x: b.x + base.x, y: b.y + base.y },
    { x: b.x + top.x, y: b.y + top.y }, { x: a.x + top.x, y: a.y + top.y }
  ];
}

/** A face between two heights (fractions of the wall: 0 at its foot, 1 at its top). */
function partOf(a, b, base, top, from, to) {
  const mix = t => ({ x: base.x + (top.x - base.x) * t, y: base.y + (top.y - base.y) * t });
  return faceOf(a, b, mix(from), mix(to));
}

const flat = corners => corners.flatMap(point => [point.x, point.y]);

/**
 * Where a secret door, drawn as wall to players, takes its face art from: the
 * start of a plain wall joined to one of its ends (its art runs from the
 * shared end along that wall). On the map the door's own strip is door art or
 * floor, which would give it away. Null when no plain wall meets it.
 * @returns {{from: {x, y}, along: {x, y}, length: number}|null}
 */
function borrowedArt(document) {
  const [x0, y0, x1, y1] = document.c;
  const ends = [{ x: x0, y: y0 }, { x: x1, y: y1 }];
  const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) <= 2;
  for (const wall of canvas.walls?.placeables ?? []) {
    const other = wall.document;
    if (other.id === document.id || other.door || other.sight !== SENSE.NORMAL) continue;
    if (canvas.level && typeof other.includedInLevel === "function" && !other.includedInLevel(canvas.level)) continue;
    const [a0, b0, a1, b1] = other.c;
    const points = [{ x: a0, y: b0 }, { x: a1, y: b1 }];
    for (let index = 0; index < 2; index++) {
      if (!ends.some(end => near(end, points[index]))) continue;
      const from = points[index], to = points[1 - index];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (!length) continue;
      return { from, along: { x: (to.x - from.x) / length, y: (to.y - from.y) / length }, length };
    }
  }
  return null;
}

/** The ground strip a piece of wall takes its face art from: its own, or one borrowed from a joined wall. */
function artStrip(a, b, borrowed) {
  if (!borrowed) return [a, b];
  const length = Math.min(Math.hypot(b.x - a.x, b.y - a.y), borrowed.length);
  const { from, along } = borrowed;
  return [from, { x: from.x + along.x * length, y: from.y + along.y * length }];
}

/** This scene's wall style. */
function sceneWallStyle() {
  const style = canvas?.scene?.getFlag(SYSTEM, WALL_STYLE);
  return WALL_STYLES.includes(style) ? style : "art";
}

/* -------------------------------------------- */
/*  Wall colours from the map                   */
/* -------------------------------------------- */

/** A wall's colour: the average of the map along it (its own art), a little darkened; plain stone without one. */
function wallColour(a, b) {
  return shadeColour(mapColour(a, b, COLOUR.plain), -0.15);
}

/* -------------------------------------------- */
/*  Drawing a wall                              */
/* -------------------------------------------- */

/** A point on a face, by shares: u along the wall (a to b), v up it (foot to top). */
function onFace(a, b, base, top, u, v) {
  return {
    x: a.x + (b.x - a.x) * u + base.x + (top.x - base.x) * v,
    y: a.y + (b.y - a.y) * u + base.y + (top.y - base.y) * v
  };
}

/** The masonry of a face (stones, bricks or boards), drawn over its colour. */
function drawPattern(graphics, style, a, b, base, top, from = 0, to = 1) {
  const size = canvas.grid.size;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const height = Math.hypot(top.x - base.x, top.y - base.y) * (to - from);
  const { lines, blocks } = wallPattern(style, length, height, size);
  const v = share => from + (to - from) * share;
  for (const block of blocks) {
    const corners = [
      onFace(a, b, base, top, block.u0, v(block.v0)), onFace(a, b, base, top, block.u1, v(block.v0)),
      onFace(a, b, base, top, block.u1, v(block.v1)), onFace(a, b, base, top, block.u0, v(block.v1))
    ];
    graphics.beginFill(block.shade > 0 ? 0xffffff : 0x000000, Math.abs(block.shade) * 0.1).drawPolygon(flat(corners)).endFill();
  }
  graphics.lineStyle(Math.max(1, size * 0.01), COLOUR.outline, 0.45);
  for (const [u0, v0, u1, v1] of lines) {
    const start = onFace(a, b, base, top, u0, v(v0)), end = onFace(a, b, base, top, u1, v(v1));
    graphics.moveTo(start.x, start.y).lineTo(end.x, end.y);
  }
  graphics.lineStyle(0);
}

/** Shading up a face: darker toward the foot, a faint light near the top. */
function drawFaceShading(graphics, a, b, base, top, from = 0, to = 1) {
  const band = (v0, v1, colour, alpha) => {
    const corners = [
      onFace(a, b, base, top, 0, from + (to - from) * v0), onFace(a, b, base, top, 1, from + (to - from) * v0),
      onFace(a, b, base, top, 1, from + (to - from) * v1), onFace(a, b, base, top, 0, from + (to - from) * v1)
    ];
    graphics.beginFill(colour, alpha).drawPolygon(flat(corners)).endFill();
  };
  band(0, 0.12, 0x000000, 0.28);
  band(0.12, 0.3, 0x000000, 0.14);
  band(0.3, 0.5, 0x000000, 0.06);
  band(0.88, 1, 0xffffff, 0.06);
}

/** Fill a face with the map art stretched up (the "art" style) or the wall's colour. */
function fillWallFace(graphics, style, picture, art, face, colour) {
  if (style === "art") return fillFace(graphics, picture, art, face);
  return graphics.beginFill(colour, 1);
}

/**
 * Draw one piece of wall of a kind (not a door): a slab with some thickness,
 * its near face toward the viewer (in the scene's style, shaded darker toward
 * its foot) and a lit top. `art` is the ground strip its face art comes from
 * (its own by default).
 */
function drawWallPiece(graphics, kind, a, b, base, top, picture, art = [a, b], style = "art", colour = COLOUR.plain) {
  const size = canvas.grid.size;
  const line = Math.max(1, size * 0.015);
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const across = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  // A soft shadow on the ground at its foot, on both sides, under the wall itself.
  const reach = size * 0.3;
  drawFootShadow(graphics, a, b, across, base, reach);
  drawFootShadow(graphics, a, b, { x: -across.x, y: -across.y }, base, reach);

  // The near face is the side toward the viewer; the far one is hidden behind it and the top.
  const toward = facesViewer({ x: 0, y: 0 }, across) ? across : { x: -across.x, y: -across.y };
  const half = size * WALL_THICKNESS / 2;
  const na = { x: a.x + toward.x * half, y: a.y + toward.y * half }, nb = { x: b.x + toward.x * half, y: b.y + toward.y * half };
  const fa = { x: a.x - toward.x * half, y: a.y - toward.y * half }, fb = { x: b.x - toward.x * half, y: b.y - toward.y * half };
  const solidTo = 1;
  const face = partOf(na, nb, base, top, 0, solidTo);

  fillWallFace(graphics, style, picture, art, face, colour);
  graphics.drawPolygon(flat(face)).endFill();
  if (style !== "art") drawPattern(graphics, style, na, nb, base, top, 0, solidTo);
  graphics.beginFill(0x000000, wallShade(a, b) * 0.7).drawPolygon(flat(face)).endFill();
  drawFaceShading(graphics, na, nb, base, top, 0, solidTo);
  graphics.lineStyle(line, COLOUR.outline, 0.8).drawPolygon(flat(face)).lineStyle(0);

  // The top of the solid part: lit, with a dark edge.
  const capAt = { x: base.x + (top.x - base.x) * solidTo, y: base.y + (top.y - base.y) * solidTo };
  const cap = [na, nb, fb, fa].map(point => ({ x: point.x + capAt.x, y: point.y + capAt.y }));
  const capColour = style === "art" ? COLOUR.cap : shadeColour(colour, 0.3);
  graphics.lineStyle(line, COLOUR.outline, 0.8).beginFill(capColour, style === "art" ? 0.55 : 1).drawPolygon(flat(cap)).endFill().lineStyle(0);

  if (kind === "window") drawWindow(graphics, na, nb, base, top);
}

/** The near side of a wall (toward the viewer), with its thickness: its ground line there. */
function nearSide(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const across = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const toward = facesViewer({ x: 0, y: 0 }, across) ? across : { x: -across.x, y: -across.y };
  const half = canvas.grid.size * WALL_THICKNESS / 2;
  return [{ x: a.x + toward.x * half, y: a.y + toward.y * half }, { x: b.x + toward.x * half, y: b.y + toward.y * half }];
}

/** A rectangle on a face, by shares (u along it, v up it), as four map points. */
function faceRect(a, b, base, top, u0, u1, v0, v1) {
  return [onFace(a, b, base, top, u0, v0), onFace(a, b, base, top, u1, v0), onFace(a, b, base, top, u1, v1), onFace(a, b, base, top, u0, v1)];
}

/**
 * A little window in a wall face: a wooden frame, four panes of glass with a
 * cross of glazing bars and a glint, and a sill below. About half a square
 * wide (less on a short wall), in the upper half of the wall.
 */
function drawWindow(graphics, a, b, base, top) {
  const size = canvas.grid.size;
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const height = Math.hypot(top.x - base.x, top.y - base.y) || 1;
  const halfWidth = Math.min(0.32, (size * 0.24) / length);
  const u0 = 0.5 - halfWidth, u1 = 0.5 + halfWidth;
  const tall = Math.min(0.4, (size * 0.42) / height);
  const v0 = 0.72 - tall, v1 = 0.72;
  const line = Math.max(1, size * 0.012);
  const frame = Math.min(0.06, (size * 0.035) / length), frameV = Math.min(0.06, (size * 0.035) / height);
  // The frame, then the glass inside it.
  graphics.lineStyle(line, COLOUR.outline, 0.9).beginFill(COLOUR.woodDark, 1).drawPolygon(flat(faceRect(a, b, base, top, u0, u1, v0, v1))).endFill();
  const glass = faceRect(a, b, base, top, u0 + frame, u1 - frame, v0 + frameV, v1 - frameV);
  graphics.lineStyle(0).beginFill(COLOUR.glass, 0.55).drawPolygon(flat(glass)).endFill();
  // A glint across the glass.
  const g0 = onFace(a, b, base, top, u0 + frame * 2, v0 + (v1 - v0) * 0.35), g1 = onFace(a, b, base, top, u0 + (u1 - u0) * 0.45, v1 - frameV * 2);
  graphics.lineStyle(line * 1.5, 0xffffff, 0.35).moveTo(g0.x, g0.y).lineTo(g1.x, g1.y);
  // The glazing bars: a cross.
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  const c0 = onFace(a, b, base, top, um, v0), c1 = onFace(a, b, base, top, um, v1);
  const c2 = onFace(a, b, base, top, u0, vm), c3 = onFace(a, b, base, top, u1, vm);
  graphics.lineStyle(line * 1.6, COLOUR.woodDark, 1).moveTo(c0.x, c0.y).lineTo(c1.x, c1.y).moveTo(c2.x, c2.y).lineTo(c3.x, c3.y);
  // The sill.
  const sill = faceRect(a, b, base, top, u0 - frame, u1 + frame, v0 - frameV * 1.2, v0);
  graphics.lineStyle(line, COLOUR.outline, 0.9).beginFill(COLOUR.cap, 0.85).drawPolygon(flat(sill)).endFill().lineStyle(0);
}

/**
 * The Dark Master's view of a shut secret door: the wall it hides in (same
 * style and colour as its neighbours), with the door's outline scratched in
 * dashes and a small watching eye, in the engraved style. Players see only
 * the wall.
 */
function drawSecretMark(graphics, a, b, base, top) {
  const size = canvas.grid.size;
  const [na, nb] = nearSide(a, b);
  const line = Math.max(1, size * 0.014);
  const ink = COLOUR.secret;
  // The door's outline: up one side, over a rounded top, down the other, in dashes.
  const outline = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const angle = Math.PI * i / steps;
    outline.push([0.5 - Math.cos(angle) * 0.32, 0.68 + Math.sin(angle) * 0.14]);
  }
  const path = [[0.18, 0], ...outline, [0.82, 0]];
  graphics.lineStyle(line, ink, 0.85);
  let dash = true;
  for (let i = 0; i < path.length - 1; i++) {
    const [u0, v0] = path[i], [u1, v1] = path[i + 1];
    const pieces = (i === 0 || i === path.length - 2) ? 6 : 1;
    for (let k = 0; k < pieces; k++) {
      dash = !dash;
      if (!dash) continue;
      const p0 = onFace(na, nb, base, top, u0 + (u1 - u0) * k / pieces, v0 + (v1 - v0) * k / pieces);
      const p1 = onFace(na, nb, base, top, u0 + (u1 - u0) * (k + 1) / pieces, v0 + (v1 - v0) * (k + 1) / pieces);
      graphics.moveTo(p0.x, p0.y).lineTo(p1.x, p1.y);
    }
  }
  // A small watching eye in the middle: an almond and its pupil.
  const length = Math.hypot(nb.x - na.x, nb.y - na.y) || 1;
  const height = Math.hypot(top.x - base.x, top.y - base.y) || 1;
  const eyeU = (size * 0.12) / length, eyeV = (size * 0.05) / height;
  const lid = sign => Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return onFace(na, nb, base, top, 0.5 + (t * 2 - 1) * eyeU, 0.45 + sign * Math.sin(t * Math.PI) * eyeV);
  });
  for (const sign of [1, -1]) {
    const points = lid(sign);
    graphics.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
  }
  graphics.lineStyle(0);
  const pupil = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI * 2 * i / 10;
    return onFace(na, nb, base, top, 0.5 + Math.cos(angle) * eyeU * 0.35, 0.45 + Math.sin(angle) * eyeV * 0.8);
  });
  graphics.beginFill(ink, 0.9).drawPolygon(flat(pupil)).endFill();
}

/**
 * A corner post where walls meet (or a wall ends): a small square pillar from
 * the ground to just above the walls, its near sides shaded and its top lit.
 * Closes the gaps where walls meet at corners.
 */
function drawPost(graphics, point, base, top, colour) {
  const size = canvas.grid.size;
  const half = size * POST_SIZE / 2;
  const corners = [
    { x: point.x - half, y: point.y - half }, { x: point.x + half, y: point.y - half },
    { x: point.x + half, y: point.y + half }, { x: point.x - half, y: point.y + half }
  ];
  const line = Math.max(1, size * 0.015);
  // The post's top stands a little above the walls: a fixed tenth of a square, whatever their height.
  const up = screenUp();
  const above = size * POST_ABOVE;
  const raised = { x: top.x + up.x * above, y: top.y + up.y * above };
  for (let index = 0; index < 4; index++) {
    const a = corners[index], b = corners[(index + 1) % 4];
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!facesViewer(point, middle)) continue;
    const face = faceOf(a, b, base, raised);
    graphics.beginFill(colour, 1).drawPolygon(flat(face)).endFill();
    graphics.beginFill(0x000000, wallShade(a, b)).drawPolygon(flat(face)).endFill();
    drawFaceShading(graphics, a, b, base, raised);
    graphics.lineStyle(line, COLOUR.outline, 0.8).drawPolygon(flat(face)).lineStyle(0);
  }
  const cap = corners.map(corner => ({ x: corner.x + raised.x, y: corner.y + raised.y }));
  graphics.lineStyle(line, COLOUR.outline, 0.8).beginFill(shadeColour(colour, 0.35), 1).drawPolygon(flat(cap)).endFill().lineStyle(0);
}

/** Door pictures (Foundry's door animation texture), loaded once: path → texture (null while loading). */
const doorTextures = new Map();

/** A door's picture, if it has one and it is loaded (loading it, and redrawing the door, if not). */
function doorTexture(document) {
  const src = document.animation?.texture;
  if (!src) return null;
  if (doorTextures.has(src)) return doorTextures.get(src);
  doorTextures.set(src, null);
  foundry.canvas.loadTexture(src).then(texture => {
    doorTextures.set(src, texture ?? null);
    if (texture) redrawWall(document.id);
  }).catch(error => console.warn(`VÅR BORG | Door picture could not be loaded: ${src}`, error));
  return null;
}

/** How long a door takes to open or shut, in milliseconds: its own setting, else its animation's. */
function doorDuration(document) {
  const animation = document.animation;
  return Number(animation?.duration) || CONFIG.Wall.animationTypes?.[animation?.type]?.duration || 500;
}

/**
 * Draw a door: each leaf moved as Foundry's door animation says (swing,
 * slide, swivel, ascend or descend; double doors; direction and strength),
 * showing the door's own picture when it has one, else wooden planks; a
 * locked door has an iron band across it.
 */
function drawDoor(graphics, document, a, b, base, top, openness) {
  const animation = document.animation ?? {};
  const leaves = doorLeaves(a, b, openness, {
    // Never set: swing (the default). Foundry's "None": the door vanishes as it opens.
    type: doorMotion(document.animation), direction: animation.direction, double: animation.double, strength: animation.strength
  });
  const texture = doorTexture(document);
  const line = Math.max(1, canvas.grid.size * 0.02);
  const mix = share => ({ x: base.x + (top.x - base.x) * share, y: base.y + (top.y - base.y) * share });
  leaves.forEach((leaf, index) => {
    if (leaf.alpha <= 0.01) return;
    const leafBase = mix(leaf.rise), leafTop = mix(leaf.rise + leaf.height);
    const face = faceOf(leaf.a, leaf.b, leafBase, leafTop);
    graphics.lineStyle(line * 2, COLOUR.woodDark, leaf.alpha);
    if (texture) {
      // The door's own picture across the leaf (the second leaf of a double door mirrored, as Foundry does).
      const flip = Boolean(animation.flip) !== (index === 1);
      const w = texture.width, h = texture.height;
      const corners = flip ? [{ x: w, y: h }, { x: 0, y: h }, { x: w, y: 0 }] : [{ x: 0, y: h }, { x: w, y: h }, { x: 0, y: 0 }];
      const t = triangleTransform(corners, [face[0], face[1], face[3]]);
      graphics.beginTextureFill({ texture, matrix: new PIXI.Matrix(t.a, t.b, t.c, t.d, t.tx, t.ty), alpha: leaf.alpha });
    } else {
      graphics.beginFill(COLOUR.wood, leaf.alpha);
    }
    graphics.drawPolygon(flat(face)).endFill();
    graphics.lineStyle(0);
    graphics.beginFill(0x000000, wallShade(leaf.a, leaf.b) * 0.7 * leaf.alpha).drawPolygon(flat(face)).endFill();
    if (!texture) {
      // Planks.
      graphics.lineStyle(line, COLOUR.woodDark, 0.6 * leaf.alpha);
      for (const share of [0.33, 0.66]) {
        const p = { x: leaf.a.x + (leaf.b.x - leaf.a.x) * share, y: leaf.a.y + (leaf.b.y - leaf.a.y) * share };
        graphics.moveTo(p.x + leafBase.x, p.y + leafBase.y).lineTo(p.x + leafTop.x, p.y + leafTop.y);
      }
    }
    if (document.ds === DOOR_STATE.LOCKED) {
      const band = partOf(leaf.a, leaf.b, leafBase, leafTop, 0.45, 0.58);
      graphics.lineStyle(0).beginFill(COLOUR.iron, leaf.alpha).drawPolygon(flat(band)).endFill();
    }
    graphics.lineStyle(0);
  });
}

/** Draw one wall (all its pieces). */
function drawWall(wall, picture) {
  const document = wall.document;
  // Only the walls of the Level being viewed (a wall set to no Level is on every one).
  if (canvas.level && typeof document.includedInLevel === "function" && !document.includedInLevel(canvas.level)) return;
  let kind = wallKind(document, game.user.isGM);
  // "Draws tactics wall" (Wall config): by default solid, ethereal and window walls and doors stand; terrain and invisible ones do not.
  if (!drawsTacticsWall(document.getFlag?.(SYSTEM, DRAW_FLAG), wallKind(document, true))) return;
  if (kind === "none") kind = "solid";
  const [x0, y0, x1, y1] = document.c;
  const a = { x: x0, y: y0 }, b = { x: x1, y: y1 };
  const scene = canvas.scene;
  const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  // On the edge of raised ground a wall stands on the higher side.
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const step = Math.max(2, canvas.grid.size * 0.1);
  const across = { x: -(y1 - y0) / length * step, y: (x1 - x0) / length * step };
  const ground = Math.max(
    groundHeightAt(scene, { x: middle.x + across.x, y: middle.y + across.y }, canvas.level),
    groundHeightAt(scene, { x: middle.x - across.x, y: middle.y - across.y }, canvas.level)
  );
  const height = heightOf(document);
  const base = liftOffset(ground) ?? { x: 0, y: 0 };
  const top = liftOffset(ground + height) ?? { x: 0, y: 0 };
  const style = sceneWallStyle();
  // A secret door shown as wall takes its colour from a wall joined to it, like its art.
  const secretArt = (kind === "solid" && document.door === DOOR.SECRET) ? borrowedArt(document) : null;
  const colour = secretArt ? wallColour(secretArt.from, { x: secretArt.from.x + secretArt.along.x * secretArt.length, y: secretArt.from.y + secretArt.along.y * secretArt.length }) : wallColour(a, b);
  // Its ends, for the corner posts (drawn once for all walls, in drawWalls): which way it runs from
  // each, and whether it is a door as this user sees it (a hidden secret door counts as wall).
  for (const [end, other] of [[a, b], [b, a]]) {
    const key = `${Math.round(end.x)},${Math.round(end.y)}`;
    const entry = postEnds.get(key) ?? { point: end, ground, height, colour, directions: [], door: false };
    if (entry.ground + entry.height < ground + height) Object.assign(entry, { ground, height, colour });
    entry.directions.push({ x: (other.x - end.x) / length, y: (other.y - end.y) / length });
    entry.door ||= (kind === "door");
    postEnds.set(key, entry);
  }
  const sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;

  // The top of the wall cut to a share of its height (1 = whole).
  const topAt = share => ({ x: base.x + (top.x - base.x) * share, y: base.y + (top.y - base.y) * share });
  const add = (graphics, piece, alpha, draw) => {
    draw(graphics, 1);
    const face = faceOf(piece.a, piece.b, base, top);
    const foot = { a: piece.a, b: piece.b, elevation: ground };
    graphics.sortLayer = sortLayer;
    // On the viewed floor, sorted back to front with figures and raised ground.
    graphics.elevation = viewFloor();
    graphics.zIndex = pieceDepth(piece) + SORT_NUDGE.wall;
    graphics.alpha = alpha;
    canvas.primary.addChild(graphics);
    pieces.push({ graphics, wallId: document.id, depth: graphics.zIndex, alpha, face, foot, draw, cut: false });
  };

  if (kind === "door") {
    const state = doors.get(document.id) ?? { current: document.ds === DOOR_STATE.OPEN ? 1 : 0 };
    state.target = document.ds === DOOR_STATE.OPEN ? 1 : 0;
    state.duration = doorDuration(document);
    doors.set(document.id, state);
    const openness = state.current;
    // A shut secret door (seen by the Dark Master) is its wall with the door scratched into it.
    const hidden = document.door === DOOR.SECRET && openness === 0 && state.target === 0;
    const borrowed = hidden ? borrowedArt(document) : null;
    const art = hidden ? artStrip(a, b, borrowed) : null;
    const hiddenColour = borrowed
      ? wallColour(borrowed.from, { x: borrowed.from.x + borrowed.along.x * borrowed.length, y: borrowed.from.y + borrowed.along.y * borrowed.length })
      : colour;
    const draw = hidden
      ? (graphics, share) => {
        drawWallPiece(graphics, "solid", a, b, base, topAt(share), picture, art, style, hiddenColour);
        drawSecretMark(graphics, a, b, base, topAt(share));
      }
      : (graphics, share) => drawDoor(graphics, document, a, b, base, topAt(share), openness);
    add(new PIXI.LegacyGraphics(), { a, b }, 1, draw);
    return;
  }
  for (const piece of wallPieces(a, b, canvas.grid.size)) {
    const art = artStrip(piece.a, piece.b, secretArt);
    const draw = (graphics, share) => drawWallPiece(graphics, kind, piece.a, piece.b, base, topAt(share), picture, art, style, colour);
    add(new PIXI.LegacyGraphics(), piece, 1, draw);
  }
}

/* -------------------------------------------- */
/*  Light and sight on standing things          */
/* -------------------------------------------- */

/**
 * A wall face, a standing figure or a patch of raised or sunken ground is
 * drawn somewhere else on screen than the flat ground under it, often over
 * ground outside the lit or seen area. Foundry
 * works light and sight out flat, so the face would come out dark. Instead,
 * each standing thing is lit and seen as its foot is: these are the faces
 * (map points) and the points at their foot to test.
 */
function standingThings() {
  const things = [];
  for (const piece of pieces) {
    if (piece.graphics.destroyed || !piece.face) continue;
    const { a, b, elevation } = piece.foot;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Just either side of the wall: a wall is seen from whichever side is in view.
    const step = Math.max(2, canvas.grid.size * 0.05);
    const across = { x: -(b.y - a.y) / length * step, y: (b.x - a.x) / length * step };
    things.push({
      face: piece.face.flatMap(point => [point.x, point.y]),
      feet: [
        { x: middle.x + across.x, y: middle.y + across.y, elevation },
        { x: middle.x - across.x, y: middle.y - across.y, elevation }
      ]
    });
  }
  // Raised and sunken ground (square tops, cliff faces, pit squares): lit and seen as the flat ground under them.
  things.push(...raisedGroundPatches());
  // Standing props (signposts, trees, pillars): lit and seen as the spot they stand on.
  things.push(...standingProps());
  // Standing figures: their outline (square and figure) is the token's own click area.
  for (const token of canvas.tokens?.placeables ?? []) {
    const area = token.hitArea;
    if (!token.mesh || token.document.hidden || !(area?.points?.length >= 6)) continue;
    const { x, y } = token.position;
    things.push({
      face: area.points.map((value, index) => value + (index % 2 ? y : x)),
      feet: [{ ...token.center, elevation: token.document.elevation }]
    });
  }
  return things;
}

/** Whether a point is inside a source's shape (as Foundry drew it, flat). */
function inShape(shape, point) {
  return Boolean(shape?.contains?.(point.x, point.y));
}

/**
 * Whether a point is lit, as Foundry decides it: inside a light (the scene's
 * global light counting only within its darkness range) and not inside a
 * darkness source. Falls back to the map's lights if Foundry's test is missing.
 */
function litAt(point, lights) {
  const effects = canvas.effects;
  try {
    if (typeof effects?.testInsideLight === "function") {
      if (typeof effects.testInsideDarkness === "function" && effects.testInsideDarkness(point)) return false;
      return effects.testInsideLight(point);
    }
  } catch (error) {
    console.warn("VÅR BORG | Light test failed", error);
  }
  return lights.some(light => inShape(light.shape, point));
}

/** The light sources that light the map (not the scene's global light). */
function mapLights() {
  const GlobalLight = foundry.canvas.sources.GlobalLightSource;
  return [...(canvas.effects?.lightSources ?? [])].filter(source => source.active && !(source instanceof GlobalLight));
}

/**
 * What can be seen: a standing thing whose foot a token sees (in its line of
 * sight) is seen whole, within its sight range or where its foot is lit.
 * Called after Foundry drew what can be seen (module/canvas/tactics-terrain.mjs).
 */
function showStandingThings(visibility) {
  const vision = visibility?.vision;
  if (!vision) return;
  const own = tacticsSight(vision);
  if (!own) return;
  own.erase.clear();
  own.add.clear();
  if (!tacticsViewOn()) {
    canvas.masks.vision.renderDirty = true;
    return;
  }
  // Nothing past the map's edge is seen in the tactics view (Foundry's sight reaches into the padding).
  eraseOutsideScene(own.erase);
  const viewers = [...(canvas.effects?.visionSources ?? [])]
    .filter(source => source.active && !source.isBlinded && !source.isPreview);
  if (viewers.length) {
    const lights = mapLights();
    // Raised and sunken tops: the flat sight where each is drawn on screen is taken away, then the token's actual
    // sight and the lit areas, cut to each top and lifted, are added, so the edge of what is seen follows its real
    // outline (instead of stepping square by square) and is not seen twice.
    showRaisedTops(own, viewers, lights);
    for (const { face, feet, top } of standingThings()) {
      // Square tops are shown by their cut outline above.
      if (top) continue;
      // One and the same spot at its foot must be in a token's line of sight and either within its sight
      // range or lit: a wall lit on its far side (a lamp inside a hut) and seen only from its dark near side stays dark.
      let shown = false;
      for (const foot of feet) {
        const looking = viewers.filter(viewer => inShape(viewer.los ?? viewer.light, foot));
        if (!looking.length) continue;
        // Within its sight range, or lit (Foundry's own test: global light only within its darkness range,
        // every light, and darkness sources).
        if (looking.some(viewer => inShape(viewer.shape, foot)) || litAt(foot, lights)) { shown = true; break; }
      }
      if (shown) own.add.beginFill(0xFF0000).drawPolygon(face).endFill();
    }
  }
  canvas.masks.vision.renderDirty = true;
}

/**
 * The tactics view's own part of what can be seen, drawn after Foundry's
 * (after its darkness too): an eraser (the flat sight where raised ground is
 * drawn on screen, and past the map's edge) and what is added back (the lifted
 * tops and the standing things). Made once for each vision container.
 */
function tacticsSight(vision) {
  if (vision.destroyed) return null;
  let own = vision.varBorgTactics;
  if (!own || own.erase.destroyed) {
    const erase = new PIXI.LegacyGraphics();
    erase.blendMode = PIXI.BLEND_MODES.ERASE;
    const add = new PIXI.LegacyGraphics();
    add.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
    own = vision.varBorgTactics = { erase, add };
  }
  // Last of all, so nothing of Foundry's is drawn over them.
  vision.addChild(own.erase);
  vision.addChild(own.add);
  return own;
}

/** Take away all sight outside the scene's own area (its padding and beyond). */
function eraseOutsideScene(graphics) {
  const scene = canvas.dimensions.sceneRect;
  const far = Math.max(canvas.dimensions.width, canvas.dimensions.height) * 4;
  const left = scene.x - far, top = scene.y - far, right = scene.right + far, bottom = scene.bottom + far;
  graphics.beginFill(0xFF0000)
    .drawRect(left, top, right - left, scene.y - top)
    .drawRect(left, scene.bottom, right - left, bottom - scene.bottom)
    .drawRect(left, scene.y, scene.x - left, scene.height)
    .drawRect(scene.right, scene.y, right - scene.right, scene.height)
    .endFill();
}

/* -------------------------------------------- */
/*  Cutting shapes (Foundry's clipper library)  */
/* -------------------------------------------- */

const CLIP_SCALE = 100;

/** A shape as clipper paths (whole numbers). */
function pathsOf(shape) {
  if (!shape) return [];
  try {
    if (typeof shape.toClipperPoints === "function") return [shape.toClipperPoints({ scalingFactor: CLIP_SCALE })];
    if (typeof shape.toPolygon === "function") return [shape.toPolygon().toClipperPoints({ scalingFactor: CLIP_SCALE })];
  } catch (error) {
    console.warn("VÅR BORG | Reading a shape failed", error);
  }
  return [];
}

/** Flat point lists as clipper paths, all turned the same way. */
function pathsFromPoints(lists) {
  return lists.map(points => {
    const path = [];
    for (let i = 0; i < points.length; i += 2) path.push({ X: Math.round(points[i] * CLIP_SCALE), Y: Math.round(points[i + 1] * CLIP_SCALE) });
    if (!ClipperLib.Clipper.Orientation(path)) path.reverse();
    return path;
  });
}

/** Clipper paths moved by an offset (map units). */
function movedPaths(paths, offset) {
  const dx = Math.round(offset.x * CLIP_SCALE), dy = Math.round(offset.y * CLIP_SCALE);
  return paths.map(path => path.map(point => ({ X: point.X + dx, Y: point.Y + dy })));
}

/** One clipper operation (intersection, difference or union) of two sets of paths. */
function clipPaths(subject, clip, type) {
  if (!subject.length) return [];
  if (!clip.length) return type === ClipperLib.ClipType.ctIntersection ? [] : subject;
  try {
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
    clipper.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
    const out = new ClipperLib.Paths();
    clipper.Execute(type, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return out.filter(path => path.length >= 3);
  } catch (error) {
    console.warn("VÅR BORG | Cutting a shape failed", error);
    return [];
  }
}

/** Draw clipper paths (outlines with their holes) into a graphics, moved by an offset. */
function drawPaths(graphics, paths, offset = { x: 0, y: 0 }) {
  const flat = path => path.flatMap(point => [(point.X / CLIP_SCALE) + offset.x, (point.Y / CLIP_SCALE) + offset.y]);
  const outers = [], holes = [];
  for (const path of paths) (ClipperLib.Clipper.Orientation(path) ? outers : holes).push(flat(path));
  for (const outer of outers) {
    graphics.beginFill(0xFF0000).drawPolygon(outer);
    const shape = new PIXI.Polygon(outer);
    for (const hole of holes) {
      if (!shape.contains(hole[0], hole[1])) continue;
      graphics.beginHole().drawPolygon(hole).endHole();
    }
    graphics.endFill();
  }
}

/**
 * The screen area a raised block takes up, as map paths: its own area at the
 * height of the ground around it, at its top, and every side between.
 */
function sweptPaths(area, baseLift, lift) {
  const sweep = [...movedPaths(area, baseLift), ...movedPaths(area, lift)];
  const bx = Math.round(baseLift.x * CLIP_SCALE), by = Math.round(baseLift.y * CLIP_SCALE);
  const tx = Math.round(lift.x * CLIP_SCALE), ty = Math.round(lift.y * CLIP_SCALE);
  for (const path of area) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i], b = path[(i + 1) % path.length];
      const side = [
        { X: a.X + bx, Y: a.Y + by }, { X: b.X + bx, Y: b.Y + by },
        { X: b.X + tx, Y: b.Y + ty }, { X: a.X + tx, Y: a.Y + ty }
      ];
      if (!ClipperLib.Clipper.Orientation(side)) side.reverse();
      sweep.push(side);
    }
  }
  return unionOf(sweep);
}

/** The union of a set of paths. */
function unionOf(paths) {
  try {
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
    const out = new ClipperLib.Paths();
    clipper.Execute(ClipperLib.ClipType.ctUnion, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    return out.filter(path => path.length >= 3);
  } catch (error) {
    console.warn("VÅR BORG | Joining shapes failed", error);
    return paths;
  }
}

/** Each top's own area (its outline less its holes and less the smaller tops inside it), worked out once per ground. */
let ownAreas = { tops: null, count: 0, areas: [] };

/** The tops drawn now, each with its own area as clipper paths. */
function topsWithAreas() {
  const tops = raisedTops();
  if (ownAreas.tops === tops && ownAreas.count === tops.length) return ownAreas.areas;
  // Largest first: a smaller top later in the list sits on (or in) a larger one, and takes its part.
  const outlines = tops.map(top => pathsFromPoints(top.outlines));
  const areas = tops.map((top, index) => {
    let area = clipPaths(outlines[index], pathsFromPoints(top.holes ?? []), ClipperLib.ClipType.ctDifference);
    const later = outlines.slice(index + 1).flat();
    if (later.length) area = clipPaths(area, later, ClipperLib.ClipType.ctDifference);
    // Where it is drawn on screen: a raised block from the ground around it to its top; a pit, its opening.
    const screen = !area.length ? [] : (top.raised ? sweptPaths(area, top.baseLift, top.lift) : movedPaths(area, top.baseLift));
    return { top, area, screen };
  });
  ownAreas = { tops, count: tops.length, areas };
  return areas;
}

/** Whether the scene's global light lights the map now (only within its darkness range). */
function globalLightNow() {
  const global = canvas.environment?.globalLightSource;
  if (!global?.active) return false;
  const level = canvas.environment.darknessLevel ?? 0;
  const { min = 0, max = 1 } = global.data?.darkness ?? {};
  return (level >= min) && (level <= max);
}

/**
 * Show raised and sunken tops as the token sees them. First the flat sight
 * where each is drawn on screen is taken away (a raised block: from the
 * ground around it up to its top; a pit: its opening). Then its sight within
 * range, and the lit areas in its line of sight, are cut to its own area and
 * drawn lifted where the top is drawn (a pit's floor only within its opening).
 */
function showRaisedTops(own, viewers, lights) {
  const globalLit = globalLightNow();
  const ClipType = ClipperLib.ClipType;
  const tops = topsWithAreas();
  for (const { screen } of tops) if (screen.length) drawPaths(own.erase, screen);
  const lightPaths = globalLit ? null : lights.map(light => pathsOf(light.shape)).filter(paths => paths.length);
  for (const { top, area } of tops) {
    if (!area.length) continue;
    // A pit's floor is seen only within its opening (drawn at the ground around it).
    const within = top.raised ? area
      : clipPaths(area, movedPaths(area, { x: top.baseLift.x - top.lift.x, y: top.baseLift.y - top.lift.y }), ClipType.ctIntersection);
    if (!within.length) continue;
    for (const viewer of viewers) {
      // Within its sight range.
      drawPaths(own.add, clipPaths(within, pathsOf(viewer.shape), ClipType.ctIntersection), top.lift);
      // Lit, within its line of sight.
      const seen = clipPaths(within, pathsOf(viewer.los ?? viewer.light), ClipType.ctIntersection);
      if (!seen.length) continue;
      if (globalLit) drawPaths(own.add, seen, top.lift);
      else for (const paths of lightPaths) drawPaths(own.add, clipPaths(seen, paths, ClipType.ctIntersection), top.lift);
    }
  }
}

/** How bright dim light makes a standing thing (1 = bright light). */
const DIM_LIGHT = 0.6;

/** The light added to standing things, in Foundry's light layer. */
let wallGlow = null;

/**
 * Light: a standing thing whose foot is lit is lit over its whole face, as
 * brightly as its foot (bright or dim light). Added to Foundry's light layer
 * each time it is rebuilt.
 */
function lightStandingThings() {
  if (wallGlow && !wallGlow.destroyed) wallGlow.destroy();
  wallGlow = null;
  const layer = canvas.effects?.illumination?.lights;
  if (!layer || !tacticsViewOn()) return;
  const lights = mapLights();
  if (!lights.length) return;
  const glow = new PIXI.LegacyGraphics();
  glow.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  for (const { face, feet } of standingThings()) {
    let level = 0;
    for (const light of lights) {
      for (const foot of feet) {
        if (!inShape(light.shape, foot)) continue;
        const distance = Math.hypot(foot.x - light.data.x, foot.y - light.data.y);
        level = Math.max(level, distance <= (light.data.bright ?? 0) ? 1 : DIM_LIGHT);
      }
    }
    if (!level) continue;
    const grey = Math.round(255 * level);
    glow.beginFill((grey << 16) | (grey << 8) | grey, 1).drawPolygon(face).endFill();
  }
  wallGlow = glow;
  layer.addChild(glow);
}

/** Light and sight again, after the walls or figures changed (Foundry gathers these into one per frame). */
function refreshStandingLight() {
  if (canvas?.ready) canvas.perception.update({ refreshLighting: true, refreshVision: true });
}

/** Draw every wall again (view switched, ground or walls changed, scene drawn). */
export function drawWalls() {
  clearPieces();
  try {
    if (!tacticsViewOn() || !canvas?.ready || !canvas.primary || !canvas.walls) return;
    const picture = mapPicture();
    postEnds.clear();
    for (const wall of canvas.walls.placeables) drawWall(wall, picture);
    drawPosts();
    queueFade();
    refreshStandingLight();
  } catch (error) {
    // Walls are only a look; never let them break the scene.
    console.error("VÅR BORG | Tactics walls failed", error);
    clearPieces();
  }
}

/** The ends of the walls drawn, for corner posts: rounded "x,y" → the tallest wall there. */
const postEnds = new Map();

/** Draw a post at every wall end, each its own piece sorted with walls and figures. */
function drawPosts() {
  const sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
  for (const [key, { point, ground, height, colour, directions, door }] of postEnds) {
    if (!needsPost(directions, door)) continue;
    const base = liftOffset(ground) ?? { x: 0, y: 0 };
    const top = liftOffset(ground + height) ?? { x: 0, y: 0 };
    const topAt = share => ({ x: base.x + (top.x - base.x) * share, y: base.y + (top.y - base.y) * share });
    const draw = (graphics, share) => drawPost(graphics, point, base, topAt(share), colour);
    const graphics = new PIXI.LegacyGraphics();
    draw(graphics, 1);
    graphics.sortLayer = sortLayer;
    graphics.elevation = viewFloor();
    graphics.zIndex = depthKey(point) + SORT_NUDGE.wall + 0.002;
    canvas.primary.addChild(graphics);
    const half = canvas.grid.size * POST_SIZE / 2;
    const face = faceOf({ x: point.x - half, y: point.y + half }, { x: point.x + half, y: point.y + half }, base, top);
    pieces.push({ graphics, wallId: `post:${key}`, depth: graphics.zIndex, alpha: 1, face, foot: { a: point, b: point, elevation: ground }, draw, cut: false });
  }
}

/** Redraw one wall (a door swinging, a wall changed). */
function redrawWall(wallId) {
  clearPieces(wallId);
  const wall = canvas.walls?.get(wallId);
  if (!wall || !tacticsViewOn()) return;
  try {
    drawWall(wall, mapPicture());
  } catch (error) {
    console.error("VÅR BORG | Tactics wall failed", error);
  }
  queueFade();
  // A swinging door is lit again once it stops.
  if (!swinging) refreshStandingLight();
}

/** Swing doors toward their open or shut state, a little each frame. */
function swingDoors() {
  if (swinging) return;
  swinging = () => {
    let moving = false;
    for (const [wallId, state] of doors) {
      if (state.current === state.target) continue;
      // As long as the door's own animation takes (Wall config); at once under reduced motion.
      const duration = reducedMotion() ? 0 : (state.duration ?? 500);
      state.current = stepOpenness(state.current, state.target, canvas.app.ticker.deltaMS, duration);
      redrawWall(wallId);
      moving = true;
    }
    if (!moving) {
      canvas.app.ticker.remove(swinging);
      swinging = null;
      refreshStandingLight();
    }
  };
  canvas.app.ticker.add(swinging);
}

/** Where a piece's whole face is on screen (even while it is cut down), as a rectangle. */
function screenBounds(face) {
  const transform = canvas.stage.worldTransform;
  const points = face.map(point => transform.apply(point));
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Draw a piece whole, or cut down to a low stub. */
function setCut(piece, cut) {
  if (piece.cut === cut) return;
  piece.cut = cut;
  piece.graphics.clear();
  piece.draw(piece.graphics, cut ? CUT_HEIGHT : 1);
}

/**
 * Pieces of wall that stand in front of a token and cover it on screen are
 * cut down to a low stub (or faded, if this user prefers), so nobody is lost
 * behind a wall.
 */
function refreshFade() {
  fadeQueued = false;
  if (!pieces.length) return;
  const mode = cutaway();
  const figures = (canvas.tokens?.placeables ?? [])
    .filter(token => token.visible && token.mesh && !token.mesh.destroyed)
    .map(token => ({ depth: depthKey(token.center), bounds: token.mesh.getBounds() }));
  for (const piece of pieces) {
    if (piece.graphics.destroyed) continue;
    const bounds = screenBounds(piece.face);
    const hides = figures.some(figure => piece.depth > figure.depth && overlaps(bounds, figure.bounds));
    if (mode === "cut") {
      setCut(piece, hides);
      piece.graphics.alpha = piece.alpha;
    } else {
      setCut(piece, false);
      piece.graphics.alpha = hides ? Math.min(piece.alpha, FADED) : piece.alpha;
    }
  }
}

/** Check the fading on the next frame (once, however many tokens moved). */
function queueFade() {
  if (fadeQueued || !pieces.length) return;
  fadeQueued = true;
  requestAnimationFrame(refreshFade);
}

/** A wall changed: a door opened or shut swings; anything else redraws. */
function onWallUpdate(document, changes) {
  if (document.parent !== canvas?.scene || !tacticsViewOn()) return;
  const doorOnly = Object.keys(changes).every(key => ["_id", "ds"].includes(key));
  if (doorOnly && doors.has(document.id)) {
    const state = doors.get(document.id);
    state.target = document.ds === DOOR_STATE.OPEN ? 1 : 0;
    // A locked or unlocked door redraws at once; an opening or closing one moves as its animation says.
    redrawWall(document.id);
    swingDoors();
    return;
  }
  // Anything else (moved, retyped, made taller…) can change the corner posts: draw all the walls again.
  queueWalls();
}

/** A full redraw waiting, so a burst of wall changes (a corner shared by two walls) redraws once. */
let wallsQueued = null;

/** Draw all the walls (and their corner posts) again shortly, once. */
function queueWalls() {
  if (wallsQueued) clearTimeout(wallsQueued);
  wallsQueued = setTimeout(() => {
    wallsQueued = null;
    drawWalls();
  }, 30);
}

/** The wall height field in Wall config. */
function addWallField(app, element) {
  const wall = app.document;
  if (!wall || element.querySelector(".var-borg-tactics-wall")) return;
  const anchor = element.querySelector('[name="dir"]')?.closest(".form-group");
  if (!anchor) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const own = wall.getFlag(SYSTEM, WALL_HEIGHT_FLAG) ?? "";
  let fallback = DEFAULT_WALL_HEIGHT;
  try { fallback = game.settings.get(SYSTEM, WALL_HEIGHT); } catch { /* the default */ }
  const draws = drawsTacticsWall(wall.getFlag(SYSTEM, DRAW_FLAG), wallKind(wall, true)) ? "checked" : "";
  anchor.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-tactics-wall">
      <label for="${app.id}-vb-wall-draws">${t("WallDraws")}</label>
      <div class="form-fields">
        <input type="checkbox" id="${app.id}-vb-wall-draws" name="flags.${SYSTEM}.${DRAW_FLAG}" ${draws}>
      </div>
      <p class="hint">${t("WallDrawsHint")}</p>
    </div>
    <div class="form-group var-borg-tactics-wall">
      <label for="${app.id}-vb-wall-height">${t("WallHeight")}</label>
      <div class="form-fields">
        <input type="number" id="${app.id}-vb-wall-height" name="flags.${SYSTEM}.${WALL_HEIGHT_FLAG}"
          value="${foundry.utils.escapeHTML(String(own))}" min="0" step="1" placeholder="${fallback}">
      </div>
      <p class="hint">${t("WallHeightHint")}</p>
    </div>`);
}

/** A new door with no animation chosen gets Swing, so the tactics view and Foundry's own door agree. */
function swingByDefault(document, data) {
  if (!(Number(data.door) > 0) || data.animation?.type) return;
  document.updateSource({ animation: { ...(document._source.animation ?? {}), type: "swing" } });
}

/** A wall made into a door, with no animation chosen, gets Swing too. */
function swingWhenMadeDoor(document, changes) {
  if (!("door" in changes) || !(Number(changes.door) > 0) || Number(document.door) > 0) return;
  if (changes.animation?.type || document.animation?.type) return;
  changes.animation = foundry.utils.mergeObject(changes.animation ?? {}, { type: "swing" }, { inplace: false });
}

/** The wall style field in Scene config, under the "Opens in" choice (or the navigation box). */
function addSceneStyleField(app, element) {
  const scene = app.document;
  if (!scene || element.querySelector(".var-borg-wall-style")) return;
  const anchor = (element.querySelector(".var-borg-start-view")
    ?? element.querySelector('[name="navigation"]')?.closest(".form-group")
    ?? element.querySelector('[name="name"]')?.closest(".form-group"));
  if (!anchor) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const chosen = scene.getFlag(SYSTEM, WALL_STYLE) ?? "art";
  const options = WALL_STYLES.map(value =>
    `<option value="${value}" ${value === chosen ? "selected" : ""}>${t(`WallStyle.${value}`)}</option>`).join("");
  anchor.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-wall-style">
      <label for="${app.id}-vb-wall-style">${t("WallStyleLabel")}</label>
      <div class="form-fields">
        <select id="${app.id}-vb-wall-style" name="flags.${SYSTEM}.${WALL_STYLE}">${options}</select>
      </div>
      <p class="hint">${t("WallStyleHint")}</p>
    </div>`);
}

/** The ground a wall stands on: the higher side, so a wall on the edge of raised ground stands on its rim. */
function wallGround(document) {
  const [x0, y0, x1, y1] = document.c;
  const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const step = Math.max(2, canvas.grid.size * 0.1);
  const across = { x: -(y1 - y0) / length * step, y: (x1 - x0) / length * step };
  return Math.max(
    groundHeightAt(canvas.scene, { x: middle.x + across.x, y: middle.y + across.y }, canvas.level),
    groundHeightAt(canvas.scene, { x: middle.x - across.x, y: middle.y - across.y }, canvas.level)
  );
}

/**
 * Door icons on raised ground: Foundry puts a door's icon flat at the middle
 * of its line on the map. In the tactics view it is lifted onto the ground
 * the door stands on. Wraps DoorControl#reposition.
 */
function liftDoorIcons() {
  const DoorControl = foundry.canvas.containers.DoorControl;
  const reposition = DoorControl.prototype.reposition;
  DoorControl.prototype.reposition = function(...args) {
    const result = reposition.apply(this, args);
    try {
      if (tacticsViewOn() && this.wall?.document && canvas?.scene) {
        const lift = liftOffset(wallGround(this.wall.document));
        if (lift) this.position.set(this.position.x + lift.x, this.position.y + lift.y);
      }
    } catch (error) {
      console.error("VÅR BORG | Lifting a door icon failed", error);
    }
    return result;
  };
}

/** Place every door icon again (the ground or the view changed). */
function repositionDoorIcons() {
  for (const wall of canvas?.walls?.placeables ?? []) wall.doorControl?.reposition?.();
}

/** Register the setting and the hooks. Called once at init. */
export function registerTacticsWalls() {
  game.settings.register(SYSTEM, WALL_HEIGHT, {
    name: "VARBORG.Settings.TacticsWallHeight.Name",
    hint: "VARBORG.Settings.TacticsWallHeight.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 40, step: 1 },
    default: DEFAULT_WALL_HEIGHT,
    onChange: () => drawWalls()
  });
  game.settings.register(SYSTEM, WALL_CUTAWAY, {
    name: "VARBORG.Settings.TacticsWallCutaway.Name",
    hint: "VARBORG.Settings.TacticsWallCutaway.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: String,
    choices: {
      cut: "VARBORG.Settings.TacticsWallCutaway.Cut",
      fade: "VARBORG.Settings.TacticsWallCutaway.Fade"
    },
    default: "cut",
    onChange: () => {
      queueFade();
      // Standing props follow the same choice (module/canvas/tactics-props.mjs).
      Hooks.callAll("varBorgTacticsCutaway");
    }
  });
  Hooks.on("varBorgTacticsGround", drawWalls);
  Hooks.on("canvasTearDown", () => {
    pieces = [];
    postEnds.clear();
    doors.clear();
    if (swinging) canvas.app?.ticker.remove(swinging);
    swinging = null;
  });
  // A wall added or removed changes the corner posts: draw all the walls again.
  Hooks.on("createWall", document => { if (document.parent === canvas?.scene && tacticsViewOn()) queueWalls(); });
  Hooks.on("updateWall", onWallUpdate);
  Hooks.on("deleteWall", document => {
    doors.delete(document.id);
    if (document.parent === canvas?.scene && tacticsViewOn()) queueWalls();
  });
  // Tokens moving, appearing or changing: check which walls hide them.
  Hooks.on("refreshToken", queueFade);
  Hooks.on("canvasPan", queueFade);
  Hooks.on("renderWallConfig", addWallField);
  liftDoorIcons();
  // The ground was drawn again, or the view switched: door icons go to the new ground.
  Hooks.on("varBorgTacticsGround", repositionDoorIcons);
  // New doors (and walls made into doors) start with the Swing animation, the default.
  Hooks.on("preCreateWall", swingByDefault);
  Hooks.on("preUpdateWall", swingWhenMadeDoor);
  Hooks.on("renderSceneConfig", addSceneStyleField);
  // The scene's wall style changed: draw its walls again.
  Hooks.on("updateScene", (scene, changes) => {
    if (scene === canvas?.scene && (WALL_STYLE in (changes.flags?.[SYSTEM] ?? {}))) drawWalls();
  });
  Hooks.on("lightingRefresh", lightStandingThings);
  // While the board turns smoothly the walls are hidden; they are redrawn for the new side.
  Hooks.on("varBorgTacticsTurning", turning => {
    for (const piece of pieces) if (!piece.graphics.destroyed) piece.graphics.visible = !turning;
    if (wallGlow && !wallGlow.destroyed) wallGlow.visible = !turning;
  });
  Hooks.on("varBorgTacticsVisibility", showStandingThings);
  // A figure that moved is lit and seen where it now stands.
  Hooks.on("updateToken", (document, changes) => {
    if (tacticsViewOn() && document.parent === canvas?.scene && ["x", "y", "elevation"].some(key => key in changes)) {
      refreshStandingLight();
    }
  });
}
