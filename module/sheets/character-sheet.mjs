/**
 * The character sheet (ApplicationV2). Every change is saved as soon as
 * you leave a field. Six tabs: Character (abilities, resources,
 * active-condition icons, actions, minions), Conditions, Feats,
 * Powers & spells, Inventory (silver, carrying, equipment, gear and
 * containers) and Details (origins, details, history).
 * Dropping a class, ancestry or background applies it.
 */

import { rankFor, toNextRank } from "../rules/rank.mjs";
import { ABILITIES } from "../rules/abilities.mjs";
import { rollAbilityTest, signed } from "../dice/ability-test.mjs";
import { rollContestedTest } from "../dice/contested-test.mjs";
import { rollChanceDie } from "../dice/chance-die.mjs";
import { rollExpendable, fireWeapon, reloadWeapon } from "../dice/expendable.mjs";
import { isDeckWeapon, deckCount, shuffleDeckAction } from "../cards.mjs";
import { readingContext, turnReadingCard, layOutReading, reverseReadingCard, shuffleFates, tearThirteenthCard, darkMasterThirteenth } from "../reading.mjs";
import { useMedicineBox, canUseMedicine } from "../medicine.mjs";
import { lightItem, canLightItem, actorLight, putOutActorLight, dimActorLight } from "../light.mjs";
import { useLimitedItem, hasLimitedUse, frequencyLabel, useButton, isConsumable } from "../uses.mjs";
import { inOrder } from "../busy.mjs";
import { rollAttack, recoverFromRuin } from "../dice/attack.mjs";
import { usePower, sustainPower, endPower } from "../dice/power.mjs";
import { partnerOf, markOf } from "../outcomes.mjs";
import { castSpell } from "../dice/spell.mjs";
import { powerDr } from "../rules/powers.mjs";
import { castingDr, scrollPrice, spellDr } from "../rules/spells.mjs";
import { raiseShield, lowerShield } from "../dice/defence.mjs";
import { strongestShield, shieldCover } from "../rules/defence.mjs";
import { weaponTraits } from "../rules/equipment.mjs";
import { effectiveWeapon } from "../effects.mjs";
import { carrying, isOverCapacity, itemCount } from "../rules/carrying.mjs";
import { characterSpeeds } from "../rules/movement.mjs";
import { otherSpeedsLine, editCharacterSpeeds } from "../movement.mjs";
import { DROPPED, droppedContainerIds, isDropped } from "../rules/dropped.mjs";
import { canRollExpendable, needsReload, canFire, canReload } from "../rules/expendable.mjs";
import { sheetConditions, activateConditionControls } from "../conditions.mjs";
import { IN_DARKNESS } from "../rules/conditions.mjs";
import { rollPanicTest } from "../panic.mjs";
import { addOrigin, isOrigin } from "../origins.mjs";
import { ORIGIN_TYPES, currentAbilities, stepAbility } from "../rules/origins.mjs";
import { ownedMinions, minionCount, commandMinion } from "../minions.mjs";
import { moveCargo } from "../vehicles.mjs";
import { relicRow, relicSummary, useRelic, performLastRite } from "../relics.mjs";
import { improveCharacter, choosingFeat, skipFeatChoice, rollImprovingFeat, canImprove } from "../improving.mjs";
import { openCreationHelper, applyClassWithStarting, postCard } from "../creation.mjs";
import { creationHelperOn } from "../settings.mjs";
import { VB_DIALOG_CLASSES } from "../dialog.mjs";
import { canCutOut, cutOutTokenAction } from "../cutout-dialog.mjs";
import { activatePortraitDrag } from "../portrait-drag.mjs";
import { sheetEffects, activateEffectControls } from "../ongoing.mjs";
import { rollDetail } from "../personality.mjs";
import { randomCharacter, chosenRandomCharacter } from "../random-character.mjs";
import { onPostItem } from "../item-chat.mjs";
import { MANUAL_ACTIONS, runManualAction } from "../manual-actions.mjs";
import { putOn, putOnUsual, takeOff, switchHands, slotView, carriedItems, SLOT_ITEM_TYPES } from "../equip.mjs";
import { slotContents, fits, HANDS, WORN_TAGS } from "../rules/slots.mjs";

/**
 * The item effects on one sheet number, as text parts such as
 * "+4 Mountain of Meat" (PLAN step 49b).
 * @param {object} [bonus]  One entry of the character's statBonuses.
 */
function effectParts(bonus) {
  const i18n = game.i18n;
  return (bonus?.sources ?? []).map(({ item, op, value }) => i18n.format(`VARBORG.Effects.Part.${op}`, { item, value: op === "add" ? signed(value) : value }));
}

/**
 * A sheet box whose number has bonuses on top: the box shows the total and
 * the bonuses go under it, such as "+1 Hedge Mage". The input underneath
 * keeps the stored number, shown while it is being edited.
 * @param {string[]} parts  The bonuses as text; none means a plain box.
 * @param {number|string} total  The number in use.
 * @param {number} base  The stored number.
 */
function boosted(parts, total, base) {
  if (!parts.length) return { total: null, note: "" };
  return { total, note: parts.join(", "), boxHint: game.i18n.format("VARBORG.Sheet.BoostedHint", { base }) };
}

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const TEMPLATES = "systems/var-borg/templates/actor";

/** The description under an item row, shared by every list on the sheet. */
const DESCRIPTION_ROW = `${TEMPLATES}/item-description-row.hbs`;

/** Item types shown in the Inventory tab, in this order. */
const INVENTORY_TYPES = ["weapon", "armour", "shield", "gear", "container", "scroll", "relic"];

/** Item types that can be equipped. */
const EQUIPPABLE_TYPES = ["weapon", "armour", "shield"];

/**
 * The Equipment tab's two columns of slots, top to bottom, around the
 * skeleton (GAPS 287). The skeleton faces the viewer, so its right hand is
 * in the column on the viewer's left.
 */
const EQUIPMENT_COLUMNS = {
  left: ["headwear", "eyepiece", "shoulders", "cloak", "clothing", "bracers", "handwraps", "feet"],
  right: ["mask", "back", "armour", "garment", "bandoleer", "gloves", "belt"]
};

/** The hands, under the skeleton. Its right hand is on the viewer's left. */
const EQUIPMENT_HANDS = ["right", "left"];

/**
 * Can this item be equipped from the Inventory tab? Weapons, armour and
 * shields always; other items when they have a "Worn as" tag (GAPS 287).
 * Anything can still be put in a hand on the Equipment tab.
 */
function canEquip(item) {
  return EQUIPPABLE_TYPES.includes(item.type) || Boolean(item.system.wornAs || item.system.place);
}

/**
 * Where an item is worn or held, as a label key for the Inventory tab
 * ("Right hand", "Cloak", "Worn"), or "" when it is not (GAPS 287).
 */
