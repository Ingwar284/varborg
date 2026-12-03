/**
 * Bringing a world's data up to date when the system changes how it stores
 * something. The Dark Master's client does it once when the world loads, and
 * a world setting remembers how far the world has come.
 *
 * Version 1 (Milestone 4 review, GAPS 111): characters store their scores as
 * rolled. Before, a class's +1 (remembered on the class item as the flag
 * "classBoost") and lost Sanity were written into the scores.
 *
 * Version 2 (step 34, GAPS 149): gear named "Medicine box" gets the new
 * "Medicine box" tick, in the Items tab and on every actor.
 *
 * Version 3 (step 35, GAPS 153): gear named Torch, Candle, Lantern or
 * Lantern oil becomes a light source, in the Items tab and on every actor.
 *
 * Version 4 (step 36, GAPS 154): torches, candles and lanterns get their
 * light range from rules 4.1 (40, 10 and 60 feet). Other lights keep the
 * usual 30 feet.
 *
 * Version 5 (step 36b, GAPS 164): feats and gear whose text says "once per
 * round", "once per encounter" or "once per day" get that frequency.
 *
 * Version 6 (step 37, GAPS 157, 158, 162): the world clock is set to the
 * dawn of the day the day counter has reached (a new world: 1 Dawning,
 * year 1, at 06:00), and Cowardice or Paranoid a character already has
 * gets an end time on the clock, its hours counted from now.
 *
 * Version 7 (step 49g, GAPS 190): feats and gear with no frequency whose
 * text says "once per turn", "once per Long Rest", "once per Downtime"
 * or "once per visit" get that frequency (the version 5 step, run again).
 *
 * Version 8 (player feedback): a spell-list choice (Autodidactism) that
 * picked "bloodline" is cleared, since bloodline is the Sorcerer's and not
 * a list of spells. The player chooses again with the Choose button.
 *
 * Version 9 (playtest feedback): item descriptions holding HTML tags (spell
 * tomes and trinkets found while Improving) become plain text, since the
 * sheet and the chat card show descriptions as they are.
 *
 * Version 22 (playtest feedback, 28 November 2026): the version 9 step
 * again, for trinkets and valuables taken from their compendiums while
 * those still held HTML tags.
 *
 * Version 23 (playtest feedback, GAPS 355): class powers get their own
 * outcomes. A class power in the world whose outcome texts are all empty
 * takes the compendium power's texts and outcome entries (matched by
 * name and class).
 *
 * Version 10 (playtest feedback): every actor but a chest, and every token
 * placed on a scene, gets vision (range 0: it sees only lit areas).
 *
 * Version 11 (playtest feedback): Songs of power works through its area
 * (each song given while inside, taken away on leaving). Copies in the
 * world take the compendium's outcome entries and area.
 *
 * Version 12 (playtest feedback): Aura of the Incorruptible strikes through
 * its area at the start of the caster's turns, not on casting: copies in
 * the world take the compendium's damage, outcome entries and area.
 *
 * Version 13 (playtest feedback): Study the specimen deals no damage when
 * used. Its d6 is only the ally bonus (an item effect), so copies in the
 * world lose the power damage they had.
 *
 * Version 14 (equipment slots, GAPS 287): armour items are worn as armour,
 * clothing (clothes) or a garment (robes). On each character the equipped
 * armour (strongest first), shields and weapons move into their slots;
 * any that no longer fit stay carried but unequipped.
 *
 * Version 15 (new damage types, GAPS 289): old type ids are already
 * renamed whenever an item loads (the item data's migrateData). Here
 * weapons, powers and spells that match a compendium item by name, and the
 * attacks of foes and minions that match a compendium actor by name, take
 * the compendium's new damage type (so a spear that was "bleeding" becomes
 * piercing, not the slashing guess), and persistent bleeding on actors
 * becomes bleed.
 *
 * Version 16 (unified effects): conditions, persistent damage, Panic
 * results, injuries and lost body parts are saved as Active Effects of
 * their own type, their details in the effect's system data instead of
 * flags (module/rules/effect-types.mjs). The effects already load that way
 * (module/active-effect.mjs); this saves it and drops the old flags.
 *
 * Version 17 (player feedback, GAPS 331): Colossal smash is a melee weapon
 * attack with Boon and maximum damage, not a power test. Copies in the
 * world take the compendium's new settings and outcome entries.
 *
 * Version 18 (player feedback, GAPS 333): every character gets the
 * starting weapons it lacks: Unarmed, Improvised weapon and Grave insult.
 *
 * Version 19 (player feedback, GAPS 334): Lay on hands rolls one d8, used
 * as the healing or the damage. Copies in the world take the compendium's
 * outcome entries.
 *
 * Version 20 (player feedback, GAPS 332): Prayer of the faithful casts a
 * Divine spell or demands the impossible. Copies in the world take the
 * compendium's new setting, and lose the reminders that stood in for it.
 *
 * Version 36 (GAPS 362): Hit 'em where it hurts no longer counts Boon,
 * counts Prone and Stupefied, and adds its d6 to Backstab. World copies
 * take the compendium's effects and text.
 */

