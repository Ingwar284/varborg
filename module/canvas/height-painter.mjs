/**
 * The height painter (Regions controls, Dark Master only).
 *
 * Pick a height and paint grid squares on the map: when the stroke ends,
 * those squares become one Region with that top elevation and the Terrain
 * elevation behaviour (module/terrain-elevation.mjs), on the Level being
 * viewed. A painted Region remembers its squares: painting a height that
 * already has one adds to it (one Region per height and Level), painting
 * over another height moves the squares, and erasing takes squares out and
 * rebuilds the shape. Terrain Regions drawn by hand get holes cut instead.
 * The maths is in module/rules/height-painter.mjs.
 */

import { cellKey, cellRuns, heightHue, parseCellKey, addCells, removeCells, squareCellsOf } from "../rules/height-painter.mjs";
import { raisedRegionsOf, terrainHeight, TERRAIN_TYPE } from "../terrain-elevation.mjs";

const SYSTEM = "var-borg";
/** The flag on a painted Region: the keys of its grid squares ("i,j"). */
const CELLS_FLAG = "paintedCells";

/** The tool's name in the Regions controls. */
const TOOL = "varBorgHeightPainter";
/** The preview colours of a paint and an erase stroke. */
const PREVIEW = { paint: 0x4f9d4f, erase: 0xc0392b };

/** What the painter paints: a height in feet, and paint or erase. */
const state = { height: 5, mode: "paint" };
/** The squares of the stroke being painted: key → grid offset. Null between strokes. */
let stroke = null;
/** The stroke's preview on the map. */
let preview = null;
/** The panel, while the tool is selected. */
let panel = null;

const t = key => game.i18n.localize(`VARBORG.HeightPainter.${key}`);

/** Whether the height painter is the tool in use now. */
function painting() {
  return ui.controls?.control?.name === "regions" && ui.controls?.tool?.name === TOOL && canvas?.ready;
}

/* -------------------------------------------- */
/*  The panel                                   */
/* -------------------------------------------- */

/** A small window with the height and Paint or Erase. */
class HeightPainterPanel extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "var-borg-height-painter",
    classes: ["var-borg-height-painter"],
    window: { title: "VARBORG.HeightPainter.Title", icon: "fa-solid fa-mountain" },
    position: { width: 280, top: 90, left: 110 }
  };

  /** @override */
  async _renderHTML() {
    const esc = foundry.utils.escapeHTML;
    const step = canvas.scene?.grid.distance || 5;
    const mode = value => `<label class="checkbox"><input type="radio" name="mode" value="${value}" ${state.mode === value ? "checked" : ""}> ${esc(t(value === "paint" ? "Paint" : "Erase"))}</label>`;
    return `<div class="standard-form">
      <div class="form-group">
        <label for="vb-height-painter-height">${esc(t("Height"))}</label>
        <div class="form-fields"><input type="number" id="vb-height-painter-height" name="height" value="${state.height}" step="${step}"></div>
      </div>
      <div class="form-group"><div class="form-fields">${mode("paint")}${mode("erase")}</div></div>
      <p class="hint">${esc(t(canvas.grid?.isGridless ? "Gridless" : "Hint"))}</p>
    </div>`;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.querySelector('[name="height"]')?.addEventListener("change", event => {
      const value = Number(event.currentTarget.value);
      if (Number.isFinite(value)) state.height = value;
    });
    for (const input of content.querySelectorAll('[name="mode"]')) {
      input.addEventListener("change", event => { if (event.currentTarget.checked) state.mode = event.currentTarget.value; });
    }
  }

  /** @override  Closing the panel puts the Regions controls back on Select. */
  _onClose(options) {
    super._onClose(options);
    panel = null;
    if (ui.controls?.tool?.name === TOOL) ui.controls.activate({ control: "regions", tool: "select" });
  }
}

/** Open the panel (once). */
function openPanel() {
  if (!game.user.isGM) return;
  panel ??= new HeightPainterPanel();
  panel.render({ force: true });
}

/** Close the panel. */
function closePanel() {
  clearStroke();
  const open = panel;
  panel = null;
  open?.close();
}

/* -------------------------------------------- */
/*  Painting                                    */
/* -------------------------------------------- */

/** The grid square under a mouse event. */
function cellAt(event) {
  const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  const { i, j } = canvas.grid.getOffset(point);
  return { i, j };
}

