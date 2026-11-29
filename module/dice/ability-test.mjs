/**
 * Ability tests in Foundry (rules 3.2 and 3.3).
 *
 * Opens a dialog (DR, Boon, Bane, aid), rolls the dice with Foundry, lets
 * module/rules/test-roll.mjs decide the outcome, and posts a chat card.
 * Armour and Encumbered are added on their own (module/rules/test-modifiers.mjs),
 * and so is Fatigued (module/rules/conditions.mjs). Situational Bane from
 * other conditions is shown as a reminder (GAPS 75). The Panic results
 * Adrenaline Rush and Rattled give Boon or Bane and are then used up
 * (GAPS 80). Injuries from the Table of Agony count too (GAPS 88).
 * Fortune (rule 3.9): the dialog can buy a Boon or Bane, and the card gets
 * Fortune buttons (module/fortune.mjs). A test another feature starts (a
 * wound, Panic, persistent damage...) passes a follow-up: what the result
 * leads to, worked out by a handler that feature registers. The handler runs
 * when the test is rolled and again whenever Fortune changes the result; it
 * undoes what no longer applies and does what now applies, or offers a
 * button for what cannot be undone, and returns the lines for the card
 * (GAPS 359).
 * All the maths lives in the rules files; this file only asks, rolls and shows.
 */

import { useUpNextRoll as useUpNextRollBuffs } from "../outcomes.mjs";
import {
  DR_TABLE, DR_DEFAULT, MODE,
  tallyBoonsAndBanes, diceFormula, aidModifier, resolveTest
} from "../rules/test-roll.mjs";
import { carrying } from "../rules/carrying.mjs";
import { wornArmour, testModifiers, modifiedDr } from "../rules/test-modifiers.mjs";
import { testConditions, totalModifiers, carryingWithConditions } from "../rules/conditions.mjs";
import { CARD, softenTier } from "../rules/fortune.mjs";
import { conditionsOf, conditionNotes, reminderNotes } from "../conditions.mjs";
import { useUpNextTest } from "../panic.mjs";
import { newFortuneData, fortuneFlags, fortuneSection, fortuneFields, payDialogFortune } from "../fortune.mjs";
import { itemRollMods, itemReminderNotes, itemOptionalMods, optionalEffectsField, tickedMods } from "../effects.mjs";
import { cappedArmourDr, masteredArmourDr } from "../rules/item-effects.mjs";
import { VB_DIALOG_CLASSES, rollInput } from "../dialog.mjs";

const { DialogV2 } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;

const DIALOG_TEMPLATE = "systems/var-borg/templates/dice/ability-test-dialog.hbs";
const CARD_TEMPLATE = "systems/var-borg/templates/chat/test-card.hbs";

/**
 * Ask for the test's options, roll it and post the chat card.
 * @param {Actor} actor     The character making the test.
 * @param {string} ability  One of ABILITIES, such as "strength".
 * @param {object} [options]
 * @param {number} [options.dr]       The DR the dialog starts at (12 if not given).
 * @param {string} [options.purpose]  What the test is for, shown on the dialog and card.
 * @param {boolean} [options.fortune] Put Fortune buttons on the card (tests from the sheet).
 * @param {boolean} [options.boon]    Start with the Boon box ticked (such as a driving Triumph's Boon).
 * @param {boolean} [options.bane]    Start with the Bane box ticked (such as an Encumbered vehicle's driving test).
 * @param {string} [options.kind]     The feature's own kind of roll for item effects, such as "panic" or "driving" (PLAN step 49c).
 * @param {object} [options.followUp] What the result leads to: {kind, ...} with kind a registered
 *   follow-up (registerTestFollowUp). Plain data only: it is kept on the card. Turns Fortune on.
 * @returns {Promise<object|null>}    The rules result (with its tier and the card), or null if closed.
 */