import { rolledAbilities } from "./rules/origins.mjs";
import { armourWornAs, placesForEquipped } from "./rules/slots.mjs";
import { frequencyFromText } from "./rules/uses.mjs";
import { hasHtml, descriptionText } from "./rules/random.mjs";
import { MIGRATION_OPTION } from "./data/character.mjs";
import { lightFromName, DEFAULT_LIGHT_RANGE } from "./rules/light.mjs";
import { dawnOf, dayAt, endsAfterHours } from "./rules/calendar.mjs";
import { currentDay } from "./days.mjs";
import { EFFECT_TYPES } from "./rules/effect-types.mjs";
import { giveStartingWeapons } from "./starting-weapons.mjs";

const SYSTEM = "var-borg";
const SETTING = "dataVersion";

/** The data version this code expects. */
export const DATA_VERSION = 36;

/** The old flag on a class item: how much it had added to its ability. */
const OLD_BOOST_FLAG = "classBoost";

/** Register the world setting that remembers the data version. */
export function registerMigrations() {
  game.settings.register(SYSTEM, SETTING, {
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });
}

/** On ready: one Dark Master brings the world up to date. */
export async function migrateWorld() {
  if (game.users.activeGM !== game.user) return;
  const version = game.settings.get(SYSTEM, SETTING);
  if (version >= DATA_VERSION) return;
  if (version < 1) {
    for (const actor of game.actors.filter(actor => actor.type === "character")) await toRolledAbilities(actor);
  }
  if (version < 2) await markMedicineBoxes();
  if (version < 3) await markLights();
  if (version < 4) await setLightRanges();
  if (version < 5) await setFrequencies();
  if (version < 6) await startClock();
  if (version < 7) await setFrequencies();
  if (version < 8) await clearBloodlineChoices();
  if (version < 9) await cleanDescriptions();
  if (version < 10) await turnOnVision();
  if (version < 11) await refreshSongsOfPower();
  if (version < 12) await refreshAuraOfTheIncorruptible();
  if (version < 13) await clearStudyTheSpecimenDamage();
  if (version < 14) await placeEquippedItems();
  if (version < 15) await takeNewDamageTypes();
  if (version < 16) await saveEffectTypes();
  if (version < 17) await refreshColossalSmash();
  if (version < 18) {
    for (const actor of game.actors.filter(actor => actor.type === "character")) await giveStartingWeapons(actor);
  }
  if (version < 19) await refreshLayOnHands();
  if (version < 20) await refreshPrayerOfTheFaithful();
  if (version < 21) await countImprovements();
  if (version < 22) await cleanDescriptions();
  // The compendium may not be rebuilt yet: then try again next time.
  if (version < 23 && !(await takeClassPowerOutcomes())) {
    await game.settings.set(SYSTEM, SETTING, 22);
    console.warn("VÅR BORG | The powers compendium has no class power outcomes yet; version 23 waits for it.");
    return;
  }
  // Version 24 on: the class automation pass (PLAN step 99).
  await refreshAutomation(version);
  // GAPS 362: the rewritten rules text of Hit 'em where it hurts and Backstab.
  if (version < 36) await refreshDescriptions(["Rogue|Hit 'em where it hurts", "Rogue|Backstab"]);
  await game.settings.set(SYSTEM, SETTING, DATA_VERSION);
  console.log(`VÅR BORG | World data brought up to version ${DATA_VERSION}`);
}

