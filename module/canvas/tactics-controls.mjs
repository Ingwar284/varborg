/**
 * The tactics view's extra controls (Dark Master and players alike).
 *
 * - The view switch (the cube at the foot of the leftmost control column)
 *   and its fold-out: on hover or keyboard focus, a small panel opens just
 *   to its right with buttons to turn the board either way and to start
 *   showcase mode (module/canvas/side-menus.mjs).
 * - Smooth turning: instead of jumping, the board swings round. A picture of
 *   the board as it was is laid over it while the new side is drawn beneath;
 *   then the old picture swings away and fades as the new side swings in from
 *   the other way. The browser animates both (so it stays smooth while the
 *   new side is drawn), and the raised ground, walls and figures stay as they
 *   are throughout. A personal setting: as the computer asks (instant when it
 *   asks for reduced motion, as Windows does with its animation effects off),
 *   always, or never.
 * - Showcase mode: the interface is hidden and the board turns slowly by
 *   itself, a quarter every few seconds, for opening a session or revealing
 *   a place. Esc or a click ends it.
 * Purely visual.
 */

import { tacticsViewOn, TACTICS_VIEW, TACTICS_QUARTERS } from "./tactics-view.mjs";
import { getQuarters } from "../rules/tactics-view.mjs";
import { addSideMenu, refreshSideMenus } from "./side-menus.mjs";

const SYSTEM = "var-borg";
/** The client setting: the board turns smoothly. */
export const SMOOTH_TURN = "tacticsSmoothTurn";
/** How long the swing of a smooth turn takes, and how often showcase mode turns, in milliseconds. */
const TURN_TIME = 650;
/** How far the old and new views swing (degrees), and how much they shrink and grow, in a smooth turn. */
const SWING = 14;
const SWING_SCALE = 0.94;
const SHOWCASE_EVERY = 9000;

const t = key => game.i18n.localize(`VARBORG.TacticsView.${key}`);

/** Whether the computer asks for reduced motion. */
function reducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/** The choices of the smooth turning setting. */
const SMOOTH_CHOICES = ["auto", "always", "never"];

/** This user's smooth turning choice ("auto", "always" or "never"); an older on/off setting counts as auto/never. */
function smoothChoice() {
  let value;
  try { value = game.settings.get(SYSTEM, SMOOTH_TURN); }
  catch { return "auto"; }
  if ((value === false) || (value === "false")) return "never";
  return SMOOTH_CHOICES.includes(value) ? value : "auto";
}

/** Whether this user's board turns smoothly: always, never, or unless the computer asks for reduced motion. */
function smoothTurning() {
  const choice = smoothChoice();
  if (choice === "always") return true;
  if (choice === "never") return false;
  return !reducedMotion();
}

/* -------------------------------------------- */
/*  Turning                                     */
/* -------------------------------------------- */

/** A turn in progress (so a second click waits for it). */
let turning = null;

/** Save the board's new quarter (Foundry then redraws everything for it). */
function saveQuarter(direction) {
  return game.settings.set(SYSTEM, TACTICS_QUARTERS, (getQuarters() + direction + 4) % 4);
}

/** Two animation frames from now (the new side drawn on screen). */
function afterFrames(count = 2) {
  return new Promise(resolve => {
    const next = left => requestAnimationFrame(() => (left > 1 ? next(left - 1) : resolve()));
    next(count);
  });
}

/**
 * A picture of the board as it is on screen now, laid exactly over it (below
 * the interface), or null if it cannot be taken.
 */
function boardPicture() {
  const board = canvas?.app?.view;
  if (!board?.parentElement) return null;
  try {
    // Drawn now, and copied at once, before the browser clears the board for the next frame.
    canvas.app.render();
    const picture = document.createElement("canvas");
    picture.width = board.width;
    picture.height = board.height;
    picture.getContext("2d").drawImage(board, 0, 0);
    picture.className = "vb-turn-picture";
    const box = board.getBoundingClientRect();
    Object.assign(picture.style, {
      left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
      zIndex: getComputedStyle(board).zIndex
    });
    board.insertAdjacentElement("afterend", picture);
    return picture;
  } catch (error) {
    console.warn("VÅR BORG | Could not take a picture of the board for turning", error);
    return null;
  }
}

/**
 * Turn the board a quarter: 1 clockwise, -1 anticlockwise. Turns the view on
 * if it was off. Smoothly, when this user has that on: the old side swings
 * away and fades while the new side swings in.
 */
