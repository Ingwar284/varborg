/**
 * Item sheets (ApplicationV2) for weapons, armour, shields, gear,
 * containers, feats, classes, ancestries and backgrounds. The carried items
 * share a header (picture, name, price, equipped, cumbersome) and a
 * description; the middle part changes with the item type. Feats, and
 * classes, ancestries and backgrounds, have headers of their own.
 * Every change is saved as soon as you leave a field.
 */

import { WeaponData, ShieldData, GearData } from "../data/equipment.mjs";
import FeatData from "../data/feat.mjs";
import { BELONGING_SOURCES, canBeImproving } from "../rules/feats.mjs";
import PowerData from "../data/power.mjs";
import SpellData from "../data/spell.mjs";
import { AREA_SHAPE_LABELS, AREA_AFFECTS_LABELS } from "../data/area.mjs";
import { POINT_SHAPES } from "../rules/areas.mjs";
import { LASTING_ACTIONS, lastingContext, listenToLasting, optionAreasContext, listenToOptionAreas } from "./lasting-part.mjs";
import { powerDr, powerOutcome } from "../rules/powers.mjs";
import { gloomTest } from "../rules/gloom.mjs";
import { castingDr } from "../rules/spells.mjs";
import { ClassData, AncestryData } from "../data/origins.mjs";
import { FREQUENCY_LABELS } from "../data/uses.mjs";
import { ARMOUR_TIER_MIN, ARMOUR_TIER_MAX } from "../rules/equipment.mjs";
import { ABILITIES } from "../rules/abilities.mjs";
import { EFFECTS_TEMPLATE, EFFECT_ACTIONS, effectsContext, listenToEffects } from "./item-effects-part.mjs";
import { WORN_AS_CHOICES } from "../rules/slots.mjs";
import { putOnUsual, takeOff } from "../equip.mjs";
import { OUTCOMES_TEMPLATE, OUTCOME_ACTIONS, outcomesContext, listenToOutcomes } from "./outcomes-part.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

const TEMPLATES = "systems/var-borg/templates/item";

class EquipmentSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "item"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { ...EFFECT_ACTIONS, ...LASTING_ACTIONS }
  };

  /** Each sheet below names its own middle part. */
  static detailsTemplate = "";

  /** Containers and scrolls have no effects (PLAN step 49a). */
  static hasEffects = true;

  /** Gear and thrown weapons have an area (GAPS 314, PLAN step 68). */
  static hasArea = false;

  static get PARTS() {
    return {
      header: { template: `${TEMPLATES}/item-header.hbs` },
      details: { template: this.detailsTemplate },
      ...(this.hasArea ? { area: { template: `${TEMPLATES}/item-area.hbs` } } : {}),
      description: { template: `${TEMPLATES}/item-description.hbs` },
      ...(this.hasEffects ? { effects: { template: EFFECTS_TEMPLATE } } : {})
    };
  }

  /**
   * Whether the Area part has anything in it now. A weapon's is empty
   * unless it can be thrown; the part itself is always there, so it keeps
   * its place on the sheet when the weapon changes.
   */
  get showsArea() {
    return this.constructor.hasArea;
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    const part = await super._preparePartContext(partId, context, options);
    if (partId !== "area") return part;
    if (!this.showsArea) return { ...part, hideArea: true };
    const damageTypes = { "": "VARBORG.DamageType.none", ...WeaponData.DAMAGE_TYPES };
    // Gear and grenades can be tossed (GAPS 314).
    return { ...part, canToss: true, ...areaContext(this.document.system), ...lastingContext(this.document.system, damageTypes) };
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.item = this.document;
    context.system = this.document.system;
    // Gear and containers are carried, never equipped.
    context.canEquip = "equipped" in this.document.system;
    // A foe's or minion's attack has no price, traits or expendable die, and is not carried.
    context.forFoe = ["foe", "npc", "minion"].includes(this.document.actor?.type);
    // How the item is worn (GAPS 287): the Equipment tab's slots.
    context.wornAsChoices = Object.fromEntries(WORN_AS_CHOICES.map(key => [key, `VARBORG.Equipment.WornAs.${key || "none"}`]));
    return Object.assign(context, effectsContext(this.document));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    listenToEffects(this);
    if (this.showsArea) listenToLasting(this);
    // The Equipped box puts the item where it usually goes, taking off
    // what is in the way, like the Inventory tab's tick (GAPS 287).
    this.element.querySelector("input[data-equip-toggle]")?.addEventListener("change", event => {
      if (event.currentTarget.checked) putOnUsual(this.document);
      else takeOff(this.document);
    });
  }
}