/**
 * Update gear in the Items tab and on every actor.
 * @param {(item: Item) => object|null} change  The changes for one item, or null for none.
 */
function updateGear(change) {
  return updateItems(["gear"], change);
}

/**
 * Update items of these types in the Items tab and on every actor.
 * @param {string[]} types
 * @param {(item: Item) => object|null} change  The changes for one item, or null for none.
 */
async function updateItems(types, change) {
  const updatesFor = items => items
    .filter(item => types.includes(item.type))
    .map(item => {
      const changes = change(item);
      return changes ? { _id: item.id, ...changes } : null;
    })
    .filter(Boolean);
  const worldItems = updatesFor(game.items);
  if (worldItems.length) await Item.updateDocuments(worldItems);
  for (const actor of game.actors) {
    const updates = updatesFor(actor.items);
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  }
}

/**
 * The class automation pass (PLAN step 99): for each data version, the
 * class powers, feats and features ("Class|Name"; a spell has no class:
 * "|Name") whose automation
 * changed. World copies take those settings from the compendium again;
 * their name, description and uses so far are kept.
 */
const AUTOMATION_REFRESH = Object.freeze({
  24: ["Brinkwalker|Dead Man's Gamble", "Rogue|Assassinate"],
  25: ["Card Slinger|Cut the deck", "Cartomancer|Cards on the wound", "Cartomancer|Read the room",
    "Scholar|Lecture on tactics", "Scholar|Point out the flaw", "Bard|Songs of power"],
  26: ["Sorcerer|Open a vein"],
  27: ["Warrior|Power strike", "Brinkwalker|Bootheel Kickoff", "Brinkwalker|Down Like Ninepins",
    "Brinkwalker|Daring Stunt", "Cavalier|Unhorsing Charge", "Charioteer|Ramming Speed",
    "Charioteer|Sideswipe", "Fleshwright|Whipfist Lash", "|Predator's Lunging Strike"],
  28: [
    "Bard|Dirge-singer", "Bard|Understudy", "Brinkwalker|Laugh in Its Face",
    "Card Slinger|Card through the keyhole", "Cartomancer|Shuffle the fates",
    "Charioteer|Grease Monkey", "Dancer|Lead the Waltz", "Dancer|Mirrored Waltz",
    "Dancer|Showstopper", "Gravecaller|Borrowed Eyes", "Gravecaller|Flesh Bulwark",
    "Gravecaller|Knit Together", "Gravecaller|The Dead Return", "Gravecaller|Wick in the Mouth",
    "Priest|Curse of wrath", "Priest|Shield of piety", "Rogue|Opportunist", "Rogue|Quick hands",
    "Scholar|Footnote", "Skullrider|Blood-Bond", "Skullrider|No One Outruns the Clan",
    "Warrior|Shield-brother", "Witch Hunter|Hammer and Flint"
  ],
  // Batch B1: Gravecaller, Scholar, Skullrider, and the items that end Persistent Damage.
  29: [
    "Gravecaller|Rawhide Dead", "Gravecaller|Flesh Bulwark", "Gravecaller|Knit Together",
    "Gravecaller|The Dead Return", "Gravecaller|Burst the Bloated", "Gravecaller|The Charnel Colossus",
    "Gravecaller|Flesh Tide", "Scholar|Field dressing", "Scholar|Recite the binding",
    "Scholar|Lecture on tactics", "Scholar|Point out the flaw", "Cartomancer|Cards on the wound",
    "|Unwilling Mending", "Skullrider|Howling Charge", "Skullrider|Hurl and Wheel",
    "Skullrider|Hang from the Flank"
  ],
  // Batch B2: Rogue, Brinkwalker, Charioteer.
  30: [
    "Rogue|Evasion", "Rogue|Backstab", "Rogue|Cheap shot", "Rogue|Cunning feint",
    "Brinkwalker|Press the Advantage", "Brinkwalker|Dead Man's Gamble", "Brinkwalker|Vault the Brute",
    "Brinkwalker|Brickwork Kiss", "Charioteer|Ramming Speed", "Charioteer|Drive-By"
  ],
  // Batch B3: Cavalier, Witch Hunter, Card Slinger.
  31: [
    "Cavalier|Couched Charge", "Cavalier|Ride Down", "Cavalier|Hold the Road", "Cavalier|Unhorsing Charge",
    "Cavalier|The Hawk Descends", "Card Slinger|Call the suit"
  ],
  // Batch B4: Priest, Dancer, Ranger, and Ruin buffs with their own effects.
  32: [
    "Priest|Healing hands", "Priest|Curse of wrath", "Priest|Cleansing flame", "Priest|Sanctuary of light",
    "Priest|Word of life", "Dancer|Cascade", "Dancer|Shield Samba", "Rogue|Cunning feint",
    "Cavalier|Knight's Challenge", "Scholar|Point out the flaw", "Ranger|Killing shot", "Ranger|Pinning shot",
    "Ranger|Grand snare", "Ranger|Snare field", "Ranger|Read the beast"
  ],
  // Batch B5: Bard, Sword Saint, Paladin, Druid.
  33: [
    "Bard|Understudy", "Bard|Shattering roast", "Bard|The murder ballad", "Sword Saint|Iaijutsu",
    "Sword Saint|Guardian's Orbit", "Paladin|Hallowed ground", "Paladin|Mark of judgement",
    "Druid|Healing Bloom", "Druid|Lightning Call"
  ],
  // Batch B6: Wizard, Hedge Mage, Fleshwright, Cartomancer.
  34: [
    "Wizard|Signature spell", "Wizard|Perfect casting", "Hedge Mage|Lucky Break",
    "Fleshwright|Tendril Barrage", "Fleshwright|Morphic Surge", "Cartomancer|Ill omen"
  ],
  // Batch B7: Warrior, Barbarian, Sorcerer.
  35: [
    "Warrior|Battle cry", "Warrior|Shield bash", "Warrior|Shield wall", "Barbarian|Beast Unleashed",
    "Sorcerer|Ancestral wrath", "Sorcerer|Overcharge"
  ],
  // GAPS 362: Hit 'em where it hurts adds its d6 to Backstab, with Prone and Stupefied.
  36: ["Rogue|Hit 'em where it hurts", "Rogue|Backstab"]
});

