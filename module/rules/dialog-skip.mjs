/**
 * Skipping roll dialogs (PLAN step 99, Phase C; designer's choice,
 * 28 November 2026): a click on a power, spell, attack, ability test or
 * defence rolls at once when its dialog has nothing to pick, with the
 * dialog's own defaults (the DR as set, no Boon or Bane bought). A
 * shift-click always opens the dialog, to change the DR or buy Boon or
 * Bane with Fortune.
 *
 * "Something to pick": a menu with more than one choice (the DR menu only
 * when the roll says the DR is the choice, as for an ability test), a box
 * to tick other than the Boon and Bane purchase, a number to enter other
 * than the aid counts, a text field, or a reminder line the player should
 * read before rolling.
 *
 * Plain JavaScript: it reads any form-like element (querySelectorAll).
 */

/** Fields that are not choices: the Fortune purchase and the aid counts. */
const NOT_CHOICES = new Set(["boon", "bane", "aidSuccesses", "aidFailures"]);

/**
 * Does the dialog's form ask the player anything?
 * @param {Element} form
 * @param {object} [options]
 * @param {boolean} [options.drIsChoice]  The DR menu counts (an ability test).
 */
export function dialogHasChoices(form, { drIsChoice = false } = {}) {
  for (const field of form.querySelectorAll("select, input, textarea")) {
    const name = field.getAttribute("name") ?? "";
    if (!name || NOT_CHOICES.has(name)) continue;
    const tag = field.tagName.toLowerCase();
    const type = (field.getAttribute("type") ?? "text").toLowerCase();
    if (tag === "select") {
      if (name === "dr" && !drIsChoice) continue;
      if (field.querySelectorAll("option").length > 1) return true;
      continue;
    }
    if (type === "hidden") continue;
    return true;
  }
  return form.querySelectorAll(".reminder").length > 0;
}
