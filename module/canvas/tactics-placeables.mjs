/**
 * Everything else Foundry draws flat on the map, lifted onto raised ground in
 * the tactics view (GAPS 340: visual only).
 *
 * Tokens, walls, doors, lights, darkness Regions, rulers and square
 * highlights already stand on the ground they are on. This does the same, in
 * one shared way, for:
 * - tiles that do not stand up (rugs, tables, blood pools);
 * - drawings and their text;
 * - journal pins;
 * - the light and sound icons and their range outlines;
 * - measured templates' outlines (their squares are lifted already);
 * - Regions (a terrain Region at its own top, any other at the ground it covers).
 *
 * Each is drawn lifted by the ground under it, exactly as a token there would
 * be, when all of it is on one height. A tile, drawing, pin or Region whose
 * own elevation is above the ground under it (a roof) is drawn at that
 * elevation instead. Something spanning a cliff edge or
 * covering ground of several heights (a map-wide overlay, a big weather
 * Region) stays flat. Nothing is moved on the map: only where it is drawn.
 * The mouse is corrected for the lift: a shape handle being dragged, and a new
 * thing being made or pasted, stay under the mouse on raised ground.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { liftOffset, groundAt, viewFloor, groundSpotAt } from "./tactics-terrain.mjs";
import { terrainHeight } from "../terrain-elevation.mjs";
import { footprintPoints, drawnHeight, tileRect, depthKey, SORT_NUDGE, standingHeight } from "../rules/tactics-view.mjs";

const SYSTEM = "var-borg";
/** Mirrors module/canvas/tactics-props.mjs: tiles that stand up place themselves. */
const PROP_FLAG = "tacticsStand";

/** For each display object, the position this code last gave it and the lift in it. */
const applied = new WeakMap();

/**
 * Draw a display object lifted (or back in place for a null lift). If Foundry
 * set its position again since the last time, that new position is its place
 * on the map; otherwise the old lift is taken off first.
 */
function placeLifted(object, lift) {
  if (!object || object.destroyed) return;
  const x = lift?.x ?? 0, y = lift?.y ?? 0;
  const last = applied.get(object);
  const position = object.position;
  let baseX = position.x, baseY = position.y;
  if (last && position.x === last.x && position.y === last.y) {
    baseX -= last.liftX;
    baseY -= last.liftY;
  }
  if (!last && !x && !y) return;
  const toX = baseX + x, toY = baseY + y;
  if (position.x !== toX || position.y !== toY) position.set(toX, toY);
  if (x || y) applied.set(object, { x: toX, y: toY, liftX: x, liftY: y });
  else applied.delete(object);
}

/** Bumped each time the ground is drawn again, so remembered footprints are read afresh. */
let groundVersion = 0;
/** For each placeable, the ground height last read under its footprint. */
const footprints = new WeakMap();

/** A Region's bounds on the map, from its outlines. */
function regionBounds(region) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of region.polygonTree ?? []) {
    if (node.isHole || !(node.points?.length >= 6)) continue;
    const points = node.points;
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]); maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]); maxY = Math.max(maxY, points[i + 1]);
    }
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null;
}

/**
 * The map points whose ground a placeable stands on: spread over a tile's,
 * drawing's or Region's area (inside the Region only); a pin, icon or
 * template's own point.
 */
function feetOf(placeable) {
  const document = placeable.document;
  if (!document) return [];
  const size = canvas.grid.size;
  switch (document.documentName) {
    case "Tile":
      // Foundry v14: a tile's x and y are its anchor point (its middle by default).
      return footprintPoints(tileRect({ x: document.x, y: document.y, width: document.width, height: document.height,
        anchorX: document.texture?.anchorX, anchorY: document.texture?.anchorY }), size, size / 4);
    case "Drawing": {
      const width = document.shape?.width ?? document.width ?? 0;
      const height = document.shape?.height ?? document.height ?? 0;
      return footprintPoints({ x: document.x, y: document.y, width, height }, size, size / 4);
    }
    case "Region": {
      const bounds = regionBounds(document);
      if (!bounds) return [];
      const tree = document.polygonTree;
      return footprintPoints(bounds, size, size / 4).filter(point => tree.testPoint(point));
    }
    default:
      return Number.isFinite(document.x) ? [{ x: document.x, y: document.y }] : [];
  }
}

/**
 * A placeable's own elevation, for those drawn at it when it is above the
 * ground (a roof tile, a drawing on a balcony, a pin on a tower, a Region
 * whose bottom is above the ground). Lights and sounds keep to the ground, as
 * their light does; templates too. Null for none.
 */
