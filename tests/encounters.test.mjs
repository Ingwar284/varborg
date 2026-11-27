/**
 * Tests for building encounters (rules 2. Building Encounters, Combat
 * Tables, GAPS 267 to 269, 352).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TIER_POINTS, BUDGETS, DIFFICULTIES, ENCOUNTER_TYPES, budgetFor, encounterTypeFor, creatureTypeFor,
  threatOf, fitToParty, anyTypeFits, rollEncounterType, isPickable, cleanParty
} from "../module/rules/encounters.mjs";

test("threat points match the rules", () => {
  assert.deepEqual(TIER_POINTS, { pitiful: 1, weak: 2, moderate: 3, strong: 6, mighty: 8 });
});

test("every Combat Tables result costs the four-player budget", () => {
  for (const difficulty of DIFFICULTIES) {
    for (const row of ENCOUNTER_TYPES[difficulty]) {
      assert.equal(threatOf(row.foes), BUDGETS[4][difficulty], `${difficulty} ${row.key}`);
    }
    assert.equal(ENCOUNTER_TYPES[difficulty].at(-1).upTo, 6);
  }
});

test("the d6 tables match the rules", () => {
  assert.equal(encounterTypeFor("easy", 2).key, "mob");
  assert.equal(encounterTypeFor("easy", 3).key, "scout");
  assert.equal(encounterTypeFor("standard", 1).key, "swarm");
  assert.equal(encounterTypeFor("standard", 3).key, "pair");
  assert.equal(encounterTypeFor("standard", 4).key, "troop");
  assert.equal(encounterTypeFor("hard", 3).key, "warBand");
  assert.equal(encounterTypeFor("hard", 4).key, "boss");
  assert.equal(encounterTypeFor("deadly", 2).key, "bossGuard");
  assert.equal(encounterTypeFor("deadly", 4).key, "eliteBand");
  assert.equal(encounterTypeFor("deadly", 5).key, "warlord");
  assert.equal(encounterTypeFor("apex", 1).key, "apex");
  assert.deepEqual(ENCOUNTER_TYPES.apex[0].foes, { mighty: 1 });
});

test("the d10 creature table matches the rules", () => {
  assert.deepEqual(creatureTypeFor(2), ["beast"]);
  assert.deepEqual(creatureTypeFor(4), ["humanoid"]);
  assert.deepEqual(creatureTypeFor(7), ["fey", "fiend"]);
  assert.deepEqual(creatureTypeFor(9), ["construct", "elemental"]);
  assert.deepEqual(creatureTypeFor(10), ["dragon"]);
});

test("budgets by party size (GAPS 352)", () => {
  assert.deepEqual(BUDGETS[4], { easy: 3, standard: 5, hard: 8, deadly: 10, apex: 8 });
  assert.equal(budgetFor("hard", 5), 9);
  assert.equal(budgetFor("hard", 3), 6);
  assert.equal(budgetFor("deadly", 6), 14);
  assert.equal(budgetFor("apex", 6), 12);
  assert.equal(budgetFor("apex", 2), 4);
  assert.equal(budgetFor("easy", 2), 1);
  assert.equal(cleanParty(9), 4);
});

test("a bigger party adds Weak foes, then a Pitiful one", () => {
  assert.deepEqual(fitToParty({ strong: 1, weak: 1 }, "hard", 5), { foes: { pitiful: 1, weak: 1, strong: 1 }, fits: true });
  assert.deepEqual(fitToParty({ mighty: 1 }, "apex", 6), { foes: { weak: 2, mighty: 1 }, fits: true });
});

test("a smaller party loses Pitiful foes first, then Weak ones", () => {
  // Troop for three: 1 Weak, 3 Pitiful (5) down to 4.
  assert.deepEqual(fitToParty({ weak: 1, pitiful: 3 }, "standard", 3), { foes: { pitiful: 2, weak: 1 }, fits: true });
  // Pair for two: the Pitiful foe goes, then a Weak foe becomes a Pitiful one.
  assert.deepEqual(fitToParty({ weak: 2, pitiful: 1 }, "standard", 2), { foes: { pitiful: 1, weak: 1 }, fits: true });
  // Pack for two: 4 Weak (8) down to 5.
  assert.deepEqual(fitToParty({ weak: 4 }, "hard", 2), { foes: { pitiful: 1, weak: 2 }, fits: true });
});

test("a result that cannot reach the budget does not fit", () => {
  // Elite pair for two: 2 Moderate (6) is still above 5 with no Weak foe left.
  assert.equal(fitToParty({ moderate: 2, weak: 1 }, "hard", 2).fits, false);
  assert.equal(fitToParty({ moderate: 1 }, "easy", 2).fits, false);
});

test("two or three players: no foe above the Standard budget", () => {
  // Hard Boss for three: the Strong foe (6) costs more than the Standard budget (4).
  assert.equal(fitToParty({ strong: 1, weak: 1 }, "hard", 3).fits, false);
  // Deadly Elite band for two: 2 Moderate + 2 Weak (10) → 6, Moderate 3 ≤ 3.
  assert.deepEqual(fitToParty({ moderate: 2, weak: 2 }, "deadly", 2), { foes: { moderate: 2 }, fits: true });
});

test("only Apex for two or three players has no result that fits", () => {
  for (const players of [2, 3, 4, 5, 6]) {
    for (const difficulty of DIFFICULTIES) {
      const expected = !(players <= 3 && difficulty === "apex");
      assert.equal(anyTypeFits(difficulty, players), expected, `${difficulty} for ${players}`);
    }
  }
});

test("the d6 is rolled again until the result fits", () => {
  // Deadly for three: Warlord and Boss and guard hold a Strong foe; Elite band fits.
  const dice = [5, 1, 3];
  const result = rollEncounterType("deadly", 3, () => dice.shift());
  assert.deepEqual(result.rolls, [5, 1, 3]);
  assert.equal(result.type.key, "eliteBand");
  assert.equal(result.fits, true);
  assert.equal(threatOf(result.foes), 8);
});

test("when nothing fits, the first roll is kept", () => {
  const dice = [5, 1, 1];
  const result = rollEncounterType("apex", 2, () => dice.shift());
  assert.deepEqual(result.rolls, [5]);
  assert.equal(result.type.key, "apex");
  assert.equal(result.fits, false);
});

test("mooks and other categories are not picked", () => {
  assert.equal(isPickable({ tier: "pitiful", category: "beast", mook: false }, ["beast"]), true);
  assert.equal(isPickable({ tier: "pitiful", category: "beast", mook: true }, ["beast"]), false);
  assert.equal(isPickable({ tier: "weak", category: "fey", mook: false }, ["beast"]), false);
});