/** The settings copied: what the item does in play, not its text. */
const AUTOMATION_FIELDS = Object.freeze([
  "effects", "outcomeEffects", "buffEffects", "automation", "frequency", "activation",
  "damage", "damageType", "damageTimes", "addsWeaponDamage", "weaponAttack",
  "attackBoon", "maximumDamage", "ignoresArmour", "armourOnFailure", "area"
]);

/**
 * Copy the automation of every item listed after the world's version.
 * @param {number} fromVersion  The world's data version before this update.
 */
async function refreshAutomation(fromVersion) {
  const keys = new Set(Object.entries(AUTOMATION_REFRESH)
    .filter(([version]) => Number(version) > fromVersion)
    .flatMap(([, names]) => names));
  if (!keys.size) return;
  const stored = new Map();
  for (const name of ["var-borg.powers", "var-borg.feats", "var-borg.spells"]) {
    const pack = game.packs.get(name);
    if (!pack) continue;
    for (const doc of await pack.getDocuments()) {
      const key = `${doc.system.belongsTo ?? ""}|${doc.name}`;
      if (keys.has(key)) stored.set(`${doc.type}|${key}`, doc.toObject().system);
    }
  }
  await updateItems(["power", "feat", "spell"], item => {
    const source = stored.get(`${item.type}|${item.system.belongsTo ?? ""}|${item.name}`);
    if (!source) return null;
    const changes = {};
    for (const field of AUTOMATION_FIELDS) {
      if (field in source && field in item.system) changes[`system.${field}`] = foundry.utils.deepClone(source[field]);
    }
    return changes;
  });
}

