/**
 * Tests for module/rules/raised-ground.mjs (GAPS 338, 339).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { followGround, groundStepDistance } from "../module/rules/raised-ground.mjs";

const walk = (ground, moved = true) => ({ ground, elevation: 0, action: "walk", moved });
const start = { elevation: 0, ground: 0, gridDistance: 5, canClimb: false };

test("a 5 ft step up is taken walking, and the token rises", () => {
  const [a, b] = followGround([walk(0), walk(5)], start);
  assert.deepEqual([a.elevation, b.elevation], [0, 5]);
  assert.equal(b.action, "walk");
});

test("a 10 ft step up is never blocked: without a climb speed the token still goes up", () => {
  const [, step] = followGround([walk(0), walk(10)], start);
  assert.equal(step.elevation, 10);
  assert.equal(step.action, "walk");
});

test("with a climb speed a 10 ft step up is climbing", () => {
  const [, step, after] = followGround([walk(0), walk(10), walk(10)], { ...start, canClimb: true });
  assert.equal(step.action, "climb");
  assert.equal(step.elevation, 10);
  assert.equal(after.action, "walk");
});

test("terraces of 5 ft each can be walked up one by one", () => {
  const steps = followGround([walk(5), walk(10), walk(15)], start);
  assert.deepEqual(steps.map(step => step.elevation), [5, 10, 15]);
});

test("stepping down any height is free (Provisional, GAPS 339)", () => {
  const steps = followGround([walk(20), walk(0)], { ...start, elevation: 20, ground: 20 });
  assert.deepEqual(steps.map(step => step.elevation), [20, 0]);
});

test("a flying token keeps its own height, but never below the ground", () => {
  const fly = { ground: 10, elevation: 30, action: "fly", moved: true };
  assert.equal(followGround([fly], { ...start, elevation: 30 })[0].elevation, 30);
  const low = { ground: 10, elevation: 5, action: "fly", moved: true };
  assert.equal(followGround([low], { ...start, elevation: 5 })[0].elevation, 10);
});

test("a token lifted by hand keeps its height when it walks, and lands only on ground as high", () => {
  const lifted = followGround([{ ...walk(10), elevation: 30 }], { ...start, elevation: 30 })[0];
  assert.equal(lifted.elevation, 30);
  const steps = followGround([{ ...walk(10), elevation: 10 }, { ...walk(0), elevation: 10 }], { ...start, elevation: 10 });
  assert.equal(steps[0].elevation, 10);
  assert.equal(steps[1].elevation, 0);
});

test("lowering a token by hand stops at the ground", () => {
  const [step] = followGround([{ ground: 10, elevation: 0, action: "walk", moved: false }], { ...start, elevation: 20, ground: 10 });
  assert.equal(step.elevation, 10);
});

test("a step onto another Level is left as planned", () => {
  const [step] = followGround([{ ground: 20, elevation: 0, action: "walk", moved: false, otherLevel: true }], start);
  assert.equal(step.elevation, 0);
});

test("a token placed inside a block stands on its top", () => {
  const [step] = followGround([walk(10)], { ...start, ground: 10 });
  assert.equal(step.elevation, 10);
});

test("changing elevation in place is left as asked", () => {
  const [step] = followGround([{ ground: 0, elevation: 15, action: "walk", moved: false }], start);
  assert.equal(step.elevation, 15);
});

test("a step up or down costs only the distance across the map", () => {
  const step = { action: "walk", distance: 10, flatDistance: 5, fromElevation: 0, toElevation: 5, toGround: 5 };
  assert.equal(groundStepDistance(step), 5);
  assert.equal(groundStepDistance({ ...step, fromElevation: 10, toElevation: 5 }), 5);
});

test("climbing and flying are measured with the height", () => {
  const step = { distance: 15, flatDistance: 5, fromElevation: 0, toElevation: 10, toGround: 10 };
  assert.equal(groundStepDistance({ ...step, action: "climb" }), 15);
  assert.equal(groundStepDistance({ ...step, action: "fly" }), 15);
});

test("no step costs more than the distance across the map, even into a cliff", () => {
  const step = { action: "walk", distance: 5, flatDistance: 5, fromElevation: 0, toElevation: 0, toGround: 10 };
  assert.equal(groundStepDistance(step), 5);
});

test("walking into a pit goes down, and out again goes up", () => {
  const [, down] = followGround([walk(0), walk(-10)], start);
  assert.equal(down.elevation, -10);
  const [, up] = followGround([walk(-10), walk(0)], { ...start, elevation: -10, ground: -10 });
  assert.equal(up.elevation, 0);
});

test("a step down is never blocked, even when it ends below the ground (GAPS 339)", () => {
  const step = { action: "walk", distance: 5, flatDistance: 5, fromElevation: 20, toElevation: 0, toGround: 10 };
  assert.equal(groundStepDistance(step), 5);
});
