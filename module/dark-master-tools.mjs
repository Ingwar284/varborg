/**
 * The Dark Master tools: a button at the foot of the leftmost control
 * column, seen by the Dark Master only, whose menu holds the tools no
 * player uses (module/canvas/side-menus.mjs):
 * - Group Panic test (module/panic.mjs),
 * - Build encounter (module/encounters.mjs),
 * - Roll treasure (module/treasure.mjs).
 */

import { addSideMenu } from "./canvas/side-menus.mjs";
import { rollGroupPanic } from "./panic.mjs";
import { toggleEncounterBuilder } from "./encounters.mjs";
import { openTreasureDialog } from "./treasure.mjs";

/** Add the Dark Master tools button. Called once at init. */
export function registerDarkMasterTools() {
  addSideMenu({
    id: "dark-master",
    icon: "fa-solid fa-book-skull",
    label: "VARBORG.DarkMasterTools.Button",
    gmOnly: true,
    labels: true,
    items: [
      { id: "group-panic", icon: "fa-solid fa-face-dizzy", label: "VARBORG.DarkMasterTools.GroupPanic", run: () => rollGroupPanic() },
      { id: "encounter", icon: "fa-solid fa-skull-crossbones", label: "VARBORG.DarkMasterTools.Encounter", run: () => toggleEncounterBuilder() },
      { id: "treasure", icon: "fa-solid fa-gem", label: "VARBORG.DarkMasterTools.Treasure", run: () => openTreasureDialog() }
    ]
  });
}
