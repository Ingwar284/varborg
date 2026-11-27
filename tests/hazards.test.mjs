import { test } from "node:test";
import assert from "node:assert/strict";
import { hazardMayTrigger, hazardAreaFeet, HAZARD_DEFAULTS, HAZARD_FREQUENCIES, HAZARD_AFTER, disableOutcome, spotsHazard, needsSpotTest, asksBeforeEntering } from "../module/rules/hazards.mjs";

test("defaults: spot Presence DR14, defend Agility DR12, disable Agility DR12 (GAPS 347)", () => {
  assert.deepEqual({ ...HAZARD_DEFAULTS.spot }, { ability: "presence", dr: 14 });
  assert.deepEqual({ ...HAZARD_DEFAULTS.defend }, { ability: "agility", dr: 12 });
  assert.deepEqual({ ...HAZARD_DEFAULTS.disable }, { ability: "agility", dr: 12 });
});

test("frequencies and after-trigger choices", () => {
  assert.deepEqual(HAZARD_FREQUENCIES, ["entry", "once", "round", "day"]);
  assert.deepEqual(HAZARD_AFTER, ["stay", "show", "remove"]);
});

test("a disabled hazard never goes off", () => {
  for (const frequency of HAZARD_FREQUENCIES) assert.equal(hazardMayTrigger({ frequency, disabled: true }), false);
});

test("each entry: always", () => {
  assert.equal(hazardMayTrigger({ frequency: "entry" }, { sprung: true, round: "c.1", day: 3 }, { round: "c.1", day: 3 }), true);
});

test("once: until sprung", () => {
  assert.equal(hazardMayTrigger({ frequency: "once" }, {}), true);
  assert.equal(hazardMayTrigger({ frequency: "once" }, { sprung: true }), false);
});

test("once per round: not twice in the same round; always outside combat", () => {
  assert.equal(hazardMayTrigger({ frequency: "round" }, { round: "c.2" }, { round: "c.2" }), false);
  assert.equal(hazardMayTrigger({ frequency: "round" }, { round: "c.2" }, { round: "c.3" }), true);
  assert.equal(hazardMayTrigger({ frequency: "round" }, { round: "c.2" }, { round: null }), true);
});

test("once per day: not twice on the same calendar day", () => {
  assert.equal(hazardMayTrigger({ frequency: "day" }, {}, { day: 5 }), true);
  assert.equal(hazardMayTrigger({ frequency: "day" }, { day: 5 }, { day: 5 }), false);
  assert.equal(hazardMayTrigger({ frequency: "day" }, { day: 5 }, { day: 6 }), true);
  assert.equal(hazardMayTrigger({ frequency: "day" }, { day: 0 }, { day: 0 }), false);
});

test("area: at least one tile, unknown shape is a square", () => {
  assert.deepEqual(hazardAreaFeet("square", 0), { shape: "square", feet: 5 });
  assert.deepEqual(hazardAreaFeet("circle", 15), { shape: "circle", feet: 15 });
  assert.deepEqual(hazardAreaFeet("line", 15), { shape: "line", feet: 15 });
  assert.deepEqual(hazardAreaFeet("blob", 10), { shape: "square", feet: 10 });
});

test("disabling: Triumph or Success disables, Failure does nothing, Ruin sets it off (GAPS 347)", () => {
  assert.equal(disableOutcome("triumph"), "disabled");
  assert.equal(disableOutcome("success"), "disabled");
  assert.equal(disableOutcome("failure"), "nothing");
  assert.equal(disableOutcome("ruin"), "setOff");
  assert.throws(() => disableOutcome("draw"), RangeError);
});

test("passive spotting: a Triumph or Success spots it; once per character, only while hidden and working", () => {
  assert.equal(spotsHazard("triumph"), true);
  assert.equal(spotsHazard("success"), true);
  assert.equal(spotsHazard("failure"), false);
  assert.equal(spotsHazard("ruin"), false);
  assert.equal(needsSpotTest({ hidden: true, disabled: false }, [], "a"), true);
  assert.equal(needsSpotTest({ hidden: true, disabled: false }, ["a"], "a"), false);
  assert.equal(needsSpotTest({ hidden: true, disabled: false }, ["a"], "b"), true);
  assert.equal(needsSpotTest({ hidden: false, disabled: false }, [], "a"), false);
  assert.equal(needsSpotTest({ hidden: true, disabled: true }, [], "a"), false);
});

test("a revealed, working hazard asks before a character steps in", () => {
  assert.equal(asksBeforeEntering({ hidden: false, disabled: false }), true);
  assert.equal(asksBeforeEntering({ hidden: true, disabled: false }), false);
  assert.equal(asksBeforeEntering({ hidden: false, disabled: true }), false);
});