function placeLabel(item) {
  const { place, wornAs } = item.system;
  if (!place) return "";
  if (place === "both") return "VARBORG.Equipment.BothHandsTag";
  if (place === "worn") return `VARBORG.Equipment.Slot.${WORN_TAGS.includes(wornAs) ? wornAs : "worn"}`;
  return `VARBORG.Equipment.Slot.${place}`;
}

/**
 * One short line about an item, such as "d4 · Melee · Agile, Thrown (20')".
 * `stored` counts the items kept in each container. Also the stats line of
 * the item's chat card (module/item-chat.mjs, streamlining review S15).
 */
export function itemSummary(item, stored = new Map()) {
  const i18n = game.i18n;
  const system = item.system;
  switch (item.type) {
    case "weapon": {
      // After the owner's feats: Brawler, Long shot, Quick reload (step 50a3).
      const weapon = effectiveWeapon(item);
      const traits = weaponTraits(weapon).map(({ key, value }) => (value === undefined
        ? i18n.localize(`VARBORG.Trait.${key}`)
        : i18n.format(`VARBORG.Trait.${key}Value`, { value })));
      return [weapon.damage, i18n.localize(`VARBORG.Weapon.Kind.${system.kind}`), traits.join(", ")]
        .filter(Boolean).join(" · ");
    }
    case "armour": {
      const tier = i18n.format("VARBORG.Armour.TierOf", { tier: system.tier, original: system.originalTier });
      return system.metal ? `${tier} · ${i18n.localize("VARBORG.Armour.Metal")}` : tier;
    }
    case "shield":
      return i18n.localize(`VARBORG.Shield.Size.${system.size}`);
    case "gear":
      return system.expendable ? i18n.format("VARBORG.Trait.expendableValue", { value: system.expendable }) : "";
    case "container":
      return i18n.format("VARBORG.Container.Holds", { count: stored.get(item.id) ?? 0, capacity: system.capacity });
    case "scroll":
      return spellSummary(item);
    case "relic":
      return relicSummary(item);
  }
  return "";
}

/**
 * The short tag after an item's summary: "Loaded" or "Empty" for a weapon
 * with Reload, and "Used up" (or "Out of ammo") once its expendable die
 * rolled a 1. Returns [{ key, label }].
 */
function itemStates(item) {
  const system = item.system;
  const states = [];
  if (item.type === "weapon" && needsReload(system)) {
    states.push(system.loaded ? { key: "loaded", label: "VARBORG.Reload.Loaded" } : { key: "unloaded", label: "VARBORG.Reload.Empty" });
  }
  if (item.type === "shield" && system.destroyed) {
    states.push({ key: "destroyed", label: "VARBORG.Shield.Destroyed" });
  }
  if (item.type === "armour" && system.originalTier >= 1 && system.tier < 1) {
    states.push({ key: "destroyed", label: "VARBORG.Defence.Destroyed" });
  }
  // A deck of cards: how many are left to draw (Razor deck, GAPS 318).
  if (isDeckWeapon(item)) {
    const { left, total } = deckCount(item);
    states.push({ key: left ? "cards" : "unloaded", label: game.i18n.format("VARBORG.Cards.Left", { left, total }) });
  }
  if (system.usedUp) {
    states.push({ key: "used-up", label: item.type === "weapon" ? "VARBORG.Expendable.OutOfAmmo" : "VARBORG.Expendable.UsedUp" });
  }
  if (hasLimitedUse(item) && system.frequencyUsed) states.push({ key: "used", label: "VARBORG.Uses.Used" });
  if (item.type === "relic" && system.destroyed) states.push({ key: "destroyed", label: "VARBORG.Relic.Destroyed" });
  else if (item.type === "relic" && system.frequencyUsed) states.push({ key: "used", label: "VARBORG.Uses.Used" });
  return states;
}

/** One short line about a class or background. */
function originSummary(item) {
  const i18n = game.i18n;
  const system = item.system;
  if (item.type === "class") {
    return [
      i18n.format("VARBORG.Class.KeyAbility", { ability: i18n.localize(`VARBORG.Ability.${system.boostedAbility}`) }),
      i18n.format("VARBORG.Class.HpSummary", { base: system.hpBase }),
      i18n.format("VARBORG.Class.WoundsSummary", { wounds: system.maxWounds }),
      i18n.localize(`VARBORG.Class.SpellList.${system.spellList}`),
      i18n.format("VARBORG.Class.DieSummary", { die: system.startingDie })
    ].join(" · ");
  }
  if (item.type === "background") {
    return [system.wealth, system.keepsake].filter(Boolean).join(" · ");
  }
  return "";
}

/** The action symbols of a power or spell: ◈◈, ◇ for a free action, ↻ for a reaction. */
function actionSymbols(system) {
  if (system.reaction) return "↻";
  return system.actions ? "◈".repeat(system.actions) : "◇";
}

/** One short line about a power: cost, actions, DR, source, Sustained. */
function powerSummary(item) {
  const i18n = game.i18n;
  const system = item.system;
  return [
    `🟒${system.cost} ${actionSymbols(system)}`,
    i18n.format("VARBORG.Power.DrShort", { dr: powerDr(system.cost) }),
    i18n.localize(`VARBORG.Power.Source.${system.source}`),
    system.belongsTo,
    system.sustained ? i18n.localize("VARBORG.Power.SustainedLabel") : ""
  ].filter(Boolean).join(" · ");
}

/**
 * One short line about a spell: cost and actions (or reaction), DR, spell
 * list, Sustained. A ritual: "Ritual · 10 minutes · DR14 · Arcane".
 */
function spellSummary(item) {
  const i18n = game.i18n;
  const system = item.system;
  const use = system.ritual
    ? [i18n.localize("VARBORG.Spell.Ritual"), system.castingTime]
    : [`🟒${system.cost} ${actionSymbols(system)}`];
  return [
    ...use,
    i18n.format("VARBORG.Power.DrShort", { dr: castingDr(system) }),
    i18n.localize(`VARBORG.Class.SpellList.${system.spellList}`),
    system.sustained ? i18n.localize("VARBORG.Power.SustainedLabel") : ""
  ].filter(Boolean).join(" · ");
}

/**
 * A scroll of a spell (rules 3.11 Scrolls): the spell's list, cost, actions,
 * damage and outcomes on a scroll item, priced by rules 4. Economy
 * (GAPS 266). Used when a spell is dropped on the Inventory tab. A ritual
 * becomes a scroll like any spell, read at its own DR (cost = DR − 11).
 */
export function scrollOfSpell(spell) {
  const fields = CONFIG.Item.dataModels.scroll?.schema?.fields ?? {};
  const source = spell.toObject().system;
  const system = Object.fromEntries(Object.keys(fields).filter(key => key in source).map(key => [key, source[key]]));
  if (source.ritual) system.cost = Math.max(0, source.ritualDr - spellDr(0));
  system.price = scrollPrice(system.cost);
  return {
    name: game.i18n.format("VARBORG.Spell.ScrollName", { spell: spell.name }),
    type: "scroll",
    img: spell.img,
    system
  };
}

