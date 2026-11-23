/**
 * Relief on the flat map (with the tactics view off).
 *
 * Raised and sunken ground (Regions with the Terrain elevation behaviour,
 * module/terrain-elevation.mjs) are shown the way engraved maps show hills:
 * - hachures: short ink strokes from each edge down the slope, longer for
 *   bigger drops (outward from raised ground, inward into a pit);
 * - a cast shadow: with the light from the top left, a soft shadow on the
 *   lower ground beside the sides facing away from it, and a thin light line
 *   along the sides facing it;
 * - a height tag: hovering the mouse over raised or sunken ground shows its
 *   height, such as "10 ft".
 * Each user can switch it off. Purely visual. The maths is in
 * module/rules/relief.mjs.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { drawFootShadow, viewFloor } from "./tactics-terrain.mjs";
import { raisedRegionsOf, terrainHeight, surroundingHeight, groundHeightAt } from "../terrain-elevation.mjs";
import { edgesOutward, awayFromLight, hachures, hachureLength } from "../rules/relief.mjs";

const SYSTEM = "var-borg";
/** The client setting: show relief on the flat map. */
export const SHOW_RELIEF = "terrainRelief";

/** Ink and light colours, in the engraved style. */
const INK = { colour: 0x14100c, alpha: 0.55 };
const LIGHT = { colour: 0xffffff, alpha: 0.28 };

/** The relief drawn, in the map layer. */
let relief = null;

/** Whether this user shows relief on the flat map now. */
function reliefOn() {
  if (tacticsViewOn()) return false;
  try { return game.settings.get(SYSTEM, SHOW_RELIEF) !== false; }
  catch { return true; }
}

/** Remove the relief. */
function clearRelief() {
  if (relief && !relief.destroyed) relief.destroy({ children: true });
  relief = null;
}

/** Draw one terrain Region's relief: shadow, light edges and hachures along every edge. */
function drawRegionRelief(graphics, region) {
  const scene = canvas.scene;
  const height = terrainHeight(region);
  const base = surroundingHeight(scene, region, canvas.level);
  const drop = height - base;
  if (!drop) return;
  const size = canvas.grid.size;
  const raised = drop > 0;
  const length = hachureLength(drop, scene.grid.distance) * size;
  const shadowReach = Math.min(size * 0.6, length * 1.2);
  const stroke = Math.max(1, size * 0.012);
  for (const node of region.polygonTree ?? []) {
    if (!(node.points?.length >= 6)) continue;
    for (const { a, b, outward } of edgesOutward(node.points, node.isHole)) {
      // Down the slope: out of raised ground onto the lower ground, or into a pit.
      const down = raised ? outward : { x: -outward.x, y: -outward.y };
      const away = awayFromLight(outward) * (raised ? 1 : -1);
      if (away > 0.15) {
        // In shadow: a soft band on the lower ground.
        drawFootShadow(graphics, a, b, down, { x: 0, y: 0 }, shadowReach);
      } else if (away < -0.15) {
        // Lit: a thin light line along the edge.
        graphics.lineStyle(stroke * 1.5, LIGHT.colour, LIGHT.alpha).moveTo(a.x, a.y).lineTo(b.x, b.y);
      }
      graphics.lineStyle(stroke, INK.colour, INK.alpha);
      for (const [from, to] of hachures(a, b, down, length, size * 0.08)) graphics.moveTo(from.x, from.y).lineTo(to.x, to.y);
      graphics.lineStyle(0);
    }
  }
}

/** Draw the relief of every terrain Region on the Level being viewed (or take it away). */
export function drawRelief() {
  clearRelief();
  hideTag();
  if (!reliefOn() || !canvas?.ready || !canvas.primary) return;
  try {
    const regions = raisedRegionsOf(canvas.scene, canvas.level);
    if (!regions.length) return;
    relief = new PIXI.LegacyGraphics();
    // Above the map and tiles, below every token.
    relief.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS - 2;
    relief.elevation = viewFloor();
    for (const region of regions) drawRegionRelief(relief, region);
    canvas.primary.addChild(relief);
  } catch (error) {
    // Relief is only a look; never let it break the scene.
    console.error("VÅR BORG | Map relief failed", error);
    clearRelief();
  }
}

/* -------------------------------------------- */
/*  The height tag                              */
/* -------------------------------------------- */

/** The tag that follows the mouse over raised or sunken ground. */
let tag = null;
/** The last mouse position, read once per frame. */
let pointer = null;
let pointerQueued = false;

/** Hide the height tag. */
function hideTag() {
  tag?.classList.remove("is-shown");
}

/** Show the height under the mouse, or hide the tag where the ground is level. */
function updateTag() {
  pointerQueued = false;
  if (!pointer || !reliefOn() || !canvas?.ready) return hideTag();
  const point = canvas.canvasCoordinatesFromClient(pointer);
  const regions = raisedRegionsOf(canvas.scene, canvas.level);
  if (!regions.length) return hideTag();
  const height = groundHeightAt(canvas.scene, point, canvas.level);
  const floor = viewFloor();
  const inside = regions.some(region => region.polygonTree?.testPoint(point));
  if (!inside || height === floor) return hideTag();
  if (!tag?.isConnected) {
    tag = document.createElement("div");
    tag.className = "vb-height-tag";
    tag.setAttribute("aria-hidden", "true");
    document.body.append(tag);
  }
  const units = canvas.scene.grid.units || "ft";
  tag.textContent = `${height > 0 ? "" : "−"}${Math.abs(height)} ${units}`;
  tag.style.left = `${Math.round(pointer.x + 14)}px`;
  tag.style.top = `${Math.round(pointer.y + 14)}px`;
  tag.classList.add("is-shown");
}

/** The mouse moved over the map: check the height once on the next frame. */
function onPointerMove(event) {
  if (event.target !== canvas?.app?.view) return hideTag();
  pointer = { x: event.clientX, y: event.clientY };
  if (pointerQueued) return;
  pointerQueued = true;
  requestAnimationFrame(updateTag);
}

/** Register the setting and the hooks. Called once at init. */
export function registerFlatRelief() {
  game.settings.register(SYSTEM, SHOW_RELIEF, {
    name: "VARBORG.Settings.TerrainRelief.Name",
    hint: "VARBORG.Settings.TerrainRelief.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => drawRelief()
  });
  // The ground was drawn again (scene drawn, Regions changed, view switched): module/canvas/tactics-terrain.mjs.
  Hooks.on("varBorgTacticsGround", drawRelief);
  Hooks.on("canvasTearDown", () => { relief = null; hideTag(); });
  window.addEventListener("pointermove", onPointerMove, { passive: true });
}
