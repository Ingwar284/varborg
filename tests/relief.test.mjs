/**
 * Tests for module/rules/relief.mjs (relief on the flat map).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { signedArea, edgesOutward, awayFromLight, hachures, hachureLength } from "../module/rules/relief.mjs";

const square = [0, 0, 10, 0, 10, 10, 0, 10];
const backwards = [0, 0, 0, 10, 10, 10, 10, 0];

test("a polygon's winding shows in its signed area", () => {
  assert.ok(signedArea(square) > 0);
  assert.ok(signedArea(backwards) < 0);
});

test("edges point out of the shape whichever way it runs, and into a hole", () => {
  for (const points of [square, backwards]) {
    const top = edgesOutward(points).find(edge => edge.a.y === 0 && edge.b.y === 0);
    assert.equal(top.outward.y, -1);
  }
  const holeTop = edgesOutward(square, true).find(edge => edge.a.y === 0 && edge.b.y === 0);
  assert.equal(holeTop.outward.y, 1);
});

test("the bottom and right sides face away from the top-left light", () => {
  assert.ok(awayFromLight({ x: 0, y: 1 }) > 0);
  assert.ok(awayFromLight({ x: 1, y: 0 }) > 0);
  assert.ok(awayFromLight({ x: 0, y: -1 }) < 0);
});

test("hachures run from the edge, long and short in turn", () => {
  const strokes = hachures({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 1 }, 20, 10);
  assert.equal(strokes.length, 10);
  assert.equal(strokes[0][1].y, 20);
  assert.equal(strokes[1][1].y, 12);
});

test("bigger drops have longer hachures, within bounds", () => {
  assert.ok(hachureLength(10, 5) > hachureLength(5, 5));
  assert.equal(hachureLength(100, 5), 0.5);
  assert.equal(hachureLength(1, 5), 0.12);
  assert.equal(hachureLength(-10, 5), hachureLength(10, 5));
});
