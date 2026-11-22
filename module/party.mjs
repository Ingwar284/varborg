/**
 * The party (actor type "party", PLAN step 91) in Foundry: who belongs to
 * it, adding and taking out members, what the party sheet shows of each,
 * and keeping it up to date.
 *
 * A character is a member. Its minions (module/minions.mjs ownedMinions)
 * and its vehicles belong to the party through it: the vehicles made for
 * it (vehiclesMadeForCharacter) and any vehicle it drives.
 */

import { ABILITIES } from "./rules/abilities.mjs";
import { withMember, withoutMember, partyOwnership } from "./rules/party.mjs";
import { ownedMinions, vehiclesMadeForCharacter } from "./minions.mjs";
import { occupantsOf } from "./vehicles.mjs";
import { statusName } from "./conditions.mjs";
import { signed } from "./dice/ability-test.mjs";
import { memberPlayers } from "./data/party.mjs";

/** Every party in the world. */
export function allParties() {
  return game.actors?.filter(actor => actor.type === "party") ?? [];
}

/**
 * The vehicles that belong to a character: those made for it, and any it drives.
 * @param {Actor} character
 * @returns {Actor[]}
 */
export function ownedVehicles(character) {
  if (!character) return [];
  const vehicles = new Set(vehiclesMadeForCharacter(character));
  for (const vehicle of game.actors.filter(actor => actor.type === "vehicle")) {
    if (occupantsOf(vehicle).some(occupant => occupant.role === "driver" && occupant.actor?.id === character.id)) vehicles.add(vehicle);
  }
  return [...vehicles];
}

/**
 * A character's minions and vehicles, as the party shows them under it.
 * @param {Actor} character
 * @returns {{minions: Actor[], vehicles: Actor[]}}
 */
export function companionsOf(character) {
  return { minions: ownedMinions(character), vehicles: ownedVehicles(character) };
}

/**
 * The party an actor belongs to: a member character's party, or for a
 * minion or vehicle, the party of the character it belongs to.
 * @param {Actor} actor
 * @returns {Actor|null}
 */
export function partyOf(actor) {
  if (!actor) return null;
  const parties = allParties();
  if (actor.type === "character") return parties.find(party => party.system.members.includes(actor.id)) ?? null;
  if (actor.type === "minion") return partyOf(actor.system.ownerActor);
  if (actor.type === "vehicle") {
    for (const party of parties) {
      if (party.system.memberActors.some(member => ownedVehicles(member).includes(actor))) return party;
    }
  }
  return null;
}

/**
 * Put a character in a party (Dark Master only). It leaves any other party first.
 * @param {Actor} party
 * @param {Actor} character
 * @returns {Promise<boolean>} Whether it was added.
 */
export async function addToParty(party, character) {
  const i18n = game.i18n;
  if (!party?.isOwner) {
    ui.notifications.warn(i18n.localize("VARBORG.Party.OnlyGM"));
    return false;
  }
  if (character?.type !== "character" || character.pack) {
    ui.notifications.warn(i18n.localize("VARBORG.Party.OnlyCharacters"));
    return false;
  }
  if (party.system.members.includes(character.id)) return false;
  for (const other of allParties()) {
    if (other !== party && other.system.members.includes(character.id)) {
      await other.update({ "system.members": withoutMember(other.system.members, character.id) });
    }
  }
  await party.update({ "system.members": withMember(party.system.members, character.id) });
  ui.notifications.info(i18n.format("VARBORG.Party.Joined", { name: character.name, party: party.name }));
  return true;
}

/**
 * Take a character out of a party (Dark Master only).
 * @param {Actor} party
 * @param {string} characterId
 */
export async function removeFromParty(party, characterId) {
  if (!party?.isOwner || !party.system.members.includes(characterId)) return;
  await party.update({ "system.members": withoutMember(party.system.members, characterId) });
}

/** "Prone", "Fatigued 2": a character's conditions and lasting effects, by name. */
function conditionNames(actor) {
  const i18n = game.i18n;
  const names = [];
  for (const id of actor.statuses ?? []) {
    if (id === "fatigued") continue;
    const name = statusName(id);
    if (name && !name.startsWith("VARBORG.")) names.push(name);
  }
  const fatigue = actor.system.fatigue ?? 0;
  if (fatigue > 0) names.push(i18n.format("VARBORG.Condition.WithLevel", { name: statusName("fatigued"), level: fatigue }));
  return names.sort((a, b) => a.localeCompare(b));
}

/** A minion's or vehicle's line under its character. */
function companionRow(actor) {
  return { id: actor.id, name: actor.name, img: actor.img, type: actor.type, typeLabel: `TYPES.Actor.${actor.type}`, hp: actor.system.hp };
}

/**
 * What the party sheet shows of a member.
 * @param {Actor} actor  A character.
 */
export function memberSummary(actor) {
  const system = actor.system;
  const { minions, vehicles } = companionsOf(actor);
  return {
    id: actor.id,
    name: actor.name,
    img: actor.img,
    lineage: ["ancestry", "background", "class"].map(type => actor.itemTypes[type]?.[0]?.name).filter(Boolean).join(" · "),
    hp: system.hp,
    wounds: system.wounds,
    fortune: system.fortune,
    silver: system.silver,
    abilities: ABILITIES.map(key => ({ key, label: `VARBORG.Ability.${key}`, value: signed(system.abilities[key] ?? 0) })),
    conditions: conditionNames(actor),
    canOpen: actor.testUserPermission(game.user, "LIMITED"),
    companions: [...minions, ...vehicles].map(companionRow)
  };
}

/** Redraw the open party sheets soon (many updates can come at once). */
const renderParties = foundry.utils.debounce(() => {
  for (const party of allParties()) {
    if (party.sheet?.rendered) party.sheet.render();
  }
}, 100);

/** Actor types the party sheet shows something of. */
const SHOWN_TYPES = ["character", "minion", "vehicle"];

/** Redraw open party sheets when something they show changes. */
function onActorChange(actor) {
  if (SHOWN_TYPES.includes(actor?.type)) renderParties();
}

/**
 * Keep parties up to date: open party sheets redraw when a member, minion
 * or vehicle changes; a deleted character leaves its party; when a member's
 * players change, so do the players who may look at the party.
 */
export function registerParty() {
  Hooks.on("updateActor", (actor, changes) => {
    onActorChange(actor);
    if (!game.user.isActiveGM || actor.type !== "character" || !("ownership" in changes)) return;
    const party = partyOf(actor);
    if (party) party.update({ ownership: partyOwnership(party.ownership, memberPlayers(party.system.members)) });
  });
  Hooks.on("createActor", onActorChange);
  Hooks.on("deleteActor", actor => {
    onActorChange(actor);
    if (!game.user.isActiveGM || actor.type !== "character") return;
    for (const party of allParties()) removeFromParty(party, actor.id);
  });
  for (const hook of ["createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(hook, document => onActorChange(document.parent));
  }
}
