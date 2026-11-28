import { test } from "node:test";
import assert from "node:assert/strict";
import { pushFeet, isPushAmount, pushPath } from "../module/rules/push.mjs";

const grid = { size: 100, distance: 5 };
const close = (point, x, y) => Math.abs(point.x - x) < 1e-6 && Math.abs(point.y - y) < 1e-6;

test("amounts: feet, a minus sign pulls", () => {
  assert.equal(pushFeet("10"), 10);
  assert.equal(pushFeet("-15"), -15);
  assert.equal(pushFeet("d6"), 0);
  assert.equal(isPushAmount("10"), true);
  assert.equal(isPushAmount("-10"), true);
  assert.equal(isPushAmount("0"), false);
  assert.equal(isPushAmount("d6"), false);
  assert.equal(isPushAmount(""), false);
});

test("a push goes straight away from the user, in half-square steps", () => {
  // User at (0, 0), target one square east: pushed 10' (two squares) further east.
  const path = pushPath({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, grid);
  assert.equal(path.length, 4);
  assert.ok(close(path[0], 150, 0));
  assert.ok(close(path.at(-1), 300, 0));
});

test("a diagonal push keeps its direction", () => {
  const path = pushPath({ x: 0, y: 0 }, { x: 100, y: 100 }, 5, grid);
  const end = path.at(-1);
  assert.ok(close(end, 100 + 100 / Math.SQRT2, 100 + 100 / Math.SQRT2));
});

test("a pull comes toward the user and stops beside it", () => {
  // Target six squares away, pulled 15' (three squares).
  let path = pushPath({ x: 0, y: 0 }, { x: 600, y: 0 }, -15, grid, 100);
  assert.ok(close(path.at(-1), 300, 0));
  // Pulled 30' from two squares away: it stops one square from the user.
  path = pushPath({ x: 0, y: 0 }, { x: 200, y: 0 }, -30, grid, 100);
  assert.ok(close(path.at(-1), 100, 0));
  // Already beside the user: nothing moves.
  assert.deepEqual(pushPath({ x: 0, y: 0 }, { x: 100, y: 0 }, -10, grid, 100), []);
});

test("nothing moves on the same spot, or with no distance", () => {
  assert.deepEqual(pushPath({ x: 5, y: 5 }, { x: 5, y: 5 }, 10, grid), []);
  assert.deepEqual(pushPath({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, grid), []);
  assert.deepEqual(pushPath({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, { size: 0, distance: 5 }), []);
});
