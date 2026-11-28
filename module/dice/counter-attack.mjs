/**
 * The counter-attack (rules 3.4 Defending: "Triumph You dodge and can react
 * with an attack"; playtest feedback, GAPS 354). A character's defence card
 * with a Triumph against a foe's attack has a Counter-attack button: the
 * player picks a weapon (an equipped one first), the attacking foe becomes
 * the target, and the usual attack dialog and card follow. Off the
 * character's own turn the attack spends the reaction (↻) and does not
 * count toward the multiple-attack Bane, as any reaction attack
 * (module/dice/attack.mjs).
 */

import { rollAttack } from "./attack.mjs";
import { VB_DIALOG_CLASSES } from "../dialog.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Strike back at the foe that was dodged.
 * @param {Actor} actor     The defending character.
 * @param {string} foeUuid  The attacking foe.
 * @returns {Promise<boolean>}  True once the attack card is posted.
 */
export async function counterAttack(actor, foeUuid) {
  const i18n = game.i18n;
  const foe = await fromUuid(foeUuid);
  const token = foe?.token?.object ?? foe?.getActiveTokens?.()[0] ?? null;
  if (!token || token.scene !== canvas?.scene) {
    ui.notifications.warn(i18n.localize("VARBORG.Defence.CounterNoToken"));
    return false;
  }
  const weapon = await pickWeapon(actor);
  if (!weapon) return false;
  // The attacker is the one target, so the attack card and its conditions are about it.
  canvas.tokens.setTargets([token.id], { mode: "replace" });
  return Boolean(await rollAttack(actor, weapon));
}

/**
 * The weapon to strike back with: the only one, or the player's choice
 * (equipped weapons first). Null when there is none or the player cancels.
 * @param {Actor} actor
 * @returns {Promise<Item|null>}
 */
async function pickWeapon(actor) {
  const i18n = game.i18n;
  const weapons = (actor.itemTypes.weapon ?? [])
    .filter(item => !item.system.destroyed)
    .toSorted((a, b) => Number(b.system.equipped) - Number(a.system.equipped) || a.sort - b.sort);
  if (!weapons.length) {
    ui.notifications.warn(i18n.format("VARBORG.Defence.CounterNoWeapon", { name: actor.name }));
    return null;
  }
  if (weapons.length === 1) return weapons[0];
  const escape = foundry.utils.escapeHTML;
  const options = weapons.map(item => `<option value="${item.id}">${escape(item.name)} (${escape(String(item.system.damage ?? ""))})${item.system.equipped ? ` · ${i18n.localize("VARBORG.Item.Equipped")}` : ""}</option>`).join("");
  const chosen = await DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.format("VARBORG.Defence.CounterTitle", { name: actor.name }) },
    content: `<div class="form-group"><label for="var-borg-counter-weapon">${i18n.localize("VARBORG.Defence.CounterPick")}</label><select id="var-borg-counter-weapon" name="weapon">${options}</select></div>`,
    ok: { label: "VARBORG.Defence.CounterAttack", icon: "fa-solid fa-khanda" },
    rejectClose: false
  });
  if (!chosen) return null;
  return weapons.find(item => item.id === chosen.weapon) ?? weapons[0];
}