export async function rollAbilityTest(actor, ability, { dr: startDr = DR_DEFAULT, purpose = null, fortune = false, boon = false, bane = false, kind = null, followUp = null } = {}) {
  if (followUp) fortune = true;
  const abilityLabel = game.i18n.localize(`VARBORG.Ability.${ability}`);
  const automatic = actorTestModifiers(actor, ability);
  const { conditions, fatigue } = conditionsOf(actor);
  // Item effects count like conditions (PLAN step 49c).
  const effectContext = { roll: kind ? ["test", kind] : "test", ability };
  const conditionMods = [...testConditions(conditions, fatigue, ability), ...itemRollMods(actor, effectContext)];
  const reminders = [...reminderNotes(actor, "test"), ...itemReminderNotes(actor, effectContext)];
  // Item effects for the player to tick when they apply (PLAN step 49d).
  const optional = itemOptionalMods(actor, effectContext);
  const options = await askTestOptions(actor, abilityLabel, automatic, conditionNotes(conditionMods), reminders, startDr, purpose, boon, bane,
    await optionalEffectsField(optional));
  if (!options) return null;
  const allMods = [...conditionMods, ...tickedMods(optional, options.data)];
  const fromConditions = totalModifiers(allMods);
  const notes = conditionNotes(allMods);
  // A Boon or Bane bought with Fortune is paid before rolling (rule 3.9).
  const paid = await payDialogFortune(actor, options.data);
  if (!paid) return null;

  const { boons, banes, mode } = tallyBoonsAndBanes({
    boonFlags: [options.boon, paid.boon],
    baneFlags: [options.bane, paid.bane, automatic.encumberedBane],
    counts: [fromConditions]
  });
  const aid = aidModifier(options.aidSuccesses, options.aidFailures);
  const abilityScore = actor.system.abilities[ability];
  const dr = modifiedDr(options.dr, automatic.armourDr + fromConditions.dr);
  const title = game.i18n.format("VARBORG.Test.CardTitle", { ability: abilityLabel });

  // Everything the card needs that Fortune cannot change.
  const inputs = {
    formula: `${diceFormula(mode)} + @ability + @aid`,
    rollData: { ability: abilityScore, aid },
    mode, abilityScore, aid, dr,
    // The ability, for feats that work on one (Savage Strength, step 50b2).
    ability,
    followUp,
    context: {
      title,
      purpose,
      modeLabel: modeLabel(mode, boons, banes),
      ability: signed(abilityScore),
      abilityLabel,
      aid: aid === 0 ? null : signed(aid),
      drNote: automatic.armourDr ? game.i18n.format("VARBORG.Test.ArmourDRNote", {
        dr: options.dr, armour: signed(automatic.armourDr), name: automatic.armourName
      }) : null,
      encumberedNote: automatic.encumberedBane ? game.i18n.localize("VARBORG.Test.EncumberedBane") : null,
      conditionNotes: [...notes, paid.note].filter(Boolean)
    }
  };

  const roll = await new Roll(inputs.formula, inputs.rollData).evaluate();
  const data = newFortuneData(CARD.TEST, actor, inputs, { dice: diceOf(roll) });
  await workOutFollowUp(actor, data);
  const { content, result } = await renderTestCard(data, fortune);

  const message = await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: title,
    content,
    flags: fortune ? fortuneFlags(data) : {}
  });
  await useUpNextTest(actor);
  // "Next roll only" buffs are used up (GAPS 235).
  await useUpNextRollBuffs(actor, ["test"]);
  // The card too, for features that add to it (the wound test, streamlining review S9).
  return { ...result, message };
}

/**
 * A test with no dialog and no card of its own (the group Panic test,
 * playtest feedback): the usual DR, no Boon or Bane chosen, no aid. The
 * automatic modifiers still count: armour, Encumbered, conditions and item
 * effects, such as In Darkness or Adrenaline Rush.
 * @param {Actor} actor
 * @param {string} ability
 * @param {object} [options]
 * @param {number} [options.dr]
 * @param {string} [options.kind]  The feature's kind of roll for item effects, such as "panic".
 * @returns {Promise<{tier: string, total: number, dr: number, natural: number|null, modeLabel: string, notes: string[], roll: Roll}>}
 */
