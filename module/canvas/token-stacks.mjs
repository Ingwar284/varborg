/**
 * Stacked tokens on the canvas: two or more tokens on the same square at
 * the same elevation (module/rules/token-stacks.mjs has the maths).
 *
 * - Yours on top: on each player's screen, the tokens they own are drawn
 *   and clicked above the others; the one they have selected above those.
 * - Click again: clicking your selected token again picks the next token
 *   down the stack (one you may select).
 * - Coin stack: the top token of a stack has coin edges peeking out under
 *   it (flat map only) and a small gold number saying how many are there.
 * - Fan-out: resting the mouse on a stack spreads its tokens out in a ring
 *   so any one can be clicked; they fold back once the mouse leaves. Each
 *   user can switch this off.
 *
 * Purely visual and on this computer only: nothing about the tokens
 * changes. Only tokens this user can see count, so a stack never gives
 * away a hidden foe.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { screenUp, screenRight, uprightTransform } from "../rules/tactics-view.mjs";
import {
  drawRank, findStacks, nextInStack, fanLayout, fanReach, stepFan, easeFan, edgeCount, FAN_DELAY_MS
} from "../rules/token-stacks.mjs";

const SYSTEM = "var-borg";
/** The client setting: stacks fan out on hover. */
export const STACK_FAN = "stackFan";

/** The count badge: gold on ink, like the turn spotlight. */
const GOLD = 0xd9a441;
const INK = 0x2a1d0e;
/** The coin edges: the silver of Foundry's token ring, darkened like a coin's side. */
const EDGE = 0x6c6e73;
const EDGE_LINE = 0x2d2e30;
const EDGE_RIM = 0xb4b8c0;

/** The stacks now: key to token ids, top first. */
let stacks = new Map();
/** Token id to its stack key. */
let stackOf = new Map();
/** The coin edges of every stack (one drawing). */
let edges = null;
/** The count badges: stack key to {container, text, count}. */
let badges = new Map();
/** A redraw is waiting for the next frame. */
let pending = false;

/** The open fan: {key, ids, centre, width, offsets, presence, target}, or null. */
let fan = null;
/** The ticker that opens and closes the fan. */
let fanTicker = null;
/** The wait before a hovered stack fans out. */
let fanTimer = null;
/** The wait before "click again" picks the next token (so a double click does not). */
let cycleTimer = null;

/* -------------------------------------------- */
/*  Yours on top                                */
/* -------------------------------------------- */

/** Whether this user owns the token (the GM owns them all, so for the GM none counts as theirs). */
function isMine(token) {
  return !game.user.isGM && Boolean(token.document?.isOwner);
}

/** A token's draw rank on this computer (module/rules/token-stacks.mjs). */
export function tokenRank(token) {
  return drawRank({ preview: token.isPreview, controlled: token.controlled, mine: isMine(token) });
}

/**
 * The order Foundry keeps the tokens in, which decides which one a click
 * hits: by elevation, then (new) by rank, then Foundry's own order.
 */
function sortTokens() {
  for (let i = 0; i < this.children.length; i++) this.children[i]._lastSortedIndex = i;
  this.children.sort((a, b) => ((a.document?.elevation ?? 0) - (b.document?.elevation ?? 0))
    || (tokenRank(a) - tokenRank(b))
    || ((a.document?.sort ?? 0) - (b.document?.sort ?? 0))
    || (a.zIndex - b.zIndex)
    || (a._lastSortedIndex - b._lastSortedIndex));
  this.sortDirty = false;
}

/** Use the order above on the token layer. */
function installSort(layer) {
  if (!layer?.objects) return;
  layer.objects.sortChildren = sortTokens;
  layer.objects.sortDirty = true;
}

/* -------------------------------------------- */
/*  Finding the stacks                          */
/* -------------------------------------------- */

