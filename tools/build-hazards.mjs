/**
 * Writes content/hazards/*.json from tools/hazards-data.mjs (PLAN step
 * 96e). Run with: node tools/build-hazards.mjs
 * Then build the compendiums as usual: npm run build:packs
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HAZARDS, hazardDocument, hazardFileName } from "./hazards-data.mjs";

const dir = join(fileURLToPath(new URL("..", import.meta.url)), "content", "hazards");
mkdirSync(dir, { recursive: true });
HAZARDS.forEach((hazard, index) => {
  writeFileSync(join(dir, hazardFileName(hazard)), `${JSON.stringify(hazardDocument(hazard, index), null, 2)}\n`);
});
console.log(`Wrote ${HAZARDS.length} hazards to ${dir}`);
