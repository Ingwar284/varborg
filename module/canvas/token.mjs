/**
 * The system's token on the canvas. It keeps what chests need (double
 * clicking a chest, module/chests.mjs) and adds movement:
 * - a Prone creature that would walk crawls instead (rules 3.13);
 * - while dragged in combat, the squares it can reach are shaded
 *   (module/canvas/reach-overlay.mjs);
 * - while it travels, its picture hops, flies, sways, climbs or crawls
 *   (module/canvas/motion.mjs). Each user can switch this off;
 * - while hovered, it shows how far it is from your selected token
 *   (module/canvas/hover-distance.mjs);
 * - when it attacks, uses a power or spell, defends, raises a shield, is
 *   hurt or healed, falls or panics, its picture lunges, glows, dodges,
 *   braces, shakes or shivers (module/canvas/action-pose.mjs,
 *   module/token-animations.mjs). Each user can switch this off;
 * - while a character, foe or minion is at 0 HP, its picture stays dimmer;
 * - while Prone, its picture lies turned onto its side (PRONE_ANGLE);
 * - while in cover, sustaining a power or spell, or taking persistent
 *   damage, marks show on the ground around it (module/canvas/lasting-marks.mjs);
 * - in the tactics view, its picture stands upright as a standee, or lies
 *   as a raised coin (a peg) (module/canvas/tactics-view.mjs);
 * - on a square shared with other tokens (a stack), yours is drawn on top,
 *   clicking your selected token again picks the next one down, and resting
 *   the mouse on the stack spreads it out (module/canvas/token-stacks.mjs).
 */

import { ChestAwareToken } from "../chests.mjs";
import { showReach, hideReach } from "./reach-overlay.mjs";
import { motionPose, stepPresence } from "./motion.mjs";
import { showHoverDistance, hideHoverDistance } from "./hover-distance.mjs";
import { actionPose, ACTION_DURATION, ACTION_COLOUR, DOWN_ALPHA, PRONE_ANGLE } from "./action-pose.mjs";
import { lastingMarks, hasMarks, marksMove, sustainAngle, fireFlicker, MARK_COLOUR } from "./lasting-marks.mjs";
import { strongestShield, shieldCover, takenCover } from "../rules/defence.mjs";
import { tacticsViewOn, tokenFigure, standingArtOf, heightScale } from "./tactics-view.mjs";
import { groundAt, viewFloor, liftOffset, groundSpotAt } from "./tactics-terrain.mjs";
import { flatDepthUnder } from "./tactics-placeables.mjs";
import { groundHeightAt } from "../terrain-elevation.mjs";
import { groundedWaypoint } from "../raised-ground.mjs";
import { tokenRank, hoverStack, unhoverStack, closeFan, queueStackCycle, cancelStackCycle } from "./token-stacks.mjs";
import {
  uprightTransform, screenUp, screenRight, depthKey, liftFor, standingHeight, SORT_NUDGE,
  toScreen, faceToward, FACE_TOWARD, FACE_BACK, uprightOutline, coinSide, convexHull, COIN_SIZE, COIN_THICKNESS
} from "../rules/tactics-view.mjs";

const SYSTEM = "var-borg";

/** A coin's (peg's) ring colour in the tactics view when the token sets none: the silver of Foundry's token ring. */
const COIN_RING = 0xb4b8c0;
/** How much of a coin's face is inside its ring band (the picture fits in there). */
const COIN_INNER = 0.86;
/** Behind a coin's picture when the token sets no ring background. */
const COIN_BACKGROUND = 0x22252a;
/** How far one draw rank lifts a token's picture above Foundry's own sort (module/canvas/token-stacks.mjs). */
const RANK_SORT = 1e9;
/** How far one draw rank lifts a tactics figure above another on the same square. */
const RANK_NUDGE = 0.001;
/** The client setting that switches movement animations on or off. */
export const MOVEMENT_ANIMATIONS = "movementAnimations";

/** Register the setting. Off by default when the computer asks for reduced motion. */
export function registerMovementAnimations() {
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  game.settings.register(SYSTEM, MOVEMENT_ANIMATIONS, {
    name: "VARBORG.Settings.MovementAnimations.Name",
    hint: "VARBORG.Settings.MovementAnimations.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: !reduced
  });
}

/** The client setting that switches attack, power, spell and damage animations on or off. */
export const ACTION_ANIMATIONS = "actionAnimations";

/**
 * Register the setting. On by default, even when the computer asks for
 * reduced motion: the animations are short and each user can untick them.
 */
export function registerActionAnimations() {
  game.settings.register(SYSTEM, ACTION_ANIMATIONS, {
    name: "VARBORG.Settings.ActionAnimations.Name",
    hint: "VARBORG.Settings.ActionAnimations.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    // Show or hide the lasting marks at once.
    onChange: () => canvas.tokens?.placeables.forEach(token => token.varBorgRefreshMarks?.())
  });
}

/** The actors whose tokens stay dimmer at 0 HP. */
const FALLING_TYPES = ["character", "foe", "npc", "minion"];

/** Whether an actor's tokens fall and stay dimmer at 0 HP. */
export function canFall(actor) {
  return FALLING_TYPES.includes(actor?.type);
}

/** A character, foe or minion at 0 HP (or below) is down. */
function isDown(actor) {
  const hp = actor?.system?.hp;
  return canFall(actor) && hp?.max > 0 && hp.value <= 0;
}

/** A Prone creature crawls when it would walk. Other ways of moving stay. */
function crawlIfProne(token, action) {
  return action === "walk" && token.actor?.statuses?.has("prone") ? "crawl" : action;
}

export default class VarBorgToken extends ChestAwareToken {
  /** @override  Dragging the token. */
  _getDragMovementAction() {
    return crawlIfProne(this, super._getDragMovementAction());
  }

  /** @override  Moving with the arrow keys. */
  _getKeyboardMovementAction() {
    return crawlIfProne(this, super._getKeyboardMovementAction());
  }

