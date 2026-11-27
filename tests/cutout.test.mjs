/**
 * Tests for module/rules/cutout.mjs: cutting a figure out of etched art.
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { CLEAR, INK, PAPER, luminance, bestThreshold, cutOut, workingSize, flipRegion, paintStroke, clampView, zoomView, MAX_ZOOM,
  lightenCurve, lightenHistogram } from "../module/rules/cutout.mjs";

/** A picture from rows of characters: "#" ink (0), "." paper (255), " " see-through. */
function picture(rows) {
  const height = rows.length, width = rows[0].length;
  const brightness = [], alpha = [];
  for (const row of rows) for (const c of row) {
    brightness.push(c === "#" ? 0 : 255);
    alpha.push(c === " " ? 0 : 255);
  }
  return { brightness, alpha, width, height };
}

const show = (out, width) => [...out].map(v => (v === CLEAR ? " " : v === INK ? "#" : ".")).join("")
  .match(new RegExp(`.{${width}}`, "g"));

test("brightness as the eye sees it", () => {
  assert.equal(luminance(255, 255, 255), 255);
  assert.equal(luminance(0, 0, 0), 0);
  assert.ok(luminance(0, 255, 0) > luminance(255, 0, 0));
});

test("the best threshold falls between the dark and the light", () => {
  const histogram = new Array(256).fill(0);
  histogram[20] = 100;
  histogram[230] = 300;
  const t = bestThreshold(histogram);
  assert.ok(t > 20 && t <= 230);
  assert.equal(bestThreshold(new Array(256).fill(0)), 128);
});

test("paper joined to the edge is cleared; paper inside the outline stays", () => {
  const p = picture([
    ".......",
    ".#####.",
    ".#...#.",
    ".#####.",
    "......."
  ]);
  assert.deepEqual(show(cutOut(p, 128), p.width), [
    "       ",
    " ##### ",
    " #...# ",
    " ##### ",
    "       "
  ]);
});

test("the threshold decides what is ink", () => {
  const p = { brightness: [100, 200, 100, 200], width: 4, height: 1 };
  assert.deepEqual([...cutOut(p, 150)], [INK, CLEAR, INK, CLEAR]);
  assert.deepEqual([...cutOut(p, 50)], [CLEAR, CLEAR, CLEAR, CLEAR]);
});

test("a diagonal line of ink keeps the background out", () => {
  const p = picture([
    "...#...",
    "..#.#..",
    ".#...#.",
    "..#.#..",
    "...#..."
  ]);
  const out = show(cutOut(p, 128), p.width);
  assert.equal(out[2], " #...# ");
});

test("see-through pixels count as background, and paper joined to them clears", () => {
  const p = picture([
    "   ",
    " . ",
    "   "
  ]);
  assert.deepEqual([...cutOut(p, 128)], new Array(9).fill(CLEAR));
});

test("small specks in the background are cleared; the figure stays", () => {
  const p = picture([
    "#.......",
    "...###..",
    "...#.#..",
    "...###..",
    "........"
  ]);
  const out = show(cutOut(p, 128, { speck: 3 }), p.width);
  assert.equal(out[0], "        ");
  assert.equal(out[2], "   #.#  ");
  assert.equal(cutOut(p, 128, { speck: 0 })[0], INK);
});

test("paper sealed inside the figure is kept", () => {
  const p = picture([
    "###",
    "#.#",
    "###"
  ]);
  assert.equal(cutOut(p, 128)[4], PAPER);
});

test("the working size shrinks large art and keeps small art", () => {
  assert.deepEqual(workingSize(2048, 1024), { width: 1024, height: 512 });
  assert.deepEqual(workingSize(300, 200), { width: 300, height: 200 });
});

test("closing gaps keeps the clearing out of the figure", () => {
  const p = picture([
    "...........",
    ".####.####.",
    ".#.......#.",
    ".#.......#.",
    ".#.......#.",
    ".#.......#.",
    ".#########.",
    "..........."
  ]);
  // With the gap open, the inside is cleared too.
  assert.equal(cutOut(p, 128)[(3 * 11) + 5], CLEAR);
  // Thickened by one pixel, the gap closes and the middle stays paper.
  assert.equal(cutOut(p, 128, { grow: 1 })[(3 * 11) + 5], PAPER);
});

test("a click turns white paper clear, and clear back to white", () => {
  const p = picture([
    ".......",
    ".#####.",
    ".#...#.",
    ".#####.",
    "......."
  ]);
  const inside = (2 * 7) + 3;
  // Clicking the paper inside the outline clears all of it.
  assert.equal(show(cutOut(p, 128, { edits: [{ type: "fill", index: inside }] }), p.width)[2], " #   # ");
  // Clicking the clear background makes it white.
  assert.equal(show(cutOut(p, 128, { edits: [{ type: "fill", index: 0 }] }), p.width)[0], ".......");
  // Clicking the same place twice turns it back.
  assert.equal(cutOut(p, 128, { edits: [{ type: "fill", index: inside }, { type: "fill", index: inside }] })[inside], PAPER);
});

