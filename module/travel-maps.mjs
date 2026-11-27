/**
 * The two baseline maps (designer's request, 23 November 2026; GAPS 342):
 * the Dusklands and the city of Emberglow, each a scene with a hex grid,
 * opened from the landing menu (module/landing.mjs).
 *
 * - Dusklands: one hex is 12 miles, about 20 hexes across the dashed
 *   circle (about 10 days of Trek). One hex is one phase of Trek, so the
 *   ruler on this map also says how many phases a stretch takes by Trek,
 *   Gallop and Cruise at today's speed (weather hazards change it).
 * - Emberglow: one hex is a street block of 100 yards, for moving round
 *   the streets; not tied to phases of travel.
 *
 * Two world settings name the scenes (any scene can be picked), and
 * "Create map scenes" in the settings makes both from the system's art.
 * A scene marked as the Dusklands kind (flags.var-borg.travelMap) gets the
 * travel ruler. On either map a Main menu button at the top takes this
 * user back to the landing scene. Players can open both maps. The maps
 * and the landing scene are black around the art and open with a
 * crosshatch transition. The maps open in the normal view, not the
 * tactics view, and have the standard scene settings (module/scene-defaults.mjs).
 */

import { METHODS, phasesToCross } from "./rules/travel.mjs";
import { travelSpeed } from "./rules/weather-effects.mjs";
import { currentWeather } from "./weather.mjs";
import { giveStandardSettings } from "./scene-defaults.mjs";
import { START_VIEW } from "./canvas/tactics-view.mjs";

const SYSTEM = "var-borg";
const FLAG = "travelMap";
const BACK_ID = "vb-map-back";

/**
 * The look of the system's own scenes (the two maps and the landing scene):
 * black around the art, and a crosshatch transition when they open
 * (designer's request, 23 November 2026).
 */
export const SCENE_LOOK = { color: "#000000", transition: "crosshatch" };

/** The two maps: their setting, art, size, and grid (GAPS 342). */
export const MAPS = {
  dusklands: {
    setting: "dusklandsMap",
    art: "systems/var-borg/assets/maps/dusklands.webp",
    // The art is 3497 × 2481; the dashed circle is about 2160 px across, so 20 hexes of 108 px.
    width: 3497,
    height: 2481,
    grid: { type: CONST.GRID_TYPES.HEXODDR, size: 108, distance: 12, units: "mi" }
  },
  emberglow: {
    setting: "emberglowMap",
    art: "systems/var-borg/assets/maps/emberglow.webp",
    // The art is 5793 × 8192, the city about 50 street blocks across, so hexes of 109 px.
    width: 5793,
    height: 8192,
    grid: { type: CONST.GRID_TYPES.HEXODDR, size: 109, distance: 100, units: "yd" }
  }
};

