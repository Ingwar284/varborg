/**
 * Rolls for the whole party, from the party sheet (PLAN step 91, step 3).
 * - Test for everyone: pick an ability and a DR; each member tests at
 *   once, with no dialogs (like the group Panic test, module/panic.mjs),
 *   and one card lists each result. The card only counts the results:
 *   there is no rule for a group success, so none is made up.
 * - Chance die for everyone: each member rolls their own Chance die card.
 * The Dark Master rolls for every member; a player only for the members
 * they own.
 */

import { ABILITIES } from "./rules/abilities.mjs";
import { DR_TABLE, DR_DEFAULT } from "./rules/test-roll.mjs";
import { partyTestDr, tierCounts } from "./rules/party.mjs";
import { rollQuietTest } from "./dice/ability-test.mjs";
import { rollChanceDie } from "./dice/chance-die.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";

const SYSTEM = "var-borg";
const CARD_TEMPLATE = "systems/var-borg/templates/chat/party-test-card.hbs";

/** The members this user may roll for. */
function rollers(party) {
  return party.system.memberActors.filter(actor => actor.isOwner);
}

/** The members to roll for, with a warning when there are none. */
function rollersOrWarn(party) {
  const actors = rollers(party);
  if (!actors.length) ui.notifications.warn(game.i18n.localize("VARBORG.Party.NoOneToRoll"));
  return actors;
}

/** Ask which ability and DR. Null if closed. */
async function askAbilityAndDr(party) {
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const abilities = ABILITIES.map(key => `<option value="${key}">${esc(i18n.localize(`VARBORG.Ability.${key}`))}</option>`).join("");
  const drs = DR_TABLE.map(dr => `<option value="${dr}"${dr === DR_DEFAULT ? " selected" : ""}>`
    + `${esc(i18n.format("VARBORG.Test.DROption", { dr, name: i18n.localize(`VARBORG.DR.${dr}`) }))}</option>`).join("");
  return foundry.applications.api.DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.format("VARBORG.Party.TestTitle", { party: party.name }), icon: "fa-solid fa-dice-d20" },
    position: { width: 340 },
    content: `<div class="form-group"><label>${esc(i18n.localize("VARBORG.Party.Ability"))}</label><select name="ability">${abilities}</select></div>`
      + `<div class="form-group"><label>${esc(i18n.localize("VARBORG.Test.DR"))}</label><select name="dr">${drs}</select></div>`
      + `<p class="hint">${esc(i18n.localize("VARBORG.Party.TestHint"))}</p>`,
    ok: { label: "VARBORG.Test.Roll", icon: "fa-solid fa-dice-d20" },
    rejectClose: false
  });
}

/**
 * Test for everyone: one ability and DR, every member at once, one card.
 * @param {Actor} party
 */
export async function rollPartyTest(party) {
  const i18n = game.i18n;
  if (!rollersOrWarn(party).length) return;
  const choice = await askAbilityAndDr(party);
  if (!choice || !ABILITIES.includes(choice.ability)) return;
  const ability = choice.ability;
  const dr = partyTestDr(choice.dr);
  const rows = [];
  const rolls = [];
  // Asked again after the dialog: a member may have left meanwhile.
  for (const actor of rollers(party)) {
    const test = await rollQuietTest(actor, ability, { dr });
    rolls.push(test.roll);
    rows.push({
      name: actor.name, img: actor.img, total: test.total, dr: test.dr,
      modeLabel: test.modeLabel, notes: test.notes, tier: test.tier,
      tierLabel: i18n.localize(`VARBORG.Tier.${test.tier}`)
    });
  }
  if (!rows.length) return;
  const abilityLabel = i18n.localize(`VARBORG.Ability.${ability}`);
  const counts = tierCounts(rows.map(row => row.tier)).map(({ tier, count }) => ({ tier, count, label: i18n.localize(`VARBORG.Tier.${tier}`) }));
  const content = await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, {
    title: i18n.format("VARBORG.Party.TestCardTitle", { ability: abilityLabel, dr }),
    rows,
    counts
  });
  await ChatMessage.create({
    speaker: { alias: party.name },
    flavor: i18n.format("VARBORG.Test.CardTitle", { ability: abilityLabel }),
    content,
    rolls,
    sound: CONFIG.sounds.dice,
    flags: { [SYSTEM]: { partyTest: true } }
  });
}

/**
 * Chance die for everyone: each member rolls their own Chance die card.
 * @param {Actor} party
 */
export async function rollPartyChance(party) {
  for (const actor of rollersOrWarn(party)) await rollChanceDie(actor);
}
