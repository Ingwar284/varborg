/**
 * Condition timers in Foundry (GAPS 129–131).
 *
 * A timer is kept on the condition's effect (effect.system.timer, a
 * condition-type effect) or on a buff item (flags.var-borg.timer).
 * In combat the Dark Master's client counts it down: rounds at the end of
 * the creature's own turns, "until the start of its next turn" when its
 * turn starts (module/combat.mjs). When combat ends, every timed condition
 * ends. Outside combat nothing counts down; the timer waits for the next
 * fight's end, or the condition is removed by hand. "Until the next day
 * begins" is the exception: it outlasts combat and ends at the next new
 * day (module/days.mjs, GAPS 161).
 *
 * Timers are set by a gloom ability's Take button (module/dice/defence.mjs)
 * or by the clock button beside a condition on the sheet.
 *
 * The maths lives in module/rules/timers.mjs.
 */

import {
  TIMER_KINDS, isRoundsFormula, newTimer, timerAtEndOfTurn, timerAtStartOfTurn, timerEndsWithCombat,
  timerEndsWithNewDay, longerTimer, ESCAPE_KINDS, isEscapeDr, breaksFree } from "./rules/timers.mjs";
import { turnState } from "./combat.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";
import { postSmallCard } from "./chat-card.mjs";

const SYSTEM = "var-borg";
const FLAG = "timer";

const { DialogV2 } = foundry.applications.api;

/** The condition effect that gives this condition, if the actor has it. */
export function conditionEffect(actor, id) {
  return actor?.effects.find(effect => effect.type === "condition" && effect.statuses.has(id)) ?? null;
}

/** The timer of a condition effect or a buff item, or null when it has none. */
export function timerOf(doc) {
  if (!doc) return null;
  if (doc.documentName === "ActiveEffect") return doc.type === "condition" ? doc.system.timer ?? null : null;
  return doc.getFlag(SYSTEM, FLAG) ?? null;
}

/** Set (or with null, clear) the timer of a condition effect or a buff item. */
export function setTimer(doc, timer) {
  if (doc.documentName === "ActiveEffect") return doc.update({ "system.timer": timer ?? null });
  return timer ? doc.setFlag(SYSTEM, FLAG, timer) : doc.unsetFlag(SYSTEM, FLAG);
}

/** The condition's timer, or null when it has none. */
export function conditionTimer(actor, id) {
  return timerOf(conditionEffect(actor, id));
}

/** "3 rounds left", "until the start of its next turn"... for the sheet and chat. */
export function timerText(timer) {
  const i18n = game.i18n;
  if (!timer) return "";
  if (timer.kind === "rounds") return i18n.format(timer.rounds === 1 ? "VARBORG.Timer.RoundLeft" : "VARBORG.Timer.RoundsLeft", { rounds: timer.rounds });
  if (ESCAPE_KINDS.includes(timer.kind)) return i18n.format("VARBORG.Timer.EscapeText", { dr: timer.dr });
  return i18n.localize(`VARBORG.Timer.Kind.${timer.kind}`);
}

/**
 * Roll a timer from what an ability or the sheet asks for.
 * @param {{kind: string, rounds?: string}} spec  kind "" means no timer.
 * @returns {Promise<{timer: object|null, roll: Roll|null}>}
 */
export async function rollTimer(actor, spec) {
  if (!spec || !TIMER_KINDS.includes(spec.kind)) return { timer: null, roll: null };
  // An escape roll's DR (GAPS 234).
  if (ESCAPE_KINDS.includes(spec.kind)) {
    if (!isEscapeDr(spec.rounds)) return { timer: null, roll: null };
    return { timer: newTimer(spec.kind, { dr: Number(spec.rounds), ownTurn: turnState(actor).onOwnTurn }), roll: null };
  }
  let rounds = null;
  let roll = null;
  if (spec.kind === "rounds") {
    if (!isRoundsFormula(spec.rounds)) {
      ui.notifications.warn(game.i18n.format("VARBORG.Timer.BadRounds", { rounds: spec.rounds ?? "" }));
      return { timer: null, roll: null };
    }
    roll = await new Roll(String(spec.rounds).trim()).evaluate();
    rounds = Math.max(1, roll.total);
  }
  return { timer: newTimer(spec.kind, { rounds, ownTurn: turnState(actor).onOwnTurn }), roll };
}

/**
 * Give a condition with a timer. If the creature has it already, it keeps
 * whichever lasts longer (GAPS 131).
 * @param {Actor} actor
 * @param {string} id     The condition.
 * @param {{kind: string, rounds?: string}|null} spec
 * @returns {Promise<string>} A line for the chat card, such as "Deafened for 3 rounds (d4)."
 */