/** Ask for a redraw on the next frame. */
export function scheduleStacks() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    try {
      refreshStacks();
    } catch (error) {
      // The stack marks are only a look; never let them break the canvas.
      console.error("VÅR BORG | Token stacks failed", error);
    }
  });
}

/** The tokens that count: seen by this user, standing still, not a drag preview. */
function countedTokens() {
  return (canvas.tokens?.placeables ?? []).filter(token => !token.destroyed && token.visible
    && token.mesh && !token.isPreview && !token.movementAnimationPromise);
}

/** Work the stacks out again and redraw their marks. */
function refreshStacks() {
  if (!canvas?.ready || !canvas.tokens) return;
  const tokens = countedTokens();
  const size = canvas.grid.size;
  // The grid's own space (a hex on a hex grid); a gridless map uses squares.
  const cellOf = canvas.grid.isGridless ? () => null : centre => canvas.grid.getOffset(centre);
  stacks = findStacks(tokens.map(token => {
    const centre = token.center;
    return {
      id: token.id, cx: centre.x, cy: centre.y, cell: cellOf(centre), elevation: token.document.elevation,
      rank: tokenRank(token), sort: token.document.sort
    };
  }), size);
  stackOf = new Map();
  for (const [key, ids] of stacks) for (const id of ids) stackOf.set(id, key);

  // An open fan whose stack changed closes at once.
  if (fan && !sameStack(fan.ids, stacks.get(fan.key))) closeFan(true);

  drawEdges();
  drawBadges();
}

function sameStack(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  const set = new Set(b);
  return a.every(id => set.has(id));
}

/** The stack (token ids, top first) a token is in, or null. */
function stackFor(token) {
  const key = stackOf.get(token.id);
  return key ? { key, ids: stacks.get(key) } : null;
}

/* -------------------------------------------- */
/*  Coin stack and count                        */
/* -------------------------------------------- */

/** Coin edges peeking out under each stack's top token (flat map only). */
function drawEdges() {
  if (!edges || edges.destroyed) {
    edges = new PIXI.Graphics();
    canvas.interface.grid.highlight.addChild(edges);
  }
  edges.clear();
  if (tacticsViewOn()) return;
  for (const [key, ids] of stacks) {
    if (fan?.key === key) continue;
    const top = canvas.tokens.get(ids[0]);
    if (!top) continue;
    const { width } = top.document.getSize();
    const centre = top.center;
    const radius = width * 0.47;
    const step = width * 0.07;
    // The deepest coin first, so each one up lies over the one below.
    for (let i = edgeCount(ids.length); i >= 1; i--) {
      edges.lineStyle(Math.max(1, width * 0.015), EDGE_LINE, 0.9);
      edges.beginFill(EDGE, 0.95);
      edges.drawCircle(centre.x, centre.y + step * i, radius);
      edges.endFill();
      edges.lineStyle(Math.max(1, width * 0.01), EDGE_RIM, 0.6);
      edges.arc(centre.x, centre.y + step * i, radius * 0.97, Math.PI * 0.15, Math.PI * 0.85);
    }
  }
}

/** A gold number on an ink coin, drawn at the origin. */
function makeBadge(count) {
  const size = canvas.grid.size;
  const radius = Math.max(9, size * 0.15);
  const container = new PIXI.Container();
  const coin = new PIXI.Graphics();
  coin.lineStyle(Math.max(1.5, radius * 0.16), GOLD, 1);
  coin.beginFill(INK, 0.92);
  coin.drawCircle(0, 0, radius);
  coin.endFill();
  container.addChild(coin);
  const TextClass = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText;
  const style = CONFIG.canvasTextStyle.clone();
  style.fontSize = Math.round(radius * 1.25);
  style.fill = GOLD;
  style.strokeThickness = 0;
  style.dropShadow = false;
  const text = new TextClass(String(count), style);
  text.anchor.set(0.5, 0.5);
  container.addChild(text);
  container.eventMode = "none";
  return { container, count };
}

