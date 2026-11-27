/**
 * Raised and sunken ground in the tactics view.
 *
 * A Region with a Terrain elevation behaviour (module/terrain-elevation.mjs)
 * and a top elevation is drawn from the ground around it. Above it, a raised
 * block: its patch of the map is lifted up the screen, with darker cliff
 * faces below. Below it, a pit: its patch drops down, with walls inside, cut
 * to its opening.
 * The grid is drawn on the raised top too, and Foundry's flat grid is hidden
 * under the blocks so its lines don't cut across them. Grid highlights (the
 * squares a move or the reach overlay shades) are lifted with the ground
 * they are on. Light and sight stay as Foundry works them out on the flat
 * map; each raised or sunken patch is lit and seen as the flat ground under
 * it is (module/canvas/tactics-walls.mjs).
 * The height is the Region's own top elevation; nothing new is stored.
 * Drawing only; what heights do to movement is in module/raised-ground.mjs
 * (GAPS 338).
 */

import { tacticsViewOn, heightScale } from "./tactics-view.mjs";
import { screenUp, liftFor, cliffFaces, uniqueEdges, hatchLines, toScreen, depthKey, facesViewer, SORT_NUDGE, polygonArea, groundSpotUnder, pointUnderLift } from "../rules/tactics-view.mjs";
import { cellKey, parseCellKey } from "../rules/height-painter.mjs";
import { shadeColour, wallPattern, CLIFF_STYLES } from "../rules/tactics-walls.mjs";

/** The scene flag: how cliff faces look (CLIFF_STYLES: etched rock, stone, brick, planks or earth). */
export const CLIFF_STYLE = "cliffStyle";

/** This scene's cliff style. */
function sceneCliffStyle() {
  const style = canvas?.scene?.getFlag("var-borg", CLIFF_STYLE);
  return CLIFF_STYLES.includes(style) ? style : "rock";
}

/**
 * A drawn cliff face (stone, brick, planks or earth): its blocks a little
 * lighter or darker for variety, and its joints in ink, over the face's
 * colour. The face runs from the ground edge a-b at the low lift up to the
 * high lift.
 */
function drawCliffPattern(graphics, style, a, b, low, high) {
  const size = canvas.grid.size;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const height = Math.hypot(high.x - low.x, high.y - low.y);
  const { lines, blocks } = wallPattern(style, length, height, size);
  const at = (u, v) => ({
    x: a.x + (b.x - a.x) * u + low.x + (high.x - low.x) * v,
    y: a.y + (b.y - a.y) * u + low.y + (high.y - low.y) * v
  });
  for (const block of blocks) {
    const corners = [at(block.u0, block.v0), at(block.u1, block.v0), at(block.u1, block.v1), at(block.u0, block.v1)];
    graphics.beginFill(block.shade > 0 ? 0xffffff : 0x000000, Math.abs(block.shade) * 0.1)
      .drawPolygon(corners.flatMap(point => [point.x, point.y])).endFill();
  }
  graphics.lineStyle(Math.max(1, size * 0.01), HATCH.colour, 0.5);
  for (const [u0, v0, u1, v1] of lines) {
    const start = at(u0, v0), end = at(u1, v1);
    graphics.moveTo(start.x, start.y).lineTo(end.x, end.y);
  }
  graphics.lineStyle(0);
}
import { terrainHeight, raisedRegionsOf, groundHeightAt, surroundingHeight, levelFloor, pointInside, regionArea } from "../terrain-elevation.mjs";

/** Colours used when the scene has no map picture. */
const PLAIN_TOP = 0x6a6458;
const PLAIN_SIDE = 0x3a3630;
/** The thin light line along a raised top's edge. */
const EDGE_LINE = { colour: 0xffffff, alpha: 0.22 };

/** The container holding every raised block, in the primary canvas group. */
let terrain = null;

/**
 * The squares of raised ground (tops and cliff faces), each its own piece in
 * the map layer, sorted back to front with walls and figures.
 */
let cellPieces = [];

/**
 * Every patch of raised or sunken ground drawn (a square's top, a cliff face,
 * a pit's square), as a flat list of map points where it is drawn, with the
 * flat spots under it: it is lit and seen as they are.
 * @type {Array<{face: number[], feet: Array<{x: number, y: number, elevation: number}>}>}
 */
let groundPatches = [];

/** The patches of raised or sunken ground drawn now (for light and sight, module/canvas/tactics-walls.mjs). */
export function raisedGroundPatches() {
  return groundPatches;
}

/**
 * The tops of raised and sunken Regions drawn now: their outlines (and holes)
 * on the flat map, how far their top is drawn up (or down) the screen, how far
 * the ground around them is (`baseLift`), and whether they are raised. Sight
 * and light are cut to these outlines and lifted, so their edges on raised
 * ground follow the real edge of what is seen instead of stepping square by
 * square; the flat sight where a block is drawn on screen is taken away.
 * @type {Array<{outlines: number[][], holes: number[][], lift: {x: number, y: number}, baseLift: {x: number, y: number}, raised: boolean}>}
 */
let raisedTopList = [];

/** The raised and sunken tops drawn now. */
export function raisedTops() {
  return raisedTopList;
}

/** Remember a Region's top for sight and light, with the lift of the ground around it. */
function rememberTop(nodes, lift, baseLift, raised) {
  const outlines = nodes.filter(node => !node.isHole && node.points?.length >= 6).map(node => [...node.points]);
  const holes = nodes.filter(node => node.isHole && node.points?.length >= 6).map(node => [...node.points]);
  if (outlines.length && ((lift.x !== baseLift.x) || (lift.y !== baseLift.y))) {
    raisedTopList.push({ outlines, holes, lift, baseLift, raised });
  }
}

/** A hand-drawn Region with more squares than this is drawn whole instead of square by square. */
const MAX_CELL_PIECES = 6000;

