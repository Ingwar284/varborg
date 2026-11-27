/**
 * Tests for module/rules/tactics-view.mjs (the tactics view's tilt).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { tacticsMatrix, tacticsTransform, toScreen, toMap, screenUp, depthKey, figureFor, uprightTransform, compose, liftFor, uprightOutline, coinSide, convexHull, regionGround, groundHeight, polygonArea, standingHeight, cliffFaces, uniqueEdges, setQuarters, getQuarters, hatchLines, screenAngleToMap, turnParticleAngle, facesViewer, SORT_NUDGE, faceToward, setExtraTurn, easeTurn, footprintPoints, commonHeight, pointUnderLift, drawnHeight, tileRect, tileCentre, groundSpotUnder } from "../module/rules/tactics-view.mjs";

const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} ≠ ${expected}`);

test("both map axes keep their length on screen, so the zoom is unchanged", () => {
  const { a, b, c, d } = tacticsMatrix();
  near(Math.hypot(a, b), 1, "x axis");
  near(Math.hypot(c, d), 1, "y axis");
});

test("the board is a 2:1 diamond: map right goes down-right, map down goes down-left", () => {
  const right = toScreen({ x: 1, y: 0 });
  const down = toScreen({ x: 0, y: 1 });
  near(right.x / right.y, 2, "right");
  near(down.x / down.y, -2, "down");
});

test("the PIXI rotation and skew rebuild the same matrix", () => {
  const { rotation: r, skewX, skewY } = tacticsTransform();
  const m = tacticsMatrix();
  near(Math.cos(r + skewY), m.a, "a");
  near(Math.sin(r + skewY), m.b, "b");
  near(-Math.sin(r - skewX), m.c, "c");
  near(Math.cos(r - skewX), m.d, "d");
});

test("map to screen and back returns the same point", () => {
  const point = { x: 137, y: -42 };
  const back = toMap(toScreen(point));
  near(back.x, point.x, "x");
  near(back.y, point.y, "y");
});

test("screen up is up and toward the top corner of the map", () => {
  const up = screenUp();
  const onScreen = toScreen(up);
  near(onScreen.x, 0, "x");
  near(onScreen.y, -1, "y");
  assert.ok(up.x < 0 && up.y < 0);
});

test("points further down the map are nearer the viewer", () => {
  assert.ok(depthKey({ x: 0, y: 100 }) > depthKey({ x: 0, y: 0 }));
  assert.ok(depthKey({ x: 100, y: 0 }) > depthKey({ x: 0, y: 0 }));
  near(depthKey({ x: 100, y: 0 }), depthKey({ x: 0, y: 100 }), "same row");
});

test("a token uses its own figure, else the world default, else a standee", () => {
  assert.equal(figureFor("peg", "standee"), "peg");
  assert.equal(figureFor("", "peg"), "peg");
  assert.equal(figureFor(undefined, undefined), "standee");
  assert.equal(figureFor("nonsense", "nonsense"), "standee");
});

test("an upright figure looks flat and level on screen after the tilt", () => {
  const m = tacticsMatrix();
  const local = compose(uprightTransform(0, 2, 3));
  // Tilt · local should be a plain scale of 2 by 3.
  near(m.a * local.a + m.c * local.b, 2, "a");
  near(m.b * local.a + m.d * local.b, 0, "b");
  near(m.a * local.c + m.c * local.d, 0, "c");
  near(m.b * local.c + m.d * local.d, 3, "d");
});

test("a turned figure (Prone) turns on screen, not on the board", () => {
  const m = tacticsMatrix();
  const turn = Math.PI / 2;
  const local = compose(uprightTransform(turn, 1, 1));
  near(m.a * local.a + m.c * local.b, 0, "a");
  near(m.b * local.a + m.d * local.b, 1, "b");
});

test("without a tilt, upright is a plain rotation", () => {
  const flat = { a: 1, b: 0, c: 0, d: 1 };
  const t = uprightTransform(0.3, 1, 1, flat);
  near(t.rotation, 0.3, "rotation");
  near(t.skewX, 0, "skewX");
});

test("elevation lifts a figure half a square per 5 ft", () => {
  assert.equal(liftFor(10, 5, 100), 100);
  assert.equal(liftFor(0, 5, 100), 0);
  assert.equal(liftFor(-10, 5, 100), -100);
});

test("an upright picture's outline is a screen rectangle on its feet", () => {
  const corners = uprightOutline({ x: 0, y: 0 }, 2, 4).map(point => toScreen(point));
  near(corners[0].x, -1, "left"); near(corners[0].y, 0, "foot");
  near(corners[1].x, 1, "right");
  near(corners[2].y, -4, "head");
});

test("a coin's side rises straight up the screen", () => {
  const [bottom, top] = coinSide({ x: 0, y: 0 }, 10, 3).map(point => toScreen(point));
  near(top.x, bottom.x, "straight up");
  near(bottom.y - top.y, 3, "height");
});

test("the hull of a square and a point inside it is the square", () => {
  const hull = convexHull([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 1, y: 1 }]);
  assert.equal(hull.length, 4);
});

test("a terrain Region sets the ground to its top, raised, level or sunken", () => {
  assert.equal(regionGround(10), 10);
  assert.equal(regionGround(0), 0);
  assert.equal(regionGround(-5), -5);
  assert.equal(regionGround(null), null);
  assert.equal(regionGround(Infinity), null);
});

test("where Regions overlap, the smallest sets the ground", () => {
  const plateau = { height: 10, area: 10000 };
  assert.equal(groundHeight([plateau, { height: 20, area: 100 }]), 20);
  assert.equal(groundHeight([plateau, { height: -5, area: 400 }]), -5);
  assert.equal(groundHeight([{ height: null, area: 1 }, plateau]), 10);
  assert.equal(groundHeight([]), 0);
});

test("a polygon's area", () => {
  assert.equal(polygonArea([0, 0, 10, 0, 10, 10, 0, 10]), 100);
  assert.equal(polygonArea([0, 0, 0, 10, 10, 10, 10, 0]), 100);
});

test("a figure stands on the ground, or above it when flying higher", () => {
  assert.equal(standingHeight(0, 10), 10);
  assert.equal(standingHeight(10, 10), 10);
  assert.equal(standingHeight(25, 10), 25);
});

test("a square's cliff faces come back to front, with two shades", () => {
  const faces = cliffFaces([0, 0, 100, 0, 100, 100, 0, 100]);
  assert.equal(faces.length, 4);
  for (let i = 1; i < faces.length; i++) assert.ok(faces[i].depth >= faces[i - 1].depth);
  assert.equal(new Set(faces.map(face => face.shade)).size, 2);
});

test("two neighbouring squares share one edge: seven lines, not eight", () => {
  const square = x => [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }];
  assert.equal(uniqueEdges([square(0), square(1)]).length, 7);
});

test("a quarter turn turns the board: what was at the right is now at the bottom", () => {
  try {
    const right = toScreen({ x: 100, y: 0 });
    setQuarters(1);
    const turned = toScreen({ x: 0, y: -100 });
    near(turned.x, right.x, "x");
    near(turned.y, right.y, "y");
    // Still a 2:1 diamond, with the zoom unchanged.
    const { a, b } = tacticsMatrix();
    near(Math.hypot(a, b), 1, "x axis");
  } finally {
    setQuarters(0);
  }
});

test("quarter turns wrap round: four turns is none, minus one is three", () => {
  try {
    assert.equal(setQuarters(4), 0);
    assert.equal(setQuarters(-1), 3);
    assert.equal(getQuarters(), 3);
  } finally {
    setQuarters(0);
  }
});

test("hatching runs down a cliff face at even gaps, the same every time", () => {
  const lines = hatchLines({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 50 }, 10);
  assert.equal(lines.length, 10);
  for (const [from, to] of lines) {
    assert.ok(from.y === 0 && to.y > 0 && to.y <= 50);
    assert.ok(from.x >= 0 && from.x <= 100);
  }
  assert.deepEqual(hatchLines({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 50 }, 10), lines);
});

test("a direction on screen turns into the board direction that looks that way", () => {
  for (const degrees of [0, 90, 200]) {
    const board = screenAngleToMap(degrees) * Math.PI / 180;
    const screen = toScreen({ x: Math.cos(board), y: Math.sin(board) });
    near(Math.atan2(screen.y, screen.x), Math.atan2(Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)), `${degrees}°`);
  }
});

test("a particle's angle range stays in order when turned", () => {
  const [low, high] = turnParticleAngle([80, 100]);
  assert.ok(high > low);
  assert.equal(typeof turnParticleAngle(90), "number");
});

test("only cliff faces on the near sides of a square face the viewer", () => {
  const centre = { x: 50, y: 50 };
  assert.equal(facesViewer(centre, { x: 50, y: 100 }), true);
  assert.equal(facesViewer(centre, { x: 100, y: 50 }), true);
  assert.equal(facesViewer(centre, { x: 50, y: 0 }), false);
  assert.equal(facesViewer(centre, { x: 0, y: 50 }), false);
});

test("on one spot, ground stacks under walls, and walls under figures", () => {
  assert.ok(SORT_NUDGE.tile < SORT_NUDGE.face && SORT_NUDGE.face < SORT_NUDGE.wall);
  assert.ok(SORT_NUDGE.wall < SORT_NUDGE.shadow && SORT_NUDGE.shadow < SORT_NUDGE.figure);
});

test("a standee faces the way it moves across the screen, and keeps facing going straight up or down", () => {
  assert.equal(faceToward(10, -1), 1);
  assert.equal(faceToward(-10, 1), -1);
  assert.equal(faceToward(0.1, -1), -1);
});

test("a smooth turn eases in and out, from 0 to 1", () => {
  assert.equal(easeTurn(0), 0);
  assert.equal(easeTurn(1), 1);
  assert.equal(easeTurn(0.5), 0.5);
  assert.ok(easeTurn(0.1) < 0.1);
});

test("an extra turn in progress turns the board, and is gone when set back to 0", () => {
  try {
    const before = toScreen({ x: 100, y: 0 });
    setExtraTurn(Math.PI / 2);
    const turned = toScreen({ x: 0, y: -100 });
    near(turned.x, before.x, "x");
  } finally {
    setExtraTurn(0);
  }
});

test("footprintPoints spreads points over a rectangle, kept in from its edges", () => {
  const points = footprintPoints({ x: 0, y: 0, width: 200, height: 100 }, 100, 25);
  // x: 25 to 175 (two steps → 3 points); y: 25 to 75 (one step → 2 points).
  assert.equal(points.length, 6);
  assert.deepEqual(points[0], { x: 25, y: 25 });
  assert.deepEqual(points.at(-1), { x: 175, y: 75 });
});

test("footprintPoints gives the centre of a small rectangle and flips negative sizes", () => {
  assert.deepEqual(footprintPoints({ x: 0, y: 0, width: 10, height: 10 }, 100, 25), [{ x: 5, y: 5 }]);
  assert.deepEqual(footprintPoints({ x: 10, y: 10, width: -10, height: -10 }, 100, 25), [{ x: 5, y: 5 }]);
});

test("footprintPoints keeps to the most points per side", () => {
  const points = footprintPoints({ x: 0, y: 0, width: 10000, height: 100 }, 100, 0, 12);
  assert.equal(points.filter(point => point.y === 0).length, 12);
});

test("commonHeight is the shared height, or null when heights differ", () => {
  assert.equal(commonHeight([10, 10, 10]), 10);
  assert.equal(commonHeight([0, 10]), null);
  assert.equal(commonHeight([]), null);
});

test("pointUnderLift steps back down by the lift where it lands", () => {
  // Raised ground (lift 0, -50) left of x = 100; flat ground to the right.
  const liftAt = point => (point.x < 100 ? { x: 0, y: -50 } : null);
  assert.deepEqual(pointUnderLift({ x: 50, y: 0 }, liftAt), { x: 50, y: 50 });
  assert.deepEqual(pointUnderLift({ x: 150, y: 0 }, liftAt), { x: 150, y: 0 });
});

test("drawnHeight: own elevation above all the ground wins, else one shared ground height", () => {
  assert.equal(drawnHeight([0, 40], 50), 50);
  assert.equal(drawnHeight([40, 40], 40), 40);
  assert.equal(drawnHeight([40, 40], 0), 40);
  assert.equal(drawnHeight([0, 40], 20), null);
  assert.equal(drawnHeight([0, 40], null), null);
  assert.equal(drawnHeight([], 30), null);
});

test("tileRect: a tile's x and y are its anchor point (the middle by default)", () => {
  assert.deepEqual(tileRect({ x: 1000, y: 700, width: 200, height: 100 }), { x: 900, y: 650, width: 200, height: 100 });
  assert.deepEqual(tileRect({ x: 1000, y: 700, width: 200, height: 100, anchorX: 0, anchorY: 0 }), { x: 1000, y: 700, width: 200, height: 100 });
  assert.deepEqual(tileRect({ x: 1000, y: 700, width: -200, height: 100 }), { x: 900, y: 650, width: 200, height: 100 });
  assert.deepEqual(tileCentre({ x: 1000, y: 700, width: 200, height: 100, anchorX: 0, anchorY: 0 }), { x: 1100, y: 750 });
  assert.deepEqual(tileCentre({ x: 1000, y: 700, width: 200, height: 100 }), { x: 1000, y: 700 });
});


test("groundSpotUnder: the spot drawn in front wins where a block hides lower ground", () => {
  // A block 10 high covering y 100..200, drawn 50 up the screen (y - 50); flat ground elsewhere.
  const groundAt = point => (point.y >= 100 && point.y < 200 ? 10 : 0);
  const liftOf = height => (height ? { x: 0, y: -50 * height / 10 } : null);
  const depthOf = point => point.y;
  // Mouse at y 90: flat ground at 90 (behind the block) and the block's top at 140 are both drawn there.
  assert.deepEqual(groundSpotUnder({ x: 0, y: 90 }, [0, 10], groundAt, liftOf, depthOf), { x: 0, y: 140 });
  // Mouse at y 20: only flat ground.
  assert.deepEqual(groundSpotUnder({ x: 0, y: 20 }, [0, 10], groundAt, liftOf, depthOf), { x: 0, y: 20 });
  // Mouse at y 175 (on the cliff face below the top's front edge): no ground drawn there.
  assert.equal(groundSpotUnder({ x: 0, y: 175 }, [0, 10], groundAt, liftOf, depthOf), null);
});