  /** @inheritDoc  Start of a drag: shade the squares this token can reach. */
  _initializeDragLeft(event) {
    // A fanned-out stack folds back first, so the drag starts from the token's real place.
    closeFan(true);
    cancelStackCycle();
    super._initializeDragLeft(event);
    try {
      showReach(this);
    } catch (error) {
      // The overlay is only a guide; never let it stop the drag.
      console.error("VÅR BORG | Reach overlay failed", error);
    }
  }

  /** @inheritDoc  End of a drag (dropped or cancelled): remove the shading. */
  _onDragEnd() {
    hideReach();
    super._onDragEnd();
  }

  /** @inheritDoc  Hovering: show how far this token is (module/canvas/hover-distance.mjs). */
  _onHoverIn(event, options) {
    super._onHoverIn(event, options);
    try {
      showHoverDistance(this);
    } catch (error) {
      console.error("VÅR BORG | Hover distance failed", error);
    }
    hoverStack(this);
  }

  /** @inheritDoc  No longer hovered: remove the distance. */
  _onHoverOut(event) {
    hideHoverDistance(this);
    unhoverStack();
    super._onHoverOut(event);
  }

  /* -------------------------------------------- */
  /*  Stacks (module/canvas/token-stacks.mjs)     */
  /* -------------------------------------------- */

  /** Where a fanned-out stack has moved this token, in pixels; null when not fanned. */
  varBorgFanOffset = null;

  /** Whether this token was already selected when the mouse went down on it. */
  #wasControlled = false;

  /** @inheritDoc  Note whether this is a click on the token already selected. */
  _onClickLeft(event) {
    cancelStackCycle();
    this.#wasControlled = this.controlled && !event.shiftKey && game.activeTool !== "target";
    return super._onClickLeft(event);
  }

  /** @inheritDoc  The selected token clicked again (no drag): pick the next one down its stack. */
  _onUnclickLeft(event) {
    const result = super._onUnclickLeft(event);
    if (this.#wasControlled) queueStackCycle(this);
    this.#wasControlled = false;
    return result;
  }

  /** @inheritDoc  A double click opens the sheet; it does not pick the next token. */
  _onClickLeft2(event) {
    cancelStackCycle();
    return super._onClickLeft2(event);
  }

  /** The token's centre where it is drawn now: moved aside while its stack is fanned out. */
  #fannedCentre() {
    const centre = this.center;
    const offset = this.varBorgFanOffset;
    return offset ? { x: centre.x + offset.x, y: centre.y + offset.y } : centre;
  }