/** The picture that hides Foundry's flat grid under the blocks (a mask on the grid). */
let gridMask = null;

/** The Regions that raise the ground on this scene (with a Terrain elevation behaviour), lowest first. */
function raisedRegions() {
  return raisedRegionsOf(canvas?.scene, canvas?.level);
}

/** Ground heights already worked out, by map point, until the ground is redrawn. */
const groundCache = new Map();

/** The ground height (in grid units) at a map point; 0 with the view off. */
export function groundAt(point) {
  if (!tacticsViewOn() || !canvas?.scene) return 0;
  const key = `${Math.round(point.x)},${Math.round(point.y)}`;
  if (groundCache.has(key)) return groundCache.get(key);
  const height = groundHeightAt(canvas.scene, point, canvas.level);
  if (groundCache.size > 5000) groundCache.clear();
  groundCache.set(key, height);
  return height;
}

/**
 * The floor of the Level being viewed (Foundry's scene Levels), in grid
 * units: heights are drawn from it, so an upper floor is not drawn floating
 * high above the screen. 0 without Levels.
 */
export function viewFloor() {
  return levelFloor(canvas?.scene, canvas?.level);
}

/** How far up the screen something at a height (grid units) is drawn, as a map offset; null for none. */
export function liftOffset(height) {
  const lift = liftFor(height - viewFloor(), canvas.grid.distance, canvas.grid.size, heightScale());
  if (!lift) return null;
  const up = screenUp();
  return { x: up.x * lift, y: up.y * lift };
}

/**
 * The map spot whose ground is drawn under the mouse (the flat map point under
 * it): of the spots that would be drawn there at each ground height of the
 * scene, the one in front (module/rules/tactics-view.mjs). On a cliff face,
 * where no ground is drawn, the nearest spot found by stepping down by the lift.
 */
export function groundSpotAt(pointer) {
  if (!tacticsViewOn()) return { x: pointer.x, y: pointer.y };
  const heights = [viewFloor(), ...raisedRegions().map(region => terrainHeight(region))];
  return groundSpotUnder(pointer, heights, groundAt, liftOffset, point => depthKey(point))
    ?? pointUnderLift(pointer, point => liftOffset(groundAt(point)));
}

/** The scene's map picture and the matrix from its pixels to map points, or null. */
export function mapPicture() {
  const mesh = canvas.primary?.background;
  const texture = mesh?.texture;
  if (!mesh || !texture?.valid || texture === PIXI.Texture.EMPTY || texture === PIXI.Texture.WHITE) return null;
  const matrix = new PIXI.Matrix()
    .translate(-mesh.anchor.x * texture.width, -mesh.anchor.y * texture.height)
    .scale(mesh.scale.x, mesh.scale.y)
    .rotate(mesh.rotation)
    .translate(mesh.position.x, mesh.position.y);
  return { texture, matrix };
}

/** Remove the raised blocks, and show the whole flat grid again. */
export function clearTerrain() {
  if (terrain && !terrain.destroyed) terrain.destroy({ children: true });
  terrain = null;
  for (const piece of cellPieces) if (!piece.destroyed) piece.destroy();
  cellPieces = [];
  groundPatches = [];
  raisedTopList = [];
  const mesh = canvas?.interface?.grid?.mesh;
  if (mesh && !mesh.destroyed && mesh.mask === gridMask) mesh.mask = null;
  if (gridMask && !gridMask.destroyed) gridMask.destroy({ texture: true, baseTexture: true });
  gridMask = null;
}

/** The scene's grid line style: thickness, colour and opacity, as Foundry draws it. */
function gridStyle() {
  const grid = canvas.scene.grid;
  return {
    width: Math.max(1, Number(grid.thickness) || 1),
    colour: Number(foundry.utils.Color.from(grid.color ?? 0x000000)),
    alpha: Number(grid.alpha ?? 0.2)
  };
}

/** A hex grid's raised grid is left out past this many squares (a very large Region). */
const MAX_HEX_CELLS = 20000;

/**
 * The grid on a Region's raised top (or pit floor), lifted by (dx, dy): grid
 * lines across the Region's box, cut to its shape (holes included) by a mask.
 * No square-by-square test, so even a large Region with many holes is quick.
 * Added to `parent`.
 */
function drawRaisedGrid(parent, region, nodes, dx, dy) {
  const grid = canvas.grid;
  if (!grid || grid.isGridless || !canvas.scene.grid.alpha || !nodes.length) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of nodes) {
    const points = node.points;
    for (let index = 0; index < points.length; index += 2) {
      minX = Math.min(minX, points[index]); maxX = Math.max(maxX, points[index]);
      minY = Math.min(minY, points[index + 1]); maxY = Math.max(maxY, points[index + 1]);
    }
  }
  if (!Number.isFinite(minX)) return;
  const first = grid.getOffset({ x: minX, y: minY });
  const last = grid.getOffset({ x: maxX, y: maxY });
  const i0 = Math.min(first.i, last.i) - 1, i1 = Math.max(first.i, last.i) + 1;
  const j0 = Math.min(first.j, last.j) - 1, j1 = Math.max(first.j, last.j) + 1;

  const style = gridStyle();
  const lines = new PIXI.LegacyGraphics();
  lines.lineStyle(style.width, style.colour, style.alpha);
  if (grid.isSquare) {
    // One line per row and per column, across the whole box.
    const topLeft = grid.getTopLeftPoint({ i: i0, j: j0 });
    const bottomRight = grid.getTopLeftPoint({ i: i1 + 1, j: j1 + 1 });
    for (let i = i0; i <= i1 + 1; i++) {
      const y = grid.getTopLeftPoint({ i, j: j0 }).y + dy;
      lines.moveTo(topLeft.x + dx, y).lineTo(bottomRight.x + dx, y);
    }
    for (let j = j0; j <= j1 + 1; j++) {
      const x = grid.getTopLeftPoint({ i: i0, j }).x + dx;
      lines.moveTo(x, topLeft.y + dy).lineTo(x, bottomRight.y + dy);
    }
  } else {
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > MAX_HEX_CELLS) return lines.destroy();
    const cells = [];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        cells.push(grid.getVertices({ i, j }).map(point => ({ x: point.x + dx, y: point.y + dy })));
      }
    }
    for (const [a, b] of uniqueEdges(cells)) lines.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  lines.lineStyle(0);

  // Cut to the Region's shape, holes and all.
  const shape = new PIXI.LegacyGraphics();
  drawPatch(shape, null, nodes, { x: dx, y: dy });
  lines.mask = shape;
  parent.addChild(lines, shape);
}

