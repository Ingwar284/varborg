/**
 * Tests for module/rules/token-art.mjs: token pictures made from a
 * character's art or name. Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  framed,
  DEFAULT_TOKEN, TOKEN_SIZE, INNER_RADIUS, normaliseName, matchingPicture, initials, isCutout,
  visibleBox, portraitCrop, popOutPlacement, tokenAction
} from "../module/rules/token-art.mjs";

test("names are compared without accents, case or punctuation", () => {
  assert.equal(normaliseName("Åsa  Gråbe-Kil"), "asa grabe kil");
  assert.equal(normaliseName("Søren Ærø"), "soren aero");
});

test("a picture matches a name by its file name, with or without 'token'", () => {
  const files = ["tokens/notes.txt", "tokens/Bjorn%20Ashwood.webp", "tokens/asa-grabe-kil-token.png"];
  assert.equal(matchingPicture("Björn Ashwood", files), "tokens/Bjorn%20Ashwood.webp");
  assert.equal(matchingPicture("Åsa Gråbe Kil", files), "tokens/asa-grabe-kil-token.png");
  assert.equal(matchingPicture("Nobody", files), null);
  assert.equal(matchingPicture("", files), null);
});

test("initials: first and last word, or two letters of one word", () => {
  assert.equal(initials("Åsa Gråbe Kil"), "ÅK");
  assert.equal(initials("Morgrim"), "MO");
  assert.equal(initials("  "), "?");
  assert.equal(initials("'Old' Tom"), "OT");
});

test("art is a cut-out when a third of its edge is clear", () => {
  assert.equal(isCutout([0, 0, 255, 255, 255, 255]), true);
  assert.equal(isCutout([0, 255, 255, 255, 255, 255]), false);
  assert.equal(isCutout([]), false);
});

test("the visible box skips clear pixels", () => {
  const alphas = [
    0, 0, 0, 0,
    0, 255, 255, 0,
    0, 0, 255, 0
  ];
  assert.deepEqual(visibleBox(alphas, 4, 3), { x: 1, y: 1, width: 2, height: 2 });
  assert.equal(visibleBox([0, 0, 0, 0], 2, 2), null);
});

test("a tall portrait is cropped to a square a little above the middle", () => {
  assert.deepEqual(portraitCrop(400, 600), { x: 0, y: 40, size: 400 });
  assert.deepEqual(portraitCrop(600, 400), { x: 100, y: 0, size: 400 });
});

test("a pop-out figure stands on the circle's bottom and fits the picture", () => {
  const place = popOutPlacement({ width: 300, height: 600 });
  const half = TOKEN_SIZE / 2;
  assert.ok(Math.abs((place.y + place.height) - (half + (INNER_RADIUS * half * 0.97))) < 1e-9);
  assert.ok(place.y >= 0 && place.x >= 0 && place.x + place.width <= TOKEN_SIZE);
  // It rises above the circle's top, over the ring.
  assert.ok(place.y < half - (INNER_RADIUS * half));
  // A very wide figure is kept inside the picture's width.
  const wide = popOutPlacement({ width: 1000, height: 100 });
  assert.ok(wide.width <= TOKEN_SIZE * 0.94 + 1e-9);
});

test("a hand-picked token picture is never replaced", () => {
  assert.equal(tokenAction({ texture: "art/hand.webp", madePath: "made/1.webp", img: "art/new.webp", oldImg: "art/old.webp", imgChanged: true }), null);
});

test("new art makes the token when the token was default, made, or the old art", () => {
  for (const texture of [DEFAULT_TOKEN, "made/1.webp", "art/old.webp"]) {
    assert.equal(tokenAction({ texture, madePath: "made/1.webp", img: "art/new.webp", oldImg: "art/old.webp", imgChanged: true }), "art");
  }
});

test("art set back to default goes back to the name", () => {
  assert.equal(tokenAction({ texture: "made/1.webp", madePath: "made/1.webp", img: DEFAULT_TOKEN, oldImg: "art/old.webp", imgChanged: true }), "name");
});

test("a new character: no token and no art goes by name; art alone is made into a token", () => {
  assert.equal(tokenAction({ texture: DEFAULT_TOKEN, img: DEFAULT_TOKEN }), "name");
  assert.equal(tokenAction({ texture: "art/a.webp", img: "art/a.webp" }), "art");
});

test("a rename redraws a name badge, but not a token made from art", () => {
  assert.equal(tokenAction({ texture: "made/b.webp", madePath: "made/b.webp", madeKind: "badge", img: DEFAULT_TOKEN, nameChanged: true }), "name");
  assert.equal(tokenAction({ texture: "made/a.webp", madePath: "made/a.webp", madeKind: "art", img: "art/a.webp", nameChanged: true }), null);
});

test("a placement moved and resized by hand", () => {
  const rect = { x: 100, y: 100, width: 200, height: 100 };
  assert.deepEqual(framed(rect), rect);
  assert.deepEqual(framed(rect, { x: 10, y: -5 }), { x: 110, y: 95, width: 200, height: 100 });
  // Twice as large around its middle (200, 150).
  assert.deepEqual(framed(rect, { zoom: 2 }), { x: 0, y: 50, width: 400, height: 200 });
  // Twice as large around its bottom middle: the bottom stays.
  const feet = framed(rect, { zoom: 2 }, { x: 200, y: 200 });
  assert.equal(feet.y + feet.height, 200);
});