function ownElevation(document) {
  switch (document.documentName) {
    case "Tile":
    case "Drawing":
    case "Note":
      return Number.isFinite(document.elevation) ? document.elevation : null;
    case "Region":
      return Number.isFinite(document.elevation?.bottom) ? document.elevation.bottom : null;
    default:
      return null;
  }
}

/**
 * The height a placeable is drawn at: its own elevation above the ground (a
 * roof), else the ground when all of it is on one height, else null (it spans
 * a cliff edge, or covers ground of several heights, so it stays flat).
 */
function heightUnder(placeable) {
  const document = placeable.document;
  const own = ownElevation(document);
  const key = [groundVersion, document.x, document.y, document.shape?.width ?? document.width,
    document.shape?.height ?? document.height, own].join();
  const tree = document.documentName === "Region" ? document.polygonTree : null;
  const known = footprints.get(placeable);
  if (known?.key === key && known.tree === tree) return known.height;
  const height = drawnHeight(feetOf(placeable).map(point => groundAt(point)), own);
  footprints.set(placeable, { key, tree, height });
  return height;
}

/** The height a placeable is drawn at now (grid units); null for flat, as Foundry draws it. */
function drawnHeightOf(placeable) {
  if (!tacticsViewOn() || !canvas?.ready) return null;
  const document = placeable.document;
  // A tile standing up is placed by module/canvas/tactics-props.mjs.
  if (document?.documentName === "Tile" && document.getFlag?.(SYSTEM, PROP_FLAG)) return null;
  // A terrain Region is drawn at its own top (the raised block is drawn there).
  if (document?.documentName === "Region") {
    const own = terrainHeight(document);
    if (own !== null) return own;
  }
  return heightUnder(placeable);
}

/** A tile's or drawing's area on the map (rotation not taken into account). */
function flatRect(document) {
  if (document.documentName === "Tile") {
    return tileRect({ x: document.x, y: document.y, width: document.width, height: document.height,
      anchorX: document.texture?.anchorX, anchorY: document.texture?.anchorY });
  }
  const width = document.shape?.width ?? 0, height = document.shape?.height ?? 0;
  return { x: document.x, y: document.y, width, height };
}

/**
 * A tile or drawing lifted onto raised ground (or up to a roof) is sorted in
 * with the raised ground, walls and figures, back to front, just above the
 * ground under its front: on a block it lies on the block's top, not under it.
 * A figure standing on it is drawn above it (module/canvas/token.mjs). Back
 * to Foundry's own order when it is not lifted.
 */
function sortFlat(placeable, height) {
  const name = placeable.document?.documentName;
  if (name !== "Tile" && name !== "Drawing") return;
  const shown = name === "Tile" ? placeable.mesh : placeable.shape;
  if (!shown || shown.destroyed) return;
  if (height === null) {
    if (!placeable.varBorgFlat) return;
    placeable.varBorgFlat = null;
    // Foundry puts back its own layer, elevation and order.
    placeable.renderFlags.set({ refreshState: true, refreshElevation: true });
    return;
  }
  const rect = flatRect(placeable.document);
  const feet = footprintPoints(rect, canvas.grid.size, canvas.grid.size / 4);
  const front = Math.max(...feet.map(point => depthKey(point)));
  const z = front + SORT_NUDGE.tile + 0.004;
  shown.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
  shown.elevation = viewFloor();
  shown.zIndex = z;
  placeable.varBorgFlat = { rect, height, z };
}

/**
 * The sort key a figure standing at a map point, at a height, must be drawn
 * above: the highest of the lifted tiles and drawings under it at or below
 * that height (a rug on a raised floor; not a roof above it). Null for none.
 */
export function flatDepthUnder(point, height) {
  let deepest = null;
  for (const placeable of liftedNow) {
    const flat = placeable.varBorgFlat;
    if (!flat || placeable.destroyed || placeable.isPreview) continue;
    if (flat.height > height + 0.001) continue;
    const { x, y, width, height: tall } = flat.rect;
    if (point.x < x || point.x > x + width || point.y < y || point.y > y + tall) continue;
    deepest = deepest === null ? flat.z : Math.max(deepest, flat.z);
  }
  return deepest;
}