export class WeaponSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/weapon-details.hbs`;
  static hasArea = true;

  /** Only a weapon that can be thrown (a grenade) has an area; a foe's attack never does. */
  get showsArea() {
    const system = this.document.system;
    return !["foe", "npc", "minion"].includes(this.document.actor?.type) && (system.kind === "throw" || system.thrown > 0);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.kinds = WeaponData.KINDS;
    // Foe attacks are either melee or ranged (rules 6).
    context.foeKinds = { melee: "VARBORG.Foe.Melee", shoot: "VARBORG.Foe.Ranged" };
    context.damageTypes = WeaponData.DAMAGE_TYPES;
    context.expendableDice = WeaponData.EXPENDABLE_DICE;
    // The ability its attacks test instead of the usual one (GAPS 215).
    context.attackAbilities = { "": "VARBORG.Weapon.AttackAbilityUsual", ...Object.fromEntries(ABILITIES.map(key => [key, `VARBORG.Ability.${key}`])) };
    return context;
  }
}

export class ArmourSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/armour-details.hbs`;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.tiers = {};
    for (let tier = ARMOUR_TIER_MIN; tier <= ARMOUR_TIER_MAX; tier++) {
      context.tiers[tier] = `VARBORG.Armour.Tier${tier}`;
    }
    return context;
  }
}

export class ShieldSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/shield-details.hbs`;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.sizes = ShieldData.SIZES;
    return context;
  }
}

export class GearSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/gear-details.hbs`;
  static hasArea = true;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.expendableDice = GearData.EXPENDABLE_DICE;
    context.lightKinds = GearData.LIGHT_KINDS;
    context.showLightMinutes = ["burns", "fuel"].includes(this.document.system.light);
    context.showLightRange = ["burns", "lamp"].includes(this.document.system.light);
    context.frequencies = FREQUENCY_LABELS;
    return context;
  }
}

export class ContainerSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/container-details.hbs`;
  static hasEffects = false;
}

/**
 * Relics (rules 4.2): carried like gear, with Always on, the use, the
 * Ember pool gain, Destroyed, the two values, the Last Rite and the
 * drawback. The description is the relic's effect.
 */
export class RelicSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/relic-details.hbs`;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.frequencies = FREQUENCY_LABELS;
    return context;
  }
}

/**
 * The "Belongs to" box of an ancestry or class feat or power (GAPS 180),
 * labelled "Ancestry" or "Class".
 */
function belongingContext(system) {
  const show = BELONGING_SOURCES.includes(system.source);
  return { showBelongsTo: show, belongsToLabel: show ? `VARBORG.Feat.BelongsTo.${system.source}` : "" };
}

/**
 * Feats are not carried, so their sheet has its own header (picture, name,
 * source, gained through Improving) and no price or cumbersome box.
 */
