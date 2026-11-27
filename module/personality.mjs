/**
 * Rolling a character's details on the rules 2.7 tables (GAPS 255):
 * personality traits (2× d100), physical mark, idiosyncrasy and call to
 * adventure (d100 each). The tables are in the Roll Tables compendium
 * (content/tables). Each roll replaces the field and is shown in chat.
 *
 * The plain maths is in module/rules/random.mjs.
 */

import { DETAIL_FIELDS, DETAIL_DRAWS, DETAIL_SEPARATOR, MAX_DETAIL_TRIES, detailText, keepResult } from "./rules/random.mjs";
import { NPC_DETAIL_FIELDS, NPC_CHANCE_FIELDS, NPC_DETAIL_CHANCE, npcGetsDetail } from "./rules/npc.mjs";

/** The roll table for each Details field. */
const DETAIL_TABLES = {
  personality: "Compendium.var-borg.tables.RollTable.vbTablePersona00",
  physicalMark: "Compendium.var-borg.tables.RollTable.vbTableMark00000",
  idiosyncrasy: "Compendium.var-borg.tables.RollTable.vbTableIdiosyn00",
  callToAdventure: "Compendium.var-borg.tables.RollTable.vbTableCall00000"
};

/**
 * Draw one Details field from its table, without writing it anywhere.
 * @param {string} field  One of DETAIL_FIELDS.
 * @returns {Promise<{table: RollTable, value: string, draws: object[]}|null>}
 *   The text, the table and the draws that were kept; null if the table is
 *   missing or gave nothing.
 */
async function drawDetail(field) {
  const table = await fromUuid(DETAIL_TABLES[field]).catch(() => null);
  if (!table) {
    ui.notifications.warn("VARBORG.Personality.TableMissing", { localize: true });
    return null;
  }

  // Draw the results first (without chat), so a repeated trait can be rolled again.
  const draws = [];
  const texts = [];
  for (let tries = 0; texts.length < DETAIL_DRAWS[field] && tries < MAX_DETAIL_TRIES; tries++) {
    const draw = await table.draw({ displayChat: false });
    const result = draw.results[0];
    const text = detailText(result?.description || result?.name || "");
    if (!keepResult(texts, text)) continue;
    texts.push(text);
    draws.push(draw);
  }
  if (!texts.length) return null;
  return { table, value: texts.join(DETAIL_SEPARATOR), draws };
}

/**
 * Roll one Details field on its table and write it to the character or NPC.
 * An NPC has no call to adventure, and its rolls are shown to the Dark
 * Master only (GAPS 343).
 * @param {Actor} actor  A character or an NPC.
 * @param {string} field One of DETAIL_FIELDS (an NPC: NPC_DETAIL_FIELDS).
 * @param {object} [options]
 * @param {boolean} [options.chat=true]  Show each draw in chat.
 * @returns {Promise<string|null>} The new text, or null if nothing was rolled.
 */
export async function rollDetail(actor, field, { chat = true } = {}) {
  const fields = { character: DETAIL_FIELDS, npc: NPC_DETAIL_FIELDS }[actor?.type];
  if (!fields?.includes(field) || !actor.isOwner) return null;
  const rolled = await drawDetail(field);
  if (!rolled) return null;
  await actor.update({ [`system.details.${field}`]: rolled.value });

  if (chat) {
    const speaker = ChatMessage.getSpeaker({ actor });
    const messageOptions = actor.type === "npc" ? { rollMode: CONST.DICE_ROLL_MODES.PRIVATE } : {};
    for (const draw of rolled.draws) {
      await rolled.table.toMessage(draw.results, { roll: draw.roll, messageData: { speaker }, messageOptions });
    }
  }
  return rolled.value;
}

/**
 * A new NPC's details (GAPS 343): personality traits as for a character
 * (2× d100); the physical mark and the idiosyncrasy each only on a d6 of
 * 1–2, otherwise blank. Nothing goes to chat.
 * @returns {Promise<Record<string, string>>} Such as { personality: "…", physicalMark: "" }.
 */
export async function rollNpcDetails() {
  const values = {};
  for (const field of NPC_DETAIL_FIELDS) {
    values[field] = "";
    if (NPC_CHANCE_FIELDS.includes(field)) {
      const chance = await new Roll(`1d${NPC_DETAIL_CHANCE.die}`).evaluate();
      if (!npcGetsDetail(chance.total)) continue;
    }
    values[field] = (await drawDetail(field))?.value ?? "";
  }
  return values;
}

/**
 * Roll all four Details fields.
 * @param {Actor} actor  A character.
 * @param {object} [options]  As for rollDetail.
 * @returns {Promise<Record<string, string|null>>} The new text of each field.
 */
export async function rollAllDetails(actor, options = {}) {
  const values = {};
  for (const field of DETAIL_FIELDS) values[field] = await rollDetail(actor, field, options);
  return values;
}