/** Place a count badge on each stack's top token: its top right corner, or above a figure's head. */
function drawBadges() {
  const seen = new Set();
  const tactics = tacticsViewOn();
  for (const [key, ids] of stacks) {
    const top = canvas.tokens.get(ids[0]);
    if (!top) continue;
    seen.add(key);
    let badge = badges.get(key);
    if (badge && badge.count !== ids.length) {
      badge.container.destroy({ children: true });
      badge = null;
    }
    if (!badge || badge.container.destroyed) {
      badge = makeBadge(ids.length);
      badges.set(key, badge);
      canvas.interface.addChild(badge.container);
    }
    const container = badge.container;
    const { width } = top.document.getSize();
    if (tactics) {
      const head = top.varBorgHeadPoint ?? top.center;
      const up = screenUp();
      const right = screenRight();
      const along = width * 0.3, rise = width * 0.12;
      container.position.set(head.x + right.x * along + up.x * rise, head.y + right.y * along + up.y * rise);
      const upright = uprightTransform(0, 1, 1);
      container.rotation = upright.rotation;
      container.skew.set(upright.skewX, upright.skewY);
      container.scale.set(upright.scaleX, upright.scaleY);
    } else {
      const centre = top.center;
      container.position.set(centre.x + width * 0.36, centre.y - width * 0.36);
      container.rotation = 0;
      container.skew.set(0, 0);
      container.scale.set(1, 1);
    }
    container.visible = fan?.key !== key;
  }
  for (const [key, badge] of badges) {
    if (seen.has(key)) continue;
    badge.container.destroy({ children: true });
    badges.delete(key);
  }
}

/* -------------------------------------------- */
/*  Click again                                 */
/* -------------------------------------------- */

/**
 * The selected token was clicked again (no drag): once a double click can
 * no longer follow, select the next token down its stack.
 * @param {Token} token
 */
export function queueStackCycle(token) {
  cancelStackCycle();
  if (fan) return;
  const wait = (foundry.canvas.interaction?.MouseInteractionManager?.DOUBLE_CLICK_TIME_MS ?? 250) + 30;
  cycleTimer = setTimeout(() => {
    cycleTimer = null;
    try {
      cycleFrom(token);
    } catch (error) {
      console.error("VÅR BORG | Picking the next stacked token failed", error);
    }
  }, wait);
}

/** A double click or another click came: do not pick the next token. */
export function cancelStackCycle() {
  if (cycleTimer) clearTimeout(cycleTimer);
  cycleTimer = null;
}

function cycleFrom(token) {
  if (token.destroyed || !token.controlled || fan) return;
  const stack = stackFor(token);
  if (!stack) return;
  const nextId = nextInStack(stack.ids, token.id, id => {
    const other = canvas.tokens.get(id);
    return Boolean(other?.can?.(game.user, "control"));
  });
  if (nextId) canvas.tokens.get(nextId)?.control({ releaseOthers: true });
}

/* -------------------------------------------- */
/*  Fan-out                                     */
/* -------------------------------------------- */

/** Whether this user has stacks fan out. */
function fanOn() {
  try { return game.settings.get(SYSTEM, STACK_FAN) !== false; }
  catch { return true; }
}

function reducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/** Something is being dragged or measured: no fan now. */
function busy() {
  return Boolean(canvas.tokens?.preview?.children?.length) || Boolean(canvas.controls?.ruler?.active);
}

/**
 * The mouse came onto a token: if it rests on a stack, fan it out.
 * @param {Token} token
 */
export function hoverStack(token) {
  if (!fanOn() || fan) return;
  if (fanTimer) clearTimeout(fanTimer);
  fanTimer = setTimeout(() => {
    fanTimer = null;
    try {
      if (token.destroyed || !token.hover || fan || busy()) return;
      const stack = stackFor(token);
      if (stack) openFan(stack);
    } catch (error) {
      console.error("VÅR BORG | Fanning out a stack failed", error);
    }
  }, FAN_DELAY_MS);
}