/** Add the square under the mouse to the stroke, and show it. */
function paintAt(event) {
  const cell = cellAt(event);
  const key = cellKey(cell);
  if (stroke.has(key)) return;
  stroke.set(key, cell);
  preview.beginFill(PREVIEW[state.mode], 0.4);
  preview.lineStyle(Math.max(1, canvas.grid.size * 0.02), PREVIEW[state.mode], 0.9);
  preview.drawPolygon(canvas.grid.getVertices(cell));
  preview.endFill();
}

/** Forget the stroke and its preview. */
function clearStroke() {
  stroke = null;
  if (preview && !preview.destroyed) preview.destroy();
  preview = null;
}

/** The mouse went down on the map with the painter in use: start a stroke. */
function onPointerDown(event) {
  if (event.button !== 0 || event.target !== canvas.app?.view || !painting()) return;
  event.stopPropagation();
  event.preventDefault();
  if (canvas.grid.isGridless) return ui.notifications.warn(t("Gridless"));
  stroke = new Map();
  preview = new PIXI.LegacyGraphics();
  canvas.interface.addChild(preview);
  paintAt(event);
}

/** The mouse moved while painting: paint the square under it. */
function onPointerMove(event) {
  if (!stroke) return;
  event.stopPropagation();
  paintAt(event);
}

/** The mouse came up: the stroke becomes a Region, or is cut out of them. */
async function onPointerUp(event) {
  if (!stroke) return;
  event.stopPropagation();
  const cells = [...stroke.values()];
  clearStroke();
  if (!cells.length) return;
  try {
    if (state.mode === "erase") await eraseCells(cells);
    else await paintCells(cells);
  } catch (error) {
    console.error("VÅR BORG | Height painter failed", error);
    ui.notifications.error(t("Failed"));
  }
}

/** The shapes of some squares: long rectangles on a square grid, one outline each on a hex grid. */
function shapesOf(cells, hole = false) {
  const grid = canvas.grid;
  if (grid.isSquare) {
    return cellRuns(cells).map(({ i, j, length }) => {
      const { x, y } = grid.getTopLeftPoint({ i, j });
      return { type: "rectangle", x, y, width: grid.sizeX * length, height: grid.sizeY, hole };
    });
  }
  return cells.map(cell => ({
    type: "polygon",
    points: grid.getVertices(cell).flatMap(point => [point.x, point.y]),
    hole
  }));
}

/**
 * A painted Region's square keys, or null for a Region not made by the
 * painter. A record that no longer fits its shape (a Region dragged before
 * the record followed it) is read afresh from the shape.
 */
function paintedCellsOf(region) {
  const keys = region.getFlag(SYSTEM, CELLS_FLAG);
  if (!Array.isArray(keys)) return null;
  const grid = canvas.grid;
  const fits = !grid || keys.every(key => region.polygonTree?.testPoint(grid.getCenterPoint(parseCellKey(key))));
  if (fits) return keys;
  return cellsOfShapes(region.parent, region.shapes.map(shape => shape.toObject?.() ?? shape)) ?? keys;
}

/** The update that gives a painted Region these squares (its shape rebuilt from them). */
function cellsUpdate(region, keys) {
  return { _id: region.id, shapes: shapesOf(keys.map(parseCellKey)), [`flags.${SYSTEM}.${CELLS_FLAG}`]: keys };
}

/**
 * Take squares out of the painted Regions on this Level (but `keep`), and
 * out of hand-drawn ones as holes (when `holes`). Gathers the updates and
 * the Regions left empty.
 */
function takeOut(cells, { keep = null, holes = false } = {}) {
  const keys = cells.map(cellKey);
  const updates = [], emptied = [];
  for (const region of raisedRegionsOf(canvas.scene, canvas.level)) {
    if (region === keep) continue;
    const painted = paintedCellsOf(region);
    if (painted) {
      const left = removeCells(painted, keys);
      if (left.length === painted.length) continue;
      if (left.length) updates.push(cellsUpdate(region, left));
      else emptied.push(region.id);
      continue;
    }
    if (!holes) continue;
    const inside = cells.filter(cell => region.polygonTree?.testPoint(canvas.grid.getCenterPoint(cell)));
    if (inside.length) updates.push({ _id: region.id, shapes: [...region.shapes.map(shape => shape.toObject()), ...shapesOf(inside, true)] });
  }
  return { updates, emptied };
}

/** Save the changes: updated Regions first, then the ones left empty go. */
async function save(updates, emptied) {
  if (updates.length) await canvas.scene.updateEmbeddedDocuments("Region", updates);
  if (emptied.length) await canvas.scene.deleteEmbeddedDocuments("Region", emptied);
}

/**
 * Paint squares at the chosen height: added to the painted Region of that
 * height on this Level (one Region per height), or a new one; and taken out
 * of the painted Regions of other heights, so painting over changes the height.
 */