export async function addTimedCondition(actor, id, spec) {
  const i18n = game.i18n;
  const condition = i18n.localize(`VARBORG.Condition.${id}`);
  const had = actor.statuses.has(id);
  const current = had ? conditionTimer(actor, id) : null;
  const { timer, roll } = await rollTimer(actor, spec);
  if (!had) await actor.toggleStatusEffect(id, { active: true });
  const keep = had ? longerTimer(current, timer) : timer;
  const effect = conditionEffect(actor, id);
  if (effect && keep && keep !== current) await setTimer(effect, keep);

  const parts = [i18n.format("VARBORG.Gloom.Became", { name: actor.name, condition })];
  if (keep) parts.push(i18n.format(roll && !roll.isDeterministic ? "VARBORG.Timer.ForRolled" : "VARBORG.Timer.For", {
    time: timerText(keep), formula: roll?.formula ?? ""
  }));
  if (had && timer && keep === current) parts.push(i18n.localize("VARBORG.Timer.KeptLonger"));
  return parts.join(" ");
}

/**
 * Remove a condition or a buff whose time is up, with a chat line, or
 * without one when announce is false (the dawn card lists them instead).
 * @returns {Promise<string>}  The line, plain text.
 */
async function endCondition(actor, effect, { announce = true } = {}) {
  const line = effect.documentName === "Item"
    ? game.i18n.format("VARBORG.Outcome.BuffEnded", { name: actor.name, buff: effect.name })
    : game.i18n.format("VARBORG.Timer.Ended", {
      name: actor.name,
      condition: [...effect.statuses].map(id => game.i18n.localize(`VARBORG.Condition.${id}`)).join(", ")
    });
  await effect.delete();
  if (announce) await postSmallCard(actor, line);
  return line;
}

/**
 * Every timed condition the actor has, and its timed buffs (temporary
 * items from powers and spells, step 51c): both have a timer.
 */
function timedEffects(actor) {
  return [...(actor?.effects ?? []), ...(actor?.items ?? [])].filter(doc => timerOf(doc));
}

/** Start of the creature's turn: "until the start of its next turn" ends; escape rolls (GAPS 234). */
export async function startOfTurnTimers(actor) {
  for (const effect of timedEffects(actor)) {
    const timer = timerOf(effect);
    if (timer.kind === "escapeStart") await escapeRoll(actor, effect, timer);
    else if (timerAtStartOfTurn(timer).ends) await endCondition(actor, effect);
  }
}

/**
 * An escape roll (GAPS 234): a foe or minion rolls a d20 and breaks free
 * on the DR or higher; a character gets a card with a Strength test
 * button at that DR. Not on the turn the condition was gained.
 */
async function escapeRoll(actor, effect, timer) {
  if (timer.freshTurn) {
    await setTimer(effect, { ...timer, freshTurn: false });
    return;
  }
  const i18n = game.i18n;
  const condition = [...effect.statuses].map(id => i18n.localize(`VARBORG.Condition.${id}`)).join(", ");
  if (actor.type === "character") {
    const button = `<button type="button" data-action="escapeTest" data-actor-uuid="${actor.uuid}" data-effect-id="${effect.id}" data-dr="${timer.dr}">`
      + `<i class="fa-solid fa-link-slash"></i> ${foundry.utils.escapeHTML(i18n.format("VARBORG.Timer.EscapeButton", { dr: timer.dr }))}</button>`;
    await postSmallCard(actor, i18n.format("VARBORG.Timer.EscapeAsk", { name: actor.name, condition, dr: timer.dr }), { extraHtml: button });
    return;
  }
  const roll = await new Roll("1d20").evaluate();
  const free = breaksFree(roll.total, timer.dr);
  await postSmallCard(actor, i18n.format(free ? "VARBORG.Timer.EscapeFree" : "VARBORG.Timer.EscapeHeld", { name: actor.name, condition, roll: roll.total, dr: timer.dr }), {
    rolls: [roll],
    sound: CONFIG.sounds.dice
  });
  if (free) await effect.delete();
}

/** The Strength test button on a character's escape card (GAPS 234). */
export function addEscapeListeners(message, html) {
  const button = html.querySelector("button[data-action='escapeTest']");
  if (!button) return;
  button.addEventListener("click", async () => {
    const actor = await fromUuid(button.dataset.actorUuid);
    if (!actor?.isOwner) return;
    button.disabled = true;
    const { rollAbilityTest } = await import("./dice/ability-test.mjs");
    const effect = actor.effects.get(button.dataset.effectId);
    const condition = [...(effect?.statuses ?? [])].map(id => game.i18n.localize(`VARBORG.Condition.${id}`)).join(", ");
    const result = await rollAbilityTest(actor, "strength", {
      dr: Number(button.dataset.dr),
      purpose: game.i18n.localize("VARBORG.Timer.EscapePurpose"),
      followUp: { kind: "escape", effectId: button.dataset.effectId, condition, saved: null }
    });
    if (!result) button.disabled = false;
  });
}

