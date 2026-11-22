/**
 * Tests for module/canvas/lasting-marks.mjs (marks for cover, sustaining
 * and persistent damage).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { PERSISTENT_TYPES } from "../module/rules/persistent.mjs";
import {
  MARK_COLOUR, coverLevel, lastingMarks, hasMarks, marksMove, sustainAngle, fireFlicker, SUSTAIN_TURN_MS
} from "../module/canvas/lasting-marks.mjs";

test("cover level from its DR", () => {
  assert.equal(coverLevel(0), null);
  assert.equal(coverLevel(2), "light");
  assert.equal(coverLevel(4), "heavy");
});

test("no state, no marks", () => {
  const marks = lastingMarks();
  assert.deepEqual(marks, { cover: null, sustain: [], persistent: [] });
  assert.equal(hasMarks(marks), false);
  assert.equal(marksMove(marks), false);
});

test("each kind once, in a fixed order", () => {
  const marks = lastingMarks({ coverDr: 4, sustaining: ["spell", "power", "spell"], persistent: ["cold", "poison", "fire", "poison", "nonsense"] });
  assert.deepEqual(marks, { cover: "heavy", sustain: ["power", "spell"], persistent: ["fire", "poison", "cold"] });
  assert.equal(hasMarks(marks), true);
});

test("every persistent damage type has a glow colour (GAPS 336)", () => {
  for (const type of PERSISTENT_TYPES) assert.equal(typeof MARK_COLOUR[type], "number", type);
});

test("cover alone is still; sustaining and fire move", () => {
  assert.equal(marksMove(lastingMarks({ coverDr: 2 })), false);
  assert.equal(marksMove(lastingMarks({ persistent: ["bleed"] })), false);
  assert.equal(marksMove(lastingMarks({ persistent: ["fire"] })), true);
  assert.equal(marksMove(lastingMarks({ sustaining: ["power"] })), true);
});

test("a sustaining ring turns once in its turn time", () => {
  assert.equal(sustainAngle(0), 0);
  assert.ok(Math.abs(sustainAngle(SUSTAIN_TURN_MS / 2) - Math.PI) < 1e-9);
  assert.equal(sustainAngle(SUSTAIN_TURN_MS), 0);
});

test("fire flickers gently", () => {
  const values = Array.from({ length: 200 }, (_, i) => fireFlicker(i * 37));
  assert.ok(Math.min(...values) >= 0.7 && Math.max(...values) <= 1);
  assert.ok(Math.max(...values) - Math.min(...values) > 0.1);
});
