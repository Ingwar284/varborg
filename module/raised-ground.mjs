/**
 * Raised ground in Foundry (GAPS 338, 339).
 *
 * A Region with a Terrain elevation behaviour and a top elevation above 0 is
 * raised ground (module/terrain-elevation.mjs). With the world
 * setting on (default), a token on the ground follows it as it moves: the
 * planned path of every move gets the ground height of each square as its
 * elevation. Stepping up 5 ft or less is free; a higher step is climbing
 * for a creature with a climb speed. No move is ever blocked, and a step
 * onto another Level (Foundry's Change Level) is left exactly as Foundry
 * plans it. Stepping down is free.
 * A flying token keeps its own elevation. The maths is in
 * module/rules/raised-ground.mjs; the tactics view draws the ground
 * (module/canvas/tactics-terrain.mjs).
 */

import { followGround, groundStepDistance, OFF_GROUND_ACTIONS, offGround } from "./rules/raised-ground.mjs";
import { groundHeightAt, raisedRegionsOf, registerTerrainElevation } from "./terrain-elevation.mjs";
import { speedFor } from "./rules/movement.mjs";
import { tileCentre } from "./rules/tactics-view.mjs";
import { actorSpeeds } from "./movement.mjs";

const SYSTEM = "var-borg";
/** The world setting: walking onto raised ground changes a token's elevation. */
export const RAISED_GROUND = "raisedGroundElevation";

/** Whether raised ground sets elevation in this world. */
export function raisedGroundOn() {
  try { return game.settings.get(SYSTEM, RAISED_GROUND) !== false; }
  catch { return false; }
}

/** Whether a scene has any raised ground (a quick check before the work). */
function hasRaisedGround(scene) {
  return raisedRegionsOf(scene).length > 0;
}

/**
 * The distance one step costs on raised ground, for the movement cost
 * function (module/movement.mjs): a step up or down while walking costs only
 * the distance across the map.
 * @param {TokenDocument} token
 * @param {string} action  The way it moves.
 * @param {{i: number, j: number, k: number}} from  Grid offsets, k for height.
 * @param {{i: number, j: number, k: number}} to
 * @param {number} distance  Foundry's measured distance, with the height.
 */
export function raisedStepDistance(token, action, from, to, distance) {
  const scene = token?.parent;
  if (!raisedGroundOn() || !hasRaisedGround(scene)) return distance;
  const grid = scene.grid;
  const start = grid.getCenterPoint(from);
  const end = grid.getCenterPoint(to);
  const flatDistance = grid.measurePath([{ x: start.x, y: start.y }, { x: end.x, y: end.y }]).distance;
  return groundStepDistance({
    action,
    distance,
    flatDistance,
    fromElevation: start.elevation ?? 0,
    toElevation: end.elevation ?? 0
  });
}

/**
 * A move's destination on raised ground: Foundry plans a dragged or
 * arrow-key move at the token's current height. Give the destination the
 * height the token ends at, following the ground from where it is (so the
 * ruler shows the height and the token really ends there). Flying and
 * displacing keep their height.
 * @param {TokenDocument} document
 * @param {object} from  Where this stretch starts (the last waypoint).
 * @param {object} position  The planned destination.
 * @param {string} action  The way it moves.
 */
export function groundedWaypoint(document, from, position, action) {
  if (!raisedGroundOn() || !hasRaisedGround(document?.parent) || OFF_GROUND_ACTIONS.includes(action)) return position;
  try {
    const path = document.getCompleteMovementPath([{ ...from, action }, { ...position, action }]);
    const elevation = path.at(-1)?.elevation;
    if (Number.isFinite(elevation)) return { ...position, elevation };
  } catch (error) {
    console.error("VÅR BORG | Raised ground destination failed", error);
  }
  return position;
}

/**
 * The measuring ruler on raised ground: each point it measures to stands on
 * the ground there, so the ruler shows and counts the height. Raising or
 * lowering the end by hand still works until the mouse moves on.
 * @param {typeof foundry.canvas.interaction.Ruler} Base
 */