/** Set up the settings, the scene maker, the Main menu button and the ruler. Called at init. */
export function registerTravelMaps({ backToMenu, landingScene }) {
  for (const [kind, map] of Object.entries(MAPS)) {
    game.settings.register(SYSTEM, map.setting, {
      name: `VARBORG.Maps.${kind}.SettingName`,
      hint: `VARBORG.Maps.${kind}.SettingHint`,
      scope: "world",
      config: true,
      type: String,
      // Filled with the world's scenes once they are loaded (fillSceneChoices).
      choices: { "": "VARBORG.Landing.None" },
      default: ""
    });
  }

  /** The menu "window": it creates the scenes and opens nothing else. */
  class CreateMapScenes extends foundry.applications.api.ApplicationV2 {
    /** @override */
    async render() {
      await createMapScenes();
      return this;
    }
  }
  game.settings.registerMenu(SYSTEM, "createMapScenes", {
    name: "VARBORG.Maps.CreateMenuName",
    label: "VARBORG.Maps.CreateLabel",
    hint: "VARBORG.Maps.CreateHint",
    icon: "fa-solid fa-map",
    type: CreateMapScenes,
    restricted: true
  });

  Hooks.once("setup", fillSceneChoices);
  // Scenes made before the look was chosen get it once, if still at Foundry's defaults.
  Hooks.once("ready", async () => {
    await giveSceneLook([mapScene("dusklands"), mapScene("emberglow"), landingScene()]);
    // Maps made before the standard scene settings get them once (module/scene-defaults.mjs).
    await giveStandardSettings([mapScene("dusklands"), mapScene("emberglow")]);
    await openInNormalView([mapScene("dusklands"), mapScene("emberglow")]);
  });
  for (const hook of ["createScene", "deleteScene"]) Hooks.on(hook, fillSceneChoices);
  Hooks.on("updateScene", (scene, changes) => {
    if ("name" in changes) fillSceneChoices();
  });

  // The ruler classes are final once every module has set them at init.
  Hooks.once("setup", () => {
    CONFIG.Canvas.rulerClass = travelRuler(CONFIG.Canvas.rulerClass);
    CONFIG.Token.rulerClass = travelRuler(CONFIG.Token.rulerClass);
  });

  // The Main menu button on the maps.
  Hooks.on("canvasReady", () => showBackButton(backToMenu));
  Hooks.on("canvasTearDown", () => document.getElementById(BACK_ID)?.remove());
}

/** Offer every scene in the world for both map settings. */
function fillSceneChoices() {
  if (!game.scenes) return;
  const choices = { "": "VARBORG.Landing.None" };
  for (const scene of game.scenes.contents.sort((a, b) => a.name.localeCompare(b.name))) choices[scene.id] = scene.name;
  for (const map of Object.values(MAPS)) {
    const setting = game.settings.settings.get(`${SYSTEM}.${map.setting}`);
    if (setting) setting.choices = { ...choices };
  }
}

/** The scene set for a map, if any. */
export function mapScene(kind) {
  const id = game.settings.get(SYSTEM, MAPS[kind].setting);
  return id ? game.scenes.get(id) ?? null : null;
}

/** Open a map for this user only, or say that it is missing. */
export async function openMap(kind) {
  const scene = mapScene(kind);
  if (!scene) {
    ui.notifications.info(game.i18n.localize(`VARBORG.Maps.${kind}.Missing`));
    return;
  }
  await scene.view();
}

/** Make both map scenes from the system's art, and pick them. */
async function createMapScenes() {
  if (!game.user.isGM) return;
  const names = [];
  for (const [kind, map] of Object.entries(MAPS)) {
    const name = game.i18n.localize(`VARBORG.Maps.${kind}.SceneName`);
    const scene = await Scene.create({
      name,
      width: map.width,
      height: map.height,
      padding: 0.1,
      grid: { ...map.grid },
      // Without token vision, players see the map without a token of their own on it.
      tokenVision: false,
      navigation: false,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED },
      levels: [{ name, background: { src: map.art, color: SCENE_LOOK.color } }],
      transition: { type: SCENE_LOOK.transition },
      flags: { [SYSTEM]: { [FLAG]: kind, [START_VIEW]: "flat" } }
    });
    if (!scene) continue;
    await game.settings.set(SYSTEM, map.setting, scene.id);
    names.push(name);
  }
  if (names.length) ui.notifications.info(game.i18n.format("VARBORG.Maps.Created", { names: names.join(", ") }));
}

/**
 * Active Dark Master only: black around the art and the crosshatch
 * transition, for scenes still at Foundry's grey (#999999) or with no
 * transition. A colour or transition the Dark Master chose is kept.
 * @param {(Scene|null)[]} scenes
 */
async function giveSceneLook(scenes) {
  if (!game.user.isActiveGM) return;
  for (const scene of new Set(scenes.filter(Boolean))) {
    const level = scene.firstLevel ?? scene.levels.contents[0];
    // The colour may be a Color (it prints as "#999999") or a plain string.
    if (level && String(level.background.color).toLowerCase() === "#999999") {
      await level.update({ "background.color": SCENE_LOOK.color });
    }
    if (!scene.transition?.type) await scene.update({ "transition.type": SCENE_LOOK.transition });
  }
}