  /** Move the whole token (picture, border, bars, name, where it is clicked) aside while fanned out. */
  #refreshFan() {
    const offset = this.varBorgFanOffset;
    if (!offset) return;
    this.position.set(this.document.x + offset.x, this.document.y + offset.y);
    if (!tacticsViewOn() && this.mesh) {
      this.mesh.position.x += offset.x;
      this.mesh.position.y += offset.y;
    }
  }

  /** @inheritDoc  On raised ground, a dragged token's destination takes the ground's height (GAPS 338). */
  _getDragWaypointPosition(current, changes, options) {
    // In the tactics view the figure is drawn up the screen by its height: aim so it stays under the pointer.
    if (changes && (("x" in changes) || ("y" in changes)) && tacticsViewOn()) {
      try {
        changes = this.#underPointer(current, changes);
      } catch (error) {
        console.error("VÅR BORG | Drag under the pointer failed", error);
      }
    }
    const position = super._getDragWaypointPosition(current, changes, options);
    // Height changed by hand during the drag: left as asked.
    if (changes && ("elevation" in changes)) return position;
    return groundedWaypoint(this.document, current, position, this._getDragMovementAction());
  }

  /**
   * Where to drop the token so that its square on the ground stands under the
   * mouse pointer. Foundry measures a drag from the token's own flat spot, so
   * it proposes the flat map point under the pointer; but raised ground is
   * drawn further up the screen (a pit, further down). The token's spot is
   * the one whose ground is drawn under the pointer (the one seen, where a
   * block hides lower ground behind it). A token on the ground is carried by its figure there; a
   * flying token by its square on the ground below it (not by its figure up
   * in the air), so it is placed where it will hover.
   */
  #underPointer(current, changes) {
    const { width, height } = this.document.getSize();
    const x = changes.x ?? current.x, y = changes.y ?? current.y;
    const pointer = { x: x + width / 2, y: y + height / 2 };
    const centre = groundSpotAt(pointer);
    return { ...changes, x: centre.x - width / 2, y: centre.y - height / 2 };
  }

  /** @inheritDoc  On raised ground, an arrow-key step takes the ground's height (GAPS 338). */
  _getShiftedPosition(dx, dy, dz) {
    const position = super._getShiftedPosition(dx, dy, dz);
    if (dz) return position;
    return groundedWaypoint(this.document, this.document._source, position, this._getKeyboardMovementAction());
  }

  /** @override  Moving from the token HUD (elevation). */
  _getHUDMovementAction() {
    return crawlIfProne(this, super._getHUDMovementAction());
  }

  /* -------------------------------------------- */
  /*  Movement animations                         */
  /* -------------------------------------------- */

  /**
   * The current movement pose: the way it moves, squares travelled on this
   * stretch, and how far the effect has eased in (presence) and toward what.
   * Null when still.
   * @type {{action: string, squares: number, presence: number, target: number}|null}
   */
  #motion = null;

  /** The ticker that eases the effect in and out, while it runs. */
  #easing = null;

  /** The movement animation promise already watched for its end. */
  #watched = null;

  /** The ground shadow under a flying token. */
  #shadow = null;

  /**
   * Called on every frame of a movement animation (from the movement
   * action's ontick, module/movement.mjs).
   * @param {string} action  The way it moves on this stretch.
   * @param {object} animation  Foundry's running CanvasAnimation.
   */
  varBorgMotionTick(action, animation) {
    if (!game.settings.get(SYSTEM, MOVEMENT_ANIMATIONS)) return;
    const done = attribute => animation.attributes?.find(a => a.attribute === attribute)?.done ?? 0;
    const squares = Math.hypot(done("x"), done("y")) / (canvas.grid.size || 1);
    this.#motion = { presence: 0, ...this.#motion, action, squares, target: 1 };
    // When the whole move ends, ease the effect out.
    const promise = this.movementAnimationPromise;
    if (promise && promise !== this.#watched) {
      this.#watched = promise;
      promise.finally(() => {
        if (this.#watched !== promise) return;
        this.#watched = null;
        if (this.#motion) this.#motion.target = 0;
        this.#startEasing();
      });
    }
    this.#startEasing();
  }

  /** Run the ease-in/ease-out ticker if it is not running yet. */
  #startEasing() {
    if (this.#easing || this.destroyed) return;
    this.#easing = () => {
      const motion = this.#motion;
      if (!motion || this.destroyed) return this.#stopMotion();
      motion.presence = stepPresence(motion.presence, motion.target, canvas.app.ticker.deltaMS);
      if (motion.presence === 0 && motion.target === 0) return this.#stopMotion();
      this.renderFlags.set({ refreshPosition: true });
    };
    canvas.app.ticker.add(this.#easing);
  }

  /** Back to still: stop the ticker, hide the shadow and redraw plainly. */
  #stopMotion() {
    if (this.#easing) canvas.app.ticker.remove(this.#easing);
    this.#easing = null;
    this.#motion = null;
    if (this.#shadow) this.#shadow.visible = false;
    if (!this.destroyed) {
      this.renderFlags.set({ refreshPosition: true, refreshMesh: true, refreshRotation: true, refreshState: true });
    }
  }

  /** @inheritDoc  Put the picture in its movement pose. */
  _refreshPosition() {
    super._refreshPosition();
    this.#refreshMotion();
    this.#refreshAction();
    this.#refreshFan();
    const centre = this.#fannedCentre();
    this.#marks?.position.set(centre.x, centre.y);
  }

  /** The movement pose, while moving. */
  #refreshMotion() {
    const motion = this.#motion;
    if (!motion || !this.mesh) return;
    const pose = motionPose(motion.action, motion.squares, motion.presence);
    const size = canvas.grid.size;
    const centre = this.center;
    this.mesh.position.set(centre.x + pose.dx * size, centre.y + pose.dy * size);
    this._refreshMeshSizeAndScale();
    this.mesh.scale.x *= pose.scaleX;
    this.mesh.scale.y *= pose.scaleY;
    this.mesh.angle = this.#baseAngle() + pose.angle;
    this.mesh.alpha = this.alpha * this.document.alpha * pose.alpha * this.#downAlpha();
    this.#drawShadow(centre, pose.shadow);
  }

  /** How see-through the picture is because the token is down (1 = not at all). */
  #downAlpha() {
    return isDown(this.actor) ? DOWN_ALPHA : 1;
  }

  /** Dim the picture while down, unless a move or the fall animation sets it. */
  #dimIfDown() {
    if (!this.mesh || this.#motion || this.#action?.kind === "fall") return;
    this.mesh.alpha *= this.#downAlpha();
  }

  /** @inheritDoc  Dimmer while down. */
  _refreshMesh() {
    super._refreshMesh();
    this.#dimIfDown();
  }

  /**
   * @inheritDoc  Dimmer while down. Drawn above the other tokens at its
   * elevation by rank: the one selected, then yours (module/canvas/token-stacks.mjs).
   */
  _refreshState() {
    super._refreshState();
    this.#dimIfDown();
    if (this.mesh) this.mesh.sort = tokenRank(this) * RANK_SORT + (this.document.sort ?? 0);
  }

  /** @inheritDoc  Draw the lasting marks once the token is drawn. */
  async _draw(options) {
    await super._draw(options);
    this.varBorgRefreshMarks();
  }

  /** @inheritDoc  The marks show only while the token does. */
  _refreshVisibility() {
    super._refreshVisibility();
    if (this.#marks) this.#marks.visible = this.visible && hasMarks(this.#markState);
  }

  /** A dark ellipse on the ground under a flying token, below the token picture. */
  #drawShadow(centre, opacity) {
    if (!(opacity > 0)) {
      if (this.#shadow) this.#shadow.visible = false;
      return;
    }
    if (!this.#shadow || this.#shadow.destroyed) {
      this.#shadow = new PIXI.Graphics();
      canvas.interface.grid.highlight.addChild(this.#shadow);
    }
    const { width } = this.document.getSize();
    const shadow = this.#shadow;
    shadow.clear();
    shadow.beginFill(0x000000, opacity);
    shadow.drawEllipse(0, 0, width * 0.35, width * 0.12);
    shadow.endFill();
    shadow.position.set(centre.x, centre.y + width * 0.3);
    shadow.visible = true;
  }

  /* -------------------------------------------- */
  /*  Action animations                           */
  /* -------------------------------------------- */

  /**
   * The animation playing now. Null when none.
   * @type {{kind: string, elapsed: number, duration: number, direction: {x: number, y: number}, colour: number}|null}
   */
  #action = null;

  /** The ticker that plays the animation, while it runs. */
  #actionTicker = null;

  /** The ring that spreads out from a power or spell. */
  #ring = null;

  /**
   * Play an animation on this token's picture, on this computer only
   * (module/token-animations.mjs calls it on every computer).
   * @param {string} kind  One of ACTION_KINDS (module/canvas/action-pose.mjs).
   * @param {{x: number, y: number}} [direction]  For an attack, toward the
   *   target; for a dodge or stumble, away from the attacker.
   */
  varBorgPlayAction(kind, direction) {
    if (!game.settings.get(SYSTEM, ACTION_ANIMATIONS)) return;
    if (this.destroyed || !this.mesh || !this.visible || !(kind in ACTION_DURATION)) return;
    this.#action = { kind, elapsed: 0, duration: ACTION_DURATION[kind], direction: direction ?? { x: 0, y: 1 }, colour: ACTION_COLOUR[kind] ?? 0xffffff };
    // In the tactics view a standee turns to face its target, or the attacker it dodges.
    if (direction && (FACE_TOWARD.includes(kind) || FACE_BACK.includes(kind))) {
      const sideways = toScreen(direction).x * (FACE_BACK.includes(kind) ? -1 : 1);
      this.#facing = faceToward(sideways * 100, this.#facing);
    }
    if (this.#actionTicker) return;
    this.#actionTicker = () => {
      const action = this.#action;
      if (!action || this.destroyed) return this.#stopAction();
      action.elapsed += canvas.app.ticker.deltaMS;
      if (action.elapsed >= action.duration) return this.#stopAction();
      this.renderFlags.set({ refreshPosition: true });
    };
    canvas.app.ticker.add(this.#actionTicker);
  }

  /** The animation is over: stop the ticker, hide the ring and redraw plainly. */
  #stopAction() {
    if (this.#actionTicker) canvas.app.ticker.remove(this.#actionTicker);
    this.#actionTicker = null;
    this.#action = null;
    if (this.#ring) this.#ring.visible = false;
    if (this.#motes) this.#motes.visible = false;
    if (!this.destroyed) this.renderFlags.set({ refreshPosition: true, refreshRotation: true, refreshMesh: true });
  }

  /** Put the picture in the animation's pose, on top of any movement pose. */
  #refreshAction() {
    const action = this.#action;
    if (!action || !this.mesh) return;
    const pose = actionPose(action.kind, action.elapsed / action.duration, action.direction);
    const size = canvas.grid.size;
    if (!this.#motion) {
      this._refreshMeshSizeAndScale();
      this.mesh.angle = this.#baseAngle();
    }
    this.mesh.position.x += pose.dx * size;
    this.mesh.position.y += pose.dy * size;
    this.mesh.scale.x *= pose.scaleX;
    this.mesh.scale.y *= pose.scaleY;
    this.mesh.angle += pose.angle;
    // Falling fades to the down dimness itself (DOWN_ALPHA at its end).
    if (action.kind === "fall") this.mesh.alpha = this.alpha * this.document.alpha * pose.alpha;
    const base = foundry.utils.Color.from(this.document.texture.tint ?? 0xffffff);
    this.mesh.tint = pose.tint > 0 ? Number(base.mix(foundry.utils.Color.from(action.colour), pose.tint)) : Number(base);
    this.#drawRing(pose, action.colour);
    this.#drawMotes(pose, action.colour);
  }

  /** The small dots of an animation (Fortune's gold motes), above the picture. */
  #drawMotes(pose, colour) {
    if (!pose.motes?.length) {
      if (this.#motes) this.#motes.visible = false;
      return;
    }
    if (!this.#motes || this.#motes.destroyed) {
      this.#motes = new PIXI.Graphics();
      canvas.interface.addChild(this.#motes);
    }
    const { width } = this.document.getSize();
    const motes = this.#motes;
    motes.clear();
    for (const mote of pose.motes) {
      if (!(mote.alpha > 0)) continue;
      motes.beginFill(colour, mote.alpha * 0.35);
      motes.drawCircle(mote.x * width, mote.y * width, mote.size * width * 2.2);
      motes.beginFill(colour, mote.alpha);
      motes.drawCircle(mote.x * width, mote.y * width, mote.size * width);
      motes.endFill();
    }
    motes.position.set(this.center.x, this.center.y);
    motes.visible = true;
  }

  /** The small dots of an animation, above the picture. */
  #motes = null;

  /** The picture's turn without an animation: the token's rotation, on its side while Prone. */
  #baseAngle() {
    const rotation = this.document.lockRotation ? 0 : this.document.rotation;
    return rotation + (this.#isProne() ? PRONE_ANGLE : 0);
  }

  /** Prone, with the animations and marks switched on. */
  #isProne() {
    return Boolean(this.actor?.statuses?.has("prone")) && game.settings.get(SYSTEM, ACTION_ANIMATIONS);
  }

  /**
   * @inheritDoc  Foundry draws a token below the floor under the floor's
   * map, as if underground. A token standing in a sunken terrain Region (a
   * pit, module/terrain-elevation.mjs) is not underground: on the flat map its
   * picture is sorted at the floor's height, so the pit shows it. (The
   * tactics view sorts every figure at the floor's height already.)
   */
  _refreshElevation() {
    super._refreshElevation();
    if (!this.mesh || tacticsViewOn()) return;
    try {
      const floor = viewFloor();
      const elevation = Number(this.document.elevation) || 0;
      if (!(elevation < floor)) return;
      const ground = groundHeightAt(canvas.scene, this.center, canvas.level);
      if (ground < floor && elevation >= ground - 0.001) this.mesh.elevation = floor;
    } catch (error) {
      console.error("VÅR BORG | Token in a pit failed", error);
    }
  }

  /** @inheritDoc  On its side while Prone. */
  _refreshRotation() {
    super._refreshRotation();
    if (this.mesh && !this.#motion && !this.#action) this.mesh.angle = this.#baseAngle();
  }

  /** The ring spreading out from (or drawing in to) the token, on the ground, below its picture. */
  #drawRing(pose, colour) {
    if (!(pose.ring > 0 && pose.ringAlpha > 0)) {
      if (this.#ring) this.#ring.visible = false;
      return;
    }
    if (!this.#ring || this.#ring.destroyed) {
      this.#ring = new PIXI.Graphics();
      canvas.interface.grid.highlight.addChild(this.#ring);
    }
    const { width } = this.document.getSize();
    const ring = this.#ring;
    const radius = pose.ring * width;
    ring.clear();
    ring.lineStyle(Math.max(2, canvas.grid.size * 0.06), colour, pose.ringAlpha);
    ring.drawCircle(0, 0, radius);
    ring.position.set(this.center.x, this.center.y);
    ring.visible = true;
  }

  /* -------------------------------------------- */
  /*  Lasting marks                               */
  /* -------------------------------------------- */

  /** The marks drawn on the ground around the token. */
  #marks = null;

  /** What the marks show (lastingMarks), or null for none. */
  #markState = null;

  /** The ticker that redraws moving marks, while there are any. */
  #marksTicker = null;

  /** What this token's actor is doing that the marks show. */
  #readMarks() {
    const actor = this.actor;
    if (!actor) return lastingMarks();
    const items = actor.items.map(item => ({ id: item.id, type: item.type, ...item.system }));
    const raised = shieldCover(strongestShield(items), actor.system.shieldRaised);
    const taken = takenCover(actor.system.cover ?? "");
    return lastingMarks({
      coverDr: Math.max(raised, taken),
      sustaining: actor.items.filter(item => ["power", "spell"].includes(item.type) && item.system.sustaining).map(item => item.type),
      persistent: actor.effects.filter(effect => effect.type === "persistent" && effect.active).map(effect => effect.system.damageType)
    });
  }

  /**
   * Work the marks out again and redraw them (module/token-animations.mjs
   * calls this when cover, sustaining or persistent damage changes).
   */
  varBorgRefreshMarks() {
    if (this.destroyed) return;
    // Prone or not: the picture's turn.
    this.renderFlags.set({ refreshRotation: true });
    const on = game.settings.get(SYSTEM, ACTION_ANIMATIONS);
    const marks = on ? this.#readMarks() : null;
    this.#markState = marks;
    if (!hasMarks(marks)) {
      this.#stopMarksTicker();
      if (this.#marks) this.#marks.visible = false;
      return;
    }
    if (!this.#marks || this.#marks.destroyed) {
      this.#marks = new PIXI.Graphics();
      canvas.interface.grid.highlight.addChild(this.#marks);
    }
    this.#marks.position.set(this.center.x, this.center.y);
    this.#marks.visible = this.visible;
    this.#drawMarks(performance.now());
    if (marksMove(marks) && !this.#marksTicker) {
      this.#marksTicker = () => {
        if (this.destroyed || !this.#marks) return this.#stopMarksTicker();
        if (this.#marks.visible) this.#drawMarks(performance.now());
      };
      canvas.app.ticker.add(this.#marksTicker);
    } else if (!marksMove(marks)) this.#stopMarksTicker();
  }

  #stopMarksTicker() {
    if (this.#marksTicker) canvas.app.ticker.remove(this.#marksTicker);
    this.#marksTicker = null;
  }

  /** Draw the marks around the token's centre, at a time (for the moving ones). */
  #drawMarks(time) {
    const marks = this.#markState;
    const g = this.#marks;
    g.clear();
    const radius = this.document.getSize().width / 2;
    const unit = canvas.grid.size;
    // Persistent damage: soft glows at the edge, one band per type.
    marks.persistent.forEach((type, index) => {
      const bright = type === "fire" ? fireFlicker(time + index * 500) : 1;
      const edge = radius * (0.96 + 0.1 * index);
      [[0.1, 0.45], [0.06, 0.3], [0.03, 0.15]].forEach(([width, alpha], step) => {
        g.lineStyle(unit * width, MARK_COLOUR[type], alpha * bright);
        g.drawCircle(0, 0, edge + unit * 0.03 * step);
      });
    });
    // Sustaining: a dashed ring, turning slowly; a second one further out.
    marks.sustain.forEach((kind, index) => {
      const ring = radius * (1.1 + 0.12 * index);
      const turn = sustainAngle(time) * (index ? -1 : 1);
      const dashes = 10;
      const dash = (Math.PI * 2 / dashes) * 0.55;
      g.lineStyle(Math.max(2, unit * 0.03), MARK_COLOUR[kind], 0.85);
      for (let i = 0; i < dashes; i++) {
        const start = turn + i * Math.PI * 2 / dashes;
        g.moveTo(ring * Math.cos(start), ring * Math.sin(start));
        g.arc(0, 0, ring, start, start + dash);
      }
    });
    // Cover: a still half-ring over the token, thicker for heavy cover.
    if (marks.cover) {
      const ring = radius * (1.18 + 0.12 * marks.sustain.length);
      const start = Math.PI + 0.35;
      const end = Math.PI * 2 - 0.35;
      g.lineStyle(Math.max(2, unit * (marks.cover === "heavy" ? 0.08 : 0.04)), MARK_COLOUR.cover, 0.85);
      g.moveTo(ring * Math.cos(start), ring * Math.sin(start));
      g.arc(0, 0, ring, start, end);
    }
  }

  /* -------------------------------------------- */
  /*  Tactics view figures                        */
  /* -------------------------------------------- */

  /** Whether the picture is drawn as a tactics figure now. */
  #figureOn = false;

  /** The shadow on the ground under the figure (below every figure). */
  #ground = null;

  /** A coin's edge and rim, drawn just behind its picture. */
  #edge = null;

  /** The standing art: its path and, once loaded, its texture. */
  #standing = null;

  /** Which way a standee faces: 1 as drawn, -1 mirrored (the way it last moved or acted). */
  #facing = 1;

  /** Where the token's centre was at the last redraw, to tell which way it moved. */
  #lastCentre = null;

  /** Where the figure stands on the ground, and the top of its head, while drawn as a figure (map points). */
  #standPoint = null;
  #headPoint = null;

  /** Where the figure stands on the ground (on raised ground, its top), as drawn now. */
  get varBorgStandPoint() {
    return this.#standPoint ?? this.center;
  }

  /** The top of the figure's head (or a coin's face), as drawn now. */
  get varBorgHeadPoint() {
    return this.#headPoint ?? this.center;
  }

  /** @inheritDoc  In the tactics view, redraw the figure after every redraw. */
  _applyRenderFlags(flags) {
    super._applyRenderFlags(flags);
    if (!this.mesh || this.destroyed) return;
    try {
      this.#refreshFigure();
    } catch (error) {
      // The figure is only a look; never let it break the token.
      console.error("VÅR BORG | Tactics figure failed", error);
    }
  }

  /** The loaded standing art texture, or null (none, or still loading: then it loads and redraws). */
  #standingTexture() {
    const src = standingArtOf(this.document);
    if (!src) return null;
    if (this.#standing?.src === src) return this.#standing.texture;
    const standing = this.#standing = { src, texture: null };
    foundry.canvas.loadTexture(src).then(texture => {
      if (this.destroyed || this.#standing !== standing || !texture) return;
      standing.texture = texture;
      this.renderFlags.set({ refreshMesh: true });
    }).catch(error => console.warn(`VÅR BORG | Standing art could not be loaded: ${src}`, error));
    return null;
  }

  /** Draw the token as a standee or a coin (peg), or put it back flat. */
  #refreshFigure() {
    if (!tacticsViewOn()) {
      if (this.#figureOn) this.#flatAgain();
      return;
    }
    this.#figureOn = true;
    const mesh = this.mesh;
    const coin = tokenFigure(this.document) === "peg";

    // The picture: a standee's standing art, else the token image.
    const art = coin ? null : this.#standingTexture();
    const picture = art ?? this.texture;
    if (picture && mesh.texture !== picture) mesh.texture = picture;

    // Size from Foundry, then the movement and action poses on top.
    this._refreshMeshSizeAndScale();
    let scaleX = mesh.scale.x, scaleY = mesh.scale.y;
    let poseAngle = 0, dx = 0, dy = 0;
    const poses = [];
    if (this.#motion) poses.push(motionPose(this.#motion.action, this.#motion.squares, this.#motion.presence));
    if (this.#action) poses.push(actionPose(this.#action.kind, this.#action.elapsed / this.#action.duration, this.#action.direction));
    for (const pose of poses) {
      dx += pose.dx ?? 0;
      dy += pose.dy ?? 0;
      scaleX *= pose.scaleX ?? 1;
      scaleY *= pose.scaleY ?? 1;
      poseAngle += pose.angle ?? 0;
    }

    // Where it stands: the token's centre, lifted by its elevation.
    const size = canvas.grid.size;
    // Moved aside while its stack is fanned out (module/canvas/token-stacks.mjs).
    const centre = this.#fannedCentre();
    const realCentre = this.center;
    const { width, height } = this.document.getSize();
    const up = screenUp();
    // On raised ground (a Region, module/canvas/tactics-terrain.mjs), or higher when flying above it.
    const ground = groundAt(realCentre);
    // Heights are drawn from the floor of the Level being viewed.
    const floor = viewFloor();
    const groundLift = liftFor(ground - floor, canvas.grid.distance, size, heightScale());
    const raised = liftFor(standingHeight(this.document.elevation, ground) - floor, canvas.grid.distance, size, heightScale());
    const foot = { x: centre.x + dx * size + up.x * raised, y: centre.y + dy * size + up.y * raised };
    // The token's square on the ground it stands on (up on raised ground, down in a pit).
    const standing = () => this.#square(up.x * groundLift, up.y * groundLift);
    // Flying (above the ground under it): its square on the ground gives way to tokens standing there.
    const flying = (raised - groundLift) > 0.5;
    this.varBorgGroundSquare = flying ? null : new PIXI.Polygon(standing().flatMap(point => [point.x, point.y]));
    // Standing on a lifted tile or drawing (a rug on a raised floor): drawn above it.
    const under = flatDepthUnder(realCentre, standingHeight(this.document.elevation, ground));
    const depth = under === null ? depthKey(centre) : Math.max(depthKey(centre), under + 0.0005);
    let top;

    if (coin) {
      // A coin: the flat token, inside a ring, raised on its edge.
      const thickness = COIN_THICKNESS * width;
      const radius = Math.min(width, height) / 2 * COIN_SIZE;
      const face = { x: foot.x + up.x * thickness, y: foot.y + up.y * thickness };
      mesh.anchor.set(this.document.texture.anchorX, this.document.texture.anchorY);
      mesh.skew.set(0, 0);
      // The whole picture shows: with Foundry's dynamic ring it fills the face
      // (the ring is part of it); otherwise it shrinks to fit inside the ring band.
      const fit = COIN_SIZE * (this.hasDynamicRing ? 1 : COIN_INNER);
      mesh.scale.set(scaleX * fit, scaleY * fit);
      mesh.angle = this.#baseAngle() + poseAngle;
      mesh.position.set(face.x, face.y);
      mesh.mask = null;
      this.#drawCoinEdge(foot, face, radius, thickness, depth);
      // Clickable from its square on the ground up to its face, however high it is raised.
      this.hitArea = this.#hitOutline([
        ...standing(),
        ...this.#square(face.x - centre.x, face.y - centre.y)
      ], flying ? this.#square(face.x - centre.x, face.y - centre.y) : null);
      top = thickness;
    } else {
      // A standee: the picture upright, feet on the centre, facing the way it last went.
      // (Turns by where it really moved, not where a fanned-out stack put it.)
      if (this.#lastCentre) {
        const moved = toScreen({ x: realCentre.x - this.#lastCentre.x, y: realCentre.y - this.#lastCentre.y });
        this.#facing = faceToward(moved.x, this.#facing);
      }
      const angle = (this.#isProne() ? PRONE_ANGLE : 0) + poseAngle;
      const upright = uprightTransform(Math.toRadians(angle), scaleX * this.#facing, scaleY);
      mesh.mask = null;
      if (this.#edge) this.#edge.visible = false;
      mesh.anchor.set(0.5, 1);
      mesh.rotation = upright.rotation;
      mesh.skew.set(upright.skewX, upright.skewY);
      mesh.scale.set(upright.scaleX, upright.scaleY);
      mesh.position.set(foot.x, foot.y);
      const figureWidth = Math.abs(mesh.texture.width * scaleX);
      const figureHeight = Math.abs(mesh.texture.height * scaleY);
      const figure = uprightOutline(foot, figureWidth, figureHeight);
      this.hitArea = this.#hitOutline([...standing(), ...figure], flying ? figure : null);
      top = figureHeight;
    }

    // Back to front: further down the board is nearer and drawn on top.
    mesh.sort = 0;
    // All on the viewed floor, sorted back to front with walls and raised ground
    // (so a pit's floor, below everything, never covers a figure in it).
    mesh.elevation = floor;
    // On a shared square, the one selected, then yours, in front (module/canvas/token-stacks.mjs).
    mesh.zIndex = depth + SORT_NUDGE.figure + tokenRank(this) * RANK_NUDGE;

    const shadowAt = { x: centre.x + up.x * groundLift, y: centre.y + up.y * groundLift };
    this.#lastCentre = { x: realCentre.x, y: realCentre.y };
    this.#standPoint = shadowAt;
    this.#headPoint = { x: foot.x + up.x * top, y: foot.y + up.y * top };
    this.#drawGroundShadow(shadowAt, coin ? Math.min(width, height) / 2 * COIN_SIZE * 1.05 : width * 0.32, raised - groundLift);
    if (this.#ground) this.#ground.zIndex = depth + SORT_NUDGE.shadow;
    this.#placeLabels(foot, top);
    this.#liftGroundPieces(centre, { x: up.x * groundLift, y: up.y * groundLift });
    this.#followHUD();
  }

  /**
   * The pieces drawn on the ground around the token go on the ground under
   * it (up on raised ground, but not up with a flying figure): the selection
   * border, the target arrows and pips, the turn marker, and the system's
   * cover and sustain marks, power rings and motes.
   */
  #liftGroundPieces(centre, lift) {
    for (const piece of [this.border, this.targetArrows, this.targetPips]) piece?.position.set(lift.x, lift.y);
    this.turnMarker?.position.set(centre.x - this.position.x + lift.x, centre.y - this.position.y + lift.y);
    for (const piece of [this.#marks, this.#ring, this.#motes]) {
      if (piece && !piece.destroyed) piece.position.set(centre.x + lift.x, centre.y + lift.y);
    }
  }

  /** Keep the right-click menu on this figure when it moves (elevation, movement, size). */
  #followHUD() {
    const hud = canvas.hud?.token;
    if (!hud?.rendered || hud.object !== this) return;
    const bounds = this.mesh.getBounds();
    const key = `${Math.round(bounds.x)},${Math.round(bounds.y)},${Math.round(bounds.width)},${Math.round(bounds.height)}`;
    if (key === this.#hudKey) return;
    this.#hudKey = key;
    hud.setPosition();
  }

  /** Where the right-click menu was last placed. */
  #hudKey = "";

  /**
   * A coin's colours, from the token ring: the ring colour set on the token
   * (Token config, Appearance), else the silver of Foundry's ring.
   */
  #coinColours() {
    const Color = foundry.utils.Color;
    const ringColour = this.document.ring?.colors?.ring;
    const backColour = this.document.ring?.colors?.background;
    const ring = Color.from(ringColour ?? COIN_RING);
    const rim = ring.valid ? ring : Color.from(COIN_RING);
    const back = Color.from(backColour ?? COIN_BACKGROUND);
    return {
      rim: Number(rim),
      edge: Number(rim.multiply(0.6)),
      ridge: Number(rim.multiply(0.35)),
      outline: Number(rim.multiply(0.25)),
      background: Number(back.valid ? back : Color.from(COIN_BACKGROUND))
    };
  }

  /** Back to the plain flat token. */
  #flatAgain() {
    this.#figureOn = false;
    this.#standPoint = this.#headPoint = this.#lastCentre = null;
    const mesh = this.mesh;
    mesh.skew.set(0, 0);
    mesh.mask = null;
    if (this.texture && mesh.texture !== this.texture) mesh.texture = this.texture;
    for (const part of [this.#ground, this.#edge]) if (part) part.visible = false;
    for (const piece of [this.border, this.targetArrows, this.targetPips]) piece?.position.set(0, 0);
    for (const label of [this.bars, this.nameplate, this.tooltip, this.effects]) {
      if (!label) continue;
      label.rotation = 0;
      label.skew.set(0, 0);
      const scale = (label === this.nameplate || label === this.tooltip) ? canvas.dimensions.uiScale : 1;
      label.scale.set(scale, scale);
      if (label === this.bars || label === this.effects) {
        label.pivot.set(0, 0);
        label.position.set(0, 0);
      }
    }
    this.renderFlags.set({
      refreshMesh: true, refreshPosition: true, refreshRotation: true, refreshState: true,
      refreshSize: true, refreshShape: true, refreshBars: true, refreshEffects: true, refreshElevation: true
    });
  }

  /** The token's square on the board as map points, moved by (dx, dy). */
  #square(dx = 0, dy = 0) {
    const { x, y } = this.position;
    const { width, height } = this.document.getSize();
    return [
      { x: x + dx, y: y + dy }, { x: x + width + dx, y: y + dy },
      { x: x + width + dx, y: y + height + dy }, { x: x + dx, y: y + height + dy }
    ];
  }

  /**
   * Where the token can be clicked: around its square and its figure, in its
   * own coordinates. A flying token (`figure` given: its figure's outline)
   * is clicked by its figure anywhere, but below it (its square on the ground
   * and up to the figure) only where no token stands on the ground: a token
   * underneath a flyer can still be selected and dragged.
   */
  #hitOutline(points, figure = null) {
    const { x, y } = this.position;
    const outline = convexHull(points).flatMap(point => [point.x - x, point.y - y]);
    if (!figure) return new PIXI.Polygon(outline);
    const token = this;
    const own = new PIXI.Polygon(convexHull(figure).flatMap(point => [point.x - x, point.y - y]));
    return new (class FlyingHitArea extends PIXI.Polygon {
      contains(px, py) {
        if (!super.contains(px, py)) return false;
        if (own.contains(px, py)) return true;
        const at = { x: px + token.position.x, y: py + token.position.y };
        return !(token.layer?.placeables ?? []).some(other => (other !== token) && other.visible
          && other.varBorgGroundSquare?.contains(at.x, at.y));
      }
    })(outline);
  }

  /** A coin's edge (the band between its bottom and its face, with ridges) and its rim around the picture. */
  #drawCoinEdge(foot, face, radius, thickness, depth) {
    if (!this.#edge || this.#edge.destroyed) {
      this.#edge = new PIXI.LegacyGraphics();
      this.#edge.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
      canvas.primary.addChild(this.#edge);
    }
    const edge = this.#edge;
    const up = screenUp();
    const colours = this.#coinColours();
    edge.clear();
    // The band, with a dark outline like the ring's.
    edge.lineStyle(Math.max(1, radius * 0.02), colours.outline, 1);
    edge.beginFill(colours.edge, 1);
    edge.drawCircle(foot.x, foot.y, radius);
    edge.drawPolygon(coinSide(foot, radius, thickness).flatMap(point => [point.x, point.y]));
    edge.endFill();
    // Ridges on the near half of the band.
    edge.lineStyle(Math.max(1, radius * 0.025), colours.ridge, 0.6);
    const near = depthKey(foot);
    for (let degrees = 0; degrees < 360; degrees += 12) {
      const angle = Math.toRadians(degrees);
      const point = { x: foot.x + Math.cos(angle) * radius, y: foot.y + Math.sin(angle) * radius };
      if (depthKey(point) <= near + radius * 0.05) continue;
      edge.moveTo(point.x, point.y);
      edge.lineTo(point.x + up.x * thickness, point.y + up.y * thickness);
    }
    // The face: a ring band like the token ring's, around the ring background.
    edge.lineStyle(Math.max(1, radius * 0.02), colours.outline, 1);
    edge.beginFill(colours.rim, 1);
    edge.drawCircle(face.x, face.y, radius);
    edge.endFill();
    edge.lineStyle(Math.max(1, radius * 0.015), colours.outline, 0.8);
    edge.beginFill(colours.background, 1);
    edge.drawCircle(face.x, face.y, radius * COIN_INNER);
    edge.endFill();
    edge.lineStyle(0);
    edge.elevation = viewFloor();
    edge.zIndex = depth + SORT_NUDGE.edge;
    edge.visible = this.visible && this.mesh.visible;
  }

  /** The shadow on the ground, fainter the higher the figure is. */
  #drawGroundShadow(centre, radius, aboveGround) {
    if (!this.#ground || this.#ground.destroyed) {
      this.#ground = new PIXI.LegacyGraphics();
      // Sorted with raised ground, so a shadow on a block's top is not hidden under it.
      this.#ground.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
      this.#ground.elevation = viewFloor();
      canvas.primary.addChild(this.#ground);
    }
    const ground = this.#ground;
    ground.clear();
    ground.beginFill(0x000000, 0.35 / (1 + aboveGround / canvas.grid.size));
    ground.drawCircle(centre.x, centre.y, radius);
    ground.endFill();
    ground.visible = this.visible && this.mesh.visible;
  }

  /**
   * Stand the resource bars and the name up under the figure's feet, and the
   * status icons and the elevation tooltip above its head, so none of them
   * lies across the figure.
   */
  #placeLabels(foot, top) {
    const { x, y } = this.position;
    const up = screenUp();
    const right = screenRight();
    const ui = canvas.dimensions.uiScale;
    const at = (along, rise) => ({
      x: foot.x + right.x * along + up.x * rise - x,
      y: foot.y + right.y * along + up.y * rise - y
    });
    const stand = (label, scale) => {
      const upright = uprightTransform(0, scale, scale);
      label.rotation = upright.rotation;
      label.skew.set(upright.skewX, upright.skewY);
      label.scale.set(upright.scaleX, upright.scaleY);
    };
    const { width } = this.document.getSize();
    const gap = 4 * ui;

    // The bars, stacked just below the feet.
    let below = gap;
    if (this.bars) {
      let stack = 0;
      for (const bar of [this.bars.bar1, this.bars.bar2]) {
        if (!bar?.visible) continue;
        bar.position.set(0, stack);
        stack += bar.height + 2 * ui;
      }
      this.bars.pivot.set(width / 2, 0);
      this.bars.position.set(...Object.values(at(0, -below)));
      stand(this.bars, 1);
      below += stack;
    }
    // The name under the bars.
    if (this.nameplate) {
      this.nameplate.position.set(...Object.values(at(0, -below)));
      stand(this.nameplate, ui);
    }
    // The elevation tooltip above the head, the status icons beside the head.
    if (this.tooltip) {
      this.tooltip.position.set(...Object.values(at(0, top + gap)));
      stand(this.tooltip, ui);
    }
    if (this.effects) {
      this.effects.pivot.set(0, 0);
      this.effects.position.set(...Object.values(at(-width / 2, top)));
      stand(this.effects, 1);
    }
  }

  /** @inheritDoc */
  _destroy(options) {
    this.#ground?.destroy();
    this.#ground = null;
    this.#edge?.destroy();
    this.#edge = null;
    this.#stopMarksTicker();
    this.#marks?.destroy();
    this.#marks = null;
    this.#motes?.destroy();
    this.#motes = null;
    if (this.#actionTicker) canvas.app.ticker.remove(this.#actionTicker);
    this.#actionTicker = null;
    this.#ring?.destroy();
    this.#ring = null;
    if (this.#easing) canvas.app.ticker.remove(this.#easing);
    this.#easing = null;
    this.#shadow?.destroy();
    this.#shadow = null;
    super._destroy(options);
  }
}