export class FeatSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "item"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: EFFECT_ACTIONS
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/feat-header.hbs` },
    description: { template: `${TEMPLATES}/item-description.hbs` },
    effects: { template: EFFECTS_TEMPLATE }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.item = this.document;
    context.system = this.document.system;
    context.sources = FeatData.SOURCES;
    Object.assign(context, belongingContext(this.document.system));
    // Foes, minions and vehicles never improve, so their passives can't be
    // gained through Improving; nor can difficulty feats (rules 4.6).
    context.canImprove = !["foe", "npc", "minion", "vehicle"].includes(this.document.actor?.type) && canBeImproving(this.document.system.source);
    context.frequencies = FREQUENCY_LABELS;
    context.activations = FeatData.ACTIVATIONS;
    return Object.assign(context, effectsContext(this.document));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    listenToEffects(this);
  }
}

/**
 * Powers (rules 3.10): the feat header (picture, name, source), then the
 * resource, cost, actions, test, damage, Sustained and the outcome texts,
 * then a description. A gloom ability (resource Gloom, rules 6) shows its
 * own fields instead: the test (Agility DR12 defence or its own), DR,
 * Failure and Ruin damage, and the condition each gives.
 */
export class PowerSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "item"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { ...EFFECT_ACTIONS, ...OUTCOME_ACTIONS, ...LASTING_ACTIONS }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/feat-header.hbs` },
    details: { template: `${TEMPLATES}/power-details.hbs` },
    area: { template: `${TEMPLATES}/item-area.hbs` },
    description: { template: `${TEMPLATES}/item-description.hbs` },
    outcomes: { template: OUTCOMES_TEMPLATE },
    buff: { template: EFFECTS_TEMPLATE },
    effects: { template: EFFECTS_TEMPLATE }
  };

  /**
   * The buff part shows the buff's effects with the effects template
   * (step 51c): it reads them as its effectsPart.
   * @override
   */
  async _preparePartContext(partId, context, options) {
    const part = await super._preparePartContext(partId, context, options);
    if (partId === "buff") return { ...part, effectsPart: part.buffPart ?? null };
    if (partId === "area") return { ...part, ...areaContext(this.document.system), ...lastingContext(this.document.system, part.damageTypes), ...optionAreasContext(this.document.system) };
    return part;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // Damage types, blank for none (step 50b3).
    context.damageTypes = { "": "VARBORG.DamageType.none", ...WeaponData.DAMAGE_TYPES };
    const system = this.document.system;
    context.item = this.document;
    context.system = system;
    context.sources = PowerData.SOURCES;
    Object.assign(context, belongingContext(system));
    context.canImprove = false;
    context.resources = PowerData.RESOURCES;
    Object.assign(context, effectsContext(this.document));
    // What it gives its targets or user, and the buff (step 51c). A gloom
    // ability's is given when the character presses Take (step 52c).
    Object.assign(context, outcomesContext(this.document));
    if ((system.outcomeEffects ?? []).some(entry => entry.kind === "buff")) Object.assign(context, effectsContext(this.document, "buffEffects"));

    context.isGloom = system.resource === "gloom";
    if (context.isGloom) return this.#gloomContext(context, system);
    context.testAbilities = PowerData.TEST_ABILITIES;
    // Its own damage multiplier by result; the usual one shows as a placeholder.
    context.damageTimes = ["triumph", "success", "failure", "ruin"].map(tier => ({
      tier,
      label: `VARBORG.Tier.${tier}`,
      value: system.damageTimes?.[tier] ?? "",
      usual: powerOutcome(tier).multiplier
    }));
    const named = system.ability !== "usual";
    context.drHint = game.i18n.format(named ? "VARBORG.Power.DrHintNamed" : "VARBORG.Power.DrHint", {
      dr: powerDr(system.cost),
      ability: named ? game.i18n.localize(`VARBORG.Ability.${system.ability}`) : ""
    });
    context.outcomes = ["triumph", "success", "failure", "ruin"].map(key => ({
      key,
      label: `VARBORG.Tier.${key}`,
      value: system.outcomes[key],
      placeholder: game.i18n.localize(`VARBORG.Power.Outcome.${key}`)
    }));
    return context;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    listenToEffects(this);
    listenToOutcomes(this);
    listenToLasting(this);
    listenToOptionAreas(this);
  }

  /** The fields a gloom ability shows. */
  #gloomContext(context, system) {
    const i18n = game.i18n;
    const test = gloomTest(system);
    const kind = test.own ? "own" : "defence";
    context.gloomTests = PowerData.GLOOM_TESTS;
    context.gloomConditions = PowerData.GLOOM_CONDITIONS;
    context.timerKinds = PowerData.TIMER_KINDS;
    context.ownTest = test.own;
    context.drHint = i18n.format(test.own ? "VARBORG.Gloom.OwnTest" : "VARBORG.Gloom.DefenceTest", {
      ability: i18n.localize(`VARBORG.Ability.${test.ability}`), dr: test.dr
    });
    context.outcomes = ["triumph", "success", "failure", "ruin"].map(key => ({
      key,
      label: `VARBORG.Tier.${key}`,
      value: system.outcomes[key],
      placeholder: i18n.localize(`VARBORG.Gloom.Outcome.${kind}.${key}`)
    }));
    return context;
  }
}

/**
 * Spells (rules 3.11): picture and name, then the spell list, cost,
 * actions, damage, Sustained and the outcome texts, then a description.
 */
