/**
 * Tests for the foe lists and rules (rules 6, Designing Foes).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FOE_TIERS, FOE_CATEGORIES, FOE_ARMOUR_DICE, MORALE_MIN, MORALE_MAX, MOOK_HP,
  moraleChoices, foeMaxHp, hpBeforeHardened
} from "../module/rules/foe.mjs";
import { FEAT_SOURCES } from "../module/rules/feats.mjs";

test("there are five foe tiers, weakest first", () => {
  assert.deepEqual(FOE_TIERS, ["pitiful", "weak", "moderate", "strong", "mighty"]);
});

test("there are ten Bestiary categories, plus 'not chosen'", () => {
  assert.equal(FOE_CATEGORIES[0], "");
  assert.equal(FOE_CATEGORIES.length, 11);
  assert.equal(new Set(FOE_CATEGORIES).size, FOE_CATEGORIES.length);
});

test("foe armour runs from none to d8, one die per armour tier", () => {
  assert.deepEqual(FOE_ARMOUR_DICE, ["", "d2", "d4", "d6", "d8"]);
});

test("Morale is 2 to 11, or – (null)", () => {
  assert.equal(MORALE_MIN, 2);
  assert.equal(MORALE_MAX, 11);
});

test("the Morale menu offers – first, then 2 to 11", () => {
  assert.deepEqual(moraleChoices(), [null, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test("a mook has 1 HP whatever its entry says; other foes keep their HP", () => {
  assert.equal(MOOK_HP, 1);
  assert.equal(foeMaxHp(15, true), 1);
  assert.equal(foeMaxHp(15, false), 15);
  assert.equal(foeMaxHp(0, false), 0);
});

test("feats come from an ancestry, a class (or are its feature), general training, a difficulty choice, or are a foe's passive", () => {
  assert.deepEqual(FEAT_SOURCES.toSorted(), ["ancestry", "class", "difficulty", "feature", "general", "passive"]);
});

test("a foe hardened before Hardened was removed gets its HP back (GAPS 353)", () => {
  assert.deepEqual(hpBeforeHardened({ value: 30, max: 30 }, 15), { value: 15, max: 15 });
  // Half its HP left stays half; a living foe stays alive.
  assert.deepEqual(hpBeforeHardened({ value: 15, max: 30 }, 15), { value: 8, max: 15 });
  assert.deepEqual(hpBeforeHardened({ value: 1, max: 45 }, 15), { value: 1, max: 15 });
  assert.deepEqual(hpBeforeHardened({ value: 0, max: 30 }, 15), { value: 0, max: 15 });
});
