/**
 * Standing props in the tactics view.
 *
 * A tile marked "Stand up in the tactics view" (Tile config) is drawn
 * upright like a standee: a tree, a pillar, a statue, a barrel. It uses its
 * optional standing art (a side-on picture with its foot at the bottom edge),
 * else the tile's own picture. It stands on the ground at the tile's centre
 * (up on raised ground), as wide as the tile, and sorts back to front with
 * figures and walls. Like a wall, a prop standing in front of a token and
 * hiding it is cut down to a stump or faded to see-through, as this user's
 * "in front of tokens" setting says (module/canvas/tactics-walls.mjs).
 * Purely visual; the tile is unchanged.
 */

import { tacticsViewOn, STANDING_ART } from "./tactics-view.mjs";
import { groundAt, liftOffset, viewFloor } from "./tactics-terrain.mjs";
import { uprightTransform, uprightOutline, depthKey, SORT_NUDGE, tileCentre } from "../rules/tactics-view.mjs";

/**
 * The props standing now: their outline as drawn (flat list of map points) and
 * the spot they stand on, so they are lit and seen as that spot is
 * (module/canvas/tactics-walls.mjs), like walls and figures.
 * @returns {Array<{face: number[], feet: Array<{x: number, y: number, elevation: number}>}>}
 */
export function standingProps() {
  const props = [];
  for (const tile of canvas?.tiles?.placeables ?? []) {
    if (tile.varBorgPropOutline && tile.visible !== false) props.push(tile.varBorgPropOutline);
  }
  return props;
}

const SYSTEM = "var-borg";
/** The tile flag: stand this tile up in the tactics view. */
export const PROP_FLAG = "tacticsStand";
/** The tile flag: how big the standing picture is (1 = as wide as the tile). */
export const PROP_SIZE_FLAG = "tacticsStandSize";

/** A standing tile's size, from its flag: a positive number, 1 by default. */
function propSize(tile) {
  const size = Number(tile.document?.getFlag?.(SYSTEM, PROP_SIZE_FLAG) ?? tile.getFlag?.(SYSTEM, PROP_SIZE_FLAG));
  return Number.isFinite(size) && size > 0 ? size : 1;
}

/** The client setting shared with walls: in front of a token, cut down ("cut") or faded ("fade"). */
const CUTAWAY = "tacticsWallCutaway";
/** How much of a cut-down prop is left (from its foot up), and how see-through a faded one is. */
const CUT_SHOWN = 0.2;
const FADED = 0.3;

/** How this user's props clear the view of a token: "cut" or "fade" (as walls do). */
function cutaway() {
  try { return game.settings.get(SYSTEM, CUTAWAY) === "fade" ? "fade" : "cut"; }
  catch { return "cut"; }
}

/** The bottom part of a picture (a prop cut down to a stump), made once per picture. */
const stumps = new WeakMap();
function stumpOf(texture) {
  if (stumps.has(texture)) return stumps.get(texture);
  const frame = texture.frame;
  const height = Math.max(1, Math.round(frame.height * CUT_SHOWN));
  const stump = new PIXI.Texture(texture.baseTexture, new PIXI.Rectangle(frame.x, frame.y + frame.height - height, frame.width, height));
  stumps.set(texture, stump);
  return stump;
}

/** Whether a tile stands up in the tactics view now. */
function standsUp(tile) {
  return tacticsViewOn() && Boolean(tile.document?.getFlag?.(SYSTEM, PROP_FLAG));
}

/**
 * The tile on the canvas, able to stand up as a prop.
 * @param {typeof foundry.canvas.placeables.Tile} Base
 */