function groundedRuler(Base) {
  return class VarBorgRuler extends Base {
    /** Put the last point (or every point) on the ground. */
    #ground(every = false) {
      const scene = canvas?.scene;
      if (!raisedGroundOn() || !hasRaisedGround(scene) || !this.path.length) return;
      const last = this.path.length - 1;
      this.path = this.path.map((point, index) => (every || index >= last - 1)
        ? { ...point, elevation: groundHeightAt(scene, point, canvas.level) }
        : point);
    }

    /** @inheritDoc */
    _onDragStart(event) {
      super._onDragStart(event);
      this.#ground(true);
    }

    /** @inheritDoc */
    _onMouseMove(event) {
      super._onMouseMove(event);
      if (this.active) this.#ground();
    }

    /** @inheritDoc */
    _addDragWaypoint(point, options) {
      super._addDragWaypoint(point, options);
      this.#ground();
    }
  };
}

/** Whether an actor has a climb speed (GAPS 279, 338). */
function canClimb(actor) {
  return Boolean(actor?.system) && speedFor(actorSpeeds(actor), "climb") != null;
}

/**
 * The token document: every planned move follows the ground (GAPS 338).
 * @param {typeof TokenDocument} Base
 */
function raisedGroundTokenDocument(Base) {
  return class VarBorgTokenDocument extends Base {
    /**
     * @inheritDoc  On raised ground no move ends below the ground on the
     * token's own Level: lowering a flying token by hand, or any other move,
     * stops on the ground there (a block's top included).
     */
    async move(waypoints, options = {}) {
      try {
        waypoints = this.#keepAboveGround(waypoints);
      } catch (error) {
        console.error("VÅR BORG | Raised ground landing failed", error);
      }
      return super.move(waypoints, options);
    }

    /** The waypoints of a move, none below the ground on this Level. */
    #keepAboveGround(waypoints) {
      const scene = this.parent;
      if (!waypoints || !raisedGroundOn() || !hasRaisedGround(scene)) return waypoints;
      const list = Array.isArray(waypoints) ? waypoints : [waypoints];
      let previous = { ...this._source };
      const kept = list.map(waypoint => {
        const position = { ...previous, ...waypoint };
        previous = position;
        if (!("elevation" in waypoint) && !("x" in waypoint) && !("y" in waypoint)) return waypoint;
        if ((position.level ?? this._source.level) !== this._source.level) return waypoint;
        const ground = groundHeightAt(scene, this.getCenterPoint(position), this._source.level);
        if ((Number(position.elevation) || 0) >= ground) return waypoint;
        return { ...waypoint, elevation: ground };
      });
      return Array.isArray(waypoints) ? kept : kept[0];
    }

    /** @inheritDoc */
    getCompleteMovementPath(waypoints) {
      const path = super.getCompleteMovementPath(waypoints);
      const scene = this.parent;
      if (!path.length || !raisedGroundOn() || !hasRaisedGround(scene)) return path;
      try {
        const centreOf = step => this.getCenterPoint({ ...step, elevation: step.elevation ?? 0 });
        const startCentre = this.getCenterPoint(this._source);
        let previous = { x: this._source.x, y: this._source.y };
        const steps = path.map(step => {
          // A step onto another Level (Change Level) is left as Foundry plans it.
          const otherLevel = (step.level ?? this._source.level) !== this._source.level;
          const moved = !otherLevel && ((step.x !== previous.x) || (step.y !== previous.y));
          previous = step;
          return { ground: groundHeightAt(scene, centreOf(step), step.level ?? this._source.level), elevation: step.elevation ?? 0, action: step.action, moved, otherLevel };
        });
        const followed = followGround(steps, {
          elevation: this._source.elevation,
          ground: groundHeightAt(scene, startCentre, this._source.level),
          gridDistance: scene.grid.distance,
          canClimb: canClimb(this.actor)
        });
        followed.forEach((result, index) => {
          path[index].elevation = result.elevation;
          path[index].action = result.action;
        });
      } catch (error) {
        console.error("VÅR BORG | Raised ground path failed", error);
      }
      return path;
    }
  };
}

/**
 * A token switched from flying to walking (or crawling, swimming…) without
 * moving: it lands at once, on the ground under it (a block's top included).
 * Done by the user who made the change.
 */
function rememberFlying(document, changes, options) {
  if ("movementAction" in changes) options.varBorgWasFlying = offGround(document.movementAction);
}

