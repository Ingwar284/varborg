/**
 * The turn spotlight in the tactics view.
 *
 * In combat, the figure whose turn it is gets a softly pulsing gold ring on
 * the ground at its feet and a small marker bobbing above its head. When a
 * turn starts, the view glides over to it (each user can switch that off).
 * Purely visual. The ring and marker hold still if the computer asks for
 * reduced motion, and the glide is then instant.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { screenUp, depthKey, uprightTransform, SORT_NUDGE } from "../rules/tactics-view.mjs";

const SYSTEM = "var-borg";
/** The client setting: the view glides to the figure whose turn it is. */
export const FOLLOW_TURN = "tacticsFollowTurn";

/** The spotlight's colours: gold with a dark engraved outline. */
const GOLD = 0xd9a441;
const INK = 0x2a1d0e;

/** The ring on the ground, the marker above the head, and the ticker that moves them. */
let ring = null;
let marker = null;
let ticker = null;
/** Time running, for the pulse and bob. */
let clock = 0;

/** Whether the computer asks for reduced motion. */
function reducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

/** The token whose turn it is on this scene, if this user can see it. */
function activeToken() {
  const combat = game.combat;
  if (!combat?.started || !canvas?.ready) return null;
  const combatant = combat.combatant;
  if (!combatant?.tokenId || (combatant.sceneId && combatant.sceneId !== canvas.scene?.id)) return null;
  const token = canvas.tokens?.get(combatant.tokenId);
  if (!token || token.destroyed || !token.visible) return null;
  return token;
}

/** Remove the spotlight. */
function clearSpotlight() {
  if (ticker) canvas?.app?.ticker.remove(ticker);
  ticker = null;
  for (const piece of [ring, marker]) if (piece && !piece.destroyed) piece.destroy();
  ring = marker = null;
}

/** The marker: a small gold chevron pointing down, drawn once at the origin. */
function drawMarker(size) {
  const graphics = new PIXI.LegacyGraphics();
  graphics.lineStyle(Math.max(1, size * 0.12), INK, 1);
  graphics.beginFill(GOLD, 1);
  graphics.drawPolygon([-size, -size * 1.2, 0, -size * 0.45, size, -size * 1.2, 0, 0]);
  graphics.endFill();
  const upright = uprightTransform(0, 1, 1);
  graphics.rotation = upright.rotation;
  graphics.skew.set(upright.skewX, upright.skewY);
  graphics.scale.set(upright.scaleX, upright.scaleY);
  return graphics;
}

/** Move the ring and marker to the active figure, with the pulse and bob. */
function tick() {
  const token = activeToken();
  if (!token || !tacticsViewOn() || !ring || ring.destroyed) return clearSpotlight();
  const still = reducedMotion();
  clock += canvas.app.ticker.deltaMS / 1000;
  const { width } = token.document.getSize();
  const stand = token.varBorgStandPoint ?? token.center;
  const head = token.varBorgHeadPoint ?? token.center;
  const up = screenUp();

  // The ring: two gold circles on the ground (ovals on the tilted board), softly pulsing.
  const pulse = still ? 0.75 : 0.6 + 0.3 * Math.sin(clock * 3);
  ring.clear();
  ring.lineStyle(Math.max(2, width * 0.04), GOLD, pulse);
  ring.drawCircle(stand.x, stand.y, width * 0.46);
  ring.lineStyle(Math.max(1, width * 0.015), GOLD, pulse * 0.6);
  ring.drawCircle(stand.x, stand.y, width * 0.56);
  ring.zIndex = depthKey(token.center) + SORT_NUDGE.shadow + 0.001;
  ring.visible = token.visible;

  // The marker: above the head, bobbing gently.
  const bob = still ? 0 : Math.sin(clock * 2.5) * width * 0.05;
  const lift = width * 0.18 + bob;
  marker.position.set(head.x + up.x * lift, head.y + up.y * lift);
  marker.visible = token.visible;
}

/** Show the spotlight on the active figure (or take it away). */
export function refreshSpotlight() {
  const token = activeToken();
  if (!token || !tacticsViewOn()) return clearSpotlight();
  if (!ring || ring.destroyed) {
    ring = new PIXI.LegacyGraphics();
    ring.sortLayer = foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS.TOKENS;
    canvas.primary.addChild(ring);
  }
  ring.elevation = token.mesh?.elevation ?? 0;
  if (!marker || marker.destroyed) {
    marker = drawMarker(canvas.grid.size * 0.12);
    canvas.interface.addChild(marker);
  }
  if (!ticker) {
    ticker = () => {
      try { tick(); } catch (error) {
        console.error("VÅR BORG | Turn spotlight failed", error);
        clearSpotlight();
      }
    };
    canvas.app.ticker.add(ticker);
  }
}

/** Whether this user has the view follow the turn. */
function followsTurn() {
  try { return game.settings.get(SYSTEM, FOLLOW_TURN) !== false; }
  catch { return true; }
}

/** A new turn: glide the view to the figure whose turn it is. */
function glideToTurn() {
  if (!tacticsViewOn() || !followsTurn()) return;
  const token = activeToken();
  if (!token) return;
  const stand = token.varBorgStandPoint ?? token.center;
  canvas.animatePan({ x: stand.x, y: stand.y, duration: reducedMotion() ? 0 : 600 });
}

/** The combat moved on, started or ended. */
function onCombatChange(combat, changes) {
  refreshSpotlight();
  if (!changes || ("turn" in changes) || ("round" in changes)) glideToTurn();
}

/** Register the setting and the hooks. Called once at init. */
export function registerTacticsSpotlight() {
  game.settings.register(SYSTEM, FOLLOW_TURN, {
    name: "VARBORG.Settings.TacticsFollowTurn.Name",
    hint: "VARBORG.Settings.TacticsFollowTurn.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: Boolean,
    default: true
  });
  Hooks.on("combatStart", combat => onCombatChange(combat, null));
  Hooks.on("updateCombat", onCombatChange);
  Hooks.on("deleteCombat", () => refreshSpotlight());
  Hooks.on("canvasReady", () => refreshSpotlight());
  Hooks.on("varBorgTacticsView", () => refreshSpotlight());
  // The scene is going: stop the ticker (the ring and marker go with the scene).
  Hooks.on("canvasTearDown", () => {
    if (ticker) canvas.app?.ticker.remove(ticker);
    ticker = null;
    ring = marker = null;
  });
}