/**
 * World copies of the listed class items ("Class|Name") take the
 * compendium's description, for a ruling that changed their rules text.
 * @param {string[]} names
 */
async function refreshDescriptions(names) {
  const keys = new Set(names);
  const stored = new Map();
  for (const name of ["var-borg.powers", "var-borg.feats"]) {
    const pack = game.packs.get(name);
    if (!pack) continue;
    for (const doc of await pack.getDocuments()) {
      const key = `${doc.type}|${doc.system.belongsTo ?? ""}|${doc.name}`;
      if (keys.has(key.slice(key.indexOf("|") + 1))) stored.set(key, doc.system.description);
    }
  }
  await updateItems(["power", "feat"], item => {
    const description = stored.get(`${item.type}|${item.system.belongsTo ?? ""}|${item.name}`);
    return description === undefined ? null : { "system.description": description };
  });
}

/** Version 11: Songs of power takes the compendium's outcome entries and area. */
async function refreshSongsOfPower() {
  const source = await fromUuid("Compendium.var-borg.powers.Item.vbCPBard00000000").catch(() => null);
  if (!source) return;
  const stored = source.toObject().system;
  return updateItems(["power"], item => item.name === source.name
    ? { "system.outcomeEffects": foundry.utils.deepClone(stored.outcomeEffects), "system.area": foundry.utils.deepClone(stored.area) }
    : null);
}

/** Version 12: Aura of the Incorruptible takes the compendium's damage, outcome entries and area. */
async function refreshAuraOfTheIncorruptible() {
  const source = await fromUuid("Compendium.var-borg.spells.Item.vbSpDivi11000000").catch(() => null);
  if (!source) return;
  const stored = source.toObject().system;
  return updateItems(["spell", "scroll"], item => item.name === source.name
    ? { "system.damage": stored.damage, "system.outcomeEffects": foundry.utils.deepClone(stored.outcomeEffects), "system.area": foundry.utils.deepClone(stored.area) }
    : null);
}

/** Version 20: Prayer of the faithful casts or demands (GAPS 332). */
async function refreshPrayerOfTheFaithful() {
  const source = await fromUuid("Compendium.var-borg.powers.Item.vbCPPrie00000000").catch(() => null);
  if (!source) return;
  const stored = source.toObject().system;
  return updateItems(["power"], item => item.name === source.name && !item.system.faithfulPrayer
    ? { "system.faithfulPrayer": true, "system.outcomeEffects": [], "system.automation": stored.automation }
    : null);
}

/**
 * Version 23: class powers take their own outcomes from the compendium
 * (GAPS 355). False when the compendium is not rebuilt yet.
 * @returns {Promise<boolean>}
 */
