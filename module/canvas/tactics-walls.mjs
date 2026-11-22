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
import { liftOffset, mapPicture, viewFloor, drawFootShadow, raisedGroundPatches } from "./tactics-terrain.mjs";
import { groundHeightAt } from "../terrain-elevation.mjs";
import { depthKey, SORT_NUDGE, facesViewer } from "../rules/tactics-view.mjs";
import {
  wallKind, wallPieces, pieceDepth, wallShade, doorLeaf, stepOpenness, overlaps, triangleTransform, DOOR_STATE, DOOR, SENSE,
  wallPattern, shadeColour, WALL_STYLES, needsPost
} from "../rules/tactics-walls.mjs";

const SYSTEM = "var-borg";
/** The world setting: how tall walls stand, in grid units (feet). */
export const WALL_HEIGHT = "tacticsWallHeight";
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
  try { return Number(game.settings.get(SYSTEM, WALL_HEIGHT)) || 10; }
  catch { return 10; }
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

/** Reads colours off a small copy of the map picture, made once per scene drawing. */
let sampler = null;

/** A reader of the map's colours at map points (null without a map picture). */
function makeSampler(picture) {
  if (!picture?.texture?.valid) return null;
  try {
    const texture = picture.texture;
    const scale = Math.min(1, 256 / Math.max(texture.width, texture.height));
    const sprite = new PIXI.Sprite(texture);
    sprite.scale.set(scale);
    const small = canvas.app.renderer.generateTexture(sprite, { resolution: 1 });
    const pixels = canvas.app.renderer.extract.pixels(small);
    const width = small.width, height = small.height;
    small.destroy(true);
    sprite.destroy();
    const toPicture = picture.matrix.clone().invert();
    return point => {
      const at = toPicture.apply(point);
      const x = Math.floor(at.x * scale), y = Math.floor(at.y * scale);
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const index = ((y * width) + x) * 4;
      return [pixels[index], pixels[index + 1], pixels[index + 2]];
    };
  } catch (error) {
    console.warn("VÅR BORG | Could not read the map's colours for walls", error);
    return null;
  }
}