async function paintCells(cells) {
  const height = state.height;
  const level = canvas.level;
  const same = raisedRegionsOf(canvas.scene, level)
    .find(region => paintedCellsOf(region) && terrainHeight(region) === height) ?? null;
  const { updates, emptied } = takeOut(cells, { keep: same });
  const keys = cells.map(cellKey);
  if (same) updates.push(cellsUpdate(same, addCells(paintedCellsOf(same), keys)));
  await save(updates, emptied);
  if (same) return;
  const multipleLevels = (canvas.scene.levels?.size ?? 0) > 1;
  await canvas.scene.createEmbeddedDocuments("Region", [{
    name: game.i18n.format("VARBORG.HeightPainter.RegionName", { height }),
    color: foundry.utils.Color.fromHSV(heightHue(height)).css,
    shapes: shapesOf(cells),
    elevation: { bottom: null, top: height },
    levels: (multipleLevels && level) ? [level.id] : [],
    behaviors: [{ type: TERRAIN_TYPE, name: game.i18n.localize("TYPES.RegionBehavior.terrainElevation") }],
    flags: { [SYSTEM]: { [CELLS_FLAG]: addCells([], keys) } }
  }]);
}

/** Erase squares: out of the painted Regions (rebuilt), and cut out of hand-drawn terrain Regions as holes. */
async function eraseCells(cells) {
  const { updates, emptied } = takeOut(cells, { holes: true });
  await save(updates, emptied);
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/** The tool in the Regions controls (the Dark Master only). */
function addTool(controls) {
  const tools = controls.regions?.tools;
  if (!tools || !game.user.isGM) return;
  tools[TOOL] = {
    name: TOOL,
    order: Object.keys(tools).length + 1,
    title: "VARBORG.HeightPainter.Title",
    icon: "fa-solid fa-mountain",
    onChange: (event, active) => (active ? openPanel() : closePanel())
  };
}

/** Register the tool and the mouse handling. Called once at init. */
/**
 * The squares of a painted Region from new shapes: on a square grid, its
 * whole-square rectangles; on a hex grid, each outline that is exactly one
 * hex. Null when the shapes are no longer whole squares (reshaped by hand).
 */
function cellsOfShapes(scene, shapes) {
  const grid = scene === canvas?.scene ? canvas.grid : scene?.grid;
  if (!grid || grid.isGridless) return null;
  if (grid.isSquare) return squareCellsOf(shapes, grid.sizeX, grid.sizeY);
  const filled = [], holes = new Set();
  for (const shape of shapes ?? []) {
    if (shape?.type !== "polygon" || !(shape.points?.length >= 6)) return null;
    const points = shape.points;
    let x = 0, y = 0;
    for (let i = 0; i < points.length; i += 2) { x += points[i]; y += points[i + 1]; }
    const count = points.length / 2;
    const offset = grid.getOffset({ x: x / count, y: y / count });
    const corners = grid.getVertices(offset).map(point => `${Math.round(point.x)},${Math.round(point.y)}`);
    const own = new Set();
    for (let i = 0; i < points.length; i += 2) own.add(`${Math.round(points[i])},${Math.round(points[i + 1])}`);
    if (corners.length !== own.size || corners.some(corner => !own.has(corner))) return null;
    if (shape.hole) holes.add(cellKey(offset));
    else filled.push(cellKey(offset));
  }
  return [...new Set(filled)].filter(key => !holes.has(key));
}

/**
 * A painted Region moved or reshaped outside the painter (dragged, or edited
 * by hand): its record of painted squares follows its new shapes, so the
 * tactics view draws it where it now is and the painter keeps adding to and
 * erasing from it. Shapes that are no longer whole squares drop the record
 * (the Region is then drawn from its shape, like a hand-drawn one).
 */
function keepPaintedCells(region, changes) {
  if (!changes || !("shapes" in changes) || !paintedCellsOf(region)) return;
  // The painter's own update brings its record with it.
  if (foundry.utils.hasProperty(changes, `flags.${SYSTEM}.${CELLS_FLAG}`)) return;
  const keys = cellsOfShapes(region.parent, changes.shapes);
  foundry.utils.setProperty(changes, `flags.${SYSTEM}.${CELLS_FLAG}`, keys?.length ? keys : null);
}

export function registerHeightPainter() {
  Hooks.on("getSceneControlButtons", addTool);
  Hooks.on("preUpdateRegion", keepPaintedCells);
  // Caught before Foundry's own canvas handling, and only while the painter is in use.
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerUp, true);
  Hooks.on("canvasTearDown", () => closePanel());
}