export class SpellSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "item"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { ...EFFECT_ACTIONS, ...OUTCOME_ACTIONS, ...LASTING_ACTIONS }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/origin-header.hbs` },
    details: { template: `${TEMPLATES}/spell-details.hbs` },
    area: { template: `${TEMPLATES}/item-area.hbs` },
    description: { template: `${TEMPLATES}/item-description.hbs` },
    outcomes: { template: OUTCOMES_TEMPLATE },
    buff: { template: EFFECTS_TEMPLATE },
    effects: { template: EFFECTS_TEMPLATE }
  };

  /**
   * The buff part shows the buff's effects with the effects template
   * (step 51c): it reads them as its effectsPart.
   * @override
   */
  async _preparePartContext(partId, context, options) {
    const part = await super._preparePartContext(partId, context, options);
    if (partId === "buff") return { ...part, effectsPart: part.buffPart ?? null };
    if (partId === "area") return { ...part, ...areaContext(this.document.system), ...lastingContext(this.document.system, part.damageTypes), ...optionAreasContext(this.document.system) };
    return part;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // Damage types, blank for none (step 50b3).
    context.damageTypes = { "": "VARBORG.DamageType.none", ...WeaponData.DAMAGE_TYPES };
    const system = this.document.system;
    context.item = this.document;
    context.system = system;
    context.hint = "VARBORG.Spell.SheetHint";
    Object.assign(context, effectsContext(this.document));
    // What it gives its targets or user, and the buff (step 51c). A gloom
    // ability's is given when the character presses Take (step 52c).
    Object.assign(context, outcomesContext(this.document));
    if ((system.outcomeEffects ?? []).some(entry => entry.kind === "buff")) Object.assign(context, effectsContext(this.document, "buffEffects"));
    return spellContext(context, system, "VARBORG.Spell.DrHint");
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    listenToEffects(this);
    listenToOutcomes(this);
    listenToLasting(this);
    listenToOptionAreas(this);
  }
}

/**
 * The spell's fields on its sheet: list, DR hint and outcome boxes. Shared
 * by spells and scrolls.
 */
function spellContext(context, system, drHintKey) {
  context.spellLists = SpellData.SPELL_LISTS;
  // A ritual: its own DR and casting time, no ember cost (rules 7, GAPS 186).
  context.isRitual = Boolean(system.ritual);
  // Tome keeper: the In spellbook box, on a character who has it (GAPS 217).
  context.showSpellbook = drHintKey === "VARBORG.Spell.DrHint" && (context.document?.actor ?? context.item?.actor)?.system?.statBonuses?.spellbookNoBane?.set > 0;
  context.ritualDrs = SpellData.RITUAL_DRS;
  context.drHint = game.i18n.format(context.isRitual ? "VARBORG.Spell.RitualSheetDrHint" : drHintKey, { dr: castingDr(system) });
  context.outcomes = ["triumph", "success", "failure", "ruin"].map(key => ({
    key,
    label: `VARBORG.Tier.${key}`,
    value: system.outcomes[key],
    placeholder: game.i18n.localize(`VARBORG.Spell.Outcome.${key}`)
  }));
  return context;
}

/**
 * Scrolls (rules 3.11 Scrolls): carried like gear (price, cumbersome),
 * with the spell's fields written on it.
 */
export class ScrollSheet extends EquipmentSheet {
  static detailsTemplate = `${TEMPLATES}/spell-details.hbs`;
  static hasEffects = false;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.scrollHint = "VARBORG.Spell.ScrollSheetHint";
    return spellContext(context, this.document.system, "VARBORG.Spell.ScrollDrHint");
  }
}

/**
 * Class, ancestry and background: not carried, so a header with only the
 * picture, name and a hint, then the type's own fields and a description.
 */
class OriginSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "item"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: EFFECT_ACTIONS
  };

  /** Each sheet below names its own middle part, if it has one. */
  static detailsTemplate = "";

  /** Backgrounds have no effects (PLAN step 49a). */
  static hasEffects = true;

  static get PARTS() {
    return {
      header: { template: `${TEMPLATES}/origin-header.hbs` },
      ...(this.detailsTemplate ? { details: { template: this.detailsTemplate } } : {}),
      description: { template: `${TEMPLATES}/item-description.hbs` },
      ...(this.hasEffects ? { effects: { template: EFFECTS_TEMPLATE } } : {})
    };
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.item = this.document;
    context.system = this.document.system;
    context.hint = `VARBORG.Origin.Hint.${this.document.type}`;
    return Object.assign(context, effectsContext(this.document));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    listenToEffects(this);
  }
}

export class ClassSheet extends OriginSheet {
  static detailsTemplate = `${TEMPLATES}/class-details.hbs`;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.abilities = ClassData.ABILITIES;
    context.spellLists = ClassData.SPELL_LISTS;
    context.startingDice = ClassData.STARTING_DICE;
    context.weaponry = ClassData.WEAPONRY;
    return context;
  }
}

export class AncestrySheet extends OriginSheet {
  static detailsTemplate = `${TEMPLATES}/ancestry-details.hbs`;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.randomChances = AncestryData.RANDOM_CHANCES;
    return context;
  }
}

export class BackgroundSheet extends OriginSheet {
  static detailsTemplate = `${TEMPLATES}/background-details.hbs`;
  static hasEffects = false;
}

/** The Area part's choices and which boxes it shows (playtest feedback). */
function areaContext(system) {
  const shape = system.area?.shape ?? "";
  return {
    areaShapes: AREA_SHAPE_LABELS,
    areaAffects: AREA_AFFECTS_LABELS,
    // A burst or square is placed at a point: it has a range (GAPS 314).
    areaIsBurst: POINT_SHAPES.includes(shape),
    areaHasWidth: shape === "line" || shape === "wall"
  };
}
