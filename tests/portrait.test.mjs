/**
 * Tests for module/rules/portrait.mjs: dragging the art in a portrait frame.
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { portraitShift, portraitPosition } from "../module/rules/portrait.mjs";

test("tall art in a square frame moves up and down only", () => {
  // 100 × 200 art in an 80 × 80 frame: shown 80 × 160, 80 pixels spare in height.
  const next = portraitShift({ frame: { width: 80, height: 80 }, picture: { width: 100, height: 200 },
    start: { x: 50, y: 50 }, drag: { x: 30, y: -20 } });
  assert.deepEqual(next, { x: 50, y: 75 });
});

test("dragging the art down shows more of its top", () => {
  const next = portraitShift({ frame: { width: 80, height: 80 }, picture: { width: 100, height: 200 },
    start: { x: 50, y: 50 }, drag: { x: 0, y: 40 } });
  assert.equal(next.y, 0);
});

test("the position stays between 0 and 100", () => {
  const next = portraitShift({ frame: { width: 80, height: 80 }, picture: { width: 300, height: 100 },
    start: { x: 10, y: 50 }, drag: { x: 500, y: 0 } });
  assert.deepEqual(next, { x: 0, y: 50 });
});

test("a saved position counts only for the art it was saved with", () => {
  assert.deepEqual(portraitPosition({ src: "a.webp", x: 20, y: 30 }, "a.webp"), { x: 20, y: 30 });
  assert.deepEqual(portraitPosition({ src: "a.webp", x: 20, y: 30 }, "b.webp"), { x: 50, y: 50 });
  assert.deepEqual(portraitPosition(undefined, "b.webp"), { x: 50, y: 50 });
});