async function takeClassPowerOutcomes() {
  const pack = game.packs.get("var-borg.powers");
  if (!pack) return false;
  const docs = await pack.getDocuments();
  const byKey = new Map(docs.filter(doc => doc.system.source === "class")
    .map(doc => [`${doc.system.belongsTo}|${doc.name}`, doc.toObject().system]));
  // A compendium built before GAPS 355 (Savage Leap has no outcomes yet).
  if (!byKey.get("Barbarian|Savage Leap")?.outcomes?.ruin) return false;
  await updateItems(["power"], item => {
    if (item.system.source !== "class") return null;
    if (Object.values(item.system.outcomes ?? {}).some(Boolean)) return null;
    const stored = byKey.get(`${item.system.belongsTo}|${item.name}`);
    if (!stored || !Object.values(stored.outcomes ?? {}).some(Boolean)) return null;
    return {
      "system.outcomes": foundry.utils.deepClone(stored.outcomes),
      "system.outcomeEffects": foundry.utils.deepClone(stored.outcomeEffects)
    };
  });
  return true;
}

/** Version 19: Lay on hands heals with the card's d8 (GAPS 334). */
async function refreshLayOnHands() {
  const source = await fromUuid("Compendium.var-borg.powers.Item.vbCPPala00000000").catch(() => null);
  if (!source) return;
  const stored = source.toObject().system;
  return updateItems(["power"], item => item.name === source.name
    ? { "system.outcomeEffects": foundry.utils.deepClone(stored.outcomeEffects), "system.automation": stored.automation }
    : null);
}

/** Version 17: Colossal smash becomes a melee weapon attack (GAPS 331). */
async function refreshColossalSmash() {
  const source = await fromUuid("Compendium.var-borg.powers.Item.vbCPBarb00000000").catch(() => null);
  if (!source) return;
  const stored = source.toObject().system;
  return updateItems(["power"], item => item.name === source.name && !item.system.weaponAttack
    ? {
      "system.weaponAttack": true, "system.attackBoon": stored.attackBoon, "system.maximumDamage": stored.maximumDamage,
      "system.outcomeEffects": foundry.utils.deepClone(stored.outcomeEffects), "system.automation": stored.automation
    }
    : null);
}

/** Version 13: Study the specimen loses its power damage (the d6 is the ally bonus). */
function clearStudyTheSpecimenDamage() {
  return updateItems(["power"], item => item.name === "Study the specimen" && item.system.damage === "d6"
    ? { "system.damage": "" }
    : null);
}

/** Version 10: vision for actors' tokens and placed tokens, chests aside. */
async function turnOnVision() {
  const sees = actor => actor && actor.type !== "chest";
  const actors = game.actors.filter(actor => sees(actor) && !actor.prototypeToken.sight.enabled)
    .map(actor => ({ _id: actor.id, "prototypeToken.sight.enabled": true, "prototypeToken.sight.range": 0 }));
  if (actors.length) await Actor.updateDocuments(actors);
  for (const scene of game.scenes) {
    const tokens = scene.tokens.filter(token => sees(token.actor) && !token.sight.enabled)
      .map(token => ({ _id: token.id, "sight.enabled": true, "sight.range": 0 }));
    if (tokens.length) await scene.updateEmbeddedDocuments("Token", tokens);
  }
}

/** Version 9: descriptions with HTML tags become plain text. */
function cleanDescriptions() {
  const types = Object.keys(CONFIG.Item.dataModels);
  return updateItems(types, item => {
    const description = item.system.description;
    return typeof description === "string" && hasHtml(description)
      ? { "system.description": descriptionText(description) }
      : null;
  });
}

/** Version 8: a spell-list choice of "bloodline" is cleared, to be made again. */
function clearBloodlineChoices() {
  return updateItems(["feat"], item => {
    const effects = item.system.effects ?? [];
    const stale = effect => effect.kind === "choice" && effect.choose === "spellList" && effect.chosen === "bloodline";
    if (!effects.some(stale)) return null;
    const cleared = item.toObject().system.effects.map(effect => stale(effect) ? { ...effect, chosen: "", chosenName: "" } : effect);
    return { "system.effects": cleared };
  });
}