export async function rollQuietTest(actor, ability, { dr: baseDr = DR_DEFAULT, kind = null } = {}) {
  const automatic = actorTestModifiers(actor, ability);
  const { conditions, fatigue } = conditionsOf(actor);
  const effectContext = { roll: kind ? ["test", kind] : "test", ability };
  const mods = [...testConditions(conditions, fatigue, ability), ...itemRollMods(actor, effectContext)];
  const fromConditions = totalModifiers(mods);
  const { boons, banes, mode } = tallyBoonsAndBanes({
    baneFlags: [automatic.encumberedBane],
    counts: [fromConditions]
  });
  const abilityScore = actor.system.abilities[ability];
  const dr = modifiedDr(baseDr, automatic.armourDr + fromConditions.dr);
  const roll = await new Roll(`${diceFormula(mode)} + @ability`, { ability: abilityScore }).evaluate();
  const rules = resolveTest({ dice: diceOf(roll).map(die => die.value), mode, ability: abilityScore, dr, aid: 0, flipped: false });
  const notes = [...conditionNotes(mods)];
  if (automatic.encumberedBane) notes.push(game.i18n.localize("VARBORG.Test.EncumberedBane"));
  const usedUp = await useUpNextTest(actor, { quiet: true });
  if (usedUp) notes.push(usedUp);
  await useUpNextRollBuffs(actor, ["test"]);
  return { tier: rules.tier, total: rules.total, dr, natural: rules.natural ?? null, modeLabel: modeLabel(mode, boons, banes), notes, roll };
}

/**
 * Work a test card out again after Fortune was burned on it: new dice for a
 * reroll, or the same dice with a softened tier. A plain test changes
 * nothing else. Registered with module/fortune.mjs.
 * @returns {Promise<{content: string, rolls: Roll[]}>}
 */
export async function settleTestCard(actor, data, message = null) {
  const rolls = [];
  if (!data.state.dice) {
    const roll = await new Roll(data.inputs.formula, data.inputs.rollData).evaluate();
    rolls.push(roll);
    data.state.dice = diceOf(roll);
  }
  await workOutFollowUp(actor, data, message);
  const { content } = await renderTestCard(data, true);
  return { content, rolls };
}

/* -------------------------------------------- */
/*  Follow-ups (GAPS 359)                        */
/* -------------------------------------------- */

/** kind → async (actor, followUp, {from, to, message}) => trusted HTML for the card. */
const FOLLOW_UPS = {};

/** kind → async (actor, followUp, tier, {message, value}) => HTML to add to the card, or nothing. */
const FOLLOW_UP_ACTS = {};

/**
 * Register what a feature's test leads to. Called from the feature's
 * register function at init.
 *
 * The handler gets the test's tier before (`from`, null when first rolled)
 * and now (`to`). It undoes what `from` did that `to` does not, does what
 * `to` does, and returns the HTML for the card (escape any text it puts in).
 * What cannot be undone it offers as a button instead; pressing it should
 * set the card's "followUpDone" flag, which ends Fortune on the card.
 * It may keep what it needs to undo in `followUp` (plain data): the card
 * saves it. It runs on the client that rolls, or that works the card out
 * again after a Fortune spend (the Dark Master's when the spender may not
 * change the card).
 * @param {string} kind
 * @param {Function} handler
 * @param {Function} [act]  What a followUpButton on the card does: it gets the
 *   final tier and the button's value, and may return HTML to add to the card.
 */
export function registerTestFollowUp(kind, handler, act = null) {
  FOLLOW_UPS[kind] = handler;
  if (act) FOLLOW_UP_ACTS[kind] = act;
}

/**
 * A button for what a test leads to that cannot be undone (GAPS 359). Its
 * press runs the follow-up's act and ends Fortune on the card.
 * @param {string} label  Plain text.
 * @param {object} [options]
 * @param {string} [options.icon]
 * @param {string} [options.value]  Passed to the act, such as "buy" or "sell".
 * @returns {string}  HTML.
 */
export function followUpButton(label, { icon = "fa-solid fa-forward", value = "" } = {}) {
  const esc = foundry.utils.escapeHTML;
  return `<button type="button" data-action="testFollowUp" data-value="${esc(value)}"><i class="${icon}"></i> ${esc(label)}</button>`;
}

/** Watch the follow-up buttons on test cards. Called once at init. */
export function registerTestFollowUpButtons() {
  Hooks.on("renderChatMessageHTML", addFollowUpListeners);
}

