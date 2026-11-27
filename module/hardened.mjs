/**
 * Hardened foes in Foundry (GAPS 353). The maths lives in
 * module/rules/rank.mjs.
 *
 * - HP: the party's average number of improvements, taken when the
 *   Hardened box is ticked (module/data/foe.mjs).
 * - Damage: the rank of the character it hits; a minion uses its owner's,
 *   anyone else the party's.
 * - Characters defend against it, and test against its gloom abilities,
 *   with Bane (module/dice/defence.mjs, module/dice/gloom.mjs).
 */

import { averageImprovements, hardenedMultiplier, rankFor, multiplied } from "./rules/rank.mjs";
import { fightsAsFoe } from "./rules/foe.mjs";

/**
 * The party's average number of improvements, rounded down: the members of
 * every party actor, or with no party, every character a player owns.
 * @returns {number}
 */
export function partyImprovements() {
  const actors = game.actors ?? [];
  let members = actors.filter(actor => actor.type === "party").flatMap(party => party.system.memberActors ?? []);
  if (!members.length) members = actors.filter(actor => actor.type === "character" && actor.hasPlayerOwner);
  return averageImprovements([...new Set(members)].map(actor => actor.system.improvements));
}

/** How many times the one being hit counts as improved. */
export function defenderImprovements(actor) {
  if (actor?.type === "character") return actor.system.improvements ?? 0;
  const owner = actor?.type === "minion" ? actor.system.ownerActor : null;
  if (owner) return owner.system.improvements ?? 0;
  return partyImprovements();
}

/**
 * What a Hardened attacker does to this defender, or null when it is not Hardened.
 * @param {Actor} foe       The attacker.
 * @param {Actor} defender  The one defending or testing.
 * @returns {{multiplier: number, rank: string, note: string}|null}
 */
export function hardenedAgainst(foe, defender) {
  if (!foe || !fightsAsFoe(foe) || !foe.system.hardened) return null;
  const improvements = defenderImprovements(defender);
  const multiplier = hardenedMultiplier(improvements);
  const rank = rankFor(improvements);
  const note = game.i18n.format("VARBORG.Hardened.Note", {
    name: foe.name, multiplier: String(multiplier), rank: game.i18n.localize(`VARBORG.Rank.${rank}`)
  });
  return { multiplier, rank, note };
}

/** Rolled damage times a Hardened multiplier (1 when not Hardened). */
export function hardenedDamage(rolled, multiplier) {
  return multiplier && multiplier !== 1 ? multiplied(rolled, multiplier) : rolled;
}
