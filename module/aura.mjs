/**
 * Auras in combat (step 51a2, GAPS 207): the Druid's Primal Conduit. At
 * the start of each combatant's turn, every other character in the combat
 * with an "aura" hook whose token is close enough acts on it: an ally (a
 * player character or minion) regains HP (auraHeal), a foe takes damage
 * (auraHurt, soaked by its armour like any hit, at least 1).
 *
 * A foe's aura (step 52b, GAPS 241) is a reminder: when a player
 * character or minion starts its turn close enough, a card names them
 * with the passive's note, and rolls its amount if it has one (Ember
 * Robes: d4 fire damage). The Dark Master applies the rest.
 *
 * The distance rule lives in module/rules/item-effects.mjs (auraReaches).
 * Run by the Dark Master's client, from the combat's turn start.
 */

import { auraReaches } from "./rules/item-effects.mjs";
import { itemHooks } from "./effects.mjs";
import { isDead } from "./deaths-door.mjs";
import { inflictDamage } from "./dice/morale.mjs";
import { fightsAsFoe } from "./rules/foe.mjs";
import { centreFeet } from "./canvas/token-gap.mjs";

/** Who an aura's heal reaches: the players' side. */
const ALLY_TYPES = ["character", "minion"];

/**
 * The distance in feet between two combatants' tokens on the canvas, or
 * null when either is not on the scene being viewed.
 */
function tokenFeet(a, b) {
  const one = a.token?.object;
  const two = b.token?.object;
  if (!one || !two || !canvas?.grid || a.token.parent !== b.token.parent) return null;
  return {
    centreDistance: centreFeet(one, two),
    sizeA: Math.max(a.token.width, a.token.height),
    sizeB: Math.max(b.token.width, b.token.height),
    gridDistance: canvas.grid.distance
  };
}

/**
 * The auras that reach the combatant starting its turn, and what they do.
 * @param {Combat} combat
 * @param {Combatant} combatant  The one starting its turn.
 */
export async function runAuras(combat, combatant) {
  const target = combatant.actor;
  if (!target || !game.user.isGM) return;
  const isAlly = ALLY_TYPES.includes(target.type);
  const isFoe = fightsAsFoe(target);
  if (!isAlly && !isFoe) return;
  for (const source of combat.combatants) {
    const owner = source.actor;
    if (!owner || source === combatant || owner === target) continue;
    if (owner.type === "character" ? isDead(owner) : !(fightsAsFoe(owner) && owner.system.hp.value > 0)) continue;
    const hooks = fightsAsFoe(owner)
      // A foe's aura reaches the players' side (step 52b).
      ? (isAlly ? itemHooks(owner, "aura").filter(hook => ["reminder", "roll"].includes(hook.action)) : [])
      : itemHooks(owner, "aura").filter(hook => (isAlly ? hook.action === "auraHeal" : hook.action === "auraHurt"));
    if (!hooks.length) continue;
    const feet = tokenFeet(source, combatant);
    if (!feet) continue;
    for (const hook of hooks) {
      if (!auraReaches({ ...feet, radius: Number(hook.value) })) continue;
      await auraAction(owner, target, hook);
    }
  }
}

/** One aura acting on one creature, with a chat line. */
async function auraAction(owner, target, hook) {
  const i18n = game.i18n;
  if (["reminder", "roll"].includes(hook.action)) {
    // A foe's aura: a reminder naming who is in it, with its roll (step 52b).
    const roll = hook.amount ? await new Roll(hook.amount).evaluate() : null;
    const lines = [
      i18n.format("VARBORG.Effects.AuraReminder", { item: hook.item, owner: owner.name, name: target.name, feet: hook.value }),
      hook.note,
      roll ? i18n.format("VARBORG.Effects.HookRolled", { amount: hook.amount, total: roll.total }) : null
    ].filter(Boolean);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: owner }),
      content: `<div class="var-borg-card">${lines.map(line => `<p>${foundry.utils.escapeHTML(line)}</p>`).join("")}</div>`,
      rolls: roll ? [roll] : [],
      sound: roll ? CONFIG.sounds.dice : null
    });
    return;
  }
  const roll = await new Roll(hook.amount || "1").evaluate();
  if (hook.action === "auraHurt") {
    // The foe's damage card says the rest.
    await inflictDamage(target, roll.total, target.system.armour ?? "", hook.item);
    return;
  }
  const hp = target.system.hp;
  if (!hp || hp.value >= hp.max || (target.type === "character" && isDead(target))) return;
  const from = hp.value;
  const to = Math.min(hp.max, from + roll.total);
  await target.update({ "system.hp.value": to });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: owner }),
    content: `<div class="var-borg-card"><p>${foundry.utils.escapeHTML(i18n.format("VARBORG.Effects.AuraHeal", {
      item: hook.item, name: target.name, amount: to - from, from, to
    }))}</p></div>`
  });
}
