/**
 * Tests for skipping roll dialogs (PLAN step 99, Phase C). Run with: node --test tests/
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dialogHasChoices } from "../module/rules/dialog-skip.mjs";

/** A stand-in for a form: fields as { tag, name, type, options } and reminder lines. */
function fakeForm(fields, reminders = 0) {
  const elements = fields.map(({ tag = "input", name, type, options = 0 }) => ({
    tagName: tag.toUpperCase(),
    getAttribute: key => ({ name, type })[key] ?? null,
    querySelectorAll: () => Array(options).fill({})
  }));
  return { querySelectorAll: selector => (selector === ".reminder" ? Array(reminders).fill({}) : elements) };
}

test("nothing to pick: the DR menu, the Boon and Bane purchase, the aid counts", () => {
  const form = fakeForm([
    { tag: "select", name: "dr", options: 11 },
    { name: "boon", type: "checkbox" }, { name: "bane", type: "checkbox" },
    { name: "aidSuccesses", type: "number" }, { name: "aidFailures", type: "number" }
  ]);
  assert.equal(dialogHasChoices(form), false);
  // For an ability test the DR is the choice.
  assert.equal(dialogHasChoices(form, { drIsChoice: true }), true);
});

test("something to pick: a tick, a menu with choices, a number, a reminder", () => {
  assert.equal(dialogHasChoices(fakeForm([{ name: "optional.0", type: "checkbox" }])), true);
  assert.equal(dialogHasChoices(fakeForm([{ tag: "select", name: "weapon", options: 2 }])), true);
  assert.equal(dialogHasChoices(fakeForm([{ tag: "select", name: "weapon", options: 1 }])), false);
  assert.equal(dialogHasChoices(fakeForm([{ name: "thralls", type: "number" }])), true);
  assert.equal(dialogHasChoices(fakeForm([{ name: "id", type: "hidden" }])), false);
  assert.equal(dialogHasChoices(fakeForm([], 1)), true);
});