export async function rotateBoard(direction) {
  if (turning) return turning;
  if (!tacticsViewOn() || !canvas?.ready) {
    await saveQuarter(direction);
    if (!tacticsViewOn()) await game.settings.set(SYSTEM, TACTICS_VIEW, true);
    return;
  }
  if (!smoothTurning()) return saveQuarter(direction);
  turning = (async () => {
    const board = canvas.app.view;
    const picture = boardPicture();
    try {
      // The new side is drawn beneath the picture of the old one.
      await saveQuarter(direction);
      await afterFrames(2);
      const timing = { duration: TURN_TIME, easing: "cubic-bezier(0.45, 0, 0.2, 1)", fill: "both" };
      const swings = [];
      if (picture) {
        swings.push(picture.animate([
          { transform: "none", opacity: 1 },
          { transform: `rotate(${direction * SWING}deg) scale(${SWING_SCALE})`, opacity: 0 }
        ], timing).finished);
      }
      swings.push(board.animate([
        { transform: `rotate(${-direction * SWING}deg) scale(${SWING_SCALE})`, opacity: picture ? 0 : 0.3 },
        { transform: "none", opacity: 1 }
      ], timing).finished);
      await Promise.allSettled(swings);
    } catch (error) {
      console.error("VÅR BORG | Smooth turning failed", error);
    } finally {
      picture?.remove();
      for (const animation of board?.getAnimations?.() ?? []) animation.cancel();
      turning = null;
    }
  })();
  return turning;
}

/* -------------------------------------------- */
/*  Showcase mode                               */
/* -------------------------------------------- */

/** Showcase mode while on: its timer and the listeners that end it. */
let showcase = null;

/** Whether showcase mode is on. */
export function showcaseOn() {
  return Boolean(showcase);
}

/** Start or end showcase mode. */
export async function toggleShowcase(on = !showcase) {
  if (on && !showcase) {
    if (!tacticsViewOn()) await game.settings.set(SYSTEM, TACTICS_VIEW, true);
    const end = event => {
      // A moment's grace, so the click that started it does not end it.
      if (performance.now() - showcase.started < 400) return;
      if (event.type === "keydown" && event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      toggleShowcase(false);
    };
    showcase = { started: performance.now(), end, timer: null, hint: null };
    document.body.classList.add("vb-showcase");
    window.addEventListener("keydown", end, true);
    window.addEventListener("pointerdown", end, true);
    // Turning by itself only when the board may move (reduced motion, unless smooth turning is set to always).
    if (!reducedMotion() || (smoothChoice() === "always")) showcase.timer = setInterval(() => rotateBoard(1), SHOWCASE_EVERY);
    const hint = document.createElement("div");
    hint.className = "vb-showcase-hint";
    hint.textContent = t("ShowcaseHint");
    document.body.append(hint);
    showcase.hint = hint;
  } else if (!on && showcase) {
    clearInterval(showcase.timer);
    window.removeEventListener("keydown", showcase.end, true);
    window.removeEventListener("pointerdown", showcase.end, true);
    showcase.hint?.remove();
    document.body.classList.remove("vb-showcase");
    showcase = null;
  }
  refreshSideMenus();
}

/* -------------------------------------------- */
/*  The button and its fold-out                 */
/* -------------------------------------------- */

/** The view switch at the foot of the leftmost control column, with the turning and showcase buttons beside it. */
function addTacticsMenu() {
  addSideMenu({
    id: "tactics",
    icon: "fa-solid fa-cube",
    label: "VARBORG.TacticsView.Button",
    pressed: () => tacticsViewOn(),
    onClick: () => game.settings.set(SYSTEM, TACTICS_VIEW, !tacticsViewOn()),
    items: [
      { id: "left", icon: "fa-solid fa-rotate-left", label: "VARBORG.TacticsView.RotateLeft", run: () => rotateBoard(-1) },
      { id: "right", icon: "fa-solid fa-rotate-right", label: "VARBORG.TacticsView.RotateRight", run: () => rotateBoard(1) },
      { id: "showcase", icon: "fa-solid fa-clapperboard", label: "VARBORG.TacticsView.Showcase", run: () => toggleShowcase(), active: () => showcaseOn() }
    ]
  });
}

/** Register the setting, the fold-out and the hooks. Called once at init. */
export function registerTacticsControls() {
  game.settings.register(SYSTEM, SMOOTH_TURN, {
    name: "VARBORG.Settings.TacticsSmoothTurn.Name",
    hint: "VARBORG.Settings.TacticsSmoothTurn.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: String,
    choices: Object.fromEntries(SMOOTH_CHOICES.map(choice => [choice, `VARBORG.Settings.TacticsSmoothTurn.${choice}`])),
    default: "auto"
  });
  addTacticsMenu();
  Hooks.on("canvasTearDown", () => toggleShowcase(false));
}
