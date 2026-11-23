/**
 * Tests for module/rules/tactics-walls.mjs (standing walls and doors).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { wallKind, wallPieces, pieceDepth, wallShade, doorLeaf, stepOpenness, overlaps, triangleTransform, wallPattern, shadeColour, needsPost, doorLeaves, drawsTacticsWall, doorMotion, SENSE, DOOR, DOOR_STATE } from "../module/rules/tactics-walls.mjs";
import { depthKey } from "../module/rules/tactics-view.mjs";

test("walls stand up by what they block", () => {
  assert.equal(wallKind({ sight: SENSE.NORMAL }), "solid");
  assert.equal(wallKind({ sight: SENSE.NONE }), "none");
  assert.equal(wallKind({ sight: SENSE.LIMITED }), "none");
  assert.equal(wallKind({ sight: SENSE.PROXIMITY }), "window");
  assert.equal(wallKind({ sight: SENSE.DISTANCE }), "window");
  assert.equal(wallKind({ door: DOOR.DOOR, sight: SENSE.NORMAL }), "door");
});

test("a secret door looks like wall to players until it is opened", () => {
  const secret = { door: DOOR.SECRET, ds: DOOR_STATE.CLOSED, sight: SENSE.NORMAL };
  assert.equal(wallKind(secret, false), "solid");
  assert.equal(wallKind(secret, true), "door");
  assert.equal(wallKind({ ...secret, ds: DOOR_STATE.OPEN }, false), "door");
});

test("a long wall is cut into pieces of at most a square", () => {
  const pieces = wallPieces({ x: 0, y: 0 }, { x: 250, y: 0 }, 100);
  assert.equal(pieces.length, 3);
  assert.deepEqual(pieces[0].a, { x: 0, y: 0 });
  assert.deepEqual(pieces.at(-1).b, { x: 250, y: 0 });
});

test("a piece further down the map sorts nearer", () => {
  const back = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } };
  const front = { a: { x: 0, y: 200 }, b: { x: 100, y: 200 } };
  assert.ok(pieceDepth(front) > pieceDepth(back));
});

test("the two wall directions get different shades", () => {
  assert.notEqual(wallShade({ x: 0, y: 0 }, { x: 100, y: 0 }), wallShade({ x: 0, y: 0 }, { x: 0, y: 100 }));
});

test("a closed door lies in its wall; an open one turns a quarter, away from the viewer", () => {
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  const closed = doorLeaf(a, b, 0);
  assert.ok(Math.abs(closed.b.x - 100) < 1e-9 && Math.abs(closed.b.y) < 1e-9);
  const open = doorLeaf(a, b, 1);
  assert.ok(Math.abs(open.b.x) < 1e-9);
  assert.ok(Math.abs(Math.abs(open.b.y) - 100) < 1e-9);
  assert.ok(depthKey(open.b) < depthKey(b));
});

test("a door eases open and shut", () => {
  assert.equal(stepOpenness(0, 1, 150, 300), 0.5);
  assert.equal(stepOpenness(0.9, 1, 150, 300), 1);
  assert.equal(stepOpenness(1, 0, 600, 300), 0);
  assert.equal(stepOpenness(0, 1, 16, 0), 1);
});

test("screen rectangles overlap or not", () => {
  assert.equal(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 }), true);
  assert.equal(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 0, width: 5, height: 5 }), false);
});

test("the triangle transform takes each point where it should go", () => {
  const from = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 2 }];
  const to = [{ x: 5, y: 5 }, { x: 15, y: 8 }, { x: 3, y: -20 }];
  const m = triangleTransform(from, to);
  from.forEach((p, i) => {
    assert.ok(Math.abs(m.a * p.x + m.c * p.y + m.tx - to[i].x) < 1e-9);
    assert.ok(Math.abs(m.b * p.x + m.d * p.y + m.ty - to[i].y) < 1e-9);
  });
});

test("brick walls are rows of staggered bricks, the same every time", () => {
  const { lines, blocks } = wallPattern("brick", 200, 100, 100);
  assert.ok(blocks.length > 10);
  assert.ok(lines.length > 10);
  assert.deepEqual(wallPattern("brick", 200, 100, 100), { lines, blocks });
  for (const block of blocks) assert.ok(block.u0 >= 0 && block.u1 <= 1 && block.u1 > block.u0);
});

test("stone walls have fewer, bigger courses than brick", () => {
  const stone = wallPattern("stone", 200, 100, 100).blocks.length;
  const brick = wallPattern("brick", 200, 100, 100).blocks.length;
  assert.ok(stone < brick);
});

test("planks are boards side by side, and the map art style draws no pattern", () => {
  const planks = wallPattern("planks", 160, 100, 100);
  assert.ok(planks.blocks.every(block => block.v0 === 0 && block.v1 === 1));
  assert.deepEqual(wallPattern("art", 160, 100, 100), { lines: [], blocks: [] });
});

test("colours lighten and darken", () => {
  assert.equal(shadeColour(0x808080, 1), 0xffffff);
  assert.equal(shadeColour(0x808080, -1), 0x000000);
  assert.equal(shadeColour(0x808080, 0), 0x808080);
});

test("posts stand at corners, ends and doors, but not in the middle of a straight wall", () => {
  const right = { x: 1, y: 0 }, left = { x: -1, y: 0 }, down = { x: 0, y: 1 };
  assert.equal(needsPost([right, left]), false);
  assert.equal(needsPost([right, down]), true);
  assert.equal(needsPost([right]), true);
  assert.equal(needsPost([right, left, down]), true);
  assert.equal(needsPost([right, left], true), true);
});

test("a shut door is one leaf in its wall, whatever its animation", () => {
  for (const type of ["swing", "slide", "swivel", "ascend", "descend"]) {
    const [leaf] = doorLeaves({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, { type });
    assert.ok(Math.abs(leaf.a.x) < 1e-9 && Math.abs(leaf.b.x - 100) < 1e-9, type);
    assert.equal(leaf.rise, 0);
    assert.equal(leaf.height, 1);
  }
});

test("open doors move as their animation says", () => {
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  const [slid] = doorLeaves(a, b, 1, { type: "slide" });
  assert.ok(Math.abs(slid.b.x) < 1e-9);
  const [risen] = doorLeaves(a, b, 1, { type: "ascend" });
  assert.ok(risen.rise > 0.5 && risen.alpha < 1);
  const [sunk] = doorLeaves(a, b, 1, { type: "descend" });
  assert.ok(sunk.height < 0.2);
  const [swivelled] = doorLeaves(a, b, 1, { type: "swivel" });
  assert.ok(Math.abs((swivelled.a.x + swivelled.b.x) / 2 - 50) < 1e-9);
});

test("a double door has two leaves opening from the middle; direction picks the hinge", () => {
  const leaves = doorLeaves({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, { double: true });
  assert.equal(leaves.length, 2);
  assert.equal(leaves[1].a.x, 100);
  const [backwards] = doorLeaves({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, { direction: -1 });
  assert.equal(backwards.a.x, 100);
});

test("a wall draws in the tactics view by its own setting, else when it blocks sight", () => {
  assert.equal(drawsTacticsWall(undefined, "solid"), true);
  assert.equal(drawsTacticsWall(undefined, "none"), false);
  assert.equal(drawsTacticsWall(true, "none"), true);
  assert.equal(drawsTacticsWall(false, "door"), false);
});

test("a door with no animation set swings; Foundry's None makes it vanish when open", () => {
  assert.equal(doorMotion(null), "swing");
  assert.equal(doorMotion({ type: "" }), "none");
  assert.equal(doorMotion({ type: "slide" }), "slide");
  assert.equal(doorMotion({ type: "something-else" }), "swing");
  const [shut] = doorLeaves({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, { type: "none" });
  const [open] = doorLeaves({ x: 0, y: 0 }, { x: 100, y: 0 }, 1, { type: "none" });
  assert.equal(shut.alpha, 1);
  assert.equal(open.alpha, 0);
});

test("earth faces are layers of soil with pebbles; rock draws no pattern", () => {
  const { lines, blocks } = wallPattern("earth", 300, 100, 100);
  assert.ok(lines.length >= 1);
  assert.ok(blocks.some(block => block.u0 === 0 && block.u1 === 1));
  for (const block of blocks) assert.ok(block.v0 >= 0 && block.v1 <= 1 && block.u0 >= 0 && block.u1 <= 1);
  assert.deepEqual(wallPattern("rock", 300, 100, 100), { lines: [], blocks: [] });
});
