/**
 * Tests for module/rules/npc.mjs (NPCs, GAPS 343).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NPC_DETAIL_FIELDS, NPC_CHANCE_FIELDS, NPC_DETAIL_CHANCE, npcGetsDetail, FOE_STAT_FIELDS, FOE_STAT_ITEM_TYPES, foeStatsUpdate, AFFINITY_BANDS, AFFINITY_MIN, AFFINITY_MAX, affinityBand
} from "../module/rules/npc.mjs";
import { DETAIL_FIELDS } from "../module/rules/random.mjs";
import { fightsAsFoe } from "../module/rules/foe.mjs";

test("an NPC gets a mark or idiosyncrasy on a d6 of 1–2 only", () => {
  assert.equal(NPC_DETAIL_CHANCE.die, 6);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(npcGetsDetail), [true, true, false, false, false, false]);
});

test("odd rolls never give a detail", () => {
  for (const roll of [0, -1, 1.5, NaN, null, undefined, "1"]) assert.equal(npcGetsDetail(roll), false);
});

test("an NPC's details are character details, without the call to adventure", () => {
  for (const field of NPC_DETAIL_FIELDS) assert.ok(DETAIL_FIELDS.includes(field), field);
  assert.ok(!NPC_DETAIL_FIELDS.includes("callToAdventure"));
  for (const field of NPC_CHANCE_FIELDS) assert.ok(NPC_DETAIL_FIELDS.includes(field), field);
  assert.ok(!NPC_CHANCE_FIELDS.includes("personality"));
});

test("affinity bands follow the 2d6 table (GAPS 344)", () => {
  const keys = [];
  for (let n = AFFINITY_MIN; n <= AFFINITY_MAX; n++) keys.push(affinityBand(n).key);
  assert.deepEqual(keys, [
    "kill", "kill",
    "angered", "angered", "angered",
    "indifferent", "indifferent",
    "almostFriendly", "almostFriendly",
    "helpful", "helpful"
  ]);
});

test("the bands cover 2 … 12 with no gaps or overlaps", () => {
  assert.equal(AFFINITY_BANDS[0].min, AFFINITY_MIN);
  assert.equal(AFFINITY_BANDS.at(-1).max, AFFINITY_MAX);
  for (let i = 1; i < AFFINITY_BANDS.length; i++) assert.equal(AFFINITY_BANDS[i].min, AFFINITY_BANDS[i - 1].max + 1);
});

test("an affinity outside the table is held to its ends", () => {
  assert.equal(affinityBand(0).key, "kill");
  assert.equal(affinityBand(20).key, "helpful");
  assert.equal(affinityBand(null).key, "indifferent");
  assert.equal(affinityBand(NaN).key, "indifferent");
});

test("foes and NPCs fight as foes; nobody else does (GAPS 346)", () => {
  assert.ok(fightsAsFoe("foe"));
  assert.ok(fightsAsFoe("npc"));
  assert.ok(fightsAsFoe({ type: "npc" }));
  for (const type of ["character", "minion", "vehicle", "chest", "party", "", null, undefined]) assert.equal(fightsAsFoe(type), false, String(type));
  assert.equal(fightsAsFoe({ type: "character" }), false);
  assert.equal(fightsAsFoe(null), false);
});

test("a foe dropped on an NPC gives it the foe's statistics only (GAPS 346)", () => {
  const foe = {
    tier: "strong", category: "humanoid", description: "A brute.", hp: { value: 9, max: 14 }, morale: null,
    armour: "d4", armourName: "Rusted mail", initiative: 2, mook: false, silver: 30, fatigue: 1,
    movement: { walk: 30, fly: null, swim: 10, climb: null }
  };
  const update = foeStatsUpdate(foe);
  assert.deepEqual(update, {
    "system.tier": "strong", "system.category": "humanoid", "system.hp": { value: 9, max: 14 }, "system.morale": null,
    "system.armour": "d4", "system.armourName": "Rusted mail", "system.initiative": 2, "system.mook": false,
    "system.movement": { walk: 30, fly: null, swim: 10, climb: null }
  });
  // A copy, not the foe's own objects.
  update["system.hp"].value = 0;
  assert.equal(foe.hp.value, 9);
});

test("the copied statistics leave out what is the NPC's own", () => {
  for (const field of ["description", "silver", "fatigue", "details", "affinity"]) assert.ok(!FOE_STAT_FIELDS.includes(field), field);
  assert.deepEqual(foeStatsUpdate({}), {});
  assert.deepEqual(foeStatsUpdate(null), {});
  assert.deepEqual(FOE_STAT_ITEM_TYPES, ["weapon", "power", "feat"]);
});