/** Version 3: torches, candles, lanterns and lantern oil become light sources. */
function markLights() {
  return updateGear(item => {
    if (item.system.light) return null;
    const light = lightFromName(item.name);
    return light ? { "system.light": light.light, "system.lightMinutes": light.lightMinutes } : null;
  });
}

/**
 * Version 4: torches, candles and lanterns get their range from rules 4.1.
 * The range is new, so every item still has the usual 30 feet.
 */
function setLightRanges() {
  return updateGear(item => {
    if (!item.system.light || item.system.lightRange !== DEFAULT_LIGHT_RANGE) return null;
    const light = lightFromName(item.name);
    return light && light.lightRange !== DEFAULT_LIGHT_RANGE ? { "system.lightRange": light.lightRange } : null;
  });
}

/**
 * Version 5: feats and gear whose text says "once per round", "once per
 * encounter" or "once per day" get that frequency (GAPS 164).
 */
function setFrequencies() {
  return updateItems(["feat", "gear"], item => {
    if (item.system.frequency) return null;
    const frequency = frequencyFromText(item.system.description);
    return frequency ? { "system.frequency": frequency } : null;
  });
}

/** Version 6: the clock at the day counter's dawn; hour-long Panic results timed on it. */
async function startClock() {
  const day = currentDay();
  const now = dayAt(game.time.worldTime) === day ? game.time.worldTime : await game.time.set(dawnOf(day));
  for (const actor of game.actors.filter(actor => actor.type === "character")) {
    const updates = actor.effects
      // Effects load with their type (version 16), so the details are in system data.
      .filter(effect => effect.type === "panic" && effect.system.hours && !Number.isFinite(effect.system.endsAt))
      .map(effect => ({ _id: effect.id, "system.endsAt": endsAfterHours(now, effect.system.hours) }));
    if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates);
  }
}

/** Version 1: work the rolled scores back out and drop the old flag. */
async function toRolledAbilities(actor) {
  const cls = actor.itemTypes.class?.[0];
  const boost = cls?.getFlag(SYSTEM, OLD_BOOST_FLAG) ?? 0;
  const sanityLost = actor.system.sanityLost;
  if (!boost && !sanityLost) return;
  const rolled = rolledAbilities(actor._source.system.abilities, {
    boostedAbility: cls?.system.boostedAbility,
    boost,
    sanityLost
  });
  await actor.update({ "system.abilities": rolled }, { [MIGRATION_OPTION]: true });
  if (boost) await cls.unsetFlag(SYSTEM, OLD_BOOST_FLAG);
}

/** The example's name, in the language it was saved in. */
const MEDICINE_BOX_NAME = "medicine box";

/** Version 2: tick "Medicine box" on gear called Medicine box. */
function markMedicineBoxes() {
  return updateGear(item => !item.system.medicine && item.name.trim().toLowerCase() === MEDICINE_BOX_NAME
    ? { "system.medicine": true }
    : null);
}

/** Version 14: armour gets its "Worn as" tag; equipped items move into slots. */
async function placeEquippedItems() {
  await updateItems(["armour"], item => item.system.wornAs ? null : { "system.wornAs": armourWornAs(item.name) });
  const order = { armour: 0, shield: 1, weapon: 2 };
  for (const actor of game.actors.filter(actor => actor.type === "character")) {
    const items = actor.items
      .filter(item => item.type in order && item.system.equipped)
      .toSorted((a, b) => order[a.type] - order[b.type]
        || (b.system.tier ?? 0) - (a.system.tier ?? 0) || a.sort - b.sort)
      .map(item => ({
        id: item.id, type: item.type, equipped: true, wornAs: item.system.wornAs,
        twoHanded: Boolean(item.system.twoHanded), versatile: Boolean(item.system.versatile)
      }));
    const places = placesForEquipped(items);
    const updates = [...places].map(([id, place]) => ({ _id: id, "system.place": place }));
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  }
}

/**
 * Version 15: damage types from the compendiums by name, and persistent
 * bleeding renamed (GAPS 289).
 */
