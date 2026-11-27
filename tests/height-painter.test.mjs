/**
 * Tests for module/rules/height-painter.mjs (the height painter).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { cellKey, cellRuns, heightHue, parseCellKey, addCells, removeCells, squareCellsOf } from "../module/rules/height-painter.mjs";

test("a square's key", () => {
  assert.equal(cellKey({ i: 3, j: -2 }), "3,-2");
});

test("painted squares merge into runs along each row", () => {
  const runs = cellRuns([{ i: 0, j: 2 }, { i: 0, j: 0 }, { i: 0, j: 1 }, { i: 0, j: 5 }, { i: 1, j: 1 }]);
  assert.deepEqual(runs, [
    { i: 0, j: 0, length: 3 },
    { i: 0, j: 5, length: 1 },
    { i: 1, j: 1, length: 1 }
  ]);
});

test("no squares, no runs", () => {
  assert.deepEqual(cellRuns([]), []);
});

test("heights colour from green to red, sunken ground blue", () => {
  assert.equal(heightHue(0)[0], 0.33);
  assert.equal(heightHue(30)[0], 0);
  assert.equal(heightHue(60)[0], 0);
  assert.equal(heightHue(-10)[0], 0.6);
});

test("a square's key reads back to its offset", () => {
  assert.deepEqual(parseCellKey(cellKey({ i: -4, j: 7 })), { i: -4, j: 7 });
});

test("painting adds squares once; erasing takes them out", () => {
  assert.deepEqual(addCells(["0,0", "0,1"], ["0,1", "0,2"]), ["0,0", "0,1", "0,2"]);
  assert.deepEqual(removeCells(["0,0", "0,1", "0,2"], ["0,1", "5,5"]), ["0,0", "0,2"]);
});

test("squareCellsOf reads the squares of whole-square rectangles, less holes", () => {
  const shapes = [
    { type: "rectangle", x: 200, y: 100, width: 300, height: 100 },
    { type: "rectangle", x: 200, y: 200, width: 100, height: 100 },
    { type: "rectangle", x: 300, y: 100, width: 100, height: 100, hole: true }
  ];
  assert.deepEqual(squareCellsOf(shapes, 100, 100), ["1,2", "1,4", "2,2"]);
});

test("squareCellsOf gives null for a shape not on whole squares", () => {
  assert.equal(squareCellsOf([{ type: "rectangle", x: 250, y: 100, width: 100, height: 100 }], 100, 100), null);
  assert.equal(squareCellsOf([{ type: "polygon", points: [0, 0, 100, 0, 100, 100] }], 100, 100), null);
  assert.equal(squareCellsOf([{ type: "rectangle", x: 200, y: 100, width: 100, height: 100, rotation: 45 }], 100, 100), null);
});