test("clicking ink changes nothing", () => {
  const out = Uint8Array.from([INK, PAPER, CLEAR]);
  assert.equal(flipRegion(out, 3, 1, 0), false);
  assert.deepEqual([...out], [INK, PAPER, CLEAR]);
  assert.equal(flipRegion(out, 3, 1, 9), false);
});

test("a brush stroke paints clear, white or ink along its line", () => {
  const out = new Uint8Array(9 * 3).fill(PAPER);
  paintStroke(out, 9, 3, { value: CLEAR, radius: 0.5, points: [[1, 1], [7, 1]] });
  assert.equal(show(out, 9)[1], ".       .");
  assert.equal(show(out, 9)[0], ".........");
  paintStroke(out, 9, 3, { value: INK, radius: 1, points: [[4, 1]] });
  assert.deepEqual(show(out, 9), ["....#....", ".  ###  .", "....#...."]);
});

test("strokes are done again in order with the cut-out", () => {
  const p = picture([
    ".......",
    ".#####.",
    ".#...#.",
    ".#####.",
    "......."
  ]);
  const out = cutOut(p, 128, { edits: [
    { type: "paint", value: PAPER, radius: 0.5, points: [[0, 0], [6, 0]] },
    { type: "paint", value: CLEAR, radius: 0.5, points: [[3, 2]] }
  ] });
  const rows = show(out, p.width);
  assert.equal(rows[0], ".......");
  assert.equal(rows[2], " #. .# ");
});

test("zooming keeps the point under the pointer in place", () => {
  const size = { width: 100, height: 200 };
  const view = zoomView({ zoom: 1, x: 0, y: 0 }, 2, { x: 50, y: 100 }, size);
  assert.deepEqual(view, { zoom: 2, x: -50, y: -100 });
  // The picture point under (50, 100) is still there: (50 - x) / zoom = 50.
  assert.equal((50 - view.x) / view.zoom, 50);
});

test("a zoomed view never leaves a gap at an edge, and zoom stays in range", () => {
  const size = { width: 100, height: 100 };
  assert.deepEqual(clampView({ zoom: 2, x: 20, y: -500 }, size), { zoom: 2, x: 0, y: -100 });
  assert.equal(clampView({ zoom: 0.5, x: 0, y: 0 }, size).zoom, 1);
  assert.equal(clampView({ zoom: 99, x: 0, y: 0 }, size).zoom, MAX_ZOOM);
  assert.deepEqual(zoomView({ zoom: 4, x: -150, y: -150 }, 1, { x: 10, y: 10 }, size), { zoom: 1, x: 0, y: 0 });
});

test("an outline lays a rim of paper around the figure", () => {
  const p = picture([
    ".......",
    ".......",
    "...#...",
    ".......",
    "......."
  ]);
  const rows = show(cutOut(p, 128, { outline: 1 }), p.width);
  assert.deepEqual(rows, ["       ", "   .   ", "  .#.  ", "   .   ", "       "]);
  const wide = show(cutOut(p, 128, { outline: 2 }), p.width);
  assert.equal(wide[0], "   .   ");
  assert.equal(wide[2], " ..#.. ");
});

test("lightening lifts the dark and middle tones, but keeps black and white", () => {
  const none = lightenCurve(0);
  assert.equal(none[100], 100);
  const some = lightenCurve(50);
  assert.equal(some[0], 0);
  assert.equal(some[255], 255);
  assert.ok(some[60] > 60 && some[128] > 128);
  assert.ok(lightenCurve(100)[128] > some[128]);
});

test("lightened art has less ink at the same threshold", () => {
  const p = { brightness: [40, 100, 200], width: 3, height: 1 };
  assert.deepEqual([...cutOut(p, 128)].map(v => v === INK), [true, true, false]);
  assert.deepEqual([...cutOut(p, 128, { lighten: 60 })].map(v => v === INK), [true, false, false]);
});

test("the Auto threshold follows the lightened tones", () => {
  const histogram = new Array(256).fill(0);
  histogram[60] = 10;
  const moved = lightenHistogram(histogram, 50);
  assert.equal(moved[60], 0);
  assert.equal(moved[lightenCurve(50)[60]], 10);
});

test("art that is already black and white gets a middle threshold, not 1", () => {
  const histogram = new Array(256).fill(0);
  histogram[0] = 300;
  histogram[255] = 700;
  assert.equal(bestThreshold(histogram), 128);
});

