/**
 * Tests for module/rules/token-stacks.mjs: stacked tokens.
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANK, drawRank, stackKey, findStacks, nextInStack, fanLayout, fanReach, stepFan, easeFan, edgeCount, FAN_MS, MAX_EDGES
} from "../module/rules/token-stacks.mjs";

test("draw rank: dragged, then selected, then yours, then the rest", () => {
  assert.equal(drawRank({ preview: true, controlled: true, mine: true }), RANK.preview);
  assert.equal(drawRank({ controlled: true, mine: true }), RANK.controlled);
  assert.equal(drawRank({ mine: true }), RANK.mine);
  assert.equal(drawRank({}), RANK.other);
  assert.ok(RANK.preview > RANK.controlled && RANK.controlled > RANK.mine && RANK.mine > RANK.other);
});

test("stack key: same square and elevation match, anything else does not", () => {
  const a = stackKey({ cx: 150, cy: 150, elevation: 0 }, 100);
  assert.equal(a, stackKey({ cx: 101, cy: 199, elevation: 0 }, 100));
  assert.notEqual(a, stackKey({ cx: 250, cy: 150, elevation: 0 }, 100));
  assert.notEqual(a, stackKey({ cx: 150, cy: 150, elevation: 5 }, 100));
});

test("stack key: a grid space from the canvas wins over the square (hex grids)", () => {
  // Two neighbouring hexes whose centres fall in one square are not a stack.
  const a = stackKey({ cx: 120, cy: 150, cell: { i: 1, j: 1 } }, 100);
  const b = stackKey({ cx: 180, cy: 110, cell: { i: 1, j: 2 } }, 100);
  assert.notEqual(a, b);
  // One hex whose centre sits on a square's edge is one stack.
  assert.equal(stackKey({ cx: 99.9, cy: 150, cell: { i: 1, j: 1 } }, 100),
    stackKey({ cx: 100.1, cy: 150, cell: { i: 1, j: 1 } }, 100));
});

test("find stacks: only two or more on one square at one elevation", () => {
  const stacks = findStacks([
    { id: "a", cx: 150, cy: 150 },
    { id: "b", cx: 150, cy: 150 },
    { id: "c", cx: 250, cy: 150 },
    { id: "d", cx: 150, cy: 150, elevation: 10 }
  ], 100);
  assert.equal(stacks.size, 1);
  assert.deepEqual([...stacks.values()][0].sort(), ["a", "b"]);
});

test("find stacks: top first by rank, then Foundry sort, then later added", () => {
  const stacks = findStacks([
    { id: "foe", cx: 50, cy: 50, sort: 5 },
    { id: "mine", cx: 50, cy: 50, sort: 1, rank: RANK.mine },
    { id: "ally", cx: 50, cy: 50, sort: 1 },
    { id: "late", cx: 50, cy: 50, sort: 1 }
  ], 100);
  assert.deepEqual([...stacks.values()][0], ["mine", "foe", "late", "ally"]);
});

test("next in stack: goes down and round, skips what cannot be picked", () => {
  const order = ["a", "b", "c"];
  assert.equal(nextInStack(order, "a"), "b");
  assert.equal(nextInStack(order, "c"), "a");
  assert.equal(nextInStack(order, "a", id => id !== "b"), "c");
  assert.equal(nextInStack(order, "a", () => false), null);
  assert.equal(nextInStack(order, "x"), null);
});

test("fan: two side by side, more round a ring from the top", () => {
  const two = fanLayout(2);
  assert.equal(two.length, 2);
  assert.ok(two[0].x < 0 && two[1].x > 0);
  assert.ok(Math.abs(two[0].y) < 0.001 && Math.abs(two[1].y) < 0.001);
  const three = fanLayout(3);
  assert.ok(Math.abs(three[0].x) < 0.001 && three[0].y < 0, "the top token goes straight up");
  assert.ok(three[1].x > 0, "then clockwise");
});

test("fan: neighbours never touch, and the ring clears the square", () => {
  for (const count of [2, 3, 4, 6, 9]) {
    for (const width of [1, 2]) {
      const points = fanLayout(count, width);
      for (let i = 0; i < count; i++) {
        const p = points[i], q = points[(i + 1) % count];
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= width - 0.001, `${count} tokens of width ${width}`);
        assert.ok(Math.hypot(p.x, p.y) >= 0.5 * width);
      }
    }
  }
  assert.deepEqual(fanLayout(1), [{ x: 0, y: 0 }]);
  assert.deepEqual(fanLayout(0), []);
});

test("fan reach covers the ring and its tokens", () => {
  const reach = fanReach(4);
  for (const p of fanLayout(4)) assert.ok(Math.hypot(p.x, p.y) + 0.5 <= reach);
});

test("fan opens and closes over FAN_MS, eased", () => {
  assert.equal(stepFan(0, 1, FAN_MS / 2), 0.5);
  assert.equal(stepFan(0.9, 1, FAN_MS), 1);
  assert.equal(stepFan(0.1, 0, FAN_MS), 0);
  assert.equal(easeFan(0), 0);
  assert.equal(easeFan(1), 1);
  assert.equal(easeFan(0.5), 0.5);
  assert.ok(easeFan(0.1) < 0.1);
});

test("coin edges: one fewer than the stack, at most MAX_EDGES", () => {
  assert.equal(edgeCount(1), 0);
  assert.equal(edgeCount(2), 1);
  assert.equal(edgeCount(10), MAX_EDGES);
});
