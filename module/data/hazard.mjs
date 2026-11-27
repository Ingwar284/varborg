/**
 * Data for a hazard (actor type "hazard", PLAN step 96, GAPS 347): a trap
 * or other danger placed on the map. Its token is hidden when placed and
 * carries a trigger area (module/hazards.mjs, step 96b). The rules maths
 * is in module/rules/hazards.mjs.
 */

import { missingTokenDefaults } from "../rules/tokens.mjs";
import {
  HAZARD_FREQUENCIES, HAZARD_AFTER, HAZARD_SHAPES, HAZARD_DEFAULTS, HAZARD_ABILITIES, HAZARD_DRS
} from "../rules/hazards.mjs";
import { CONDITIONS } from "../rules/conditions.mjs";
import { DAMAGE_TYPES } from "../rules/equipment.mjs";
import { TIMER_KINDS } from "../rules/timers.mjs";
import { PERSISTENT_TYPES } from "../rules/persistent.mjs";

const { BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

/** An ability and DR, such as Agility DR12. */
function testField({ ability, dr }) {
  return {
    ability: new StringField({ required: true, choices: HAZARD_ABILITIES, initial: ability }),
    dr: new NumberField({ required: true, nullable: false, integer: true, choices: HAZARD_DRS, initial: dr })
  };
}

export default class HazardData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      // What it is and how it looks. Only the Dark Master sees it until it is revealed.
      description: new StringField({ required: true, initial: "" }),
      damage: new SchemaField({
        // Dice, such as "d8" or "2d6"; blank for none.
        formula: new StringField({ required: true, initial: "d6" }),
        type: new StringField({ required: true, blank: true, choices: ["", ...DAMAGE_TYPES], initial: "" }),
        // A condition it gives on a Failure or Ruin; blank for none.
        condition: new StringField({ required: true, blank: true, choices: ["", ...CONDITIONS], initial: "" }),
        // How long the condition lasts: a timer kind (GAPS 129), "" until
        // removed. `rounds` is the rounds ("d4") or an escape roll's DR.
        lasts: new SchemaField({
          kind: new StringField({ required: true, blank: true, choices: ["", ...TIMER_KINDS], initial: "" }),
          rounds: new StringField({ required: true, blank: true, initial: "" })
        })
      }),
      // Persistent damage on a Failure or Ruin, such as d4 fire; blank for none.
      persistent: new SchemaField({
        formula: new StringField({ required: true, blank: true, initial: "" }),
        type: new StringField({ required: true, choices: PERSISTENT_TYPES, initial: "fire" })
      }),
      spot: new SchemaField(testField(HAZARD_DEFAULTS.spot)),
      defend: new SchemaField(testField(HAZARD_DEFAULTS.defend)),
      disable: new SchemaField({
        ...testField(HAZARD_DEFAULTS.disable),
        // How it is disabled, such as "jam the plate with a spike".
        method: new StringField({ required: true, initial: "" })
      }),
      area: new SchemaField({
        shape: new StringField({ required: true, choices: HAZARD_SHAPES, initial: "square" }),
        // A square's side, a circle's radius or a line's length, in feet.
        size: new NumberField({ required: true, nullable: false, integer: true, min: 5, initial: 5 })
      }),
      frequency: new StringField({ required: true, choices: HAZARD_FREQUENCIES, initial: "once" }),
      after: new StringField({ required: true, choices: HAZARD_AFTER, initial: "show" }),
      // Foes do not set it off (they know where it is).
      foesKnow: new BooleanField({ initial: false }),
      disabled: new BooleanField({ initial: false })
    };
  }

  /** On creation: the token defaults (hidden, neutral, not linked, no bars, no vision). */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    this.parent.updateSource(missingTokenDefaults("hazard", data));
  }
}