export default class CharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "character"],
    position: { width: 600, height: 680 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      postItem: onPostItem,
      cutOutToken: cutOutTokenAction,
      manualAction: CharacterSheet.#onManualAction,
      createItem: CharacterSheet.#onCreateItem,
      rollAbility: CharacterSheet.#onRollAbility,
      adjustAbility: CharacterSheet.#onAdjustAbility,
      rollContest: CharacterSheet.#onRollContest,
      rollChance: CharacterSheet.#onRollChance,
      rollPanic: CharacterSheet.#onRollPanic,
      editItem: CharacterSheet.#onEditItem,
      deleteItem: CharacterSheet.#onDeleteItem,
      toggleCumbersome: CharacterSheet.#onToggleCumbersome,
      putOnItem: CharacterSheet.#onPutOnItem,
      pickSlot: CharacterSheet.#onPickSlot,
      takeOffItem: CharacterSheet.#onTakeOffItem,
      switchHands: CharacterSheet.#onSwitchHands,
      chooseFigure: CharacterSheet.#onChooseFigure,
      resetFigure: CharacterSheet.#onResetFigure,
      rollExpendable: CharacterSheet.#onRollExpendable,
      useMedicine: CharacterSheet.#onUseMedicine,
      lightItem: CharacterSheet.#onLightItem,
      putOutLight: CharacterSheet.#onPutOutLight,
      dimLight: CharacterSheet.#onDimLight,
      useLimited: CharacterSheet.#onUseLimited,
      fireWeapon: CharacterSheet.#onFireWeapon,
      reloadWeapon: CharacterSheet.#onReloadWeapon,
      shuffleDeck: CharacterSheet.#onShuffleDeck,
      turnReading: CharacterSheet.#onTurnReading,
      layReading: CharacterSheet.#onLayReading,
      reverseReading: CharacterSheet.#onReverseReading,
      shuffleFates: CharacterSheet.#onShuffleFates,
      tearThirteenth: CharacterSheet.#onTearThirteenth,
      dmThirteenth: CharacterSheet.#onDmThirteenth,
      attack: CharacterSheet.#onAttack,
      recover: CharacterSheet.#onRecover,
      raiseShield: CharacterSheet.#onRaiseShield,
      lowerShield: CharacterSheet.#onLowerShield,
      usePower: CharacterSheet.#onUsePower,
      castSpell: CharacterSheet.#onCastSpell,
      sustainPower: CharacterSheet.#onSustainPower,
      endPower: CharacterSheet.#onEndPower,
      commandMinion: CharacterSheet.#onCommandMinion,
      useRelic: CharacterSheet.#onUseRelic,
      lastRite: CharacterSheet.#onLastRite,
      openMinion: CharacterSheet.#onOpenMinion,
      improve: CharacterSheet.#onImprove,
      skipFeat: CharacterSheet.#onSkipFeat,
      rollImprovingFeat: CharacterSheet.#onRollImprovingFeat,
      openCreation: CharacterSheet.#onOpenCreation,
      rollDetail: CharacterSheet.#onRollDetail,
      randomCharacter: CharacterSheet.#onRandomCharacter,
      chosenRandomCharacter: CharacterSheet.#onChosenRandomCharacter,
      showConditions: CharacterSheet.#onShowConditions,
      toggleDescription: CharacterSheet.#onToggleDescription,
      editSpeeds: CharacterSheet.#onEditSpeeds
    }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/character-header.hbs` },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    main: { template: `${TEMPLATES}/character-main.hbs`, templates: [`${TEMPLATES}/character-actions.hbs`, DESCRIPTION_ROW], scrollable: [""] },
    conditions: { template: `${TEMPLATES}/character-conditions.hbs`, scrollable: [""] },
    feats: { template: `${TEMPLATES}/character-feats.hbs`, templates: [DESCRIPTION_ROW], scrollable: [""] },
    powers: { template: `${TEMPLATES}/character-powers.hbs`, templates: [DESCRIPTION_ROW], scrollable: [""] },
    equipment: { template: `${TEMPLATES}/character-equipment.hbs`, templates: [`${TEMPLATES}/equipment-slot.hbs`], scrollable: [""] },
    inventory: { template: `${TEMPLATES}/character-inventory.hbs`, templates: [`${TEMPLATES}/inventory-row.hbs`, DESCRIPTION_ROW], scrollable: [""] },
    details: { template: `${TEMPLATES}/character-details.hbs`, templates: [DESCRIPTION_ROW], scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "main", icon: "fa-solid fa-user" },
        { id: "conditions", icon: "fa-solid fa-heart-crack" },
        { id: "feats", icon: "fa-solid fa-star" },
        { id: "powers", icon: "fa-solid fa-fire" },
        { id: "equipment", icon: "fa-solid fa-shirt" },
        { id: "inventory", icon: "fa-solid fa-sack" },
        { id: "details", icon: "fa-solid fa-feather" }
      ],
      initial: "main",
      labelPrefix: "VARBORG.Sheet.Tab"
    }
  };

  /** The items whose description is open, by id. Kept while the sheet is open. */
  #expanded = new Set();

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // Which item descriptions are open (item-description-row.hbs).
    context.expanded = Object.fromEntries([...this.#expanded].map(id => [id, true]));
    const actor = this.document;
    const system = actor.system;
    context.actor = actor;
    context.system = system;
    // True when the character has the In Darkness marker, so the header shows a stamp.
    context.inDarkness = this.actor.statuses.has(IN_DARKNESS);
    // Under the name in the header: ancestry, background and class,
    // such as "Human · Soldier · Warrior".
    context.lineage = ["ancestry", "background", "class"]
      .map(type => actor.itemTypes[type]?.[0]?.name)
      .filter(Boolean)
      .join(" · ");
    // Under that: the rank and how many times it has improved (GAPS 353).
    {
      const rank = rankFor(system.improvements);
      const next = toNextRank(system.improvements);
      context.rank = {
        label: game.i18n.localize(`VARBORG.Rank.${rank}`),
        hint: next === null ? game.i18n.localize("VARBORG.Rank.HintTop")
          : game.i18n.format("VARBORG.Rank.Hint", { count: next }),
        // Only the GM changes the count by hand; the Improve button still adds one.
        editable: game.user.isGM
      };
    }
    // The box shows the score in use, such as "+3", with what is added on top
    // under it, such as "+1 Warrior" (GAPS 111). Clicking the box edits the
    // score as rolled, which is what is stored.
    const i18n = game.i18n;
    const cls = actor.itemTypes.class?.[0];
    context.abilities = ABILITIES.map(key => {
      const rolled = system.rolledAbilities[key];
      const parts = [];
      if (cls && key === system.keyAbility) {
        const boost = currentAbilities(system.rolledAbilities, key)[key] - rolled;
        if (boost) parts.push(i18n.format("VARBORG.Sheet.ClassPart", { boost, name: cls.name }));
      }
      if (key === "sanity" && system.sanityLost) parts.push(i18n.format("VARBORG.Sheet.LostPart", { lost: system.sanityLost }));
      const adjust = system.abilityAdjust?.[key] ?? 0;
      if (adjust) parts.push(i18n.format("VARBORG.Sheet.TempPart", { change: signed(adjust) }));
      parts.push(...effectParts(system.statBonuses?.[key]));
      return {
        key,
        label: `VARBORG.Ability.${key}`,
        value: rolled,
        lowerHint: i18n.localize(key === "sanity" ? "VARBORG.Sheet.LowerSanity" : "VARBORG.Sheet.LowerAbility"),
        raiseHint: i18n.localize(key === "sanity" ? "VARBORG.Sheet.RaiseSanity" : "VARBORG.Sheet.RaiseAbility"),
        // Shown signed on every box, boosted or not (player feedback).
        shown: signed(system.abilities[key]),
        ...boosted(parts, signed(system.abilities[key]), rolled)
      };
    });
    // Max HP follows X + Toughness until it is fixed (GAPS 111).
    context.hpHint = cls && !system.hpFixed ? i18n.format("VARBORG.Sheet.HpFollows", { base: cls.system.hpBase }) : "";
    // The max boxes show max HP and max wounds in use, with what item effects
    // add under them (PLAN step 49b). Clicking a box edits the stored max,
    // which is without the effects.
    const maxBox = (target, stored, max) => ({ value: stored, ...boosted(effectParts(system.statBonuses?.[target]), max, stored) });
    context.maxes = {
      hp: maxBox("hpMax", system._source.hp.max, system.hp.max),
      wounds: maxBox("woundsMax", system._source.wounds.max, system.wounds.max)
    };

    // Containers on this character, and how many items each one holds.
    // An item pointing at a container that is gone counts as loose.
    const containers = actor.itemTypes.container;
    const containerIds = new Set(containers.map(c => c.id));
    const stored = new Map();
    for (const item of actor.items) {
      const id = item.system.storedIn;
      // A stack fills one place per piece (GAPS 54).
      if (containerIds.has(id) && id !== item.id) stored.set(id, (stored.get(id) ?? 0) + itemCount(item.system));
    }
    // The "Stored in" menu on each row: carried loose, each container, or
    // dropped (GAPS 254). Weapons, armour and shields can also be equipped
    // from it; a container can only be carried loose or dropped.
    const loose = { "": i18n.localize("VARBORG.Container.Loose") };
    const dropped = { [DROPPED]: i18n.localize("VARBORG.Container.Dropped") };
    const storeOptions = { ...loose, ...Object.fromEntries(containers.map(c => [c.id, c.name])), ...dropped };
    const menuOptions = {
      equip: { equipped: i18n.localize("VARBORG.Item.Equipped"), ...storeOptions },
      store: storeOptions,
      container: { ...loose, ...dropped },
      wornContainer: { equipped: i18n.localize("VARBORG.Item.Equipped"), ...loose, ...dropped }
    };
    const menuFor = item => item.type === "container"
      ? (canEquip(item) ? menuOptions.wornContainer : menuOptions.container)
      : (canEquip(item) ? menuOptions.equip : menuOptions.store);
    const droppedIds = droppedContainerIds(actor.items);

    const sections = INVENTORY_TYPES.map(type => ({
      type,
      label: `VARBORG.Sheet.Inventory.${type}`,
      items: actor.itemTypes[type]
        .toSorted((a, b) => a.sort - b.sort)
        .map(item => ({
          item,
          // Each row carries its own type's controls, because a row can also
          // be shown under its container (inventory-row.hbs).
          placeLabel: placeLabel(item),
          hasQuantity: type === "gear",
          menuOptions: menuFor(item),
          summary: itemSummary(item, stored),
          // Worn or held (GAPS 287): shown as "Equipped" in the menu.
          storedIn: item.system.place ? "equipped"
            : item.system.storedIn === DROPPED ? DROPPED
            : containerIds.has(item.system.storedIn) ? item.system.storedIn : "",
          // Dropped, or in a dropped container: greyed out, no buttons (GAPS 254).
          dropped: isDropped(item, droppedIds),
          states: itemStates(item),
          canAttack: item.type === "weapon",
          canCast: item.type === "scroll",
          canRaise: item.type === "shield" && item.system.equipped && !item.system.destroyed && !system.shieldRaised,
          canMedicine: canUseMedicine(item),
          canLight: canLightItem(item),
          ...useButton(item),
          ...(item.type === "relic" ? relicRow(item) : {}),
          // Consumables and medicine boxes roll their die from their own button (GAPS 260).
          canExpendable: canRollExpendable(item.system) && !isConsumable(item) && !item.system.medicine,
          canFire: item.type === "weapon" && canFire(item.system),
          canReload: item.type === "weapon" && canReload(item.system),
          canShuffle: isDeckWeapon(item),
          reloadTooltip: game.i18n.format("VARBORG.Reload.ReloadTooltip", { count: item.type === "weapon" ? effectiveWeapon(item).reload ?? 0 : 0 }),
          overCapacity: type === "container" && isOverCapacity(stored.get(item.id) ?? 0, item.system.capacity)
        }))
    }));
    // Items stored in a container are listed under that container, not in
    // their own section. A section left empty that way shows no "None" line.
    const allRows = sections.flatMap(section => section.items);
    const inContainer = row => containerIds.has(row.storedIn) && row.storedIn !== row.item.id;
    for (const row of allRows) {
      if (row.item.type === "container") row.contents = allRows.filter(other => inContainer(other) && other.storedIn === row.item.id);
    }
    context.inventory = sections.map(section => ({
      ...section,
      items: section.items.filter(row => !inContainer(row)),
      allStored: section.items.length > 0 && section.items.every(inContainer)
    }));
    context.equipment = this.#equipmentContext();

    // Class, ancestry and background, one row each, with a short line such
    // as "Strength · 10 + Toughness HP · 3 wounds · No spell list · d10".
    context.origins = ORIGIN_TYPES.map(type => {
      const item = actor.itemTypes[type]?.[0];
      return { type, label: `TYPES.Item.${type}`, item, summary: item ? originSummary(item) : "" };
    });

    // Feats, with where each came from, such as "Class feat · Improving".
    // The Cartomancer's reading (step 69c).
    context.reading = readingContext(actor);
    context.feats = actor.itemTypes.feat
      .toSorted((a, b) => a.sort - b.sort)
      .map(item => ({
        item,
        summary: [
          game.i18n.localize(`VARBORG.Feat.Source.${item.system.source}`),
          item.system.belongsTo,
          item.system.improving ? game.i18n.localize("VARBORG.Feat.Improving") : "",
          hasLimitedUse(item) ? frequencyLabel(item) : ""
        ].filter(Boolean).join(" · "),
        states: itemStates(item),
        ...useButton(item)
      }));

    // Improving (rules 2.8): the Dark Master's button, and the feat still to choose.
    context.isGM = game.user.isGM;
    // The scissors on the portrait: cut the figure out for the token (module/cutout-dialog.mjs).
    context.canCutOut = this.isEditable && canCutOut(this.actor);
    context.choosingFeat = choosingFeat(actor);

    // Powers, with a line such as "🟒1 ◈◈ · DR12 · Class power".
    // The dance partner named this encounter (GAPS 222).
    const partner = partnerOf(actor);
    context.dancePartner = [
      partner ? game.i18n.format("VARBORG.Outcome.PartnerLine", { name: partner.name }) : null,
      markOf(actor, "quarry") ? game.i18n.format("VARBORG.Outcome.QuarryLine", { name: markOf(actor, "quarry").name }) : null,
      markOf(actor, "subject") ? game.i18n.format("VARBORG.Outcome.SubjectLine", { name: markOf(actor, "subject").name }) : null
    ].filter(Boolean).join(" · ") || null;
    context.powers = actor.itemTypes.power
      .toSorted((a, b) => a.sort - b.sort)
      .map(item => ({ item, summary: powerSummary(item) }));

    // Spells, with a line such as "🟒3 ◈◈ · DR14 · Arcane".
    context.spells = (actor.itemTypes.spell ?? [])
      .toSorted((a, b) => a.sort - b.sort)
      .map(item => ({ item, summary: spellSummary(item) }));

    // Actions on the Character tab: what this character can do right now,
    // gathered from the other tabs. Items that are equipped or carried
    // loose and have a button (attack, raise, cast from a scroll, medicine,
    // light, Use, relic, expendable die), then powers, spells and feats
    // with a Use button. Items packed in a container or dropped are left
    // out. The buttons are the same ones as on the other tabs.
    const hasItemAction = row => row.canAttack || row.canCast || row.canRaise || row.canFire || row.canReload
      || row.canMedicine || row.canLight || row.hasUse || row.canExpendable || (row.isRelic && !row.relicDestroyed);
    // The Basic actions bar (rules 3.4): one button each, with its cost.
    const MANUAL_ICONS = {
      attack: "fa-khanda", defend: "fa-shield-halved", command: "fa-bullhorn", improvise: "fa-lightbulb",
      interact: "fa-hand", move: "fa-person-running", cast: "fa-wand-sparkles", sustain: "fa-hourglass-half",
      cover: "fa-person-shelter"
    };
    const MANUAL_COSTS = { attack: "◈", command: "◈", improvise: "◈–◈◈◈", interact: "◈–◈◈◈", move: "◈", cast: "◈–◈◈◈", sustain: "◈", cover: "◈" };
    // The character's lit light: put it out, or dim a lantern (player feedback).
    context.light = actorLight(actor);
    context.manualActions = MANUAL_ACTIONS.map(kind => ({
      kind,
      icon: MANUAL_ICONS[kind],
      cost: MANUAL_COSTS[kind] ?? "",
      label: i18n.localize(`VARBORG.Manual.${kind}`),
      tooltip: i18n.localize(`VARBORG.Manual.Tooltip.${kind}`)
    }));
    context.actionList = [
      ...allRows
        .filter(row => ["", "equipped"].includes(row.storedIn) && !row.dropped && hasItemAction(row)),
      ...context.powers.map(row => ({ ...row, isPower: true })),
      ...context.spells.map(row => ({ ...row, isSpell: true })),
      ...context.feats.filter(row => row.hasUse)
    ];

    const carried = carrying(
      actor.items.map(item => ({ id: item.id, type: item.type, ...item.system })),
      system.abilities.toughness,
      system.statBonuses
    );
    context.carrying = {
      ...carried,
      stateLabel: `VARBORG.Carrying.State.${carried.state}`,
      // Item effects on the limit and movement (PLAN step 49b).
      effects: [
        ...effectParts(system.statBonuses?.carryLimit).map(part => i18n.format("VARBORG.Effects.OnLimit", { part })),
        ...effectParts(system.statBonuses?.movement).map(part => i18n.format("VARBORG.Effects.OnMovement", { part }))
      ].join(", ")
    };

    // Speeds: walk from carrying plus extra feet, and fly, swim, climb (rules 3.7).
    const speeds = characterSpeeds(carried, system.movement);
    context.speeds = { ...speeds, others: otherSpeedsLine(speeds) };

    // Minions serving this character, and the limit: Presence, minimum 1 (rules 3.14).
    const minions = minionCount(actor);
    context.minions = {
      heading: i18n.format("VARBORG.Minion.Heading", { count: minions.count, limit: minions.limit }),
      effects: effectParts(system.statBonuses?.minionLimit).join(", "),
      over: minions.over,
      list: ownedMinions(actor).map(minion => ({
        id: minion.id,
        img: minion.img,
        name: minion.name,
        summary: [
          i18n.localize(`VARBORG.Minion.Tier.${minion.system.tier}`),
          i18n.format("VARBORG.Minion.HpShort", { value: minion.system.hp.value, max: minion.system.hp.max })
        ].join(" · "),
        dead: minion.system.hp.value === 0
      }))
    };
    context.conditions = sheetConditions(actor);
    // One list of everything ongoing (unified effects): the Effects tab shows
    // it in full and how many, such as "Effects (2)"; the Character tab shows
    // a small icon for each one, as a reminder.
    context.effects = sheetEffects(actor);
    context.conditionIcons = context.effects.rows.map(({ img, icon, label, tagLabel }) => ({
      img, icon, label: tagLabel ? `${tagLabel} · ${label}` : label
    }));
    const effectCount = context.effects.rows.length;
    if (effectCount && context.tabs?.conditions) {
      context.tabs.conditions.label = i18n.format("VARBORG.Sheet.Tab.ConditionsCount", { count: effectCount });
    }

    // A raised shield: which one counts, and its cover (GAPS 46).
    if (system.shieldRaised) {
      const shield = strongestShield(actor.items.map(item => ({ id: item.id, type: item.type, ...item.system })));
      const cover = shieldCover(shield, true);
      context.raisedShield = cover
        ? game.i18n.format("VARBORG.Defence.RaisedHint", { name: actor.items.get(shield.id)?.name, dr: cover })
        : game.i18n.localize("VARBORG.Defence.RaisedNoShield");
    }
    return context;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    activatePortraitDrag(this);
    activateConditionControls(this.element, this.document);
    activateEffectControls(this.element, this.document);
    // The "Stored in" menus and quantity boxes have no form name, so they
    // change the item, not the character. For weapons, armour and shields
    // the menu also equips: "Equipped" takes the item out of any container,
    // and choosing loose or a container unequips it.
    for (const select of this.element.querySelectorAll("select[data-stored-in]")) {
      select.addEventListener("change", event => {
        const item = this.#itemFor(event.currentTarget);
        if (!item) return;
        const value = event.currentTarget.value;
        // "Equipped" puts it where it usually goes, taking off what is in the way (GAPS 287).
        if (value === "equipped") return putOnUsual(item);
        return item.update({ "system.place": "", "system.storedIn": value });
      });
    }
    // Equipment tab: light up the slot an item is dragged over (GAPS 287).
    // While an item of this character is dragged, the slots it fits are
    // marked and the others fade.
    const tab = this.element.querySelector('[data-tab="equipment"].tab');
    if (tab && !tab.dataset.vbDragLight) {
      tab.dataset.vbDragLight = "true";
      const light = (event, on) => event.target.closest?.(".equipment-slot, .equipment-worn, .equipment-carried")?.classList.toggle("dragover", on);
      const clearFits = () => {
        tab.classList.remove("dragging-item");
        tab.querySelectorAll(".can-fit, .dragover").forEach(el => el.classList.remove("can-fit", "dragover"));
      };
      tab.addEventListener("dragstart", event => {
        const id = event.target.closest?.("[data-item-id]")?.dataset.itemId;
        const item = id ? this.actor.items.get(id) : null;
        if (!item || !SLOT_ITEM_TYPES.includes(item.type)) return;
        const view = slotView(item);
        for (const slot of tab.querySelectorAll("[data-slot]")) {
          if (slot.dataset.slot && fits(view, slot.dataset.slot)) slot.classList.add("can-fit");
        }
        tab.classList.add("dragging-item");
      });
      tab.addEventListener("dragend", clearFits);
      tab.addEventListener("dragover", event => light(event, true));
      tab.addEventListener("dragleave", event => light(event, false));
      tab.addEventListener("drop", clearFits);
    }
    for (const input of this.element.querySelectorAll("input[data-quantity]")) {
      input.addEventListener("change", event => {
        const quantity = Math.max(0, Math.floor(Number(event.currentTarget.value)) || 0);
        this.#itemFor(event.currentTarget)?.update({ "system.quantity": quantity });
      });
    }
  }

  /**
   * A dropped class, ancestry or background replaces the one the character
   * has and is applied (module/origins.mjs). Cargo from a vehicle is moved
   * here (module/vehicles.mjs). Anything else is added as usual.
   * @override
   */
  async _onDropItem(event, item) {
    // Cargo dragged off a vehicle moves onto the character (GAPS 178).
    const moved = await moveCargo(this.actor, item);
    if (moved !== undefined) return moved;
    // Dropped on an Equipment tab slot: put it there (GAPS 287). From
    // elsewhere it is added first. Dropped on the carried list: taken off.
    const slot = event.target?.closest?.("[data-slot]")?.dataset.slot;
    if (slot !== undefined && SLOT_ITEM_TYPES.includes(item.type) && this.actor.isOwner) {
      const own = item.parent?.uuid === this.actor.uuid;
      const added = own ? item : await super._onDropItem(event, item);
      const placed = Array.isArray(added) ? added[0] : added;
      if (placed?.parent?.uuid !== this.actor.uuid) return added;
      if (slot) await putOn(placed, slot);
      else if (placed.system.place) await takeOff(placed);
      return added;
    }
    // A spell dropped on the Inventory tab becomes a scroll of that spell.
    if (item.type === "spell" && event.target?.closest?.('[data-tab="inventory"]')) {
      if (!this.actor.isOwner) return null;
      return this.actor.createEmbeddedDocuments("Item", [scrollOfSpell(item)]);
    }
    if (!isOrigin(item.type)) return super._onDropItem(event, item);
    if (!this.actor.isOwner || this.actor.uuid === item.parent?.uuid) return null;
    const data = item.inCompendium ? game.items.fromCompendium(item, { clearFolder: true }) : item.toObject();
    delete data._id;
    // A class also gives its class feature and class power, as the Creation Helper does (REVIEW B10, GAPS 285).
    if (item.type === "class") {
      // A character who already has a class must confirm the replacement first (GAPS 286).
      const current = this.actor.itemTypes.class ?? [];
      if (current.length) {
        const i18n = game.i18n;
        const confirmed = await DialogV2.confirm({
          classes: VB_DIALOG_CLASSES,
          window: { title: i18n.localize("VARBORG.Origin.ReplaceTitle") },
          content: `<p>${i18n.format("VARBORG.Origin.ReplaceBody", {
            actor: foundry.utils.escapeHTML(this.actor.name),
            old: foundry.utils.escapeHTML(current.map(item => item.name).join(", ")),
            name: foundry.utils.escapeHTML(data.name)
          })}</p>`,
          rejectClose: false
        });
        if (!confirmed) return null;
      }
      const lines = await applyClassWithStarting(this.actor, data, null, { rolls: [] });
      const title = game.i18n.format("VARBORG.Origin.Title.class", { actor: this.actor.name, name: data.name });
      await postCard(this.actor, title, lines);
      return null;
    }
    return addOrigin(this.actor, data);
  }

  /** The pencil button opens the item's own sheet. */
  static #onEditItem(event, button) {
    this.#itemFor(button)?.sheet.render(true);
  }

  /** The bin button asks first, then deletes the item from the character. */
  static async #onDeleteItem(event, button) {
    await this.#itemFor(button)?.deleteDialog();
  }

  /**
   * Clicking a carried item's picture on the Equipment tab puts it where it
   * usually goes: its own worn slot, or a free hand (GAPS 287).
   */
  static #onPutOnItem(event, button) {
    const item = this.#itemFor(button);
    if (!item || !this.isEditable) return;
    return inOrder(`toggle:${this.document.uuid}`, () => putOnUsual(item));
  }

  /** The weight button marks the item cumbersome, or not. */
  static #onToggleCumbersome(event, button) {
    return inOrder(`toggle:${this.document.uuid}`, () => CharacterSheet.#toggleCumbersome.call(this, event, button));
  }

  static async #toggleCumbersome(event, button) {
    const item = this.#itemFor(button);
    await item?.update({ "system.cumbersome": !item.system.cumbersome });
  }

  /** The dice button rolls the item's expendable die. */
  static async #onRollExpendable(event, button) {
    const item = this.#itemFor(button);
    if (item) await rollExpendable(this.document, item);
  }

  /** The medical kit button uses a medicine box. */
  static async #onUseMedicine(event, button) {
    const item = this.#itemFor(button);
    if (item) await useMedicineBox(this.document, item);
  }

  /** The flame button lights a torch, a candle or a lantern (rules 3.15). */
  static async #onLightItem(event, button) {
    const item = this.#itemFor(button);
    if (item) await lightItem(this.document, item);
  }

  /** Put the character's light out; it is spent (player feedback). */
  static async #onPutOutLight(event, button) {
    await putOutActorLight(this.document);
  }

  /** Dim a lit lantern to 5 feet, or turn it back up (rules 4.1). */
  static async #onDimLight(event, button) {
    await dimActorLight(this.document, !actorLight(this.document).dimmed);
  }

  /** The Use button marks a once-per-round, -encounter or -day item used (GAPS 161). */
  static async #onUseLimited(event, button) {
    const item = this.#itemFor(button);
    if (item) await useLimitedItem(this.document, item);
  }

  /** The Fire button empties a loaded weapon with Reload. */
  static async #onFireWeapon(event, button) {
    const item = this.#itemFor(button);
    if (item) await fireWeapon(this.document, item);
  }

  /** The Reload button loads an empty weapon and counts its Interact actions. */
  static async #onReloadWeapon(event, button) {
    const item = this.#itemFor(button);
    if (item) await reloadWeapon(this.document, item);
  }

  /** A card of the Cartomancer's reading is turned (step 69c). */
  static async #onTurnReading(event, button) {
    await turnReadingCard(this.document, Number(button.dataset.index));
  }

  /** Reversed: a card turned against the targeted foe (step 69c2). */
  static async #onReverseReading(event, button) {
    await reverseReadingCard(this.document, Number(button.dataset.index));
  }

  /** Shuffle the fates (step 69c2). */
  static async #onShuffleFates() {
    await shuffleFates(this.document);
  }

  /** Black sector: tear the Thirteenth (step 69c2). */
  static async #onTearThirteenth() {
    await tearThirteenthCard(this.document);
  }

  /** The Dark Master turns the Thirteenth (step 69c2). */
  static async #onDmThirteenth() {
    await darkMasterThirteenth(this.document);
  }

  /** The Lay out button: a new reading, when there is none yet (step 69c). */
  static async #onLayReading() {
    const line = await layOutReading(this.document);
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.document }), content: `<div class="var-borg-card"><p>${foundry.utils.escapeHTML(line)}</p></div>` });
  }

  /** The Shuffle button shuffles a deck of cards back together (one Interact action). */
  static async #onShuffleDeck(event, button) {
    const item = this.#itemFor(button);
    if (item) await shuffleDeckAction(this.document, item);
  }

  /** The sword button opens the attack dialog for that weapon. */
  static async #onAttack(event, button) {
    const item = this.#itemFor(button);
    if (item) await rollAttack(this.document, item);
  }

  /** The Recover button ends an attack Ruin, spending an action in combat. */
  static async #onRecover(event, button) {
    await recoverFromRuin(this.document);
  }

  /** The shield button raises the strongest equipped shield (one action in combat). */
  static async #onRaiseShield(event, button) {
    await raiseShield(this.document);
  }

  /** The Lower button ends the shield's cover. */
  static async #onLowerShield(event, button) {
    await lowerShield(this.document);
  }

  /** The fire button uses the power. */
  static async #onUsePower(event, button) {
    const item = this.#itemFor(button);
    if (item) await usePower(this.document, item);
  }

  /** The wand button casts the spell. */
  static async #onCastSpell(event, button) {
    const item = this.#itemFor(button);
    if (item) await castSpell(this.document, item);
  }

  /** The Sustain button keeps a Sustained power going (one action in combat). */
  static async #onSustainPower(event, button) {
    const item = this.#itemFor(button);
    if (item) await sustainPower(this.document, item);
  }

  /** The End button stops sustaining a power. */
  static async #onEndPower(event, button) {
    const item = this.#itemFor(button);
    if (item) await endPower(this.document, item);
  }

  /** The relic's Use (or Daily roll) button: its effect, then the Expendable d20 (rules 4.2). */
  static async #onUseRelic(event, button) {
    const item = this.#itemFor(button);
    if (item) await useRelic(this.document, item);
  }

  /** The relic's Last Rite button: it always works and destroys the relic (rules 4.2). */
  static async #onLastRite(event, button) {
    const item = this.#itemFor(button);
    if (item) await performLastRite(this.document, item);
  }

  /**
   * Buttons in the window's title bar, beside the controls menu:
   * Creation helper (if you may edit the sheet) and Improve (Dark Master, or owner with the setting).
   * They use the actions openCreation and improve below.
   * @override
   */
  _getFrameButtons(options) {
    const buttons = super._getFrameButtons(options);
    // Random character: the baseline way to make a character (GAPS 256).
    if (this.isEditable) buttons.unshift({
      icon: "fa-solid fa-dice",
      label: "VARBORG.Random.Tooltip",
      action: "randomCharacter"
    });
    // The middle way: choose ancestry and class, roll the rest (playtest feedback).
    if (this.isEditable) buttons.unshift({
      icon: "fa-solid fa-user-gear",
      label: "VARBORG.Random.ChooseTooltip",
      action: "chosenRandomCharacter"
    });
    if (this.isEditable && creationHelperOn()) buttons.unshift({
      icon: "fa-solid fa-user-plus",
      label: "VARBORG.Creation.Tooltip",
      action: "openCreation"
    });
    if (canImprove(this.document)) buttons.unshift({
      icon: "fa-solid fa-arrow-trend-up",
      label: "VARBORG.Improving.Tooltip",
      action: "improve"
    });
    return buttons;
  }

  /** The Improve button: rules 2.8, all on one card. */
  static async #onImprove(event, button) {
    await improveCharacter(this.document);
  }

  /** The Skip button: no feat or power is taken for this Improving. */
  static async #onSkipFeat(event, button) {
    await skipFeatChoice(this.document);
  }

  /** The Roll a feat button: roll the Improving feat instead of choosing (GAPS 257). */
  static async #onRollImprovingFeat(event, button) {
    await rollImprovingFeat(this.document);
  }

  /** The Creation helper button: the steps of rules 2.1 in one window. */
  static #onOpenCreation(event, button) {
    openCreationHelper(this.document);
  }

  /** The Random character button: rolls every step of rules 2.1 (GAPS 256). */
  static async #onRandomCharacter(event, button) {
    await randomCharacter(this.document);
  }

  /** Choose ancestry and class, roll the rest (playtest feedback). */
  static async #onChosenRandomCharacter(event, button) {
    await chosenRandomCharacter(this.document);
  }

  /** A dice button in Details: roll that field on its rules 2.7 table. */
  static async #onRollDetail(event, button) {
    await rollDetail(this.document, button.dataset.field);
  }

  /**
   * Clicking an item, feat or power name opens its description under the
   * row, or closes it. No re-render, so it opens at once; it stays open
   * when the sheet redraws.
   */
  static #onToggleDescription(event, button) {
    const id = button.closest("[data-item-id]")?.dataset.itemId;
    if (!id) return;
    const open = !this.#expanded.has(id);
    if (open) this.#expanded.add(id);
    else this.#expanded.delete(id);
    for (const row of this.element.querySelectorAll(`[data-description-for="${id}"]`)) row.hidden = !open;
  }

  /** The small button beside Movement: edit walk, fly, swim and climb speeds. */
  static async #onEditSpeeds(event, button) {
    await editCharacterSpeeds(this.document);
  }

  /** The strip of condition icons on the Character tab opens the Conditions tab. */
  static #onShowConditions(event, button) {
    this.changeTab("conditions", "primary");
  }

  /** The Command button: ◈ to give the minion two actions on its turn (rules 3.14). */
  static async #onCommandMinion(event, button) {
    const minion = game.actors.get(button.closest("[data-minion-id]")?.dataset.minionId);
    if (minion) await commandMinion(this.document, minion);
  }

  /** A minion's name opens its sheet. */
  static #onOpenMinion(event, button) {
    game.actors.get(button.closest("[data-minion-id]")?.dataset.minionId)?.sheet.render(true);
  }

  /**
   * The Equipment tab (GAPS 287): each slot with what is in it, the items
   * worn anywhere, and the carried items not worn or held, to drag from.
   */
  #equipmentContext() {
    const docs = carriedItems(this.actor);
    const byId = new Map(docs.map(item => [item.id, item]));
    const slots = slotContents(docs.map(slotView));
    const shieldRaised = this.actor.system.shieldRaised;
    const entry = key => {
      const view = slots[key];
      const item = view ? byId.get(view.id) : null;
      const hand = HANDS.includes(key);
      return {
        key,
        label: `VARBORG.Equipment.Slot.${key}`,
        hint: `VARBORG.Equipment.SlotHint.${key}`,
        hand,
        item,
        both: view?.place === "both",
        canSwitch: Boolean(hand && view?.versatile),
        canAttack: item?.type === "weapon",
        canRaise: item?.type === "shield" && !item.system.destroyed && !shieldRaised
      };
    };
    const byName = (a, b) => a.name.localeCompare(b.name);
    return {
      columns: [EQUIPMENT_COLUMNS.left.map(entry), EQUIPMENT_COLUMNS.right.map(entry)],
      hands: EQUIPMENT_HANDS.map(entry),
      worn: slots.worn.map(view => byId.get(view.id)).sort(byName),
      carried: docs.filter(item => !item.system.place).sort(byName)
    };
  }

  /** Clicking a slot: choose a carried item that fits it. */
  static async #onPickSlot(event, button) {
    const slot = button.closest("[data-slot]")?.dataset.slot;
    if (!slot || !this.actor.isOwner) return;
    const i18n = game.i18n;
    const current = button.closest("[data-item-id]")?.dataset.itemId;
    const choices = carriedItems(this.actor)
      .filter(item => item.id !== current && fits(slotView(item), slot)
        && !(HANDS.includes(slot) && [slot, "both"].includes(item.system.place)))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!choices.length) return ui.notifications.info(i18n.localize("VARBORG.Equipment.NothingFits"));
    const picked = await DialogV2.wait({
      classes: [...VB_DIALOG_CLASSES, "var-borg-slot-picker"],
      window: { title: i18n.localize(`VARBORG.Equipment.Slot.${slot}`) },
      content: `<p>${i18n.localize(`VARBORG.Equipment.SlotHint.${slot}`)}</p>`,
      buttons: choices.map(item => ({ action: item.id, label: item.name, icon: "fa-solid fa-hand" })),
      rejectClose: false
    });
    const item = this.actor.items.get(picked);
    if (item) await inOrder(`toggle:${this.document.uuid}`, () => putOn(item, slot));
  }

  /** The cross on a slot takes the item off; it stays carried. */
  static #onTakeOffItem(event, button) {
    const item = this.#itemFor(button);
    if (item) return inOrder(`toggle:${this.document.uuid}`, () => takeOff(item));
  }

  /** The hands button on a versatile weapon: one hand or both. */
  static #onSwitchHands(event, button) {
    const item = this.#itemFor(button);
    if (item) return inOrder(`toggle:${this.document.uuid}`, () => switchHands(item));
  }

  /** The picture button on the Equipment tab: choose a picture to show instead of the skeleton. */
  static #onChooseFigure() {
    if (!this.isEditable) return;
    const picker = new foundry.applications.apps.FilePicker.implementation({
      type: "image",
      current: this.actor.system.equipmentImage,
      callback: path => this.actor.update({ "system.equipmentImage": path })
    });
    return picker.browse();
  }

  /** Back to the skeleton. */
  static #onResetFigure() {
    if (!this.isEditable) return;
    return this.actor.update({ "system.equipmentImage": "" });
  }

  /** The item a button in the inventory belongs to. */
  #itemFor(element) {
    return this.document.items.get(element.closest("[data-item-id]")?.dataset.itemId);
  }

  /** Clicking an ability name opens the test dialog for that ability, with Fortune buttons on its card. */
  /**
   * The Add button in a section heading (inventory, feats, powers, spells):
   * a new item of that type, named such as "New weapon", opened for editing.
   * Its other values are the item type's starting values.
   */
  static async #onCreateItem(event, button) {
    const type = button.dataset.type;
    if (!CONFIG.Item.dataModels[type]) return;
    const i18n = game.i18n;
    const name = i18n.format("VARBORG.Sheet.NewItem", { type: i18n.localize(`TYPES.Item.${type}`).toLocaleLowerCase() });
    const [item] = await this.document.createEmbeddedDocuments("Item", [{ name, type }]);
    item?.sheet.render(true);
  }

  /** A button on the Basic actions bar (rules 3.4). */
  static async #onManualAction(event, button) {
    await runManualAction(this.document, button.dataset.kind);
  }

  static async #onRollAbility(event, button) {
    await rollAbilityTest(this.document, button.dataset.ability, { fortune: true });
  }

  /** − or + under an ability: a temporary change by hand (Sanity: lost Sanity first). */
  static #onAdjustAbility(event, button) {
    // One step per click: fast clicks wait their turn, so a double click adds two (REVIEW.md S2, L41).
    return inOrder(`adjust:${this.document.uuid}`, () => CharacterSheet.#adjustAbility.call(this, event, button));
  }

  static async #adjustAbility(event, button) {
    const key = button.dataset.ability;
    const system = this.document.system;
    const next = stepAbility(key, Number(button.dataset.step), {
      adjust: system.abilityAdjust?.[key] ?? 0,
      sanityLost: system.sanityLost
    });
    await this.document.update({ [`system.abilityAdjust.${key}`]: next.adjust, "system.sanityLost": next.sanityLost });
  }

  /** The Contested test button opens the contest dialog. */
  static async #onRollContest(event, button) {
    await rollContestedTest(this.document);
  }

  /** The Chance Die button rolls 2d6 + Fortune straight away. */
  static async #onRollChance(event, button) {
    await rollChanceDie(this.document);
  }

  /** The Panic button tests Sanity DR12 and rolls on the Panic table if needed. */
  static async #onRollPanic(event, button) {
    await rollPanicTest(this.document);
  }
}
