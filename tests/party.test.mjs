/**
 * Tests for module/rules/party.mjs: the party's member list and who may
 * look at the party (PLAN step 91).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMembers, withMember, withoutMember, partyOwnership, partyRows, partyTestDr, tierCounts, ringPlacements, coveredSquares, OWNERSHIP } from "../module/rules/party.mjs";

test("a member list has no blanks and no repeats, in order", () => {
  assert.deepEqual(cleanMembers(["a", "", "b", "a", null, "c"]), ["a", "b", "c"]);
  assert.deepEqual(cleanMembers(undefined), []);
});

test("adding a member puts it at the end, once", () => {
  assert.deepEqual(withMember(["a", "b"], "c"), ["a", "b", "c"]);
  assert.deepEqual(withMember(["a", "b"], "a"), ["a", "b"]);
});

test("taking a member out leaves the rest in order", () => {
  assert.deepEqual(withoutMember(["a", "b", "c"], "b"), ["a", "c"]);
  assert.deepEqual(withoutMember(["a"], "z"), ["a"]);
});

test("the players of the members may look at the party", () => {
  const next = partyOwnership({ default: OWNERSHIP.NONE, gm: OWNERSHIP.OWNER }, ["p1", "p2"]);
  assert.deepEqual(next, { default: OWNERSHIP.NONE, gm: OWNERSHIP.OWNER, p1: OWNERSHIP.OBSERVER, p2: OWNERSHIP.OBSERVER });
});

test("a player without a member any more goes back to the default", () => {
  const next = partyOwnership({ default: OWNERSHIP.NONE, p1: OWNERSHIP.OBSERVER, p2: OWNERSHIP.OBSERVER }, ["p2"]);
  assert.deepEqual(next, { default: OWNERSHIP.NONE, p1: OWNERSHIP.NONE, p2: OWNERSHIP.OBSERVER });
});

test("an owner of the party stays an owner", () => {
  const next = partyOwnership({ default: OWNERSHIP.NONE, p1: OWNERSHIP.OWNER }, []);
  assert.equal(next.p1, OWNERSHIP.OWNER);
});

test("a higher default is never lowered for a member's player", () => {
  const next = partyOwnership({ default: OWNERSHIP.OWNER }, ["p1"]);
  assert.equal(next.p1, OWNERSHIP.OWNER);
});

test("the sidebar lists each member, then their minions and vehicles", () => {
  const rows = partyRows("party", [{ id: "a", companions: ["m1", "v1"] }, { id: "b", companions: [] }]);
  assert.deepEqual(rows, [{ id: "a", depth: 1 }, { id: "m1", depth: 2 }, { id: "v1", depth: 2 }, { id: "b", depth: 1 }]);
});

test("an actor is placed once, even when two members share a vehicle", () => {
  const placed = new Set();
  const rows = partyRows("party", [{ id: "a", companions: ["v1"] }, { id: "b", companions: ["v1"] }], placed);
  assert.deepEqual(rows.map(row => row.id), ["a", "v1", "b"]);
  assert.deepEqual(partyRows("other", [{ id: "a", companions: [] }], placed), []);
});

test("a party is never placed under itself", () => {
  assert.deepEqual(partyRows("p", [{ id: "p", companions: ["x"] }]), []);
});

test("a test for everyone uses a DR from the table, else 12", () => {
  assert.equal(partyTestDr("14"), 14);
  assert.equal(partyTestDr(26), 26);
  assert.equal(partyTestDr(13), 12);
  assert.equal(partyTestDr("x"), 12);
});

test("the results are counted best first, without the ones nobody got", () => {
  assert.deepEqual(tierCounts(["failure", "triumph", "failure", "ruin"]), [
    { tier: "triumph", count: 1 }, { tier: "failure", count: 2 }, { tier: "ruin", count: 1 }
  ]);
  assert.deepEqual(tierCounts([]), []);
});

test("unloading starts on the party's own square, then the nearest squares", () => {
  const squares = ringPlacements({ i: 5, j: 5 }, 5);
  assert.deepEqual(squares[0], { i: 5, j: 5 });
  // The next four are the squares beside it (not the corners).
  assert.deepEqual(squares.slice(1).map(({ i, j }) => `${i},${j}`).sort(), ["4,5", "5,4", "5,6", "6,5"]);
});

test("unloading skips squares already taken", () => {
  const squares = ringPlacements({ i: 0, j: 0 }, 2, new Set(["0,0", "-1,0"]));
  assert.equal(squares.length, 2);
  assert.ok(squares.every(({ i, j }) => !["0,0", "-1,0"].includes(`${i},${j}`)));
});

test("unloading gives no more squares than asked for", () => {
  assert.equal(ringPlacements({ i: 0, j: 0 }, 0).length, 0);
  assert.equal(ringPlacements({ i: 0, j: 0 }, 12).length, 12);
});

test("a large token covers all its squares", () => {
  assert.deepEqual(coveredSquares({ i: 2, j: 3 }, 2, 2), ["2,3", "2,4", "3,3", "3,4"]);
  assert.deepEqual(coveredSquares({ i: 0, j: 0 }, 0.5, 0.5), ["0,0"]);
});