/**
 * The follow-up of the Strength test to break free (GAPS 234, 359): a
 * Success ends the condition; if Fortune turns it into a Failure the
 * condition comes back as it was. Registered in var-borg.mjs.
 */
export async function escapeFollowUp(actor, followUp, { to }) {
  const free = ["success", "triumph"].includes(to);
  if (free && !followUp.saved) {
    const effect = actor.effects.get(followUp.effectId);
    if (effect) {
      followUp.saved = effect.toObject();
      await effect.delete();
    }
  } else if (!free && followUp.saved) {
    await actor.createEmbeddedDocuments("ActiveEffect", [followUp.saved], { keepId: true });
    followUp.saved = null;
  }
  const line = game.i18n.format(free ? "VARBORG.Timer.Escaped" : "VARBORG.Timer.StillHeld", { name: actor.name, condition: followUp.condition });
  return `<p class="sum">${foundry.utils.escapeHTML(line)}</p>`;
}

/** End of the creature's turn: rounds count down (GAPS 129); escape rolls at the end (GAPS 234). */
export async function endOfTurnTimers(actor) {
  for (const effect of timedEffects(actor)) {
    const timer = timerOf(effect);
    if (timer?.kind === "escapeEnd") {
      await escapeRoll(actor, effect, timer);
      continue;
    }
    if (ESCAPE_KINDS.includes(timer?.kind)) continue;
    const next = timerAtEndOfTurn(timer);
    if (next.ends) await endCondition(actor, effect);
    else await setTimer(effect, next.timer);
  }
}

/** Combat ended: every timed condition of those who fought ends (GAPS 130). */
export async function endCombatTimers(actors) {
  for (const actor of new Set(actors)) {
    for (const effect of timedEffects(actor)) {
      if (timerEndsWithCombat(timerOf(effect))) await endCondition(actor, effect);
    }
  }
}

/**
 * A new day begins: "until the next day begins" ends (rules 3.16, GAPS 161).
 * No chat lines: they go on the dawn card (streamlining review S1). Foes'
 * and other actors no player owns end quietly, as their uses do.
 * @returns {Promise<string[]>}  A line for each condition or buff of a player's actor that ended.
 */
export async function endNewDayTimers(actors) {
  const lines = [];
  for (const actor of new Set(actors)) {
    for (const effect of timedEffects(actor)) {
      if (!timerEndsWithNewDay(timerOf(effect))) continue;
      const line = await endCondition(actor, effect, { announce: false });
      if (actor.hasPlayerOwner) lines.push(line);
    }
  }
  return lines;
}

/**
 * The clock button beside a condition: set, change or clear its timer.
 * A timer set by hand replaces the old one.
 */
export async function askConditionTimer(actor, id) {
  const i18n = game.i18n;
  const timer = conditionTimer(actor, id);
  const options = [["", "VARBORG.Timer.None"], ...TIMER_KINDS.map(kind => [kind, `VARBORG.Timer.Kind.${kind}`])]
    .map(([value, key]) => `<option value="${value}" ${(timer?.kind ?? "") === value ? "selected" : ""}>${i18n.localize(key)}</option>`)
    .join("");
  const content = `<div class="var-borg-test-dialog">
    <p class="hint">${i18n.localize("VARBORG.Timer.DialogHint")}</p>
    <div class="form-group"><label>${i18n.localize("VARBORG.Timer.KindLabel")}</label><select name="kind">${options}</select></div>
    <div class="form-group"><label>${i18n.localize("VARBORG.Timer.RoundsLabel")}</label>
      <input type="text" name="rounds" value="${timer?.kind === "rounds" ? timer.rounds : "1"}" placeholder="d4">
      <p class="hint">${i18n.localize("VARBORG.Timer.RoundsHint")}</p></div>
  </div>`;
  const data = await DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.format("VARBORG.Timer.DialogTitle", { condition: i18n.localize(`VARBORG.Condition.${id}`), name: actor.name }) },
    content,
    ok: { label: "VARBORG.Timer.Set", icon: "fa-solid fa-hourglass-half" },
    rejectClose: false
  });
  if (!data) return;
  const effect = conditionEffect(actor, id);
  if (!effect) return;
  if (!data.kind) {
    await setTimer(effect, null);
    return;
  }
  const rolled = await rollTimer(actor, { kind: data.kind, rounds: data.rounds });
  if (!rolled.timer) return;
  await setTimer(effect, rolled.timer);
  if (rolled.roll && !rolled.roll.isDeterministic) {
    await rolled.roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: i18n.format("VARBORG.Timer.RolledFlavour", { condition: i18n.localize(`VARBORG.Condition.${id}`) })
    });
  }
}
