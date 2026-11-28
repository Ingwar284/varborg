/**
 * Ammunition after combat (rules 4.1 Weapon Traits, Expendable; GAPS 39).
 *
 * "For weapons with ammunition, roll the indicated die after a combat
 * encounter in which you used said ammunition." When a character shoots a
 * weapon with an expendable die during a combat (an attack, or the Fire
 * button), the weapon remembers that combat in its flags:
 *   firedIn   the id of the combat it last fired in
 * When the combat ends, the Dark Master's client rolls the ordinary
 * expendable roll (module/dice/expendable.mjs) for each such weapon, and
 * then loads every empty weapon with Reload again (playtest feedback,
 * 28 November 2026). The maths lives in module/rules/expendable.mjs.
 */

import { usesAmmunition, needsAmmoRoll, canReload } from "./rules/expendable.mjs";
import { rollExpendable } from "./dice/expendable.mjs";
import { turnState } from "./combat.mjs";

const SYSTEM = "var-borg";

/** Watch for Expendable buttons on ammunition cards. */
export function registerAmmunition() {
  Hooks.on("renderChatMessageHTML", addAmmunitionCardListeners);
}

/**
 * Remember that a weapon's ammunition was used in the running combat.
 * Only counts for a character who is in that combat.
 * @param {Actor} actor  The character shooting.
 * @param {Item} item    The weapon.
 */
export async function markFired(actor, item) {
  if (!usesAmmunition(item.system)) return;
  if (!turnState(actor).combatant) return;
  const combatId = game.combat.id;
  if (item.getFlag(SYSTEM, "firedIn") !== combatId) await item.setFlag(SYSTEM, "firedIn", combatId);
}

/**
 * When a combat ends (playtest feedback, GAPS 39 changed 28 November 2026):
 * each weapon whose ammunition was used in it rolls its expendable die by
 * itself, then every empty weapon with Reload is loaded again, unless its
 * ammunition ran out. Runs on the Dark Master's client only.
 * @param {Combat} combat  The combat that has just ended.
 */
export async function ammunitionAfterCombat(combat) {
  const actors = new Map();
  for (const combatant of combat.combatants) {
    const actor = combatant.actor;
    if (actor) actors.set(actor.uuid, actor);
  }
  for (const actor of actors.values()) {
    for (const item of actor.items.filter(item => item.type === "weapon")) {
      try {
        if (needsAmmoRoll(item.system, item.getFlag(SYSTEM, "firedIn"), combat.id)) {
          await item.unsetFlag(SYSTEM, "firedIn");
          await rollExpendable(actor, item);
        }
        if (canReload(item.system)) await item.update({ "system.loaded": true });
      } catch (error) {
        console.error(`VÅR BORG | Ammunition after combat failed for ${item.name}`, error);
      }
    }
  }
}

/**
 * An Expendable button on an ammunition card posted before the roll was
 * automatic (older chat messages). It works once: the weapon
 * forgets the combat when its die is rolled, which greys the button out.
 */
function addAmmunitionCardListeners(message, html) {
  for (const button of html.querySelectorAll("button[data-action='ammoRoll']")) {
    const { itemUuid, combatId } = button.dataset;
    const item = fromUuidSync(itemUuid);
    if (!item || !needsAmmoRoll(item.system, item.getFlag(SYSTEM, "firedIn"), combatId)) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", async () => {
      const current = await fromUuid(itemUuid);
      if (!current?.isOwner) {
        ui.notifications.warn(game.i18n.format("VARBORG.Defence.NotYours", { name: current?.parent?.name ?? "" }));
        return;
      }
      // Another client may have rolled it already.
      if (!needsAmmoRoll(current.system, current.getFlag(SYSTEM, "firedIn"), combatId)) {
        button.disabled = true;
        return;
      }
      button.disabled = true;
      await current.unsetFlag(SYSTEM, "firedIn");
      await rollExpendable(current.parent, current);
    });
  }
}
