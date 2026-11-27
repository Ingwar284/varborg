/**
 * The standard settings for a new scene (designer's request, 25 November 2026).
 *
 * A scene made in this world starts with:
 * - Follows today's weather on (flags.var-borg.followWeather, module/scene-weather.mjs);
 * - Global Illumination on (environment.globalLight.enabled);
 * - Global Illumination threshold 0.5 (environment.globalLight.darkness.max):
 *   the scene is lit everywhere while its darkness is 0.5 or less;
 * - Darkness follows the time of day on (flags.var-borg.followTimeOfDay,
 *   module/scene-darkness.mjs).
 *
 * Only what the new scene does not already say is filled in, so a scene
 * imported from a compendium or a file, or duplicated, keeps its own
 * settings. Each can be changed afterwards in Scene Configuration.
 *
 * The Dusklands and Emberglow maps made before this change are switched
 * over once (giveStandardSettings, from module/travel-maps.mjs). A scene that
 * has had the standard settings is marked (flags.var-borg.standardSettings),
 * so a later change by hand is kept.
 */

const SYSTEM = "var-borg";
const MARK = "standardSettings";

/** The defaults, as paths into the scene's data. */
const SCENE_DEFAULTS = {
  [`flags.${SYSTEM}.followWeather`]: true,
  "environment.globalLight.enabled": true,
  "environment.globalLight.darkness.max": 0.5,
  [`flags.${SYSTEM}.followTimeOfDay`]: true
};

/** Set up the defaults. Called at init. */
export function registerSceneDefaults() {
  Hooks.on("preCreateScene", (scene, data) => {
    const changes = { [`flags.${SYSTEM}.${MARK}`]: true };
    for (const [path, value] of Object.entries(SCENE_DEFAULTS)) {
      if (foundry.utils.getProperty(data, path) === undefined) changes[path] = value;
    }
    scene.updateSource(changes);
  });
}

/**
 * Active Dark Master only: give these scenes the standard settings, once.
 * A scene already marked is left as it is.
 * @param {(Scene|null)[]} scenes
 */
export async function giveStandardSettings(scenes) {
  if (!game.user.isActiveGM) return;
  const updates = [];
  for (const scene of new Set(scenes.filter(Boolean))) {
    if (scene.getFlag(SYSTEM, MARK)) continue;
    updates.push({ _id: scene.id, ...SCENE_DEFAULTS, [`flags.${SYSTEM}.${MARK}`]: true });
  }
  try {
    if (updates.length) await Scene.updateDocuments(updates);
  } catch (error) {
    console.error("VÅR BORG | Could not give the maps the standard scene settings", error);
  }
}
