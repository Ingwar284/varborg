/**
 * The tactics view's extra controls (Dark Master and players alike).
 *
 * - A fold-out beside the view switch (the cube in the token controls): on
 *   hover or keyboard focus, a small panel opens just to its right with
 *   buttons to turn the board either way and to start showcase mode. It is
 *   its own panel on the page, so the control column cannot clip it.
 * - Smooth turning: the board turns through each quarter instead of jumping
 *   (a personal setting; instant when the computer asks for reduced motion).
 *   While it turns, raised ground, walls and glows are hidden and redrawn
 *   for the new side when it stops.
 * - Showcase mode: the interface is hidden and the board turns slowly by
 *   itself, a quarter every few seconds, for opening a session or revealing
 *   a place. Esc or a click ends it.
 * Purely visual.
 */

import { tacticsViewOn, tiltStage, refreshFigures, TACTICS_VIEW, TACTICS_QUARTERS } from "./tactics-view.mjs";
import { getQuarters, setExtraTurn, easeTurn } from "../rules/tactics-view.mjs";

const SYSTEM = "var-borg";
/** The client setting: the board turns smoothly. */
export const SMOOTH_TURN = "tacticsSmoothTurn";
/** How long a smooth quarter turn takes, and how often showcase mode turns, in milliseconds. */
const TURN_TIME = 550;
const SHOWCASE_EVERY = 9000;

const t = key => game.i18n.localize(`VARBORG.TacticsView.${key}`);

/** Whether the computer asks for reduced motion. */
function reducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/** Whether this user's board turns smoothly. */
function smoothTurning() {
  if (reducedMotion()) return false;
  try { return game.settings.get(SYSTEM, SMOOTH_TURN) !== false; }
  catch { return true; }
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

/**
 * Turn the board a quarter: 1 clockwise, -1 anticlockwise. Turns the view on
 * if it was off. Smoothly, when this user has that on.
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
    Hooks.callAll("varBorgTacticsTurning", true);
    try {
      await new Promise(resolve => {
        let elapsed = 0;
        const step = () => {
          elapsed += canvas.app.ticker.deltaMS;
          setExtraTurn(direction * easeTurn(elapsed / TURN_TIME) * Math.PI / 2);
          tiltStage();
          refreshFigures();
          Hooks.callAll("varBorgTacticsTurnStep");
          if (elapsed < TURN_TIME) return;
          canvas.app.ticker.remove(step);
          resolve();
        };
        canvas.app.ticker.add(step);
      });
    } finally {
      setExtraTurn(0);
      await saveQuarter(direction);
      Hooks.callAll("varBorgTacticsTurning", false);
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
    if (!reducedMotion()) showcase.timer = setInterval(() => rotateBoard(1), SHOWCASE_EVERY);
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
  refreshFlyouts();
}

/* -------------------------------------------- */
/*  The fold-out                                */
/* -------------------------------------------- */

/** The fold-out buttons: what each does, its icon and label. */
const FLYOUT = [
  { id: "left", icon: "fa-solid fa-rotate-left", label: "RotateLeft", run: () => rotateBoard(-1) },
  { id: "right", icon: "fa-solid fa-rotate-right", label: "RotateRight", run: () => rotateBoard(1) },
  { id: "showcase", icon: "fa-solid fa-clapperboard", label: "Showcase", run: () => toggleShowcase() }
];

/** The fold-out panel (one, on the page itself, so the control column cannot clip it). */
let flyout = null;
/** A pending close, so the mouse can cross from the cube to the panel. */
let closing = null;

/** Mark the showcase button pressed while showcase mode is on. */
function refreshFlyouts() {
  const button = flyout?.querySelector('[data-vb-tactics="showcase"]');
  if (!button) return;
  button.classList.toggle("is-active", showcaseOn());
  button.setAttribute("aria-pressed", String(showcaseOn()));
}

/** The fold-out panel, made once. */
function flyoutPanel() {
  if (flyout?.isConnected) return flyout;
  const esc = foundry.utils.escapeHTML;
  flyout = document.createElement("div");
  flyout.className = "vb-tactics-flyout";
  flyout.setAttribute("role", "toolbar");
  flyout.setAttribute("aria-label", t("Button"));
  flyout.innerHTML = FLYOUT.map(({ id, icon, label }) =>
    `<button type="button" class="vb-tactics-flyout__button" data-vb-tactics="${id}" aria-label="${esc(t(label))}" data-tooltip="${esc(t(label))}" data-tooltip-direction="UP"><i class="${icon}" aria-hidden="true"></i></button>`).join("");
  for (const entry of FLYOUT) {
    flyout.querySelector(`[data-vb-tactics="${entry.id}"]`)?.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      entry.run();
    });
  }
  // Stays open while the mouse or keyboard is on it.
  flyout.addEventListener("pointerenter", keepOpen);
  flyout.addEventListener("pointerleave", closeSoon);
  flyout.addEventListener("focusin", keepOpen);
  flyout.addEventListener("focusout", closeSoon);
  document.body.append(flyout);
  refreshFlyouts();
  return flyout;
}

/** Open the panel just to the right of the cube. */
function openFlyout(button) {
  keepOpen();
  const panel = flyoutPanel();
  const box = button.getBoundingClientRect();
  panel.style.left = `${Math.round(box.right + 6)}px`;
  panel.style.top = `${Math.round(box.top)}px`;
  panel.classList.add("is-open");
  refreshFlyouts();
}

/** Cancel a pending close. */
function keepOpen() {
  if (closing) clearTimeout(closing);
  closing = null;
}

/** Close the panel shortly, unless the mouse or focus comes back to the cube or the panel. */
function closeSoon() {
  keepOpen();
  closing = setTimeout(() => {
    closing = null;
    if (flyout?.matches(":hover, :focus-within")) return;
    flyout?.classList.remove("is-open");
  }, 250);
}

/** Open the panel when the cube is hovered or focused (the controls are drawn again often). */
function addFlyout(app, html) {
  const element = html instanceof HTMLElement ? html : html?.[0];
  const button = element?.querySelector?.('[data-tool="varBorgTacticsView"]');
  if (!button || button.dataset.vbFlyout) return;
  button.dataset.vbFlyout = "1";
  button.addEventListener("pointerenter", () => openFlyout(button));
  button.addEventListener("pointerleave", closeSoon);
  button.addEventListener("focus", () => openFlyout(button));
  button.addEventListener("blur", closeSoon);
}

/** Register the setting, the fold-out and the hooks. Called once at init. */
export function registerTacticsControls() {
  game.settings.register(SYSTEM, SMOOTH_TURN, {
    name: "VARBORG.Settings.TacticsSmoothTurn.Name",
    hint: "VARBORG.Settings.TacticsSmoothTurn.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: Boolean,
    default: true
  });
  Hooks.on("renderSceneControls", addFlyout);
  Hooks.on("canvasTearDown", () => toggleShowcase(false));
  // Another control set (not the tokens): no cube, so no panel.
  Hooks.on("renderSceneControls", () => { if (!document.querySelector('[data-tool="varBorgTacticsView"]')) flyout?.classList.remove("is-open"); });
}
