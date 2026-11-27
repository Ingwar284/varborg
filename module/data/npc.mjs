/**
 * Data for an NPC (actor type "npc", step 95): a person the party meets.
 * It has a description, personality traits, and sometimes a physical mark
 * or an idiosyncrasy (GAPS 343), and an affinity towards the party, 2d6
 * (GAPS 344).
 *
 * It also has everything a foe has (step 95c, GAPS 346): tier, category,
 * HP, Morale, armour, initiative bonus, attacks and passives, and in a
 * fight it is a foe in every way. So it builds on the foe's data: HP is
 * kept at or below max HP, the "first time it would drop to 0 HP"
 * passives work, and its loot drops in a chest at 0 HP.
 *
 * A merchant (step 95d, GAPS 345) uses its loot as its stock and its
 * silver as its purse; players open its shop from its token
 * (module/merchant.mjs).
 */

import FoeData from "./foe.mjs";
import { missingTokenDefaults } from "../rules/tokens.mjs";
import { NPC_DETAIL_FIELDS, AFFINITY_MIN, AFFINITY_MAX, AFFINITY_FORMULA } from "../rules/npc.mjs";
import { rollNpcDetails } from "../personality.mjs";

const { BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

export default class NpcData extends FoeData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      // What the NPC looks like and who they are. Players can read it.
      description: new StringField({ required: true, initial: "" }),
      // Rolled on the rules 2.7 tables (GAPS 343). Dark Master only.
      details: new SchemaField(Object.fromEntries(
        NPC_DETAIL_FIELDS.map(field => [field, new StringField({ required: true, initial: "" })])
      )),
      // Towards the party, 2 … 12 (GAPS 344). Rolled on creation; the Dark
      // Master can set it on the bar or reroll it. Dark Master only.
      affinity: new NumberField({
        required: true, nullable: false, integer: true, min: AFFINITY_MIN, max: AFFINITY_MAX, initial: 7
      }),
      // A merchant (step 95d, GAPS 345): players next to its token open a
      // shop. Its loot is its stock and its silver its purse, both finite.
      merchant: new BooleanField({ initial: false })
    };
  }

  /**
   * On creation: what a foe does (HP no higher than max HP), then the NPC's
   * own token defaults (neutral and linked, in place of the foe's), the
   * affinity rolled on 2d6 (GAPS 344) and the details rolled (GAPS 343),
   * unless the NPC already comes with them (a copy, or an import).
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    this.parent.updateSource(missingTokenDefaults("npc", data));
    if (data.system?.affinity === undefined) {
      const roll = await new Roll(AFFINITY_FORMULA).evaluate();
      this.parent.updateSource({ "system.affinity": roll.total });
    }
    const given = data.system?.details ?? {};
    if (NPC_DETAIL_FIELDS.some(field => given[field])) return;
    try {
      const details = await rollNpcDetails();
      this.parent.updateSource({ "system.details": details });
    } catch (error) {
      console.error("VÅR BORG | Could not roll the NPC's details", error);
    }
  }
}
