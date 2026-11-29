/**
 * The random character generator (step 54c, GAPS 256): the baseline way
 * to make a character. One button on the character sheet makes a fully new
 * character (step 54f): it wipes the old one, name included (only the
 * portrait and token image stay), rolls starting Fortune again, then rolls
 * every step of rules 2.1:
 * 1. Abilities: 3d6 for each ability (rules 2.2, Roll individually).
 * 2. Ancestry, each equally likely (those marked "half" half as likely,
 *    GAPS 327), a name from that ancestry's name tables
 *    (GAPS 258), and one ancestry feat of that ancestry.
 * 3. Background: d100 on the Backgrounds table (rules 2.4), which rolls
 *    its wealth and adds its keepsake.
 * 4. Class, each equally likely, with its class feature and class power,
 *    and one learnable spell (cost 3 or less, no rituals) if it has a list.
 * 5. Starting equipment (rules 2.6), taking the rolled carrying item.
 * 6. Details: the four rules 2.7 tables.
 * No difficulty feat is taken.
 *
 * Everything goes on one chat card, a section per step, with all the dice
 * rolled (step 54e).
 *
 * Ancestries, classes, feats and spells come from the world's Items and
 * every Item compendium, like the Creation Helper's lists.
 */

import { isStartingWeapon } from "./rules/starting-weapons.mjs";
import { ROLL_SUM_FORMULA, scoresFromSums, learnableSpells } from "./rules/creation.mjs";
import { ABILITIES } from "./rules/abilities.mjs";
import { belongsTo } from "./rules/feats.mjs";
import { pickRandom, pickWeighted, chanceWeight, uniqueByName } from "./rules/random.mjs";
import { signed } from "./dice/ability-test.mjs";
import { addOrigin } from "./origins.mjs";
import {
  gatherSources, itemData, rollInto, removeStarting,
  applyClassWithStarting, rollStartingEquipment
} from "./creation.mjs";
import { rollAllDetails } from "./personality.mjs";
import { rollName } from "./names.mjs";
import { ownedMinions, vehiclesMadeForCharacter } from "./minions.mjs";
import { STARTING_FORTUNE_FORMULA } from "./rules/fortune.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";
import { giveStartingWeapons } from "./starting-weapons.mjs";

const { DialogV2 } = foundry.applications.api;

const SYSTEM = "var-borg";
const { renderTemplate } = foundry.applications.handlebars;

/** The one card the generator posts. */
const CARD_TEMPLATE = "systems/var-borg/templates/chat/random-character-card.hbs";

/** The d100 Backgrounds table (content/tables/backgrounds.json). */
const BACKGROUND_TABLE = "Compendium.var-borg.tables.RollTable.vbTableBackgrnd0";

/** Whether anything is on the sheet yet: items, effects, minions or filled-in numbers and text. */
function hasAnything(actor) {
  // The three starting weapons every character gets do not count (S22).
  const items = actor.items.filter(item => !isStartingWeapon({ type: item.type, name: item.name, source: item._stats?.compendiumSource ?? "" }));
  if (items.length || actor.effects.size || ownedMinions(actor).length) return true;
  const blank = actor.system.schema.getInitialValue();
  const now = actor.system.toObject();
  delete now.fortune;
  delete blank.fortune;
  return !foundry.utils.isEmpty(foundry.utils.diffObject(blank, now));
}

/** Ask first when the character has anything on the sheet: all of it is wiped. */
async function confirmReplace(actor) {
  if (!hasAnything(actor)) return true;
  const i18n = game.i18n;
  return DialogV2.confirm({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.localize("VARBORG.Random.ReplaceTitle") },
    content: `<p>${i18n.format("VARBORG.Random.Replace", { name: foundry.utils.escapeHTML(actor.name) })}</p>`
  });
}