function addFollowUpListeners(message, html) {
  const buttons = [...html.querySelectorAll("button[data-action='testFollowUp']")];
  if (!buttons.length) return;
  if (message.getFlag("var-borg", "followUpDone")) {
    for (const button of buttons) button.disabled = true;
    return;
  }
  for (const button of buttons) {
    button.addEventListener("click", async () => {
      const data = message.getFlag("var-borg", "fortune");
      const act = FOLLOW_UP_ACTS[data?.inputs?.followUp?.kind];
      const actor = data ? await fromUuid(data.actorUuid) : null;
      if (!act || !actor) return;
      if (!actor.isOwner) {
        ui.notifications.warn(game.i18n.format("VARBORG.Defence.NotYours", { name: actor.name }));
        return;
      }
      // The card's author (who rolled) or the Dark Master records it.
      if (!message.isOwner) {
        ui.notifications.warn(game.i18n.localize("VARBORG.Test.NotYourCard"));
        return;
      }
      for (const other of buttons) other.disabled = true;
      await message.setFlag("var-borg", "followUpDone", true);
      const added = await act(actor, data.inputs.followUp, data.state.tier, { message, value: button.dataset.value });
      if (added) {
        const content = message.content.replace(/<\/div>\s*$/, `${added}</div>`);
        await message.update({ content: content === message.content ? message.content + added : content });
      }
    });
  }
}

/** Run the card's follow-up when its tier is new. */
async function workOutFollowUp(actor, data, message = null) {
  const handler = FOLLOW_UPS[data.inputs.followUp?.kind];
  if (!handler) return;
  const { tier } = finalResult(data);
  if (tier === data.state.followTier) return;
  data.state.followHtml = await handler(actor, data.inputs.followUp, { from: data.state.followTier ?? null, to: tier, message });
  data.state.followTier = tier;
}

/** The rules result with Fortune's softening and Human Ingenuity applied. */
function finalResult({ inputs, state }) {
  const rules = resolveTest({
    dice: state.dice.map(die => die.value), mode: inputs.mode, ability: inputs.abilityScore, dr: inputs.dr, aid: inputs.aid,
    flipped: Boolean(state.flipped)
  });
  // Human Ingenuity turns a failed test into a Success (GAPS 198).
  const softened = fortuneTier(rules.tier, state.softened);
  return { ...rules, tier: state.succeeded && ["failure", "ruin"].includes(softened) ? "success" : softened, rules };
}

/**
 * The test card from its stored inputs and dice.
 * @returns {Promise<{content: string, result: object}>} result.tier is the final tier.
 */
async function renderTestCard(data, withFortune) {
  const { inputs, state } = data;
  const { rules, ...result } = finalResult(data);
  state.tier = result.tier;
  const content = await renderTemplate(CARD_TEMPLATE, {
    ...inputs.context,
    dice: state.dice,
    kept: result.kept,
    total: result.total,
    dr: inputs.dr,
    tier: result.tier,
    tierLabel: game.i18n.localize(`VARBORG.Tier.${result.tier}`),
    naturalNote: naturalNote(rules),
    followUp: state.followHtml ?? "",
    fortune: withFortune ? await fortuneSection(data, { tier: result.tier, natural: rules.natural }) : null
  });
  return { content, result };
}

/** The d20s as the card shows them: each value, and whether it was kept. */
export function diceOf(roll) {
  return roll.dice[0].results.map(r => ({ value: r.result, kept: r.active }));
}

/** The tier after Fortune: Triumph → Success, Ruin → Failure when softened. */
export function fortuneTier(tier, softened) {
  return softened ? softenTier(tier) ?? tier : tier;
}

/**
 * What the character's worn armour and load do to a test of this ability.
 * The Encumbered condition counts like a heavy load.
 * @param {Actor} actor
 * @param {string} ability
 * @returns {{armourDr: number, armourName: string|null, encumberedBane: boolean}}
 */
export function actorTestModifiers(actor, ability) {
  const items = actor.items.map(item => ({ id: item.id, type: item.type, ...item.system }));
  const armour = wornArmour(items);
  const { state } = carrying(items, actor.system.abilities.toughness, actor.system.statBonuses);
  const carryingState = carryingWithConditions(actor.statuses, state);
  const modifiers = testModifiers({ ability, armour, carryingState });
  // Armoured Paragon: at most +2 DR from armour on Agility tests (step 50b2).
  modifiers.armourDr = cappedArmourDr(modifiers.armourDr, actor.system.statBonuses?.armourAgilityMax);
  // Armour mastery: no Agility penalty from armour up to t3 (step 51a).
  modifiers.armourDr = masteredArmourDr(modifiers.armourDr, armour?.originalTier ?? 0, actor.system.statBonuses?.armourPenaltyMaxTier);
  return { ...modifiers, armourName: armour ? actor.items.get(armour.id)?.name ?? null : null };
}

