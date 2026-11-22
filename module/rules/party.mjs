/**
 * The party (actor type "party", PLAN step 91): plain helpers, no Foundry,
 * so they can be tested. Not a game rule: the party is table set-up that
 * gathers the player characters in one place.
 */

import { TIERS, DR_TABLE, DR_DEFAULT } from "./test-roll.mjs";

/** Foundry's CONST.DOCUMENT_OWNERSHIP_LEVELS. */
export const OWNERSHIP = { INHERIT: -1, NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 };

/**
 * A clean list of member ids: no blanks, no repeats, order kept.
 * @param {string[]} ids
 * @returns {string[]}
 */
export function cleanMembers(ids) {
  const seen = new Set();
  return (ids ?? []).filter(id => {
    if (typeof id !== "string" || !id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * The members after adding one at the end (nothing changes if it is in already).
 * @param {string[]} members
 * @param {string} id
 */
export function withMember(members, id) {
  return cleanMembers([...(members ?? []), id]);
}

/**
 * The members after taking one out.
 * @param {string[]} members
 * @param {string} id
 */
export function withoutMember(members, id) {
  return cleanMembers(members).filter(member => member !== id);
}

/**
 * The party's ownership: the players of its members may look at it
 * (Observer). Players who were only looking and no longer have a member
 * go back to the party's default level (Foundry merges ownership updates,
 * so a player is set back, not left out). "default" and anyone at Owner
 * are left as they are.
 * @param {object} current   The party's ownership now, { userId: level, default: level }.
 * @param {string[]} viewers The ids of the users who own a member.
 * @returns {object}  The new ownership.
 */
export function partyOwnership(current, viewers) {
  const base = current?.default ?? OWNERSHIP.NONE;
  const looking = new Set(viewers ?? []);
  const next = {};
  for (const [user, level] of Object.entries(current ?? {})) {
    if (user === "default" || level >= OWNERSHIP.OWNER) next[user] = level;
    else next[user] = looking.has(user) ? Math.max(level, OWNERSHIP.OBSERVER) : base;
  }
  for (const user of looking) {
    if (!(user in next)) next[user] = Math.max(base, OWNERSHIP.OBSERVER);
  }
  return next;
}

/**
 * The entries under a party in the Actors sidebar, top to bottom: each
 * member (depth 1), then that member's minions and vehicles (depth 2).
 * An actor already placed (here or under an earlier party) is not placed
 * again, and the party itself is never placed under itself.
 * @param {string} partyId
 * @param {Array<{id: string, companions: string[]}>} members
 * @param {Set<string>} [placed]  Ids already placed; the new ones are added to it.
 * @returns {Array<{id: string, depth: number}>}
 */
export function partyRows(partyId, members, placed = new Set()) {
  const rows = [];
  const place = (id, depth) => {
    if (!id || id === partyId || placed.has(id)) return false;
    placed.add(id);
    rows.push({ id, depth });
    return true;
  };
  for (const member of members ?? []) {
    if (!place(member.id, 1)) continue;
    for (const companion of member.companions ?? []) place(companion, 2);
  }
  return rows;
}

/**
 * The DR for a test for everyone: one of the DR table's values (rule 3.3),
 * else the usual 12.
 * @param {number|string} value
 */
export function partyTestDr(value) {
  const dr = Number(value);
  return DR_TABLE.includes(dr) ? dr : DR_DEFAULT;
}

/**
 * How many members got each result, best first, leaving out results nobody
 * got. Only a count: no group success or failure is worked out from it.
 * @param {string[]} tiers  Each member's tier, such as "success".
 * @returns {Array<{tier: string, count: number}>}
 */
export function tierCounts(tiers) {
  return [...TIERS].reverse()
    .map(tier => ({ tier, count: (tiers ?? []).filter(t => t === tier).length }))
    .filter(({ count }) => count > 0);
}

/**
 * Where to put the tokens when the party unloads: grid squares around the
 * party token's square, its own square first, then nearest first, skipping
 * squares already taken. Squares are { i, j } (row, column) as Foundry's
 * grid counts them.
 * @param {{i: number, j: number}} centre  The party token's square.
 * @param {number} count                   How many squares are needed.
 * @param {Set<string>} [taken]            Squares already taken, as "i,j".
 * @param {number} [reach]                 How many squares out to look at most.
 * @returns {Array<{i: number, j: number}>}  At most `count` squares.
 */
export function ringPlacements(centre, count, taken = new Set(), reach = 10) {
  const squares = [];
  for (let di = -reach; di <= reach; di++) {
    for (let dj = -reach; dj <= reach; dj++) {
      const i = centre.i + di;
      const j = centre.j + dj;
      if (taken.has(`${i},${j}`)) continue;
      squares.push({ i, j, ring: Math.max(Math.abs(di), Math.abs(dj)), distance: di * di + dj * dj });
    }
  }
  squares.sort((a, b) => a.ring - b.ring || a.distance - b.distance || a.i - b.i || a.j - b.j);
  return squares.slice(0, Math.max(0, count)).map(({ i, j }) => ({ i, j }));
}

/**
 * The squares a token covers, as "i,j", from its top-left square and its
 * size in squares (at least 1 by 1).
 * @param {{i: number, j: number}} topLeft
 * @param {number} width
 * @param {number} height
 * @returns {string[]}
 */
export function coveredSquares(topLeft, width, height) {
  const squares = [];
  const rows = Math.max(1, Math.ceil(height));
  const columns = Math.max(1, Math.ceil(width));
  for (let di = 0; di < rows; di++) {
    for (let dj = 0; dj < columns; dj++) squares.push(`${topLeft.i + di},${topLeft.j + dj}`);
  }
  return squares;
}
