/**
 * Groups VÅR BORG's entries in Game Settings → Configure Settings.
 *
 * Foundry shows a system's settings as one flat list: the buttons first,
 * then every setting in the order the code registered it. This sorts them
 * into labelled boxes instead. It only moves what Foundry has drawn; no
 * setting changes. A setting missing from GROUPS lands in "Other" at the
 * end, so a new setting is never lost.
 */

const SYSTEM = "var-borg";

/** The boxes, top to bottom, and the setting or button keys in each. */
const GROUPS = [
  { label: "VARBORG.SettingsGroups.Rules", keys: [
    "creationHelper", "playersImprove", "improvingGroup",
    "miseryMode", "omensPerMisery", "useWeather", "cardDraw"
  ] },
  { label: "VARBORG.SettingsGroups.Screen", keys: [
    "uiMood", "dialogueStage", "splashesForAll", "triumphSplash", "fortuneMenu"
  ] },
  { label: "VARBORG.SettingsGroups.Tokens", keys: [
    "tokenArt", "tokenArtFolder", "movementAnimations", "actionAnimations", "stackFan"
  ] },
  { label: "VARBORG.SettingsGroups.Map", keys: [
    "showReach", "showHoverDistance", "raisedGroundElevation", "terrainRelief"
  ] },
  { label: "VARBORG.SettingsGroups.Tactics", keys: [
    "tacticsView", "tacticsFigureDefault", "tacticsHeightScale",
    "tacticsWallHeight", "tacticsWallCutaway", "tacticsSmoothTurn", "tacticsFollowTurn"
  ] },
  { label: "VARBORG.SettingsGroups.World", keys: [
    "landingScene", "createLandingScene", "worldWikiUrl", "weatherPlaylists"
  ] },
  { label: "VARBORG.SettingsGroups.Upkeep", keys: [
    "importExamples", "refreshEffects", "localLinks"
  ] }
];

/** The key of one drawn entry: a button's data-key, or a field's name. */
function entryKey(group) {
  const full = group.querySelector("button[data-key]")?.dataset.key
    ?? group.querySelector(`[name^="${SYSTEM}."]`)?.getAttribute("name");
  return full?.startsWith(`${SYSTEM}.`) ? full.slice(SYSTEM.length + 1) : null;
}

function makeBox(label) {
  const box = document.createElement("fieldset");
  box.className = "vb-settings-group";
  const legend = document.createElement("legend");
  legend.textContent = game.i18n.localize(label);
  box.append(legend);
  return box;
}

/** Called from the init hook. */
export function registerSettingsLayout() {
  Hooks.on("renderSettingsConfig", (app, html) => {
    // Foundry names the game system's tab "system", not after its id.
    const section = html.querySelector('section[data-category="system"]');
    if (!section || section.querySelector(".vb-settings-group")) return;

    const entries = new Map();
    for (const group of section.querySelectorAll(":scope > .form-group")) {
      const key = entryKey(group);
      if (key) entries.set(key, group);
    }
    if (!entries.size) return;

    for (const { label, keys } of GROUPS) {
      const box = makeBox(label);
      for (const key of keys) {
        const group = entries.get(key);
        if (!group) continue; // Hidden from this user, e.g. a GM-only button.
        box.append(group);
        entries.delete(key);
      }
      if (box.children.length > 1) section.append(box);
    }

    if (entries.size) {
      const box = makeBox("VARBORG.SettingsGroups.Other");
      for (const group of entries.values()) box.append(group);
      section.append(box);
    }
  });
}