function propTile(Base) {
  return class VarBorgTile extends Base {
    /** Whether the tile is drawn standing now. */
    #standOn = false;

    /** The standing art: its path and, once loaded, its texture. */
    #standing = null;

    /** How it clears the view of a token behind it now: "cut", "fade" or null (module/canvas/tactics-props.mjs). */
    varBorgClear = null;

    /** @inheritDoc  In the tactics view, stand the tile up after every redraw. */
    _applyRenderFlags(flags) {
      super._applyRenderFlags(flags);
      if (!this.mesh || this.destroyed) return;
      try {
        this.#refreshStand();
      } catch (error) {
        // A prop is only a look; never let it break the tile.
        console.error("VÅR BORG | Standing prop failed", error);
      }
    }

    /** The loaded standing art, or null (none, or still loading: then it loads and redraws). */
    #standingTexture() {
      const src = this.document.getFlag(SYSTEM, STANDING_ART);
      if (!src) return null;
      if (this.#standing?.src === src) return this.#standing.texture;
      const standing = this.#standing = { src, texture: null };
      foundry.canvas.loadTexture(src).then(texture => {
        if (this.destroyed || this.#standing !== standing || !texture) return;
        standing.texture = texture;
        this.renderFlags.set({ refresh: true });
      }).catch(error => console.warn(`VÅR BORG | Standing art could not be loaded: ${src}`, error));
      return null;
    }

    /** Stand the tile up, or lay it flat again. */
    #refreshStand() {
      const mesh = this.mesh;
      if (!standsUp(this)) {
        if (!this.#standOn) return;
        this.#standOn = false;
        this.varBorgPropOutline = null;
        mesh.skew.set(0, 0);
        if (this.texture && mesh.texture !== this.texture) mesh.texture = this.texture;
        this.renderFlags.set({ refresh: true });
        return;
      }
      this.#standOn = true;
      const picture = this.#standingTexture() ?? this.texture;
      // Its whole picture (for its size and outline), and what is shown: cut down to a stump in front of a token.
      const texture = picture ?? mesh.texture;
      if (!texture?.valid || !texture.width) return;
      const shown = this.varBorgClear === "cut" ? stumpOf(texture) : texture;
      if (mesh.texture !== shown) mesh.texture = shown;
      // Faded in front of a token (Foundry sets its own see-through again on each state refresh).
      if (this.varBorgClear === "fade") mesh.alpha = Math.min(mesh.alpha, FADED);

      // As wide as the tile, its height in proportion; its foot on the ground at the tile's centre.
      const document = this.document;
      // Foundry v14: a tile's x and y are its anchor point (its middle by default).
      const centre = tileCentre({ x: document.x, y: document.y, width: document.width, height: document.height,
        anchorX: document.texture?.anchorX, anchorY: document.texture?.anchorY });
      // As wide as the tile, times its standing size (Tile config).
      const width = Math.abs(document.width) * propSize(this);
      const scale = width / texture.width;
      const upright = uprightTransform(0, scale, scale);
      const lift = liftOffset(groundAt(centre)) ?? { x: 0, y: 0 };
      mesh.anchor.set(0.5, 1);
      mesh.rotation = upright.rotation;
      mesh.skew.set(upright.skewX, upright.skewY);
      mesh.scale.set(upright.scaleX, upright.scaleY);
      mesh.position.set(centre.x + lift.x, centre.y + lift.y);
      // Its outline as drawn, and the spot it stands on, for light and sight.
      const foot = { x: centre.x + lift.x, y: centre.y + lift.y };
      const outline = uprightOutline(foot, width, texture.height * scale);
      this.varBorgPropDepth = depthKey(centre);
      this.varBorgPropOutline = {
        face: outline.flatMap(point => [point.x, point.y]),
        feet: [{ x: centre.x, y: centre.y, elevation: groundAt(centre) }]
      };

      // Back to front with figures and walls, on the viewed floor.
      mesh.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
      mesh.elevation = viewFloor();
      mesh.sort = 0;
      mesh.zIndex = depthKey(centre) + SORT_NUDGE.figure - 0.001;
    }
  };
}

/** Where a prop's whole outline is on screen (even while it is cut down), as a rectangle. */
function screenBounds(face) {
  const transform = canvas.stage.worldTransform;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < face.length; i += 2) {
    const point = transform.apply({ x: face[i], y: face[i + 1] });
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Whether two screen rectangles overlap. */
function overlaps(a, b) {
  return (a.x < b.x + b.width) && (b.x < a.x + a.width) && (a.y < b.y + b.height) && (b.y < a.y + a.height);
}

/** A check of which props hide a token is waiting for the next frame. */
let clearQueued = false;

/**
 * Props standing in front of a token and covering it on screen are cut down
 * to a stump or faded (this user's choice, as for walls), so nobody is lost
 * behind a tree or a statue.
 */
function refreshPropClear() {
  clearQueued = false;
  if (!canvas?.ready) return;
  const props = (canvas.tiles?.placeables ?? []).filter(tile => tile.varBorgPropOutline || tile.varBorgClear);
  if (!props.length) return;
  const mode = cutaway();
  const figures = tacticsViewOn() ? (canvas.tokens?.placeables ?? [])
    .filter(token => token.visible && token.mesh && !token.mesh.destroyed)
    .map(token => ({ depth: depthKey(token.center), bounds: token.mesh.getBounds() })) : [];
  for (const tile of props) {
    let next = null;
    if (tile.varBorgPropOutline && figures.length) {
      const bounds = screenBounds(tile.varBorgPropOutline.face);
      const depth = tile.varBorgPropDepth ?? -Infinity;
      if (figures.some(figure => depth > figure.depth && overlaps(bounds, figure.bounds))) next = mode;
    }
    if (tile.varBorgClear === next) continue;
    tile.varBorgClear = next;
    tile.renderFlags.set({ refreshState: true });
  }
}

/** Check the props on the next frame (once, however many tokens moved). */
function queuePropClear() {
  if (clearQueued) return;
  clearQueued = true;
  requestAnimationFrame(refreshPropClear);
}

/** Redraw the tiles that stand up (or stood up): the view, its turn or the ground changed. */
function refreshProps() {
  for (const tile of canvas?.tiles?.placeables ?? []) {
    if (tile.document?.getFlag?.(SYSTEM, PROP_FLAG) || tile.mesh?.skew?.x) tile.renderFlags?.set({ refresh: true });
  }
}

/** The "stand up" box and the standing art in Tile config, under the tile's image. */
function addTileFields(app, element) {
  const tile = app.document;
  if (!tile || element.querySelector(".var-borg-tactics-prop")) return;
  const imageGroup = element.querySelector('[name="texture.src"]')?.closest(".form-group");
  if (!imageGroup) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const stands = tile.getFlag(SYSTEM, PROP_FLAG) ? "checked" : "";
  const size = tile.getFlag(SYSTEM, PROP_SIZE_FLAG) ?? 1;
  const art = foundry.utils.escapeHTML(tile.getFlag(SYSTEM, STANDING_ART) ?? "");
  imageGroup.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-tactics-prop">
      <label for="${app.id}-vb-prop">${t("PropStand")}</label>
      <div class="form-fields">
        <input type="checkbox" id="${app.id}-vb-prop" name="flags.${SYSTEM}.${PROP_FLAG}" ${stands}>
      </div>
      <p class="hint">${t("PropStandHint")}</p>
    </div>
    <div class="form-group var-borg-tactics-prop">
      <label for="${app.id}-vb-prop-size">${t("PropSize")}</label>
      <div class="form-fields">
        <input type="number" id="${app.id}-vb-prop-size" name="flags.${SYSTEM}.${PROP_SIZE_FLAG}"
          value="${foundry.utils.escapeHTML(String(size))}" min="0.1" max="10" step="0.1">
      </div>
      <p class="hint">${t("PropSizeHint")}</p>
    </div>
    <div class="form-group var-borg-tactics-prop">
      <label for="${app.id}-vb-prop-art">${t("StandingArt")}</label>
      <div class="form-fields">
        <file-picker id="${app.id}-vb-prop-art" name="flags.${SYSTEM}.${STANDING_ART}" type="image" value="${art}"></file-picker>
      </div>
      <p class="hint">${t("PropArtHint")}</p>
    </div>`);
}

/** Register the tile class and the hooks. Called once at init. */
export function registerTacticsProps() {
  CONFIG.Tile.objectClass = propTile(CONFIG.Tile.objectClass);
  Hooks.on("renderTileConfig", addTileFields);
  Hooks.on("varBorgTacticsView", refreshProps);
  Hooks.on("varBorgTacticsGround", refreshProps);
  // While the board turns smoothly, props turn with it (module/canvas/tactics-controls.mjs).
  Hooks.on("varBorgTacticsTurnStep", refreshProps);
  // A token moved, the view moved or turned, or this user's choice changed: which props hide a token.
  Hooks.on("refreshToken", queuePropClear);
  Hooks.on("canvasPan", queuePropClear);
  Hooks.on("varBorgTacticsTurnStep", queuePropClear);
  Hooks.on("varBorgTacticsView", queuePropClear);
  Hooks.on("varBorgTacticsGround", queuePropClear);
  Hooks.on("varBorgTacticsCutaway", queuePropClear);
  Hooks.on("canvasTearDown", () => { clearQueued = false; });
  // A tile's prop setting or art changed.
  Hooks.on("updateTile", (document, changes) => {
    if (!changes.flags?.[SYSTEM] || !document.object) return;
    document.object.renderFlags.set({ refresh: true });
    // Light and sight again, so the prop is lit where it now stands.
    canvas.perception?.update({ refreshLighting: true, refreshVision: true });
  });
}