/** The parts of a placeable drawn outside its own container (in the map's primary group). */
function outsideParts(placeable) {
  switch (placeable.document?.documentName) {
    case "Tile": return placeable.mesh ? [placeable.mesh] : [];
    case "Drawing": return placeable.shape ? [placeable.shape] : [];
    case "Region": {
      const fill = placeable.layer?._highlights?.children?.find(mesh => mesh.region === placeable);
      return fill ? [fill] : [];
    }
    default: return [];
  }
}

/** The placeables drawn lifted now (only these need moving while the board turns). */
const liftedNow = new Set();

/** Lift a placeable (its container and the parts drawn elsewhere) onto its ground. */
function liftPlaceable(placeable) {
  if (!placeable || placeable.destroyed) return;
  try {
    const height = drawnHeightOf(placeable);
    const lift = height === null ? null : liftOffset(height);
    placeable.varBorgLift = lift;
    sortFlat(placeable, lift ? height : null);
    if (lift) liftedNow.add(placeable);
    else liftedNow.delete(placeable);
    placeLifted(placeable, lift);
    // Parts inside its own container move with it already.
    for (const part of outsideParts(placeable)) if (part.parent !== placeable) placeLifted(part, lift);
  } catch (error) {
    // A lift is only a look; never let it break the object.
    console.error("VÅR BORG | Lifting a placeable failed", error);
  }
}

/**
 * The placeable class, lifted after every redraw.
 * @param {typeof foundry.canvas.placeables.PlaceableObject} Base
 */
function liftedPlaceable(Base) {
  return class extends Base {
    /** @inheritDoc */
    _applyRenderFlags(flags) {
      super._applyRenderFlags(flags);
      liftPlaceable(this);
    }

    /** @inheritDoc  A selection box takes in what is drawn inside it (lifted). */
    _overlapsSelection(rectangle) {
      const lift = this.varBorgLift;
      if (!lift || !rectangle) return super._overlapsSelection(rectangle);
      return super._overlapsSelection(new PIXI.Rectangle(rectangle.x - lift.x, rectangle.y - lift.y, rectangle.width, rectangle.height));
    }

    /** @inheritDoc */
    _onDelete(options, userId) {
      liftedNow.delete(this);
      return super._onDelete(options, userId);
    }
  };
}

/** The layers whose placeables are lifted. */
function liftedLayers() {
  return [canvas?.tiles, canvas?.drawings, canvas?.notes, canvas?.lighting, canvas?.sounds, canvas?.templates, canvas?.regions];
}

/** Lift every placeable again (the ground, the view or the side turned to changed). */
export function liftPlaceables() {
  if (!canvas?.ready) return;
  liftedNow.clear();
  for (const layer of liftedLayers()) {
    for (const placeable of layer?.placeables ?? []) liftPlaceable(placeable);
    for (const preview of layer?.preview?.children ?? []) if (preview?.document) liftPlaceable(preview);
  }
}

/**
 * While the board turns smoothly, "up the screen" turns with it: only the
 * placeables drawn lifted need moving, each frame.
 */
function turnLifted() {
  if (!canvas?.ready) return;
  for (const placeable of [...liftedNow]) {
    if (placeable.destroyed) liftedNow.delete(placeable);
    else liftPlaceable(placeable);
  }
}

/**
 * The right-click buttons (HUD) of a tile or drawing in the tactics view.
 * Foundry places them at its square as if the map were flat, which on the
 * tilted board (and on raised ground) is somewhere else on screen: place them
 * around it as drawn instead.
 */
function tacticsHUD(Base) {
  return class extends Base {
    /** @inheritDoc */
    _updatePosition(position) {
      position = super._updatePosition(position);
      const object = this.object;
      const shown = object?.mesh ?? object?.shape ?? object?.frame;
      if (!tacticsViewOn() || !shown || shown.destroyed) return position;
      // The HUD layer is not tilted: it starts where the map's corner is on screen, at the map's zoom.
      const origin = canvas.primary.getGlobalPosition();
      const zoom = canvas.stage.scale.x || 1;
      const ui = canvas.dimensions.uiScale;
      const bounds = shown.getBounds();
      Object.assign(position, {
        left: (bounds.x - origin.x) / zoom,
        top: (bounds.y - origin.y) / zoom,
        width: bounds.width / zoom / ui,
        height: bounds.height / zoom / ui,
        scale: ui
      });
      return position;
    }
  };
}

/**
 * A Region being placed from code (a spell area that follows the mouse before
 * the click): Foundry reads the mouse on the Regions layer itself. In the
 * tactics view that point is moved onto the map spot shown under the mouse.
 */
