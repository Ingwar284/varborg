/**
 * The 20 common hazards (Dark Master's Guide, Subsystem: Hazards; PLAN
 * step 96e, GAPS 347): the compendium content matches the list in
 * tools/hazards-data.mjs, and the rules document holds each entry.
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HAZARDS, hazardDocument, hazardFileName, hazardLines } from "../tools/hazards-data.mjs";
import { HAZARD_FREQUENCIES, HAZARD_AFTER, HAZARD_SHAPES, HAZARD_ABILITIES, HAZARD_DRS } from "../module/rules/hazards.mjs";
import { CONDITIONS } from "../module/rules/conditions.mjs";
import { DAMAGE_TYPES } from "../module/rules/equipment.mjs";
import { PERSISTENT_TYPES } from "../module/rules/persistent.mjs";
import { TIMER_KINDS, ESCAPE_KINDS, isEscapeDr, isRoundsFormula } from "../module/rules/timers.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const rules = readFileSync(join(root, "_reference", "AI BRIDGE - VÅR BORG.md"), "utf8");
const dir = join(root, "content", "hazards");

test("there are 20 hazards, with different names", () => {
  assert.equal(HAZARDS.length, 20);
  assert.equal(new Set(HAZARDS.map(h => h.name)).size, 20);
});

test("each hazard's content file is as the list builds it (run tools/build-hazards.mjs after a change)", () => {
  const files = readdirSync(dir).filter(name => name.endsWith(".json")).sort();
  assert.deepEqual(files, HAZARDS.map(hazardFileName).sort());
  HAZARDS.forEach((hazard, index) => {
    const data = JSON.parse(readFileSync(join(dir, hazardFileName(hazard)), "utf8"));
    assert.deepEqual(data, hazardDocument(hazard, index), hazard.name);
  });
});

test("each hazard uses only what the hazard sheet allows", () => {
  HAZARDS.forEach((hazard, index) => {
    const { system } = hazardDocument(hazard, index);
    const name = hazard.name;
    assert.ok(system.damage.formula === "" || /^\d*d\d+$/.test(system.damage.formula), name);
    assert.ok(system.damage.formula === "" || DAMAGE_TYPES.includes(system.damage.type), `${name}: damage type`);
    assert.ok(system.damage.condition === "" || CONDITIONS.includes(system.damage.condition), `${name}: condition`);
    const { kind, rounds } = system.damage.lasts;
    assert.ok(kind === "" || TIMER_KINDS.includes(kind), `${name}: lasts`);
    if (kind === "rounds") assert.ok(isRoundsFormula(rounds), `${name}: rounds`);
    if (ESCAPE_KINDS.includes(kind)) assert.ok(isEscapeDr(rounds), `${name}: escape DR`);
    assert.ok(PERSISTENT_TYPES.includes(system.persistent.type), `${name}: persistent type`);
    for (const key of ["spot", "defend", "disable"]) {
      assert.ok(HAZARD_ABILITIES.includes(system[key].ability), `${name}: ${key} ability`);
      assert.ok(HAZARD_DRS.includes(system[key].dr), `${name}: ${key} DR`);
    }
    assert.ok(system.disable.method, `${name}: method`);
    assert.ok(HAZARD_SHAPES.includes(system.area.shape) && system.area.size >= 5 && system.area.size % 5 === 0, `${name}: area`);
    assert.ok(HAZARD_FREQUENCIES.includes(system.frequency), `${name}: frequency`);
    assert.ok(HAZARD_AFTER.includes(system.after), `${name}: after`);
    // Bleed is only ever persistent (GAPS 289).
    assert.notEqual(system.damage.type, "bleed", `${name}: bleed is only persistent`);
  });
});

test("the Bear trap matches the Bear trap gear: Presence DR14 to spot, d8 damage (rules 4.1)", () => {
  const bear = HAZARDS.find(h => h.name === "Bear trap");
  assert.deepEqual(bear.spot, ["presence", 14]);
  assert.equal(bear.damage[0], "d8");
});

test("each hazard's entry is in the rules document, under Subsystem: Hazards", () => {
  const start = rules.indexOf("# Subsystem: Hazards");
  assert.ok(start >= 0, "the section is there");
  const end = rules.indexOf("\n# ", start + 1);
  const section = rules.slice(start, end);
  for (const hazard of HAZARDS) {
    assert.ok(section.includes(`**${hazard.name}**`), hazard.name);
    for (const line of hazardLines(hazard)) assert.ok(section.includes(line), `${hazard.name}: ${line}`);
  }
});
