/**
 * Data for a party (actor type "party", PLAN step 91): the player
 * characters travelling together. Not a game rule but table set-up: the
 * party sheet shows its members at a glance and rolls for all of them.
 *
 * members: the ids of the characters in it, in order. Their minions and
 * vehicles belong to it through their character (module/party.mjs).
 * A character is in one party at most. The players of its members may
 * look at the party (Observer); only the Dark Master changes it.
 * Room to grow: a stash (items on the party actor) or a base can be added
 * as more fields and sheet tabs without changing these.
 */

import { cleanMembers, partyOwnership } from "../rules/party.mjs";
import { missingTokenDefaults } from "../rules/tokens.mjs";

const { ArrayField, StringField } = foundry.data.fields;

export default class PartyData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      members: new ArrayField(new StringField({ required: true, blank: false })),
      description: new StringField({ required: true, initial: "" }),
      notes: new StringField({ required: true, initial: "" })
    };
  }

  /** The member characters that still exist, in order. */
  get memberActors() {
    return cleanMembers(this.members)
      .map(id => game.actors?.get(id))
      .filter(actor => actor?.type === "character");
  }

  /** On creation: the token defaults (friendly, linked, no bars). */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    this.parent.updateSource(missingTokenDefaults("party", data));
  }

  /** A new member list is cleaned, and the members' players may look at the party. */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if (allowed === false) return false;
    const members = changes.system?.members;
    if (!members) return;
    changes.system.members = cleanMembers(members);
    if (game.user.isGM) changes.ownership = partyOwnership(changes.ownership ?? this.parent.ownership, memberPlayers(changes.system.members));
  }
}

/**
 * The ids of the players (not the Dark Master) who own any of these characters.
 * @param {string[]} memberIds
 * @returns {string[]}
 */
export function memberPlayers(memberIds) {
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const users = new Set();
  for (const id of memberIds) {
    const actor = game.actors?.get(id);
    if (!actor) continue;
    for (const user of game.users) {
      if (!user.isGM && actor.testUserPermission(user, owner)) users.add(user.id);
    }
  }
  return [...users];
}