function correctRegionPlacement() {
  const Event = PIXI.FederatedMouseEvent;
  const original = Event?.prototype?.getLocalPosition;
  if (typeof original !== "function") return;
  Event.prototype.getLocalPosition = function(displayObject, point, globalPos) {
    const position = original.call(this, displayObject, point, globalPos);
    try {
      const regions = canvas?.regions;
      if (position && displayObject && (displayObject === regions) && regions._placementContext && tacticsViewOn()) {
        const ground = groundPoint(position).point;
        position.set(ground.x, ground.y);
      }
    } catch (error) {
      console.error("VÅR BORG | Correcting Region placement failed", error);
    }
    return position;
  };
}

/**
 * Shape handles (resize, reshape, rotate) follow the mouse on the flat map.
 * On a lifted object the handle is drawn lifted, so the mouse point is moved
 * down by the same lift before Foundry uses it.
 */
function correctShapeHandles() {
  const classes = [
    foundry.canvas.containers?.ShapeControls,
    foundry.canvas.placeables?.drawings?.DrawingShapeControls
  ].filter(Boolean);
  let adjusting = false;
  for (const Controls of classes) {
    const proto = Controls.prototype;
    if (!Object.hasOwn(proto, "_onDragMove")) continue;
    const original = proto._onDragMove;
    proto._onDragMove = function(event) {
      const lift = this.object?.varBorgLift;
      const data = event?.interactionData;
      if (adjusting || !lift || !data?.destination) return original.call(this, event);
      const destination = data.destination;
      data.destination = { x: destination.x - lift.x, y: destination.y - lift.y };
      adjusting = true;
      try {
        return original.call(this, event);
      } finally {
        adjusting = false;
        data.destination = destination;
      }
    };
  }
}

/* -------------------------------------------- */
/*  Making new things on raised ground          */
/* -------------------------------------------- */

/** The lift of something put down at a map point. */
function liftAtPoint(point) {
  return liftOffset(groundAt(point));
}

/** The map point shown under the mouse at a canvas point, with the lift there. */
function groundPoint(pointer) {
  const point = groundSpotAt(pointer);
  return { point, lift: liftAtPoint(point) ?? { x: 0, y: 0 } };
}

/** Whether the mouse is making something new now (not selecting), in the tactics view. */
function making() {
  return tacticsViewOn() && Boolean(game.activeTool) && (game.activeTool !== "select");
}

/** A point moved down by a lift. */
function lowered(point, lift) {
  return point ? { x: point.x - lift.x, y: point.y - lift.y } : point;
}

/**
 * Run a layer's mouse handler with the mouse moved onto the map point shown
 * under it. A new drawing, tile, light, sound, template or Region is put down
 * where it is seen on raised ground, not on the flat map below. The lift is
 * read where the drag starts and kept for the whole drag, so the new thing's
 * corners follow the mouse.
 */
function onGround(event, handler, starts) {
  const data = event?.interactionData;
  if (!making() || !data) return handler();
  if (starts || !data.varBorgLift) {
    const from = data.origin ?? event.getLocalPosition?.(canvas.stage);
    if (!from) return handler();
    data.varBorgLift = groundPoint(from).lift;
  }
  const lift = data.varBorgLift;
  if (!lift.x && !lift.y) return handler();
  const { origin, destination } = data;
  const getLocalPosition = event.getLocalPosition;
  data.origin = lowered(origin, lift);
  data.destination = lowered(destination, lift);
  // Some handlers read the mouse straight from the event (a journal pin).
  if (typeof getLocalPosition === "function") {
    event.getLocalPosition = (...args) => lowered(getLocalPosition.apply(event, args), lift);
  }
  try {
    return handler();
  } finally {
    data.origin = origin;
    data.destination = destination;
    if (typeof getLocalPosition === "function") delete event.getLocalPosition;
  }
}

/** The layers' mouse handlers for making new things, and pasting. */
function correctMaking() {
  const keys = ["tiles", "drawings", "notes", "lighting", "sounds", "templates", "regions"];
  for (const key of keys) {
    const Layer = CONFIG.Canvas.layers?.[key]?.layerClass;
    if (!Layer || Object.hasOwn(Layer.prototype, "varBorgMaking")) continue;
    const proto = Layer.prototype;
    proto.varBorgMaking = true;
    for (const name of ["_onClickLeft", "_onClickLeft2", "_onDragLeftStart", "_onDragLeftMove", "_onDragLeftDrop"]) {
      const original = proto[name];
      if (typeof original !== "function") continue;
      const starts = (name !== "_onDragLeftMove") && (name !== "_onDragLeftDrop");
      proto[name] = function(event) {
        return onGround(event, () => original.call(this, event), starts);
      };
    }
    // Pasting puts things where the mouse is seen.
    const paste = proto.pasteObjects;
    if (typeof paste === "function") {
      proto.pasteObjects = function(position, options) {
        if (tacticsViewOn() && position) position = groundPoint(position).point;
        return paste.call(this, position, options);
      };
    }
  }
}

