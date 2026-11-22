/**
 * Tests for module/rules/chests.mjs: who stands next to a chest, and what
 * a chest can hold.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { isNextTo, canHold, silverTaken, isEmptyChest } from "../module/rules/chests.mjs";

test("a token in a neighbouring square is next to the chest, diagonals too", () => {
  assert.equal(isNextTo({ centreDistance: 5 }), true);
});

test("a token two squares away is not next to the chest", () => {
  assert.equal(isNextTo({ centreDistance: 10 }), false);
});

test("a big token reaches further: a 2x2 token one square past its edge", () => {
  assert.equal(isNextTo({ centreDistance: 7.5, sizeA: 2 }), true);
  assert.equal(isNextTo({ centreDistance: 12.5, sizeA: 2 }), false);
});

test("a chest holds equipment, not feats, spells or origins", () => {
  for (const type of ["weapon", "armour", "shield", "gear", "container", "scroll", "relic"]) assert.equal(canHold(type), true, type);
  for (const type of ["feat", "power", "spell", "class", "ancestry", "background"]) assert.equal(canHold(type), false, type);
});

test("taking an amount of silver: no more than the chest holds, whole numbers only", () => {
  assert.equal(silverTaken(50, 20), 20);
  assert.equal(silverTaken(50, 80), 50);
  assert.equal(silverTaken(50, 7.9), 7);
  assert.equal(silverTaken(50, 0), 0);
  assert.equal(silverTaken(50, -5), 0);
  assert.equal(silverTaken(50, "abc"), 0);
});

test("taking silver without an amount takes it all", () => {
  assert.equal(silverTaken(50), 50);
  assert.equal(silverTaken(0), 0);
});

test("a chest is empty with no silver and no items", () => {
  assert.equal(isEmptyChest(0, 0), true);
  assert.equal(isEmptyChest(5, 0), false);
  assert.equal(isEmptyChest(0, 1), false);
});