test("large holes closed in by ink are cleared; small ones stay", () => {
  const p = picture([
    "...........",
    ".#########.",
    ".#.#.....#.",
    ".###.....#.",
    ".#.......#.",
    ".#########.",
    "..........."
  ]);
  // The small hole (1 pixel) stays, the large one (24 pixels) goes.
  const rows = show(cutOut(p, 128, { holes: 10 }), p.width);
  assert.equal(rows[2], " #.#     # ");
  assert.equal(cutOut(p, 128)[(3 * 11) + 6], PAPER);
});

test("closing gaps keeps the lines thin and leaves no rim around the figure", () => {
  const p = picture([
    ".............",
    ".............",
    "..#####.####.",
    "..#........#.",
    "..#........#.",
    "..#........#.",
    "..#........#.",
    "..##########.",
    ".............",
    "............."
  ]);
  const rows = show(cutOut(p, 128, { grow: 1 }), p.width);
  // The outside is clear right up to the ink: no rim of paper.
  assert.equal(rows[1], "             ");
  assert.equal(rows[7], "  ########## ");
  // The line is as thin as before, the gap stays white, the inside is kept.
  assert.equal(rows[2], "  #####.#### ");
  assert.equal(rows[4], "  #........# ");
});

test("a remembered cut-out is kept small and opens only with its own art", async () => {
  const { packMemory, memoryFor, SETTING_DEFAULTS } = await import("../module/rules/cutout.mjs");
  const memory = packMemory({
    src: "art/garrick.webp", width: 100, height: 80,
    settings: { ...SETTING_DEFAULTS, threshold: 128, extra: "dropped" },
    edits: [{ type: "fill", index: 42 }, { type: "paint", value: CLEAR, radius: 3.14159, points: [[1.234, 5.678]] }],
    framing: { x: 1.26, y: -2, zoom: 1.23456 }
  });
  assert.equal(memory.settings.extra, undefined);
  assert.equal(memory.settings.threshold, 128);
  assert.deepEqual(memory.edits[1], { type: "paint", value: CLEAR, radius: 3.14, points: [[1.2, 5.7]] });
  assert.deepEqual(memory.framing, { x: 1.3, y: -2, zoom: 1.235 });
  assert.equal(memory.madeArt, null);

  assert.equal(memoryFor(memory, "art/garrick.webp"), memory);
  assert.equal(memoryFor(memory, "art/other.webp"), null);
  assert.equal(memoryFor({ ...memory, madeArt: "tokens/cut.webp" }, "tokens/cut.webp").src, "art/garrick.webp");
  assert.equal(memoryFor(memory, "art/garrick.webp", { width: 100, height: 80 }), memory);
  assert.equal(memoryFor(memory, "art/garrick.webp", { width: 200, height: 160 }), null);
  assert.equal(memoryFor(undefined, "art/garrick.webp"), null);
});

test("a wide reach closes a wide gap in one go", () => {
  // A 24 × 24 box of ink with a 16-pixel gap in its top.
  const rows = [];
  for (let y = 0; y < 30; y++) {
    let row = "";
    for (let x = 0; x < 30; x++) {
      const onBox = x >= 3 && x <= 26 && y >= 3 && y <= 26 && (x === 3 || x === 26 || y === 3 || y === 26);
      const inGap = y === 3 && x >= 7 && x <= 22;
      row += onBox && !inGap ? "#" : ".";
    }
    rows.push(row);
  }
  const p = picture(rows);
  const middle = (15 * 30) + 15;
  assert.equal(cutOut(p, 128, { grow: 6 })[middle], CLEAR);
  assert.equal(cutOut(p, 128, { grow: 8 })[middle], PAPER);
  // The lines keep their thickness and the outside stays clear.
  const out = show(cutOut(p, 128, { grow: 8 }), 30);
  assert.equal(out[0], " ".repeat(30));
  assert.equal(out[26], "   " + "#".repeat(24) + "   ");
});

test("the stages together give the same cut-out", async () => {
  const { basePass, applyEdits, addOutline } = await import("../module/rules/cutout.mjs");
  const p = picture([
    ".........",
    ".#######.",
    ".#.....#.",
    ".#.....#.",
    ".#######.",
    "........."
  ]);
  const edits = [{ type: "paint", value: CLEAR, radius: 0.5, points: [[3, 2], [4, 2]] }];
  const whole = cutOut(p, 128, { grow: 1, outline: 1, edits });
  const staged = addOutline(applyEdits(basePass(p, 128, { grow: 1 }), 9, 6, edits), 9, 6, 1);
  assert.deepEqual([...staged], [...whole]);
});