/**
 * The test dialog. Returns the chosen options, or null if it was closed.
 * @param {Actor} actor               The character, for its Fortune.
 * @param {string} abilityLabel
 * @param {{armourDr: number, armourName: string|null, encumberedBane: boolean}} automatic
 *   The armour and Encumbered modifiers, shown so the player knows they apply.
 * @param {string[]} conditionNotes  Conditions added for you, such as "Fatigued 1: +2 DR".
 * @param {string[]} reminders       Situational Bane for the player to judge.
 * @param {number} startDr            The DR selected when the dialog opens.
 * @param {string|null} purpose       What the test is for, if anything.
 * @param {boolean} boon              Start with Boon ticked.
 * @param {boolean} bane              Start with Bane ticked.
 * @param {string} optionalEffects   The item effects' boxes (optionalEffectsField), or "".
 * @returns {Promise<{dr: number, boon: boolean, bane: boolean, aidSuccesses: number, aidFailures: number, data: object}|null>}
 *   data is the whole form, for the Fortune boxes.
 */
async function askTestOptions(actor, abilityLabel, automatic, conditionNotes = [], reminders = [], startDr = DR_DEFAULT, purpose = null, boon = false, bane = false, optionalEffects = "") {
  const content = await renderTemplate(DIALOG_TEMPLATE, {
    drs: DR_TABLE.map(dr => ({
      value: dr,
      label: game.i18n.format("VARBORG.Test.DROption", { dr, name: game.i18n.localize(`VARBORG.DR.${dr}`) }),
      selected: dr === startDr
    })),
    armourNote: automatic.armourDr ? game.i18n.format("VARBORG.Test.ArmourDialogNote", {
      armour: signed(automatic.armourDr), name: automatic.armourName
    }) : null,
    encumberedNote: automatic.encumberedBane ? game.i18n.localize("VARBORG.Test.EncumberedBane") : null,
    conditionNotes,
    reminders,
    optionalEffects,
    purpose,
    boon,
    bane,
    fortuneFields: await fortuneFields(actor, "test")
  });

  // The DR is the choice of an ability test: it opens unless the DR menu is not offered (Phase C).
  const data = await rollInput({
    classes: VB_DIALOG_CLASSES,
    window: { title: game.i18n.format("VARBORG.Test.DialogTitle", { ability: abilityLabel }) },
    content,
    ok: { label: "VARBORG.Test.Roll", icon: "fa-solid fa-dice-d20" },
    rejectClose: false
  }, { drIsChoice: true });
  if (!data) return null;

  return {
    dr: Number(data.dr),
    boon: Boolean(data.boon),
    bane: Boolean(data.bane),
    aidSuccesses: wholeCount(data.aidSuccesses),
    aidFailures: wholeCount(data.aidFailures),
    data
  };
}

/** An empty or odd number field counts as 0. */
export function wholeCount(value) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** "+2", "0" or "−1" for the card. */
export function signed(number) {
  if (number > 0) return `+${number}`;
  if (number < 0) return `−${Math.abs(number)}`;
  return "0";
}

/** "Boon", "Bane", "Boon and Bane cancel" or nothing. */
export function modeLabel(mode, boons, banes) {
  if (mode === MODE.BOON) return game.i18n.localize("VARBORG.Test.Boon");
  if (mode === MODE.BANE) return game.i18n.localize("VARBORG.Test.Bane");
  if (boons > 0 && banes > 0) return game.i18n.localize("VARBORG.Test.Cancelled");
  return null;
}

/** The line explaining a natural 20 or 1, or nothing. */
export function naturalNote(result) {
  if (!result.natural) return null;
  const moved = result.tier !== result.baseTier;
  const key = result.natural === 20
    ? (moved ? "Natural20Up" : "Natural20")
    : (moved ? "Natural1Down" : "Natural1");
  return game.i18n.format(`VARBORG.Test.${key}`, {
    from: game.i18n.localize(`VARBORG.Tier.${result.baseTier}`),
    to: game.i18n.localize(`VARBORG.Tier.${result.tier}`)
  });
}