/**
 * Hide Foundry's flat grid where the blocks stand (their ground, cliffs and
 * tops): a black-and-white picture of the blocks, used as a mask on the grid.
 */
function maskFlatGrid(shapes) {
  const mesh = canvas.interface?.grid?.mesh;
  if (!mesh || !shapes.length) return;
  const rect = canvas.dimensions.rect;
  const painter = new PIXI.Graphics();
  painter.beginFill(0xffffff, 1);
  painter.drawRect(rect.x, rect.y, rect.width, rect.height);
  painter.endFill();
  painter.beginFill(0x000000, 1);
  for (const points of shapes) painter.drawPolygon(points);
  painter.endFill();
  // Reduced detail to save memory, and never above the largest picture a graphics card takes.
  const resolution = Math.min(0.5, 4096 / Math.max(rect.width, rect.height));
  const texture = canvas.app.renderer.generateTexture(painter, {
    region: new PIXI.Rectangle(rect.x, rect.y, rect.width, rect.height),
    resolution
  });
  painter.destroy();
  gridMask = new PIXI.Sprite(texture);
  gridMask.position.set(rect.x, rect.y);
  canvas.interface.grid.addChild(gridMask);
  mesh.mask = gridMask;
}

/* -------------------------------------------- */
/*  The map's colours                           */
/* -------------------------------------------- */

/** Reads colours off a small copy of the map picture: made once per map picture. */
let colourReader = null;
let colourReaderFor = null;

/** A reader of the map's colours at map points (null without a map picture). */
function makeColourReader(picture) {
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
    console.warn("VÅR BORG | Could not read the map's colours", error);
    return null;
  }
}

/**
 * The average colour of the map along a line (from a to b), as 0xRRGGBB;
 * `fallback` without a map picture. Used for wall faces and cliff faces.
 */
