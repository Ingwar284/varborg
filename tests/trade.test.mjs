/**
 * Tests for module/rules/trade.mjs (merchant prices, GAPS 345).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { saleKind, haggleFactors, buyPrice, sellPrice, hasSaleValue } from "../module/rules/trade.mjs";

test("an item's sale kind comes from its type and compendium", () => {
  assert.equal(saleKind({ type: "relic" }), "relic");
  assert.equal(saleKind({ type: "scroll" }), "scroll");
  assert.equal(saleKind({ type: "gear", pack: "valuables" }), "valuable");
  assert.equal(saleKind({ type: "gear", pack: "trinkets" }), "trinket");
  for (const type of ["gear", "weapon", "armour", "shield", "container"]) assert.equal(saleKind({ type }), "gear");
  assert.equal(saleKind(), "gear");
});

test("buying is at the listed price, each, rounded down", () => {
  assert.equal(buyPrice({ price: 5, quantity: 1 }), 5);
  assert.equal(buyPrice({ price: 2, quantity: 10 }), 20);
  assert.equal(buyPrice({ price: 5, quantity: 0 }), 0);
});

test("gear sells for half its price, rounded down on the whole trade", () => {
  assert.equal(sellPrice({ price: 5, quantity: 1 }), 2);
  assert.equal(sellPrice({ price: 5, quantity: 3 }), 7);
  assert.equal(sellPrice({ price: 20, quantity: 1 }), 10);
});

test("valuables, trinkets, scrolls and relics sell by their own rules", () => {
  assert.equal(sellPrice({ kind: "valuable", price: 20, quantity: 2 }), 40);
  assert.equal(sellPrice({ kind: "trinket", quantity: 2, trinketRolls: [3, 9] }), 12);
  assert.equal(sellPrice({ kind: "trinket", quantity: 1, trinketRolls: [3, 9] }), 3);
  assert.equal(sellPrice({ kind: "trinket", quantity: 1, trinketRolls: [15] }), 10);
  assert.equal(sellPrice({ kind: "scroll", dr: 14, quantity: 1 }), 70);
  assert.equal(sellPrice({ kind: "scroll", dr: 20, quantity: 1 }), 100);
  assert.equal(sellPrice({ kind: "relic", saleValue: 150, price: 999, quantity: 1 }), 150);
});

test("Haggler: Triumph buys at three-quarters and sells gear at full price", () => {
  const haggle = { tier: "triumph" };
  assert.deepEqual(haggleFactors(haggle), { buy: 0.75, gearSale: 1 });
  assert.equal(buyPrice({ price: 10, quantity: 1, haggle }), 7);
  assert.equal(sellPrice({ price: 10, quantity: 1, haggle }), 10);
});

test("Haggler: Success gives the one the player chose", () => {
  assert.deepEqual(haggleFactors({ tier: "success", choice: "buy" }), { buy: 0.75, gearSale: 0.5 });
  assert.deepEqual(haggleFactors({ tier: "success", choice: "sell" }), { buy: 1, gearSale: 0.75 });
  assert.deepEqual(haggleFactors({ tier: "success" }), { buy: 1, gearSale: 0.5 });
  assert.equal(sellPrice({ price: 10, quantity: 1, haggle: { tier: "success", choice: "sell" } }), 7);
});

test("Haggler: Failure changes nothing; Ruin charges a quarter more", () => {
  assert.deepEqual(haggleFactors({ tier: "failure" }), { buy: 1, gearSale: 0.5 });
  assert.deepEqual(haggleFactors(), { buy: 1, gearSale: 0.5 });
  assert.equal(buyPrice({ price: 10, quantity: 1, haggle: { ruined: true } }), 12);
  assert.equal(buyPrice({ price: 4, quantity: 1, haggle: { ruined: true } }), 5);
});

test("Haggler never touches valuables or relics, and changes no sale but gear", () => {
  const haggle = { tier: "triumph", ruined: true };
  assert.equal(buyPrice({ kind: "valuable", price: 20, quantity: 1, haggle }), 20);
  assert.equal(buyPrice({ kind: "relic", price: 80, quantity: 1, haggle }), 80);
  assert.equal(sellPrice({ kind: "valuable", price: 20, quantity: 1, haggle }), 20);
  assert.equal(sellPrice({ kind: "scroll", dr: 14, quantity: 1, haggle }), 70);
});

test("odd numbers never give a negative or fractional price", () => {
  assert.equal(buyPrice({ price: -5, quantity: 2 }), 0);
  assert.equal(buyPrice({ price: 5, quantity: -2 }), 0);
  assert.equal(buyPrice({ price: 5, quantity: 1.7 }), 5);
  assert.equal(sellPrice({ price: undefined, quantity: 1 }), 0);
  assert.ok(Number.isInteger(buyPrice({ price: 3, quantity: 1, haggle: { tier: "triumph" } })));
});

test("only items worth something are offered for sale", () => {
  assert.equal(hasSaleValue({ kind: "gear", price: 0 }), false);
  assert.equal(hasSaleValue({ kind: "gear", price: 1 }), true);
  assert.equal(hasSaleValue({ kind: "valuable", price: 0 }), false);
  assert.equal(hasSaleValue({ kind: "trinket", price: 0 }), true);
  assert.equal(hasSaleValue({ kind: "scroll" }), true);
  assert.equal(hasSaleValue({ kind: "relic", price: 40, saleValue: 0 }), false);
  assert.equal(hasSaleValue({ kind: "relic", saleValue: 60 }), true);
});