/** The mouse left a token before the fan opened: do not open it. */
export function unhoverStack() {
  if (fanTimer) clearTimeout(fanTimer);
  fanTimer = null;
}

function openFan({ key, ids }) {
  const tokens = ids.map(id => canvas.tokens.get(id)).filter(Boolean);
  if (tokens.length < 2) return;
  const size = canvas.grid.size;
  const width = Math.max(...tokens.map(token => token.document.getSize().width)) / size;
  const centre = { ...tokens[0].center };
  const offsets = fanLayout(tokens.length, width).map(p => ({ x: p.x * size, y: p.y * size }));
  fan = { key, ids: tokens.map(token => token.id), centre, width, offsets, presence: 0, target: 1 };
  fan.reach = fanReach(tokens.length, width) * size;
  if (fanTicker) canvas.app.ticker.remove(fanTicker);
  fanTicker = () => {
    try { tickFan(); } catch (error) {
      console.error("VÅR BORG | Fanning out a stack failed", error);
      closeFan(true);
    }
  };
  canvas.app.ticker.add(fanTicker);
  drawEdges();
  drawBadges();
}

/** One frame: close when the mouse has left the fan, ease toward open or closed, move the tokens. */
function tickFan() {
  if (!fan) return;
  const mouse = canvas.mousePosition;
  if (busy() || !mouse || Math.hypot(mouse.x - fan.centre.x, mouse.y - fan.centre.y) > fan.reach) fan.target = 0;
  else fan.target = 1;
  fan.presence = reducedMotion() ? fan.target : stepFan(fan.presence, fan.target, canvas.app.ticker.deltaMS);
  applyFan();
  if (fan.presence === 0 && fan.target === 0) closeFan(true);
}

/** Give each fanned token its offset for now. */
function applyFan() {
  const open = easeFan(fan.presence);
  fan.ids.forEach((id, i) => {
    const token = canvas.tokens.get(id);
    if (!token || token.destroyed) return;
    const offset = fan.offsets[i];
    token.varBorgFanOffset = open > 0 ? { x: offset.x * open, y: offset.y * open } : null;
    token.renderFlags.set({ refreshPosition: true });
  });
}

/**
 * Fold the fan away.
 * @param {boolean} [now]  At once, without the closing animation.
 */
export function closeFan(now = false) {
  if (!fan) return;
  if (!now) {
    fan.target = 0;
    return;
  }
  if (fanTicker) canvas.app?.ticker.remove(fanTicker);
  fanTicker = null;
  const ids = fan.ids;
  fan = null;
  for (const id of ids) {
    const token = canvas.tokens?.get(id);
    if (!token || token.destroyed) continue;
    token.varBorgFanOffset = null;
    token.renderFlags.set({ refreshPosition: true });
  }
  scheduleStacks();
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/** Forget everything (the scene is going). */
function reset() {
  unhoverStack();
  cancelStackCycle();
  if (fanTicker) canvas.app?.ticker.remove(fanTicker);
  fanTicker = null;
  fan = null;
  stacks = new Map();
  stackOf = new Map();
  edges = null;
  badges = new Map();
}

/** Register the setting and the hooks. Called once at init. */
export function registerTokenStacks() {
  game.settings.register(SYSTEM, STACK_FAN, {
    name: "VARBORG.Settings.StackFan.Name",
    hint: "VARBORG.Settings.StackFan.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: value => { if (!value) closeFan(true); }
  });
  Hooks.on("drawTokenLayer", installSort);
  Hooks.on("canvasReady", () => {
    installSort(canvas.tokens);
    scheduleStacks();
  });
  for (const hook of ["refreshToken", "createToken", "deleteToken", "controlToken", "sightRefresh", "varBorgTacticsView"]) {
    Hooks.on(hook, () => scheduleStacks());
  }
  Hooks.on("canvasTearDown", reset);
}