export function mapColour(a, b, fallback) {
  const picture = mapPicture();
  if (!picture) return fallback;
  if (colourReaderFor !== picture.texture) {
    colourReader = makeColourReader(picture);
    colourReaderFor = picture.texture;
  }
  if (!colourReader) return fallback;
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const colour = colourReader({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (!colour) continue;
    sum[0] += colour[0]; sum[1] += colour[1]; sum[2] += colour[2];
    count++;
  }
  if (!count) return fallback;
  return (Math.round(sum[0] / count) << 16) | (Math.round(sum[1] / count) << 8) | Math.round(sum[2] / count);
}

/** A cliff's rock colour: the map's colour along its top edge, darkened. */
function rockColour(a, b) {
  return shadeColour(mapColour(a, b, PLAIN_SIDE), -0.35);
}

/** Bands across a face, darker toward its foot, from a low edge (l0, l1) to a high one (h0, h1). */
function shadeTowardFoot(graphics, l0, l1, h0, h1) {
  const at = (p, q, share) => ({ x: p.x + (q.x - p.x) * share, y: p.y + (q.y - p.y) * share });
  for (const [from, to, alpha] of [[0, 0.2, 0.3], [0.2, 0.45, 0.16], [0.45, 0.7, 0.06]]) {
    const corners = [at(l0, h0, from), at(l1, h1, from), at(l1, h1, to), at(l0, h0, to)];
    graphics.beginFill(0x000000, alpha).drawPolygon(corners.flatMap(point => [point.x, point.y])).endFill();
  }
}

/** Fill with the map picture (moved by dx, dy), or a plain colour. */
function fillWith(graphics, picture, colour, dx = 0, dy = 0) {
  if (!picture) return graphics.beginFill(colour, 1);
  return graphics.beginTextureFill({ texture: picture.texture, matrix: picture.matrix.clone().translate(dx, dy) });
}

/** Move a flat list of points by (dx, dy). */
function moved(points, dx, dy) {
  return points.map((value, index) => value + (index % 2 ? dy : dx));
}

/** How far up the screen a height is drawn, as a map offset (0, 0 for none). */
function offsetFor(height) {
  return liftOffset(height) ?? { x: 0, y: 0 };
}

/** How soft cliff faces are (a blur, in screen pixels), and their etched hatching. */
const CLIFF_BLUR = 3;
const HATCH = { colour: 0x14100c, alpha: 0.5, strata: 0.22, spacing: 0.12 };

/**
 * The cliff faces of a Region's outlines between a low and a high lift, back
 * to front, each added to `shapes`. So they read as rock face and not as more
 * floor: the map's colours, shaded and blurred, with etched hatching down
 * each face and two faint strata across it. Added to `parent`.
 */
function drawFaces(parent, picture, nodes, low, high, shapes) {
  const faces = nodes.flatMap(node => cliffFaces(node.points)).sort((p, q) => p.depth - q.depth);
  const rock = new PIXI.LegacyGraphics();
  const etching = new PIXI.LegacyGraphics();
  const size = canvas.grid.size;
  const drop = { x: low.x - high.x, y: low.y - high.y };
  const cliffStyle = sceneCliffStyle();
  for (const { a, b, shade } of faces) {
    const quad = [a.x + low.x, a.y + low.y, b.x + low.x, b.y + low.y, b.x + high.x, b.y + high.y, a.x + high.x, a.y + high.y];
    shapes?.push(quad);
    rock.beginFill(rockColour(a, b), 1);
    rock.drawPolygon(quad);
    rock.endFill();
    rock.beginFill(0x000000, shade);
    rock.drawPolygon(quad);
    rock.endFill();
    if (cliffStyle !== "rock") {
      // A drawn face (stone, brick, planks or earth), crisp over the softened rock.
      drawCliffPattern(etching, cliffStyle, a, b, low, high);
      continue;
    }

    // Etched lines down the face, from its top edge.
    const top = [{ x: a.x + high.x, y: a.y + high.y }, { x: b.x + high.x, y: b.y + high.y }];
    etching.lineStyle(Math.max(1, size * 0.012), HATCH.colour, HATCH.alpha);
    for (const [from, to] of hatchLines(top[0], top[1], drop, size * HATCH.spacing)) {
      etching.moveTo(from.x, from.y).lineTo(to.x, to.y);
    }
    // Two faint strata across it.
    etching.lineStyle(Math.max(1, size * 0.01), HATCH.colour, HATCH.strata);
    for (const share of [0.35, 0.7]) {
      etching.moveTo(top[0].x + drop.x * share, top[0].y + drop.y * share)
        .lineTo(top[1].x + drop.x * share, top[1].y + drop.y * share);
    }
    etching.lineStyle(0);
  }
  const Blur = PIXI.BlurFilter ?? PIXI.filters?.BlurFilter;
  if (Blur) rock.filters = [new Blur(CLIFF_BLUR, 2)];
  parent.addChild(rock, etching);
}

/** A Region's own patch of the map, moved by a lift, with its holes left open. */
function drawPatch(graphics, picture, nodes, lift) {
  for (const node of nodes) {
    if (node.isHole) continue;
    fillWith(graphics, picture, PLAIN_TOP, lift.x, lift.y);
    graphics.drawPolygon(moved(node.points, lift.x, lift.y));
    for (const hole of node.children) {
      if (!hole.isHole || !(hole.points?.length >= 6)) continue;
      graphics.beginHole();
      graphics.drawPolygon(moved(hole.points, lift.x, lift.y));
      graphics.endHole();
    }
    graphics.endFill();
  }
}

/** A thin line along a Region's outlines at a lift. */
function drawOutline(graphics, nodes, lift, colour, alpha) {
  graphics.lineStyle(Math.max(1, canvas.grid.size * 0.02), colour, alpha);
  for (const node of nodes) graphics.drawPolygon(moved(node.points, lift.x, lift.y));
  graphics.lineStyle(0);
}

/**
 * Draw one terrain Region, from the ground around it (`base`) to its own
 * height. Raised: a block with cliff faces. Sunken: a pit, its floor and
 * inner walls cut to its opening. Its outline on screen is added to
 * `shapes`, for hiding the flat grid there. Null when it is level with the
 * ground around it.
 */
function drawBlock(region, picture, shapes) {
  const height = terrainHeight(region);
  const base = surroundingHeight(canvas.scene, region, canvas.level);
  if (height === base) return null;
  const nodes = [...region.polygonTree].filter(node => node.points?.length >= 6);
  const from = offsetFor(base);
  const to = offsetFor(height);

  rememberTop(nodes, to, from, height > base);
  if (height > base) {
    // A raised block: cliffs, then its top with the grid and a light edge.
    const block = new PIXI.Container();
    for (const node of nodes) if (!node.isHole) shapes.push(moved(node.points, from.x, from.y));
    drawFaces(block, picture, nodes, from, to, shapes);
    for (const node of nodes) {
      if (node.isHole) continue;
      const lifted = moved(node.points, to.x, to.y);
      shapes.push(lifted);
      groundPatches.push({ face: lifted, feet: outlineFeet(node.points, height), top: true });
    }
    const top = new PIXI.LegacyGraphics();
    drawPatch(top, picture, nodes, to);
    drawRaisedGrid(top, region, nodes, to.x, to.y);
    drawOutline(top, nodes, to, EDGE_LINE.colour, EDGE_LINE.alpha);
    block.addChild(top);
    return block;
  }

  // A pit: everything inside is cut to its opening (at the ground around it).
  const pit = new PIXI.Container();
  const opening = new PIXI.LegacyGraphics();
  opening.beginFill(0xffffff, 1);
  for (const node of nodes) {
    if (node.isHole) continue;
    const outline = moved(node.points, from.x, from.y);
    shapes.push(outline);
    opening.drawPolygon(outline);
  }
  opening.endFill();
  const floor = new PIXI.LegacyGraphics();
  drawPatch(floor, picture, nodes, to);
  for (const cell of regionCells(region) ?? []) {
    const centre = canvas.grid.getCenterPoint(cell);
    if (groundAt(centre) !== height) continue;
    const lowered = canvas.grid.getVertices(cell).flatMap(point => [point.x + to.x, point.y + to.y]);
    groundPatches.push({ face: lowered, feet: [{ x: centre.x, y: centre.y, elevation: height }], top: true });
  }
  drawRaisedGrid(floor, region, nodes, to.x, to.y);
  pit.addChild(floor);
  // The walls inside run from the floor (low) up to the rim (high).
  drawFaces(pit, picture, nodes, to, from, null);
  pit.addChild(opening);
  pit.mask = opening;
  // A dark line along the rim.
  const rim = new PIXI.LegacyGraphics();
  drawOutline(rim, nodes, from, 0x000000, 0.4);
  pit.addChild(rim);
  return pit;
}

/**
 * A raised Region's grid squares: those the height painter remembers, else
 * every square whose centre is inside it. Null when it cannot be drawn square
 * by square (no grid, or too many squares).
 */
function regionCells(region) {
  const grid = canvas.grid;
  if (!grid || grid.isGridless) return null;
  const cells = cellsOf(region, grid);
  if (!cells?.length) return cells;
  // Only when its squares fill it exactly: a Region off the grid (dragged half a square, or drawn by hand
  // across squares) is drawn whole instead, so no part of it is lost between squares.
  const cellArea = Math.abs(polygonArea(grid.getVertices(cells[0]).flatMap(point => [point.x, point.y])));
  const area = regionArea(region);
  return Math.abs((cells.length * cellArea) - area) <= Math.max(1, area * 0.005) ? cells : null;
}

/** The squares of a Region: the painter's record while it fits, else those whose centre is inside it. */
function cellsOf(region, grid) {
  // The painter's record, while it still fits the Region's shape (else the shape is used).
  const painted = region.getFlag?.("var-borg", "paintedCells");
  if (Array.isArray(painted)) {
    const cells = painted.map(parseCellKey);
    if (cells.every(cell => region.polygonTree?.testPoint(grid.getCenterPoint(cell)))) return cells;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of region.polygonTree ?? []) {
    const points = node.points ?? [];
    for (let index = 0; index < points.length; index += 2) {
      minX = Math.min(minX, points[index]); maxX = Math.max(maxX, points[index]);
      minY = Math.min(minY, points[index + 1]); maxY = Math.max(maxY, points[index + 1]);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const first = grid.getOffset({ x: minX, y: minY });
  const last = grid.getOffset({ x: maxX, y: maxY });
  const rows = Math.abs(last.i - first.i) + 1, columns = Math.abs(last.j - first.j) + 1;
  if (rows * columns > MAX_CELL_PIECES) return null;
  const cells = [];
  for (let i = Math.min(first.i, last.i); i <= Math.max(first.i, last.i); i++) {
    for (let j = Math.min(first.j, last.j); j <= Math.max(first.j, last.j); j++) {
      if (region.polygonTree.testPoint(grid.getCenterPoint({ i, j }))) cells.push({ i, j });
    }
  }
  return cells;
}

/** How dark the shadow at the foot of a cliff or wall is, strip by strip outward (a soft fade). */
const FOOT_SHADOW = [0.32, 0.22, 0.13, 0.06];

/**
 * The soft shadow on the ground at the foot of a cliff or wall: strips along
 * the edge a to b, fading out over `reach` (map units) in the direction
 * `outward` (a unit vector on the map), at a lift. Drawn into `graphics`.
 */
export function drawFootShadow(graphics, a, b, outward, lift, reach) {
  const steps = FOOT_SHADOW.length;
  for (let index = 0; index < steps; index++) {
    const near = reach * index / steps, far = reach * (index + 1) / steps;
    const at = (point, distance) => [point.x + outward.x * distance + lift.x, point.y + outward.y * distance + lift.y];
    graphics.beginFill(0x000000, FOOT_SHADOW[index]);
    graphics.drawPolygon([...at(a, near), ...at(b, near), ...at(b, far), ...at(a, far)]);
    graphics.endFill();
  }
}

/** One cliff face from a low lift up to a high one along an edge: shaded rock with etched hatching. */
function drawFacePiece(picture, a, b, low, high, shade) {
  const graphics = new PIXI.LegacyGraphics();
  const size = canvas.grid.size;
  const quad = [a.x + low.x, a.y + low.y, b.x + low.x, b.y + low.y, b.x + high.x, b.y + high.y, a.x + high.x, a.y + high.y];
  // Rock in the map's colour along the top edge (not the map copied, which shows the ground behind).
  graphics.beginFill(rockColour(a, b), 1).drawPolygon(quad).endFill();
  graphics.beginFill(0x000000, shade).drawPolygon(quad).endFill();
  shadeTowardFoot(graphics,
    { x: a.x + low.x, y: a.y + low.y }, { x: b.x + low.x, y: b.y + low.y },
    { x: a.x + high.x, y: a.y + high.y }, { x: b.x + high.x, y: b.y + high.y });
  const style = sceneCliffStyle();
  if (style !== "rock") {
    drawCliffPattern(graphics, style, a, b, low, high);
    return { graphics, quad };
  }
  const top = [{ x: a.x + high.x, y: a.y + high.y }, { x: b.x + high.x, y: b.y + high.y }];
  const drop = { x: low.x - high.x, y: low.y - high.y };
  graphics.lineStyle(Math.max(1, size * 0.012), HATCH.colour, HATCH.alpha);
  for (const [from, to] of hatchLines(top[0], top[1], drop, size * HATCH.spacing)) graphics.moveTo(from.x, from.y).lineTo(to.x, to.y);
  graphics.lineStyle(Math.max(1, size * 0.01), HATCH.colour, HATCH.strata);
  for (const share of [0.35, 0.7]) {
    graphics.moveTo(top[0].x + drop.x * share, top[0].y + drop.y * share).lineTo(top[1].x + drop.x * share, top[1].y + drop.y * share);
  }
  graphics.lineStyle(0);
  return { graphics, quad };
}

/** Put a piece into the map layer, sorted back to front at a depth. */
function addCellPiece(graphics, depth) {
  graphics.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
  graphics.elevation = viewFloor();
  graphics.zIndex = depth;
  canvas.primary.addChild(graphics);
  cellPieces.push(graphics);
}

/** Points spread inside an outline (its middle and its corners pulled a little inward), for light and sight. */
function outlineFeet(points, elevation) {
  const count = points.length / 2;
  let x = 0, y = 0;
  for (let index = 0; index < count; index++) { x += points[index * 2]; y += points[index * 2 + 1]; }
  const middle = { x: x / count, y: y / count };
  const feet = [{ ...middle, elevation }];
  const step = Math.max(1, Math.floor(count / 8));
  for (let index = 0; index < count; index += step) {
    feet.push({ x: points[index * 2] + (middle.x - points[index * 2]) * 0.1, y: points[index * 2 + 1] + (middle.y - points[index * 2 + 1]) * 0.1, elevation });
  }
  return feet;
}

/**
 * Draw a raised Region square by square, as tactics games do: each square's
 * top, and a cliff face on each side that faces the viewer above lower ground.
 * Each is its own piece, sorted back to front with walls and figures, so a
 * block hides what is behind it and holds what stands on it. Squares where a
 * smaller Region sets another height are left to that Region; a side next to
 * ground as high or higher gets no cliff (terraces). False when the Region
 * cannot be drawn this way.
 */
function drawCellBlock(region, picture, shapes) {
  const cells = regionCells(region);
  if (!cells?.length) return false;
  const grid = canvas.grid;
  const height = terrainHeight(region);
  const top = offsetFor(height);
  rememberTop([...region.polygonTree], top, offsetFor(surroundingHeight(canvas.scene, region, canvas.level)), true);
  const style = gridStyle();
  const showGrid = canvas.scene.grid.alpha > 0;
  const line = Math.max(1, grid.size * 0.02);
  for (const cell of cells) {
    const centre = grid.getCenterPoint(cell);
    if (groundAt(centre) !== height) continue;
    const corners = grid.getVertices(cell);
    const lifted = corners.flatMap(point => [point.x + top.x, point.y + top.y]);
    const tile = new PIXI.LegacyGraphics();
    fillWith(tile, picture, PLAIN_TOP, top.x, top.y);
    tile.drawPolygon(lifted).endFill();
    shapes.push(lifted);
    groundPatches.push({ face: lifted, feet: [{ x: centre.x, y: centre.y, elevation: height }], top: true });
    const key = cellKey(cell);
    for (let index = 0; index < corners.length; index++) {
      const a = corners[index], b = corners[(index + 1) % corners.length];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const beyond = grid.getOffset({ x: middle.x + (middle.x - centre.x) * 0.2, y: middle.y + (middle.y - centre.y) * 0.2 });
      const neighbourGround = groundAt(grid.getCenterPoint(beyond));
      const from = { x: a.x + top.x, y: a.y + top.y }, to = { x: b.x + top.x, y: b.y + top.y };
      if (neighbourGround === height) {
        // Inside the raised ground: a grid line, drawn by one of the two squares only.
        if (showGrid && key < cellKey(beyond)) tile.lineStyle(style.width, style.colour, style.alpha).moveTo(from.x, from.y).lineTo(to.x, to.y);
        continue;
      }
      // Its edge: a light line, and a cliff face down to lower ground on the near sides.
      tile.lineStyle(line, EDGE_LINE.colour, EDGE_LINE.alpha).moveTo(from.x, from.y).lineTo(to.x, to.y);
      if (neighbourGround > height || !facesViewer(centre, middle)) continue;
      const along = toScreen({ x: b.x - a.x, y: b.y - a.y });
      const shade = (along.x * along.y >= 0) ? 0.55 : 0.35;
      const low = offsetFor(neighbourGround);
      const face = drawFacePiece(picture, a, b, low, top, shade);
      shapes.push(face.quad);
      const footStep = grid.size * 0.1;
      const toward = Math.hypot(middle.x - centre.x, middle.y - centre.y) || 1;
      groundPatches.push({ face: face.quad, feet: [{
        x: middle.x + (middle.x - centre.x) / toward * footStep,
        y: middle.y + (middle.y - centre.y) / toward * footStep,
        elevation: neighbourGround
      }] });
      addCellPiece(face.graphics, depthKey(middle) + SORT_NUDGE.face);
      // A soft shadow on the lower ground at the foot of the cliff (just over that ground, under what stands on it).
      const length = Math.hypot(middle.x - centre.x, middle.y - centre.y) || 1;
      const outward = { x: (middle.x - centre.x) / length, y: (middle.y - centre.y) / length };
      const shadow = new PIXI.LegacyGraphics();
      drawFootShadow(shadow, a, b, outward, low, grid.size * 0.4);
      addCellPiece(shadow, depthKey(grid.getCenterPoint(beyond)) + SORT_NUDGE.tile + 0.005);
    }
    tile.lineStyle(0);
    addCellPiece(tile, depthKey(centre) + SORT_NUDGE.tile);
  }
  return true;
}

/** Draw every raised block again (view switched, Regions changed, scene drawn). */
export function drawTerrain() {
  groundCache.clear();
  clearTerrain();
  try {
    if (!tacticsViewOn() || !canvas?.ready || !canvas.primary) return;
    const regions = raisedRegions();
    if (!regions.length) return;
    const picture = mapPicture();
    terrain = new PIXI.Container();
    // Above the map and tiles, below every figure.
    terrain.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS - 2;
    // At the viewed floor's height: Foundry draws higher floors over lower ones.
    terrain.elevation = viewFloor();
    const shapes = [];
    for (const region of regions) {
      // Raised ground square by square when it can be; pits (and very large drawn Regions) whole.
      const raised = terrainHeight(region) > surroundingHeight(canvas.scene, region, canvas.level);
      if (raised && drawCellBlock(region, picture, shapes)) continue;
      const block = drawBlock(region, picture, shapes);
      if (block) terrain.addChild(block);
    }
    canvas.primary.addChild(terrain);
    maskFlatGrid(shapes);
  } catch (error) {
    // Raised ground is only a look; never let it break the scene.
    console.error("VÅR BORG | Tactics terrain failed", error);
    clearTerrain();
  } finally {
    // Figures, lights, sight and highlights stand on the new ground; figures fit inside the edge.
    sizeCanvasMask();
    for (const token of canvas?.tokens?.placeables ?? []) token.renderFlags?.set({ refreshPosition: true });
    if (canvas?.ready) refreshLights();
    // Walls and doors stand on the new ground (module/canvas/tactics-walls.mjs).
    Hooks.callAll("varBorgTacticsGround");
  }
}

/**
 * Grid highlights on raised ground: Foundry shades a square flat on the map;
 * in the tactics view a square on a raised block is shaded on its top.
 * Wraps GridLayer#highlightPosition.
 */
function liftGridHighlights() {
  const GridLayer = foundry.canvas.layers.GridLayer;
  const original = GridLayer.prototype.highlightPosition;
  GridLayer.prototype.highlightPosition = function(name, options = {}) {
    if (!terrain) return original.call(this, name, options);
    const grid = canvas.grid;
    const gridded = grid.type !== CONST.GRID_TYPES.GRIDLESS;
    let centre = null;
    if (gridded) centre = { x: options.x + (grid.sizeX / 2), y: options.y + (grid.sizeY / 2) };
    else if (options.shape?.getBounds) {
      const bounds = options.shape.getBounds();
      centre = { x: bounds.x + (bounds.width / 2), y: bounds.y + (bounds.height / 2) };
    }
    const lift = centre ? liftOffset(groundAt(centre)) : null;
    if (!lift) return original.call(this, name, options);

    // As Foundry draws it, moved up onto the block.
    const layer = this.highlightLayers[name];
    if (!layer) return;
    const { color = 0x33BBFF, border = null, alpha = 0.25 } = options;
    let shape;
    if (gridded) {
      if (!layer.highlight(options.x, options.y)) return;
      shape = new PIXI.Polygon(grid.getShape().map(point => ({ x: point.x + centre.x + lift.x, y: point.y + centre.y + lift.y })));
    } else {
      shape = options.shape.clone();
      if (shape.points) shape.points = shape.points.map((value, index) => value + (index % 2 ? lift.y : lift.x));
      else { shape.x += lift.x; shape.y += lift.y; }
    }
    layer.beginFill(color, alpha);
    if (border !== null) layer.lineStyle(canvas.grid.thickness, border, Math.min(alpha * 1.5, 1.0));
    layer.drawShape(shape).endFill();
  };
}

/**
 * Darkness Regions (Foundry's "Adjust Darkness Level" behaviour) on raised
 * ground: Foundry draws their darkness flat on the map, so on a raised block
 * it would show further down the screen than the block. In the tactics view
 * each is drawn lifted to the ground it covers (taken at a point inside it).
 */
function liftDarknessRegions() {
  const container = canvas?.effects?.illumination?.darknessLevelMeshes;
  if (!container) return;
  let changed = false;
  for (const mesh of container.children) {
    const region = mesh.region?.document ?? null;
    let lift = null;
    if (tacticsViewOn() && region) {
      const point = pointInside(region);
      if (point) lift = liftOffset(groundAt(point));
    }
    const x = lift?.x ?? 0, y = lift?.y ?? 0;
    if (mesh.position.x === x && mesh.position.y === y) continue;
    mesh.position.set(x, y);
    changed = true;
  }
  if (changed) canvas.effects.illumination.invalidateDarknessLevelContainer?.(true);
}

/**
 * Lights standing on raised ground (or in a pit): Foundry draws each light as
 * one piece at its spot on the flat map, so its colour and animation would
 * show further down the screen than the block it stands on. In the tactics
 * view a light (or darkness) whose source stands on ground above or below
 * the viewed floor is drawn lifted to that ground. Sight is not lifted (it
 * stays flat, so the floor is seen where it is). Wraps RenderedEffectSource#_drawMesh.
 */
function liftRaisedLights() {
  const sources = foundry.canvas.sources;
  const original = sources.RenderedEffectSource.prototype._drawMesh;
  sources.RenderedEffectSource.prototype._drawMesh = function(layerId) {
    const mesh = original.call(this, layerId);
    try {
      if (!mesh || !tacticsViewOn() || (this instanceof sources.PointVisionSource)) return mesh;
      const { x, y } = this.data ?? {};
      if (!Number.isFinite(x) || !Number.isFinite(y)) return mesh;
      const lift = liftOffset(groundAt({ x, y }));
      if (lift) mesh.position.set(x + lift.x, y + lift.y);
    } catch (error) {
      console.error("VÅR BORG | Lifting a light failed", error);
    }
    return mesh;
  };
}

/**
 * What can be seen: Foundry works light and sight out on the flat map, and
 * they stay there. Raised and sunken ground, walls and figures are drawn
 * somewhere else on screen than the flat spot under them, so after Foundry
 * has drawn what can be seen, each of those is shown as its flat spot is
 * (module/canvas/tactics-walls.mjs). Wraps CanvasVisibility#refreshVisibility.
 */
function showRaisedThings() {
  liftRaisedLights();
  const Visibility = foundry.canvas.groups.CanvasVisibility;
  const original = Visibility.prototype.refreshVisibility;
  Visibility.prototype.refreshVisibility = function(...args) {
    try {
      return original.apply(this, args);
    } finally {
      // Also with the view off, so what the tactics view added to sight is taken away.
      try { Hooks.callAll("varBorgTacticsVisibility", this); }
      catch (error) { console.error("VÅR BORG | Showing raised ground failed", error); }
    }
  };
}

/**
 * Foundry trims the map layer to the scene's area (with its padding). In the
 * tactics view an upright figure or a raised block near the top edge sticks
 * out past it: widen that edge by a margin. The margin shows the scene's
 * background colour, like the padding.
 */
function sizeCanvasMask() {
  const mask = canvas?.masks?.canvas;
  if (!mask || mask.destroyed) return;
  const rect = canvas.dimensions.rect;
  let margin = 0;
  if (tacticsViewOn()) {
    const floor = viewFloor();
    const highest = Math.max(0, ...raisedRegions().map(region => Math.abs(terrainHeight(region) - floor)),
      ...(canvas.tokens?.placeables ?? []).map(token => (Number(token.document.elevation) || 0) - floor));
    margin = (canvas.grid.size * 4) + liftFor(highest, canvas.grid.distance, canvas.grid.size, heightScale());
  }
  mask.clear().beginFill(0xFFFFFF, 1.0)
    .drawRect(rect.x - margin, rect.y - margin, rect.width + (2 * margin), rect.height + (2 * margin))
    .endFill();
}

/**
 * The measuring ruler in the tactics view: its line and labels are drawn on
 * the ground it crosses (up on raised ground, down in a pit). While it
 * draws, its points are lifted; it still measures the points themselves.
 * @param {typeof foundry.canvas.interaction.Ruler} Base
 */
function liftedRuler(Base) {
  return class VarBorgLiftedRuler extends Base {
    /** Whether the ruler is drawing now (its points read lifted). */
    #drawing = false;

    /** @inheritDoc */
    get path() {
      const path = super.path;
      if (!this.#drawing) return path;
      return path.map(point => {
        const lift = liftOffset(groundAt(point));
        return lift ? { x: point.x + lift.x, y: point.y + lift.y, elevation: point.elevation, original: point } : point;
      });
    }

    /** @inheritDoc */
    set path(value) {
      super.path = value;
    }

    /** @inheritDoc */
    _refresh() {
      if (!tacticsViewOn() || !terrain) return super._refresh();
      // Measure the real points, draw the lifted ones.
      const grid = canvas.grid;
      const measurePath = grid.measurePath;
      grid.measurePath = function(waypoints, options) {
        return measurePath.call(this, waypoints.map(point => point.original ?? point), options);
      };
      this.#drawing = true;
      try {
        return super._refresh();
      } finally {
        this.#drawing = false;
        delete grid.measurePath;
      }
    }
  };
}

/** Redraw the lights (and their lift) after the ground changed. */
function refreshLights() {
  canvas?.perception?.update({ refreshLighting: true, refreshVision: true });
}

/** The cliff style field in Scene config, under the wall style (or the navigation box). */
function addCliffStyleField(app, element) {
  const scene = app.document;
  if (!scene || element.querySelector(".var-borg-cliff-style")) return;
  const anchor = (element.querySelector(".var-borg-wall-style")
    ?? element.querySelector(".var-borg-start-view")
    ?? element.querySelector('[name="navigation"]')?.closest(".form-group")
    ?? element.querySelector('[name="name"]')?.closest(".form-group"));
  if (!anchor) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const chosen = scene.getFlag("var-borg", CLIFF_STYLE) ?? "rock";
  const options = CLIFF_STYLES.map(value =>
    `<option value="${value}" ${value === chosen ? "selected" : ""}>${t(`CliffStyle.${value}`)}</option>`).join("");
  anchor.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-cliff-style">
      <label for="${app.id}-vb-cliff-style">${t("CliffStyleLabel")}</label>
      <div class="form-fields">
        <select id="${app.id}-vb-cliff-style" name="flags.var-borg.${CLIFF_STYLE}">${options}</select>
      </div>
      <p class="hint">${t("CliffStyleHint")}</p>
    </div>`);
}

/** Redraw when a Region's shape or height changes. */
function onRegionChange(region, changes) {
  if (region.parent !== canvas?.scene) return;
  if (changes && !("shapes" in changes || "elevation" in changes)) return;
  queueTerrain();
}

/** A redraw waiting, so a burst of Region changes (one erase across several) redraws once. */
let terrainQueued = null;

/** Redraw the ground shortly, once. */
function queueTerrain() {
  if (terrainQueued) clearTimeout(terrainQueued);
  terrainQueued = setTimeout(() => {
    terrainQueued = null;
    drawTerrain();
  }, 50);
}

/** Register the hooks. */
export function registerTacticsTerrain() {
  liftGridHighlights();
  CONFIG.Canvas.rulerClass = liftedRuler(CONFIG.Canvas.rulerClass);
  showRaisedThings();
  Hooks.on("canvasReady", drawTerrain);
  Hooks.on("varBorgTacticsView", drawTerrain);
  Hooks.on("canvasTearDown", () => { terrain = null; gridMask = null; cellPieces = []; colourReader = colourReaderFor = null; });
  // While the board turns smoothly the raised ground is hidden; it is redrawn for the new side.
  // Darkness Regions stand on the ground they cover (after the ground or the lighting is drawn again).
  Hooks.on("varBorgTacticsGround", liftDarknessRegions);
  Hooks.on("lightingRefresh", liftDarknessRegions);
  // The scene's cliff style changed: draw the ground again.
  Hooks.on("updateScene", (scene, changes) => {
    if (scene === canvas?.scene && (CLIFF_STYLE in (changes.flags?.["var-borg"] ?? {}))) queueTerrain();
  });
  Hooks.on("renderSceneConfig", addCliffStyleField);
  Hooks.on("varBorgTacticsTurning", turning => {
    if (terrain && !terrain.destroyed) terrain.visible = !turning;
    for (const piece of cellPieces) if (!piece.destroyed) piece.visible = !turning;
    const mesh = canvas?.interface?.grid?.mesh;
    if (mesh && !mesh.destroyed) mesh.mask = (turning || !gridMask || gridMask.destroyed) ? null : gridMask;
  });
  // The scene's grid style or size changed.
  Hooks.on("updateScene", (scene, changes) => {
    if (scene === canvas?.scene && "grid" in changes) drawTerrain();
  });
  Hooks.on("createRegion", region => onRegionChange(region));
  Hooks.on("updateRegion", onRegionChange);
  Hooks.on("deleteRegion", region => onRegionChange(region));
  // A Terrain elevation behaviour added, switched on or off, or removed.
  for (const hook of ["createRegionBehavior", "updateRegionBehavior", "deleteRegionBehavior"]) {
    Hooks.on(hook, behaviour => { if (behaviour.parent) onRegionChange(behaviour.parent); });
  }
}
