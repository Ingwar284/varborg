/**
 * Weather in the tactics view.
 *
 * Foundry draws weather on the map, so on the tilted board rain and snow
 * would fall at a slant and look squashed. In the tactics view:
 * - rain and snow (Foundry's rain and snow shaders, ours and Foundry's own
 *   effects alike), and our veils and lightning flashes, are stood up flat
 *   to the screen, centred on the view and large enough to fill it, so they
 *   fall straight down (or creep in from the screen's edges) from whichever
 *   side the board is turned. They still stop under roofs and in "Suppress
 *   Weather" Regions: Foundry works those out where the weather is drawn;
 * - drifting particles (leaves, embers, motes, sparks, ash…) are drawn in
 *   their own layer stood up to the screen: upright, unsquashed, moving the
 *   way they were made to, and spread over the whole view;
 * - fog and haze stay on the map, where they belong.
 * Purely visual.
 */

import { tacticsViewOn } from "./tactics-view.mjs";
import { uprightTransform } from "../rules/tactics-view.mjs";
import { weatherShaders } from "../weather-fx/shaders.mjs";

/** How much larger than the screen the upright rain and snow are, so no edge shows. */
const COVER = 1.5;

/** The weather settings last started, as given (before turning), to start again when the view turns. */
let lastConfig = null;

/** Whether a weather effect belongs to the screen, not the map: rain, snow, our veils and flashes (drawn by shaders). */
function isFalling(effect) {
  const shaders = foundry.canvas.rendering.shaders;
  if (!(effect instanceof shaders.WeatherShaderEffect)) return false;
  const ours = weatherShaders();
  return [shaders.RainShader, shaders.SnowShader, ours.VeilShader, ours.FlashShader]
    .some(shaderClass => shaderClass && (effect.shader instanceof shaderClass));
}

/** The layer the weather particles are drawn in, stood up to the screen in the tactics view. */
let particleLayer = null;

/** That layer (made when needed), inside the weather. */
function particleContainer() {
  const parent = canvas?.weather?.weatherEffects;
  if (!parent || parent.destroyed) return null;
  if (!particleLayer || particleLayer.destroyed || particleLayer.parent !== parent) {
    particleLayer = new PIXI.Container();
    parent.addChild(particleLayer);
  }
  return particleLayer;
}

/** Stand the particle layer up flat to the screen, centred on the view. */
function standParticlesUp() {
  if (!particleLayer || particleLayer.destroyed) return;
  const upright = uprightTransform(0, 1, 1);
  particleLayer.rotation = upright.rotation;
  particleLayer.skew.set(upright.skewX, upright.skewY);
  particleLayer.scale.set(upright.scaleX, upright.scaleY);
  particleLayer.pivot.set(canvas.stage.pivot.x, canvas.stage.pivot.y);
  particleLayer.position.set(canvas.stage.pivot.x, canvas.stage.pivot.y);
}

/** Stand rain and snow up flat to the screen over the view (or put them back over the scene). */
function standUp() {
  const weather = canvas?.weather;
  if (tacticsViewOn() && canvas?.stage) standParticlesUp();
  if (!weather?.effects?.size || !canvas.dimensions) return;
  const scene = canvas.dimensions.sceneRect;
  const on = tacticsViewOn();
  for (const effect of weather.effects.values()) {
    if (!isFalling(effect) || effect.destroyed) continue;
    // As Foundry places it: over the scene.
    effect.rotation = 0;
    effect.skew.set(0, 0);
    effect.pivot.set(0, 0);
    effect.position.set(scene.x, scene.y);
    effect.width = scene.width;
    effect.height = scene.height;
    if (!on) continue;

    // Upright, centred on the view, a little larger than the screen.
    const zoom = canvas.stage.scale.x || 1;
    const screen = canvas.app.renderer.screen;
    const cover = Math.max(1, screen.width / (scene.width * zoom), screen.height / (scene.height * zoom)) * COVER;
    const box = effect.getLocalBounds();
    const upright = uprightTransform(0, effect.scale.x * cover, effect.scale.y * cover);
    effect.rotation = upright.rotation;
    effect.skew.set(upright.skewX, upright.skewY);
    effect.scale.set(upright.scaleX, upright.scaleY);
    effect.pivot.set(box.x + (box.width / 2), box.y + (box.height / 2));
    effect.position.set(canvas.stage.pivot.x, canvas.stage.pivot.y);
  }
}

/** A copy of weather settings whose particles are drawn in the upright particle layer. */
function turnedConfig(config) {
  const layer = particleContainer();
  if (!layer) return config;
  standParticlesUp();
  const copy = foundry.utils.deepClone(config);
  for (const effect of copy.effects ?? []) {
    for (const stream of effect.particles ?? []) stream.container = layer;
  }
  return copy;
}

/** Start the weather again (the view was switched or turned), so particles take their new direction. */
function restartWeather() {
  const weather = canvas?.weather;
  if (!weather || !canvas.ready) return;
  weather.initializeEffects(lastConfig ?? CONFIG.weatherEffects[canvas.scene?.weather] ?? null);
}

/** Register the weather handling. Called once at init. */
export function registerTacticsWeather() {
  const WeatherEffects = foundry.canvas.layers.WeatherEffects;
  const initializeEffects = WeatherEffects.prototype.initializeEffects;
  WeatherEffects.prototype.initializeEffects = function(config) {
    lastConfig = config ?? null;
    let given = config;
    try {
      if (config?.effects && tacticsViewOn()) given = turnedConfig(config);
    } catch (error) {
      console.error("VÅR BORG | Turning weather particles failed", error);
    }
    const result = initializeEffects.call(this, given);
    try { standUp(); } catch (error) { console.error("VÅR BORG | Tactics weather failed", error); }
    return result;
  };
  // The view moved or zoomed: keep rain and snow over it.
  Hooks.on("canvasPan", () => { if (tacticsViewOn()) standUp(); });
  // The view was switched or turned: start the weather again.
  Hooks.on("varBorgTacticsView", restartWeather);
  Hooks.on("canvasTearDown", () => { lastConfig = null; particleLayer = null; });
}