/**
 * Wipe the character (GAPS 256): every item, effect and system flag goes,
 * the sheet's numbers and text return to a blank character's, and the
 * minions serving them are deleted (or let go, when this user may not
 * delete them). Starting Fortune is rolled again (d3, rules 3.9). Only the
 * name, portrait and token stay. Returns the card lines.
 */
async function wipeCharacter(actor, rolls) {
  const i18n = game.i18n;
  const lines = [];
  if (actor.items.size) await actor.deleteEmbeddedDocuments("Item", actor.items.map(item => item.id));
  if (actor.effects.size) await actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.map(effect => effect.id));
  // Every character keeps Unarmed, Improvised weapon and Grave insult (GAPS 333).
  await giveStartingWeapons(actor);

  for (const minion of ownedMinions(actor)) {
    if (minion.canUserModify(game.user, "delete")) await minion.delete();
    else if (minion.isOwner) await minion.update({ "system.owner": "" });
    else {
      lines.push(i18n.format("VARBORG.Random.MinionKept", { minion: minion.name }));
      continue;
    }
    lines.push(i18n.format("VARBORG.Random.MinionGone", { minion: minion.name }));
  }
  // The starting mule or handcart, and companion vehicles, go too (step 72).
  for (const vehicle of vehiclesMadeForCharacter(actor)) {
    if (vehicle.canUserModify(game.user, "delete")) {
      await vehicle.delete();
      lines.push(i18n.format("VARBORG.Random.VehicleGone", { vehicle: vehicle.name }));
    } else lines.push(i18n.format("VARBORG.Random.VehicleKept", { vehicle: vehicle.name }));
  }

  // A blank character's data. HP is left to the class, which sets it: dropping
  // HP to 0 here would count as being struck to 0 (a wound, rules 3.5).
  const blank = actor.system.schema.getInitialValue();
  delete blank.hp;
  blank.fortune = await rollInto(rolls, STARTING_FORTUNE_FORMULA);
  // The name is wiped too; a new one is rolled with the ancestry (GAPS 258).
  // _del is Foundry v14's "delete this key" (as in module/light.mjs).
  const nameless = i18n.localize("VARBORG.Random.Nameless");
  await actor.update({ name: nameless, "prototypeToken.name": nameless, system: blank, flags: { [SYSTEM]: _del } });
  lines.push(i18n.format("VARBORG.Random.FortuneLine", { fortune: blank.fortune }));
  return lines;
}

/** Step 1: 3d6 for each ability, written to the character. Returns the card lines. */
async function rollAbilities(actor, rolls) {
  const i18n = game.i18n;
  const sums = {};
  for (const key of ABILITIES) sums[key] = await rollInto(rolls, ROLL_SUM_FORMULA);
  const scores = scoresFromSums(sums);
  await actor.update(Object.fromEntries(ABILITIES.map(key => [`system.abilities.${key}`, scores[key]])));
  return ABILITIES.map(key => i18n.format("VARBORG.Creation.Abilities.Line", {
    ability: i18n.localize(`VARBORG.Ability.${key}`), sum: sums[key], score: signed(scores[key])
  }));
}

/** A random entry of `list` as item data, or null. */
async function randomData(list) {
  const picked = pickRandom(list);
  return picked ? itemData(picked.uuid) : null;
}

/**
 * Step 3: the background from the d100 table. If the table is missing, or
 * its result has no background, one of all backgrounds, each equally likely.
 * @returns {Promise<{data: object|null, roll: number|null}>}
 */
async function rollBackground(sources, rolls) {
  const table = await fromUuid(BACKGROUND_TABLE).catch(() => null);
  if (table) {
    const draw = await table.draw({ displayChat: false });
    const result = draw.results[0];
    const data = result?.documentUuid ? await itemData(result.documentUuid) : null;
    if (data?.type === "background") {
      if (draw.roll) rolls.push(draw.roll);
      return { data, roll: draw.roll?.total ?? null };
    }
  }
  return { data: await randomData(uniqueByName(sources.filter(s => s.type === "background"))), roll: null };
}