async function landAfterFlying(document, changes, options, userId) {
  if (userId !== game.user.id || !options.varBorgWasFlying || !("movementAction" in changes)) return;
  if (["x", "y", "elevation"].some(key => key in changes)) return;
  const action = document.movementAction;
  const scene = document.parent;
  if (offGround(action) || !raisedGroundOn() || !scene) return;
  const ground = groundHeightAt(scene, document.getCenterPoint(document._source), document._source.level);
  if (!((Number(document.elevation) || 0) > ground)) return;
  try {
    await document.move({ elevation: ground, action }, { autoRotate: false, showRuler: false });
  } catch (error) {
    console.error("VÅR BORG | Landing failed", error);
  }
}

/* -------------------------------------------- */
/*  Placed things on raised ground              */
/* -------------------------------------------- */

/** The middle of a placed thing (a tile, drawing, light, sound or note) from its data. */
const PLACED_CENTRES = {
  // Foundry v14: a tile's x and y are its anchor point (its middle by default).
  Tile: data => tileCentre({ x: data.x, y: data.y, width: data.width, height: data.height,
    anchorX: data.texture?.anchorX, anchorY: data.texture?.anchorY }),
  Drawing: data => ({ x: (data.x ?? 0) + (data.shape?.width ?? 0) / 2, y: (data.y ?? 0) + (data.shape?.height ?? 0) / 2 }),
  AmbientLight: data => ({ x: data.x ?? 0, y: data.y ?? 0 }),
  AmbientSound: data => ({ x: data.x ?? 0, y: data.y ?? 0 }),
  Note: data => ({ x: data.x ?? 0, y: data.y ?? 0 })
};

/** The ground under a placed thing, on the Level being viewed (its scene's floor elsewhere). */
function groundUnder(document, data, centreOf) {
  const scene = document.parent;
  const level = scene === canvas?.scene ? canvas.level : null;
  return groundHeightAt(scene, centreOf(data), level);
}

/**
 * Placing a tile, drawing, light, sound or note on raised ground (or in a
 * pit): its elevation becomes the ground's there, unless it was placed higher
 * (a roof tile keeps its own).
 */
function placeOnGround(centreOf) {
  return document => {
    const scene = document.parent;
    if (!raisedGroundOn() || !hasRaisedGround(scene)) return;
    const source = document._source;
    const ground = groundUnder(document, source, centreOf);
    if ((Number(source.elevation) || 0) >= ground) return;
    document.updateSource({ elevation: ground });
  };
}

/**
 * Moving a placed thing that sits on the ground: it follows the ground to its
 * new spot (onto a ledge, into a pit). One raised above the ground by hand,
 * or given a new elevation in the same change, keeps it.
 */
function moveOnGround(centreOf) {
  return (document, changes) => {
    if (!("x" in changes || "y" in changes || "width" in changes || "height" in changes || "shape" in changes)) return;
    if ("elevation" in changes) return;
    const scene = document.parent;
    if (!raisedGroundOn() || !hasRaisedGround(scene)) return;
    const source = document._source;
    const before = groundUnder(document, source, centreOf);
    if (Math.abs((Number(source.elevation) || 0) - before) > 0.001) return;
    const after = groundUnder(document, foundry.utils.mergeObject(foundry.utils.deepClone(source), changes, { inplace: false }), centreOf);
    if (after !== before) changes.elevation = after;
  };
}

/** Register the behaviour type, the setting and the token document. Called once at init. */
export function registerRaisedGround() {
  registerTerrainElevation();
  // Tiles, drawings, lights, sounds and notes placed or moved on raised ground stand on it.
  for (const [name, centreOf] of Object.entries(PLACED_CENTRES)) {
    Hooks.on(`preCreate${name}`, placeOnGround(centreOf));
    Hooks.on(`preUpdate${name}`, moveOnGround(centreOf));
  }
  Hooks.on("preUpdateToken", rememberFlying);
  Hooks.on("updateToken", landAfterFlying);
  game.settings.register(SYSTEM, RAISED_GROUND, {
    name: "VARBORG.Settings.RaisedGround.Name",
    hint: "VARBORG.Settings.RaisedGround.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  CONFIG.Token.documentClass = raisedGroundTokenDocument(CONFIG.Token.documentClass);
  CONFIG.Canvas.rulerClass = groundedRuler(CONFIG.Canvas.rulerClass);
}
