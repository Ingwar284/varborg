/**
 * Tests for ranks (GAPS 353).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { RANKS, rankFor, toNextRank, cleanImprovements } from "../module/rules/rank.mjs";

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

test("a count of improvements is a whole number, 0 or more", () => {
  assert.equal(cleanImprovements(2.7), 2);
  assert.equal(cleanImprovements(-1), 0);
  assert.equal(cleanImprovements(undefined), 0);
});
