/**
 * Tests for the compendium sorting in tools/packs.mjs.
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PACKS, UNPACKED_TYPES, packFor, withKeys, manifestPacks } from "../tools/packs.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));

function findJson(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return findJson(path);
    return entry.name.endsWith(".json") && entry.name !== "index.json" ? [path] : [];
  });
}
const contentFiles = findJson(join(root, "content"))
  .map(file => ({ file, data: JSON.parse(readFileSync(file, "utf8")) }));

test("system.json lists exactly the packs the build script makes", () => {
  assert.deepEqual(manifest.packs, manifestPacks());
});

test("every pack is in the VÅR BORG compendium folder", () => {
  const folderPacks = manifest.packFolders.flatMap(folder => folder.packs);
  assert.deepEqual(new Set(folderPacks), new Set(PACKS.map(pack => pack.name)));
});

test("every Actor and Item type in system.json has a pack, or is deliberately unpacked", () => {
  for (const [documentName, types] of Object.entries(manifest.documentTypes)) {
    // Region behaviours (lasting areas) live on the map, never in a pack.
    if (!["Actor", "Item"].includes(documentName)) continue;
    for (const type of Object.keys(types)) {
      const packed = PACKS.some(pack => pack.documentName === documentName && pack.types.includes(type));
      assert.ok(packed || UNPACKED_TYPES.includes(type), `${documentName} type "${type}" has no pack`);
    }
  }
});

test("no type is in two packs", () => {
  const types = PACKS.flatMap(pack => pack.types.map(type => `${pack.documentName}.${type}`));
  assert.equal(new Set(types).size, types.length);
});

test("sorting puts each kind of entry in the right pack", () => {
  assert.equal(packFor({ type: "weapon" }).name, "weapons");
  assert.equal(packFor({ type: "shield" }).name, "armour");
  assert.equal(packFor({ type: "scroll" }).name, "gear");
  assert.equal(packFor({ type: "ancestry" }).name, "ancestries");
  assert.equal(packFor({ type: "background" }).name, "backgrounds");
  assert.equal(packFor({ type: "class" }).name, "classes");
  assert.equal(packFor({ type: "feat" }).name, "feats");
  assert.equal(packFor({ type: "power" }).name, "powers");
  assert.equal(packFor({ type: "foe" }).name, "foes");
  assert.equal(packFor({ type: "vehicle" }).name, "vehicles");
  assert.equal(packFor({ type: "character" }), null);
  assert.equal(packFor({ type: "gear", flags: { "var-borg": { pack: "valuables" } } }).name, "valuables");
  assert.equal(packFor({ type: "gear", flags: { "var-borg": { pack: "trinkets" } } }).name, "trinkets");
});

test("the Valuables and Trinkets compendiums have 100 numbered entries each (GAPS 341)", () => {
  for (const pack of ["valuables", "trinkets"]) {
    const entries = contentFiles.filter(({ data }) => data.flags?.["var-borg"]?.pack === pack);
    assert.equal(entries.length, 100, pack);
    const numbers = entries.map(({ data }) => data.flags["var-borg"].tableNumber).sort((a, b) => a - b);
    assert.deepEqual(numbers, Array.from({ length: 100 }, (_, i) => i + 1), pack);
    for (const { data } of entries) assert.equal(data.type, "gear", data.name);
  }
});

test("roll tables (no type, a formula and results) go into the Roll Tables pack, with keys for their results", () => {
  const rollTable = { _id: "d".repeat(16), name: "Spoils", formula: "1d20", results: [{ _id: "e".repeat(16), type: "text" }] };
  assert.equal(packFor(rollTable).name, "tables");
  const keyed = withKeys(rollTable);
  assert.equal(keyed._key, `!tables!${"d".repeat(16)}`);
  assert.equal(keyed.results[0]._key, `!tables.results!${"d".repeat(16)}.${"e".repeat(16)}`);
  assert.equal(packFor({ type: "relic", results: [] }).name, "relics", "an item with a results field is still an item");
});

test("foes and hazards are hidden from players; other packs can be read by players", () => {
  for (const entry of manifestPacks()) {
    assert.equal(entry.ownership.PLAYER, ["foes", "hazards"].includes(entry.name) ? "NONE" : "OBSERVER", entry.name);
  }
});

test("database keys are added to the entry and to the items an actor carries", () => {
  const actor = { _id: "a".repeat(16), type: "foe", items: [{ _id: "b".repeat(16), type: "weapon" }] };
  const keyed = withKeys(actor);
  assert.equal(keyed._key, `!actors!${"a".repeat(16)}`);
  assert.equal(keyed.items[0]._key, `!actors.items!${"a".repeat(16)}.${"b".repeat(16)}`);
  assert.equal(actor._key, undefined, "the content file itself is not changed");
  assert.equal(withKeys({ _id: "c".repeat(16), type: "gear" })._key, `!items!${"c".repeat(16)}`);
});

test("every content file has a unique 16-character id, and so do the items actors carry", () => {
  const ids = new Set();
  for (const { file, data } of contentFiles) {
    for (const doc of [data, ...(data.items ?? [])]) {
      assert.match(doc._id ?? "", /^[a-zA-Z0-9]{16}$/, `${file}: bad _id on ${doc.name}`);
    }
    assert.ok(!ids.has(data._id), `${file}: _id used twice`);
    ids.add(data._id);
  }
});

test("every content file goes into a pack, except player characters and play-test items", () => {
  for (const { file, data } of contentFiles) {
    const testItem = Boolean(data.flags?.["var-borg"]?.notPacked);
    assert.ok(packFor(data) || UNPACKED_TYPES.includes(data.type) || testItem, `${file} (${data.type}) has no pack`);
  }
});

test("play-test items marked notPacked stay out of the compendiums (Milestone 9 review)", () => {
  assert.equal(packFor({ type: "feat", flags: { "var-borg": { notPacked: true } } }), null);
  assert.equal(packFor({ type: "feat" }).name, "feats");
});