/**
 * The middle way (playtest feedback): the player chooses the ancestry and
 * class, and everything else is rolled as for a random character.
 * @param {Actor} actor  A character the user may edit.
 * @returns {Promise<boolean>} Whether a character was rolled.
 */
export async function chosenRandomCharacter(actor) {
  if (actor?.type !== "character" || !actor.isOwner) return false;
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const sources = await gatherSources();
  const select = (type, name) => {
    const options = uniqueByName(sources.filter(s => s.type === type))
      .map(s => `<option value="${esc(s.uuid)}">${esc(s.name)}</option>`).join("");
    return `<div class="form-group"><label>${esc(i18n.localize(`TYPES.Item.${type}`))}</label>`
      + `<select name="${name}"><option value="">${esc(i18n.localize("VARBORG.Random.AtRandom"))}</option>${options}</select></div>`;
  };
  // The wipe warning sits in this dialog, not a second one (S24).
  const warning = hasAnything(actor)
    ? `<p class="hint warning">${i18n.format("VARBORG.Random.Replace", { name: esc(actor.name) })}</p>`
    : "";
  const picked = await foundry.applications.api.DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.localize("VARBORG.Random.ChooseTitle") },
    content: `<p>${esc(i18n.localize("VARBORG.Random.ChooseHint"))}</p>${select("ancestry", "ancestryUuid")}${select("class", "classUuid")}${warning}`,
    ok: { label: i18n.localize("VARBORG.Random.ChooseRoll") },
    rejectClose: false
  });
  if (!picked) return false;
  return randomCharacter(actor, { ancestryUuid: picked.ancestryUuid || null, classUuid: picked.classUuid || null, confirmed: true });
}

/**
 * Roll a whole character (GAPS 256) and post one card.
 * @param {Actor} actor  A character the user may edit.
 * @param {object} [chosen]  The ancestry and class the player chose (uuids); the rest is rolled.
 * @returns {Promise<boolean>} Whether a character was rolled.
 */
export async function randomCharacter(actor, { ancestryUuid = null, classUuid = null, confirmed = false } = {}) {
  if (actor?.type !== "character" || !actor.isOwner) return false;
  if (!confirmed && !(await confirmReplace(actor))) return false;
  return withoutRedraws(actor, () => rollCharacter(actor, { ancestryUuid, classUuid }));
}

/**
 * Run a long build with the actor's open sheet drawn once at the end, not
 * after every change (streamlining review S26: a random character redrew
 * it about 24 times). Only this screen's sheet; Foundry still saves each
 * change as it comes.
 * @param {Actor} actor
 * @param {Function} build  async () => result
 */
async function withoutRedraws(actor, build) {
  const sheet = actor.sheet;
  if (!sheet) return build();
  let wanted = false;
  sheet.render = function () {
    wanted = true;
    return this;
  };
  try {
    return await build();
  } finally {
    delete sheet.render;
    if (wanted && sheet.rendered) sheet.render();
  }
}

