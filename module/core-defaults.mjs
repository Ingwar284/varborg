/**
 * VÅR BORG's standard Foundry core settings (designer request, 22 November
 * 2026).
 *
 * - They are the defaults: where no one has chosen, Foundry uses them, and
 *   "Reset to default" in Configure Settings goes back to them.
 * - They are applied once to worlds and players who already chose
 *   otherwise: world settings by the Dark Master's computer, a player's own
 *   settings by theirs. After that, anyone may change them again.
 *
 * To add or change a standard: edit CORE_DEFAULTS and raise
 * CORE_DEFAULTS_VERSION by 1, so it is applied once more.
 */

const SYSTEM = "var-borg";
const WORLD_APPLIED = "coreDefaultsWorld";
const CLIENT_APPLIED = "coreDefaultsClient";

/** Raise by 1 whenever CORE_DEFAULTS changes. */
export const CORE_DEFAULTS_VERSION = 1;

/** Core setting key → VÅR BORG's standard value. */
export const CORE_DEFAULTS = {
  // Dynamic Token Ring: the etched VÅR BORG ring (module/token-art.mjs).
  dynamicTokenRing: "varBorgEtched",
  // Pan to Token Speaker: off.
  chatBubblesPan: false,
  // Left-Click to Release Objects: on.
  leftClickRelease: true,
  // Automatic Token Rotation: off.
  tokenAutoRotate: false,
  // Grid Diagonals: Alternating (1/2/1), the rules' diagonals (rules 3.7).
  gridDiagonals: 4
};

/** Called from the init hook. */
export function registerCoreDefaults() {
  game.settings.register(SYSTEM, WORLD_APPLIED, { scope: "world", config: false, type: Number, default: 0 });
  game.settings.register(SYSTEM, CLIENT_APPLIED, { scope: "client", config: false, type: Number, default: 0 });
  // Core settings are registered after init and read after setup.
  Hooks.once("setup", setDefaults);
  Hooks.once("ready", applyOnce);
}

/** Make the standards Foundry's defaults. */
function setDefaults() {
  for (const [key, value] of Object.entries(CORE_DEFAULTS)) {
    const setting = game.settings.settings.get(`core.${key}`);
    if (!setting) continue;
    setting.default = value;
    if (setting.type instanceof foundry.data.fields.DataField) setting.type.initial = value;
  }
}

/** Apply the standards once where someone chose otherwise. */
async function applyOnce() {
  const changed = [];
  const apply = async scope => {
    for (const [key, value] of Object.entries(CORE_DEFAULTS)) {
      const setting = game.settings.settings.get(`core.${key}`);
      if (setting?.scope !== scope) continue;
      if (game.settings.get("core", key) === value) continue;
      await game.settings.set("core", key, value);
      changed.push(setting);
    }
  };
  try {
    if (game.user.isActiveGM && game.settings.get(SYSTEM, WORLD_APPLIED) < CORE_DEFAULTS_VERSION) {
      await apply("world");
      await game.settings.set(SYSTEM, WORLD_APPLIED, CORE_DEFAULTS_VERSION);
    }
    if (game.settings.get(SYSTEM, CLIENT_APPLIED) < CORE_DEFAULTS_VERSION) {
      await apply("client");
      await game.settings.set(SYSTEM, CLIENT_APPLIED, CORE_DEFAULTS_VERSION);
    }
  } catch (error) {
    console.error("VÅR BORG | Could not apply the standard core settings", error);
  }
  if (changed.some(setting => setting.requiresReload)) {
    ui.notifications.info(game.i18n.localize("VARBORG.CoreDefaults.Reload"), { permanent: true });
  }
}