async function takeNewDamageTypes() {
  const typesByName = async (packName, types) => {
    const pack = game.packs.get(`${SYSTEM}.${packName}`);
    const map = new Map();
    if (!pack) return map;
    for (const item of await pack.getDocuments()) {
      if (types.includes(item.type)) map.set(item.name, item.system.damageType ?? "");
    }
    return map;
  };
  const items = new Map([
    ...await typesByName("weapons", ["weapon"]),
    ...await typesByName("powers", ["power"]),
    ...await typesByName("spells", ["spell"])
  ]);
  await updateItems(["weapon", "power", "spell"], item => {
    const type = items.get(item.name);
    return type !== undefined && type !== item.system.damageType ? { "system.damageType": type } : null;
  });

  // Foe and minion attacks: the weapon of the same name on the compendium actor of the same name.
  const attacks = new Map();
  for (const packName of ["foes", "minions"]) {
    const pack = game.packs.get(`${SYSTEM}.${packName}`);
    if (!pack) continue;
    for (const actor of await pack.getDocuments()) {
      attacks.set(actor.name, new Map(actor.items.filter(item => item.type === "weapon").map(item => [item.name, item.system.damageType])));
    }
  }
  for (const actor of game.actors) {
    const known = attacks.get(actor.name);
    if (known) {
      const updates = actor.items
        .filter(item => item.type === "weapon" && known.has(item.name) && known.get(item.name) !== item.system.damageType)
        .map(item => ({ _id: item.id, "system.damageType": known.get(item.name) }));
      if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    }
    const bleeding = actor.effects
      .filter(effect => effect.type === "persistent" && effect.system.damageType === "bleeding")
      .map(effect => ({ _id: effect.id, "system.damageType": "bleed" }));
    if (bleeding.length) await actor.updateEmbeddedDocuments("ActiveEffect", bleeding);
  }
}

/** The flags that effect types replace (version 16). */
const OLD_EFFECT_FLAGS = ["panic", "agony", "persistent", "bodyPart", "timer", "source", "testedOn"];

/**
 * Version 16: save each typed effect's type and system data, and remove
 * the old flags. Effects already show their type when they load, so the
 * update is sent in full (diff: false) for the database to take it.
 * Covers every actor and the effects of every unlinked token on a scene.
 */
async function saveEffectTypes() {
  const updatesFor = effects => effects
    .filter(effect => EFFECT_TYPES.includes(effect.type))
    .map(effect => {
      const flags = effect._source.flags?.[SYSTEM] ?? {};
      const drop = Object.fromEntries(OLD_EFFECT_FLAGS.filter(key => key in flags).map(key => [key, _del]));
      return {
        _id: effect.id,
        type: effect.type,
        system: _replace(effect.system.toObject()),
        ...(Object.keys(drop).length ? { flags: { [SYSTEM]: drop } } : {})
      };
    });
  const save = async (actor, effects) => {
    const updates = updatesFor(effects);
    if (updates.length) await actor.updateEmbeddedDocuments("ActiveEffect", updates, { diff: false });
  };
  for (const actor of game.actors) await save(actor, actor.effects);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      const actor = token.actor;
      if (token.actorLink || !actor || !token.delta?.effects?.size) continue;
      await save(actor, actor.effects.filter(effect => token.delta.effects.has(effect.id)));
    }
  }
}

/**
 * Version 21 (GAPS 353): characters count their improvements. A character
 * made before starts at the number of its feats marked "Gained through
 * Improving"; a power taken instead, or a skipped choice, left no mark,
 * so the Dark Master may raise it by hand.
 */
async function countImprovements() {
  for (const actor of game.actors.filter(actor => actor.type === "character")) {
    if (actor.system.improvements) continue;
    const count = actor.items.filter(item => item.type === "feat" && item.system.improving).length;
    if (count) await actor.update({ "system.improvements": count });
  }
}
