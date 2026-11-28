import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCKOUT_KINDS, lockOf, lockoutFlags, powerLocked, reactionsLocked } from "../module/rules/lockouts.mjs";

const lock = (lockout, timer = null) => ({ flags: { "var-borg": { lockout, ...(timer ? { timer } : {}) } } });

test("two kinds of lock-out", () => {
  assert.deepEqual([...LOCKOUT_KINDS], ["noReactions", "lockPower"]);
  assert.deepEqual(lockoutFlags("noReactions", "abc"), { reactions: true, power: "" });
  assert.deepEqual(lockoutFlags("lockPower", "abc"), { reactions: false, power: "abc" });
});

test("an item's lock-out, or null", () => {
  assert.equal(lockOf({ flags: {} }), null);
  assert.equal(lockOf(null), null);
  assert.deepEqual(lockOf(lock({ reactions: true, power: "" })), { reactions: true, power: "" });
});

test("a locked power: only the one named", () => {
  const items = [{ flags: {} }, lock({ reactions: false, power: "songs" })];
  assert.equal(powerLocked(items, "songs"), true);
  assert.equal(powerLocked(items, "other"), false);
  assert.equal(powerLocked(items, ""), false);
  assert.equal(powerLocked([], "songs"), false);
});

test("locked reactions; at the turn's start a lock until then no longer counts", () => {
  const untilStart = lock({ reactions: true, power: "" }, { kind: "startOfTurn" });
  const untilEnd = lock({ reactions: true, power: "" }, { kind: "rounds", rounds: 1 });
  assert.equal(reactionsLocked([untilStart]), true);
  assert.equal(reactionsLocked([untilStart], { atTurnStart: true }), false);
  assert.equal(reactionsLocked([untilEnd], { atTurnStart: true }), true);
  assert.equal(reactionsLocked([lock({ reactions: false, power: "songs" })]), false);
  assert.equal(reactionsLocked([]), false);
});