/**
 * Active Dark Master only: the maps open in the normal view, not the tactics
 * view (designer's request, 25 November 2026). Only for a map whose "Opens in"
 * was never chosen; a choice the Dark Master made is kept.
 * @param {(Scene|null)[]} scenes
 */
async function openInNormalView(scenes) {
  if (!game.user.isActiveGM) return;
  const updates = [];
  for (const scene of new Set(scenes.filter(Boolean))) {
    if (scene.getFlag(SYSTEM, START_VIEW) === undefined) {
      updates.push({ _id: scene.id, [`flags.${SYSTEM}.${START_VIEW}`]: "flat" });
    }
  }
  try {
    if (updates.length) await Scene.updateDocuments(updates);
  } catch (error) {
    console.error("VÅR BORG | Could not set the maps to open in the normal view", error);
  }
}

/** Which map the canvas shows now: "dusklands", "emberglow" or "". */
function shownMap() {
  const scene = canvas.ready ? canvas.scene : null;
  if (!scene) return "";
  for (const kind of Object.keys(MAPS)) {
    if (mapScene(kind)?.id === scene.id) return kind;
  }
  const flagged = scene.getFlag(SYSTEM, FLAG);
  return MAPS[flagged] ? flagged : "";
}

/* -------------------------------------------- */
/*  The Main menu button                         */
/* -------------------------------------------- */

/** On a map, a Main menu button at the top of the screen. */
function showBackButton(backToMenu) {
  document.getElementById(BACK_ID)?.remove();
  const kind = shownMap();
  if (!kind) return;
  const esc = foundry.utils.escapeHTML;
  const button = document.createElement("button");
  button.type = "button";
  button.id = BACK_ID;
  button.className = "vb-map-back";
  button.innerHTML = `<i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
    <span>${esc(game.i18n.localize("VARBORG.Maps.Back"))}</span>
    <em>${esc(game.i18n.localize(`VARBORG.Maps.${kind}.Scale`))}</em>`;
  button.addEventListener("click", () => backToMenu());
  document.body.append(button);
}

/* -------------------------------------------- */
/*  The travel ruler                             */
/* -------------------------------------------- */

/**
 * The ruler (and the token ruler) on the Dusklands map: after the miles,
 * the hexes and the phases by Trek, Gallop and Cruise at today's speed.
 * Elsewhere it is the ruler as before.
 */
function travelRuler(Base) {
  return class VarBorgTravelRuler extends Base {
    /** @override */
    _getWaypointLabelContext(waypoint, state) {
      const context = super._getWaypointLabelContext(waypoint, state);
      if (!context || shownMap() !== "dusklands") return context;
      const hexes = Math.round(waypoint.measurement?.spaces ?? 0);
      if (hexes <= 0) return context;
      const line = travelLine(hexes);
      // Foundry's label prints "{distance} {units}" (or the cost and its units): the line goes after them.
      context.units = `${context.units} · ${line}`;
      if (context.cost) context.cost.units = `${context.cost.units} · ${line}`;
      return context;
    }
  };
}

/** "3 hexes: Trek 3, Gallop 2, Cruise 1 phases". */
function travelLine(hexes) {
  const i18n = game.i18n;
  const { hazard } = currentWeather();
  const phases = Object.entries(METHODS).map(([method, speed]) => {
    const count = phasesToCross(hexes, travelSpeed(speed, hazard));
    return `${i18n.localize(`VARBORG.Travel.Method.${method}`)} ${Number.isFinite(count) ? count : "∞"}`;
  }).join(", ");
  return i18n.format(hexes === 1 ? "VARBORG.Maps.RulerOne" : "VARBORG.Maps.RulerMany", { hexes, phases });
}
