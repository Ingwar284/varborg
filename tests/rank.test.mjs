/**
 * Tests for ranks and Hardened foes (GAPS 353).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANKS, HARDENED_MULTIPLIERS, rankFor, toNextRank, hardenedMultiplier, averageImprovements,
  multiplied, hardenHp, unhardenHp, cleanImprovements
} from "../module/rules/rank.mjs";

test("a rank for every five improvements", () => {
  assert.deepEqual(RANKS, ["rookie", "novice", "experienced", "veteran", "legend"]);
  assert.equal(rankFor(0), "rookie");
  assert.equal(rankFor(4), "rookie");
  assert.equal(rankFor(5), "novice");
  assert.equal(rankFor(9), "novice");
  assert.equal(rankFor(10), "experienced");
  assert.equal(rankFor(15), "veteran");
  assert.equal(rankFor(20), "legend");
  assert.equal(rankFor(99), "legend");
  assert.equal(rankFor(-3), "rookie");
  assert.equal(rankFor("x"), "rookie");
});

test("improvements to the next rank", () => {
  assert.equal(toNextRank(0), 5);
  assert.equal(toNextRank(7), 3);
  assert.equal(toNextRank(19), 1);
  assert.equal(toNextRank(20), null);
});

test("the Hardened multipliers", () => {
  assert.deepEqual(HARDENED_MULTIPLIERS, { rookie: 1.5, novice: 2, experienced: 2.5, veteran: 3, legend: 3.5 });
  assert.equal(hardenedMultiplier(3), 1.5);
  assert.equal(hardenedMultiplier(5), 2);
  assert.equal(hardenedMultiplier(12), 2.5);
  assert.equal(hardenedMultiplier(30), 3.5);
});

test("the party average is rounded down", () => {
  assert.equal(averageImprovements([]), 0);
  assert.equal(averageImprovements([5, 5, 4, 4]), 4);
  assert.equal(averageImprovements([10, 0]), 5);
  assert.equal(cleanImprovements(2.7), 2);
});

test("multiplied numbers round down, never below 1", () => {
  assert.equal(multiplied(5, 1.5), 7);
  assert.equal(multiplied(1, 1.5), 1);
  assert.equal(multiplied(0, 3), 0);
  assert.equal(multiplied(7, 2.5), 17);
});

test("hardening and unhardening HP", () => {
  assert.deepEqual(hardenHp({ value: 15, max: 15 }, 2), { value: 30, max: 30 });
  assert.deepEqual(hardenHp({ value: 0, max: 15 }, 2), { value: 0, max: 30 });
  assert.deepEqual(unhardenHp({ value: 30, max: 30 }, 15), { value: 15, max: 15 });
  // Half its HP left stays half; a living foe stays alive.
  assert.deepEqual(unhardenHp({ value: 15, max: 30 }, 15), { value: 8, max: 15 });
  assert.deepEqual(unhardenHp({ value: 1, max: 45 }, 15), { value: 1, max: 15 });
  assert.deepEqual(unhardenHp({ value: 0, max: 30 }, 15), { value: 0, max: 15 });
});