/** The body of randomCharacter: wipe, then roll everything, then one card. */
async function rollCharacter(actor, { ancestryUuid = null, classUuid = null } = {}) {
  const i18n = game.i18n;
  const sources = await gatherSources();
  const rolls = [];
  const sections = [];
  const section = key => {
    const entry = { heading: i18n.localize(`VARBORG.Random.Heading.${key}`), lines: [] };
    sections.push(entry);
    return entry.lines;
  };
  const none = type => i18n.format("VARBORG.Random.NoneFound", { type: i18n.localize(`TYPES.Item.${type}`) });

  // 0. A fully new character: wipe the old one (GAPS 256).
  const newLines = section("wiped");
  newLines.push(...await wipeCharacter(actor, rolls));

  // 1. Abilities come first: the class's HP uses Toughness.
  section("abilities").push(...await rollAbilities(actor, rolls));

  // 2. Ancestry, then a name from its name tables (GAPS 258), then its one
  //    ancestry feat (rules 2.1, Step 2). Without an ancestry, human names.
  const ancestryLines = section("ancestry");
  // An ancestry marked "half" is half as likely as the others (GAPS 327).
  const ancestryPick = pickWeighted(uniqueByName(sources.filter(s => s.type === "ancestry")), s => chanceWeight(s.randomChance));
  const ancestry = ancestryUuid ? await itemData(ancestryUuid) : (ancestryPick ? await itemData(ancestryPick.uuid) : null);
  const name = await rollName(ancestry?.name ?? "", rolls);
  if (name) {
    await actor.update({ name, "prototypeToken.name": name });
    newLines.unshift(i18n.format("VARBORG.Random.NameLine", { name }));
  }
  if (ancestry) {
    ancestryLines.push(ancestry.name);
    await addOrigin(actor, ancestry, { lines: ancestryLines, rolls });
    const feat = await randomData(uniqueByName(sources.filter(s =>
      s.type === "feat" && s.source === "ancestry" && belongsTo(s.belongsTo, ancestry.name))));
    if (feat) {
      await removeStarting(actor, "feat", "ancestry");
      await actor.createEmbeddedDocuments("Item", [feat]);
      ancestryLines.push(i18n.format("VARBORG.Creation.Ancestry.FeatTaken", { name: actor.name, feat: feat.name }));
    } else ancestryLines.push(i18n.localize("VARBORG.Random.NoAncestryFeat"));
  } else ancestryLines.push(none("ancestry"));

  // 3. Background: wealth and keepsake (rules 2.4).
  const backgroundLines = section("background");
  const background = await rollBackground(sources, rolls);
  if (background.data) {
    backgroundLines.push(background.roll === null
      ? background.data.name
      : i18n.format("VARBORG.Random.BackgroundRolled", { background: background.data.name, roll: background.roll }));
    await addOrigin(actor, background.data, { lines: backgroundLines, rolls });
  } else backgroundLines.push(none("background"));

  // 4. Class with its feature and power, and one spell (rules 2.1, Step 4).
  const classLines = section("class");
  const cls = classUuid ? await itemData(classUuid) : await randomData(uniqueByName(sources.filter(s => s.type === "class")));
  if (cls) {
    classLines.push(cls.name, ...await applyClassWithStarting(actor, cls, sources, { rolls }));
    const spells = sources.filter(s => s.type === "spell");
    const learnable = new Set(learnableSpells(
      spells.map(s => ({ spellList: s.spellList, cost: s.cost ?? 0, ritual: s.ritual })), cls.system.spellList));
    const spell = await randomData(uniqueByName(spells.filter((s, index) => learnable.has(index))));
    if (spell) {
      await actor.createEmbeddedDocuments("Item", [spell]);
      classLines.push(i18n.format("VARBORG.Creation.Class.SpellLearned", { name: actor.name, spell: spell.name }));
    }

    // 5. Starting equipment needs the class's die (rules 2.6).
    await rollStartingEquipment(actor, { askAgain: false, collect: { lines: section("equipment"), rolls } });
  } else classLines.push(none("class"));

  // 6. Details (rules 2.7).
  const details = await rollAllDetails(actor, { chat: false });
  const detailLines = section("details");
  for (const [field, key] of [["personality", "Personality"], ["physicalMark", "PhysicalMark"],
    ["idiosyncrasy", "Idiosyncrasy"], ["callToAdventure", "CallToAdventure"]]) {
    if (details[field]) detailLines.push(i18n.format("VARBORG.Random.DetailLine", { label: i18n.localize(`VARBORG.Sheet.${key}`), value: details[field] }));
  }

  const title = i18n.format("VARBORG.Random.CardTitle", { name: actor.name });
  const content = await renderTemplate(CARD_TEMPLATE, { title, sections: sections.filter(s => s.lines.length) });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: title,
    content,
    rolls,
    sound: CONFIG.sounds.dice
  });
  return true;
}