/* -------------------------------------------- */
/*  Ruler labels                                */
/* -------------------------------------------- */

/**
 * Where a map point is drawn, in Foundry's interface layer (#hud): that layer
 * is not tilted (it starts at the map's corner on screen, at the map's zoom),
 * so a point on the tilted board is found on screen first.
 */
function hudPoint(point) {
  const stage = canvas.stage;
  const screen = stage.worldTransform.apply(point);
  const origin = canvas.primary.getGlobalPosition();
  const zoom = stage.scale.x || 1;
  return { x: (screen.x - origin.x) / zoom, y: (screen.y - origin.y) / zoom };
}

/**
 * The ruler's labels (how far, on the measuring ruler and a token's movement
 * ruler) in the tactics view: Foundry places them at the waypoint's flat spot
 * in the untilted interface layer, which on the tilted board is somewhere else
 * on screen. Each is placed where its waypoint is drawn instead: for a token,
 * on the ground (or at the height it flies) at that waypoint; the measuring
 * ruler's points are lifted already (module/canvas/tactics-terrain.mjs).
 * @param {typeof foundry.canvas.interaction.Ruler} Base
 * @param {boolean} forToken   A token's movement ruler.
 */
function tacticsRulerLabels(Base, forToken) {
  return class extends Base {
    /** @inheritDoc */
    _getWaypointLabelContext(waypoint, state) {
      const context = super._getWaypointLabelContext(waypoint, state);
      if (!context?.position || !tacticsViewOn() || !canvas?.ready) return context;
      try {
        const ui = canvas.dimensions.uiScale;
        if (forToken) {
          // Foundry: on the waypoint (the last one just below the token).
          const centre = waypoint.center;
          const lift = liftOffset(standingHeight(waypoint.elevation, groundAt(centre))) ?? { x: 0, y: 0 };
          const at = hudPoint({ x: centre.x + lift.x, y: centre.y + lift.y });
          const below = waypoint.next ? 0 : canvas.grid.size * 0.3;
          context.position = { x: at.x, y: at.y + below + (16 * ui) };
        } else {
          // Foundry: just above the waypoint.
          const at = hudPoint({ x: context.position.x, y: context.position.y + (16 * ui) });
          context.position = { x: at.x, y: at.y - (16 * ui) };
        }
      } catch (error) {
        console.error("VÅR BORG | Placing a ruler label failed", error);
      }
      return context;
    }
  };
}

/** Wrap the placeable classes and register the hooks. Called once at setup (after the system's own classes are set). */
export function registerTacticsPlaceables() {
  for (const name of ["Tile", "Drawing", "Note", "AmbientLight", "AmbientSound", "MeasuredTemplate", "Region"]) {
    const config = CONFIG[name];
    if (config?.objectClass) config.objectClass = liftedPlaceable(config.objectClass);
  }
  correctShapeHandles();
  correctMaking();
  // The rulers' distance labels sit where their waypoints are drawn on the tilted board.
  if (CONFIG.Canvas.rulerClass) CONFIG.Canvas.rulerClass = tacticsRulerLabels(CONFIG.Canvas.rulerClass, false);
  if (CONFIG.Token.rulerClass) CONFIG.Token.rulerClass = tacticsRulerLabels(CONFIG.Token.rulerClass, true);
  correctRegionPlacement();
  // The right-click buttons of tiles and drawings stay with them on the tilted board.
  for (const name of ["Tile", "Drawing"]) {
    const config = CONFIG[name];
    if (config?.hudClass) config.hudClass = tacticsHUD(config.hudClass);
  }
  // The ground was drawn again (scene drawn, Regions changed, view switched or side turned).
  Hooks.on("varBorgTacticsGround", () => {
    groundVersion++;
    liftPlaceables();
  });
  Hooks.on("varBorgTacticsView", liftPlaceables);
  // While the board turns smoothly, "up the screen" turns with it.
  Hooks.on("varBorgTacticsTurnStep", turnLifted);
}