/** A wall's colour: the average of the map along it (its own art), a little darkened; plain stone without one. */
function wallColour(a, b) {
  if (!sampler) return COLOUR.plain;
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const colour = sampler({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (!colour) continue;
    sum[0] += colour[0]; sum[1] += colour[1]; sum[2] += colour[2];
    count++;
  }
  if (!count) return COLOUR.plain;
  const average = (sum[0] / count << 16) | (sum[1] / count << 8) | (sum[2] / count);
  return shadeColour(average, -0.15);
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
  const solidTo = kind === "window" ? 0.35 : 1;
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

  if (kind === "window") {
    // Glass above the low wall.
    const glass = partOf(a, b, base, top, solidTo, 1);
    graphics.lineStyle(line * 2, COLOUR.woodDark, 0.9);
    graphics.beginFill(COLOUR.glass, 0.25).drawPolygon(flat(glass)).endFill();
    graphics.lineStyle(0);
  }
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
  const raised = { x: top.x + (top.x - base.x) * 0.06, y: top.y + (top.y - base.y) * 0.06 };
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

/** Draw a door panel: its leaf (turned by how open it is), frame, and a band if locked. */
function drawDoor(graphics, document, a, b, base, top, openness, isSecret) {
  const leaf = doorLeaf(a, b, openness);
  const face = faceOf(leaf.a, leaf.b, base, top);
  const line = Math.max(1, canvas.grid.size * 0.02);
  graphics.lineStyle(line * 2, isSecret ? COLOUR.secret : COLOUR.woodDark, 1);
  graphics.beginFill(COLOUR.wood, 1).drawPolygon(flat(face)).endFill();
  graphics.lineStyle(0);
  graphics.beginFill(0x000000, wallShade(leaf.a, leaf.b) * 0.7).drawPolygon(flat(face)).endFill();
  // Planks.
  graphics.lineStyle(line, COLOUR.woodDark, 0.6);
  for (const t of [0.33, 0.66]) {
    const p = { x: leaf.a.x + (leaf.b.x - leaf.a.x) * t, y: leaf.a.y + (leaf.b.y - leaf.a.y) * t };
    graphics.moveTo(p.x + base.x, p.y + base.y).lineTo(p.x + top.x, p.y + top.y);
  }
  // A locked door has an iron band across it.
  if (document.ds === DOOR_STATE.LOCKED) {
    const band = partOf(leaf.a, leaf.b, base, top, 0.45, 0.58);
    graphics.lineStyle(0).beginFill(COLOUR.iron, 1).drawPolygon(flat(band)).endFill();
  }
  graphics.lineStyle(0);
}

/** Draw one wall (all its pieces). */
function drawWall(wall, picture) {
  const document = wall.document;
  // Only the walls of the Level being viewed (a wall set to no Level is on every one).
  if (canvas.level && typeof document.includedInLevel === "function" && !document.includedInLevel(canvas.level)) return;
  const kind = wallKind(document, game.user.isGM);
  if (kind === "none") return;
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
    doors.set(document.id, state);
    const openness = state.current;
    const draw = (graphics, share) => drawDoor(graphics, document, a, b, base, topAt(share), openness, document.door === 2);
    add(new PIXI.LegacyGraphics(), doorLeaf(a, b, openness), 1, draw);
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
  if (!vision || !tacticsViewOn()) return;
  const viewers = [...(canvas.effects?.visionSources ?? [])]
    .filter(source => source.active && !source.isBlinded && !source.isPreview);
  if (!viewers.length) return;
  const lights = mapLights();
  const globalLit = canvas.environment?.globalLightSource?.active ?? false;
  let changed = false;
  for (const { face, feet } of standingThings()) {
    const seen = viewers.filter(viewer => feet.some(foot => inShape(viewer.los ?? viewer.light, foot)));
    if (!seen.length) continue;
    if (seen.some(viewer => feet.some(foot => inShape(viewer.shape, foot)))) {
      vision.sight.beginFill(0xFF0000).drawPolygon(face).endFill();
      changed = true;
    }
    const lit = globalLit || lights.some(light => feet.some(foot => inShape(light.shape, foot)));
    if (lit) {
      vision.light.sources.beginFill(0xFF0000).drawPolygon(face).endFill();
      vision.light.mask.beginFill(0xFF0000).drawPolygon(face).endFill();
      changed = true;
    }
  }
  if (changed) canvas.masks.vision.renderDirty = true;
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
    sampler = makeSampler(picture);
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
    const duration = reducedMotion() ? 0 : 300;
    for (const [wallId, state] of doors) {
      if (state.current === state.target) continue;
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
    // A locked or unlocked door redraws at once; an opening or closing one swings.
    redrawWall(document.id);
    swingDoors();
    return;
  }
  redrawWall(document.id);
}

/** The wall height field in Wall config. */
function addWallField(app, element) {
  const wall = app.document;
  if (!wall || element.querySelector(".var-borg-tactics-wall")) return;
  const anchor = element.querySelector('[name="dir"]')?.closest(".form-group");
  if (!anchor) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const own = wall.getFlag(SYSTEM, WALL_HEIGHT_FLAG) ?? "";
  let fallback = 10;
  try { fallback = game.settings.get(SYSTEM, WALL_HEIGHT); } catch { /* the default */ }
  anchor.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-tactics-wall">
      <label for="${app.id}-vb-wall-height">${t("WallHeight")}</label>
      <div class="form-fields">
        <input type="number" id="${app.id}-vb-wall-height" name="flags.${SYSTEM}.${WALL_HEIGHT_FLAG}"
          value="${foundry.utils.escapeHTML(String(own))}" min="0" step="1" placeholder="${fallback}">
      </div>
      <p class="hint">${t("WallHeightHint")}</p>
    </div>`);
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

/** Register the setting and the hooks. Called once at init. */
export function registerTacticsWalls() {
  game.settings.register(SYSTEM, WALL_HEIGHT, {
    name: "VARBORG.Settings.TacticsWallHeight.Name",
    hint: "VARBORG.Settings.TacticsWallHeight.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 40, step: 1 },
    default: 10,
    onChange: () => drawWalls()
  });
  game.settings.register(SYSTEM, WALL_CUTAWAY, {
    name: "VARBORG.Settings.TacticsWallCutaway.Name",
    hint: "VARBORG.Settings.TacticsWallCutaway.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      cut: "VARBORG.Settings.TacticsWallCutaway.Cut",
      fade: "VARBORG.Settings.TacticsWallCutaway.Fade"
    },
    default: "cut",
    onChange: () => queueFade()
  });
  Hooks.on("varBorgTacticsGround", drawWalls);
  Hooks.on("canvasTearDown", () => {
    pieces = [];
    sampler = null;
    postEnds.clear();
    doors.clear();
    if (swinging) canvas.app?.ticker.remove(swinging);
    swinging = null;
  });
  Hooks.on("createWall", document => { if (document.parent === canvas?.scene) redrawWall(document.id); });
  Hooks.on("updateWall", onWallUpdate);
  Hooks.on("deleteWall", document => {
    doors.delete(document.id);
    clearPieces(document.id);
  });
  // Tokens moving, appearing or changing: check which walls hide them.
  Hooks.on("refreshToken", queueFade);
  Hooks.on("canvasPan", queueFade);
  Hooks.on("renderWallConfig", addWallField);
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
