/**
 * The hazard sheet (ApplicationV2, PLAN step 96a, GAPS 347): a trap or
 * other danger. The Dark Master sets its description, damage, the
 * abilities and DRs to spot, defend against and disable it, its trigger
 * area, how often it goes off and what happens after.
 */

import { canCutOut, cutOutTokenAction } from "../cutout-dialog.mjs";
import { activatePortraitDrag } from "../portrait-drag.mjs";
import { tryDisable } from "../hazards.mjs";
import {
  HAZARD_ABILITIES, HAZARD_AFTER, HAZARD_DRS, HAZARD_FREQUENCIES, HAZARD_SHAPES
} from "../rules/hazards.mjs";
import { CONDITIONS } from "../rules/conditions.mjs";
import { DAMAGE_TYPES } from "../rules/equipment.mjs";
import { TIMER_KINDS, ESCAPE_KINDS } from "../rules/timers.mjs";
import { PERSISTENT_TYPES } from "../rules/persistent.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const TEMPLATES = "systems/var-borg/templates/actor";

/** The three tests on the sheet: [key, label, hint]. */
const TESTS = [
  ["spot", "VARBORG.Hazard.Spot", "VARBORG.Hazard.SpotHint"],
  ["defend", "VARBORG.Hazard.Defend", "VARBORG.Hazard.DefendHint"],
  ["disable", "VARBORG.Hazard.Disable", "VARBORG.Hazard.DisableHint"]
];

/** { value: labelKey } for selectOptions. */
const labelled = (values, prefix) => Object.fromEntries(values.map(v => [v, `${prefix}.${v}`]));

export default class HazardSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "foe", "hazard"],
    position: { width: 520, height: 680 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      cutOutToken: cutOutTokenAction,
      tryDisable: HazardSheet.#tryDisable
    }
  };

  static PARTS = {
    main: { template: `${TEMPLATES}/hazard-sheet.hbs`, scrollable: [""] }
  };

  /** The portrait's art can be dragged into place (module/portrait-drag.mjs). */
  async _onRender(context, options) {
    await super._onRender(context, options);
    activatePortraitDrag(this);
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    const system = actor.system;
    context.actor = actor;
    context.system = system;
    context.editable = this.isEditable;
    context.readonly = !this.isEditable;
    context.damageTypes = { "": "VARBORG.DamageType.none", ...labelled(DAMAGE_TYPES, "VARBORG.DamageType") };
    context.conditions = { "": "VARBORG.Hazard.NoCondition", ...labelled(CONDITIONS, "VARBORG.Condition") };
    context.timerKinds = { "": "VARBORG.Timer.None", ...labelled(TIMER_KINDS, "VARBORG.Timer.Kind") };
    // Rounds ("d4") for a rounds timer, the DR for an escape roll.
    const kind = system.damage.lasts.kind;
    context.lastsValue = kind === "rounds" ? "VARBORG.Timer.RoundsLabel" : ESCAPE_KINDS.includes(kind) ? "VARBORG.Hazard.EscapeDr" : null;
    context.persistentTypes = labelled(PERSISTENT_TYPES, "VARBORG.DamageType");
    context.abilities = labelled(HAZARD_ABILITIES, "VARBORG.Ability");
    context.drs = Object.fromEntries(HAZARD_DRS.map(dr => [dr, `DR${dr}`]));
    context.shapes = labelled(HAZARD_SHAPES, "VARBORG.Hazard.Shapes");
    context.frequencies = labelled(HAZARD_FREQUENCIES, "VARBORG.Hazard.Frequencies");
    context.afters = labelled(HAZARD_AFTER, "VARBORG.Hazard.Afters");
    context.tests = TESTS.map(([key, label, hint]) => ({ key, label, hint, ...system[key] }));
    context.summary = this.#summary(system);
    context.canCutOut = this.isEditable && canCutOut(actor);
    return context;
  }

  /** The Disable button: the selected character tries (step 96c). Needs the token's own sheet. */
  static #tryDisable() {
    const token = this.document.token ?? null;
    if (!token) {
      ui.notifications.warn(game.i18n.localize("VARBORG.Hazard.FromToken"));
      return;
    }
    tryDisable(token);
  }

  /** One line under the name: "d8 piercing · Spot Presence DR14 · Once · Disabled". */
  #summary(system) {
    const i18n = game.i18n;
    const parts = [];
    const { formula, type } = system.damage;
    if (formula) parts.push(type ? `${formula} ${i18n.localize(`VARBORG.DamageType.${type}`).toLowerCase()}` : formula);
    parts.push(i18n.format("VARBORG.Hazard.SpotSummary", {
      ability: i18n.localize(`VARBORG.Ability.${system.spot.ability}`), dr: system.spot.dr
    }));
    parts.push(i18n.localize(`VARBORG.Hazard.Frequencies.${system.frequency}`));
    if (system.disabled) parts.push(i18n.localize("VARBORG.Hazard.Disabled"));
    return parts.join(" · ");
  }
}
