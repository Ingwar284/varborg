/**
 * Days in Foundry (rules 3.16 Resting, "A new day", Starvation, Doomed;
 * GAPS 30, 142–143).
 *
 * The day number is a world setting, shown to everyone on the Calendar panel
 * (module/panels.mjs). The Dark Master's New day button asks who ate and
 * drank the day before, then, for every living character:
 * - days without food go to 0 (ate) or up by 1 (did not);
 * - a Doomed character gains a wound (HP unchanged) with the usual
 *   Toughness test, or none at max wounds;
 * - a character with more than 2 days without food takes d6 damage (at
 *   0 HP this gains a wound as any damage does).
 * Not sleeping adds a level of Fatigued: the dialog asks who slept (GAPS
 * 145). For every actor, once-per-day uses come back and conditions
 * lasting "until the next day begins" end (GAPS 161). Rests (module/rest.mjs) start their days with startDays, without
 * the dialog: those who rested slept.
 *
 * Each new day also moves Foundry's world clock on to that day's dawn
 * (step 37, module/calendar.mjs), unless the clock is already past it,
 * moves the weather on the hex flower (step 38, module/weather.mjs), and
 * rolls the Misery dice (step 39, module/misery.mjs).
 *
 * The maths lives in module/rules/days.mjs.
 */

import { FIRST_DAY, STARVATION_DAMAGE, nextDay, newDayFor } from "./rules/days.mjs";
import { dawnOf, dateOfDay } from "./rules/calendar.mjs";
import { fatigueAfterNight } from "./rules/rest.mjs";
import { hpAfterDamage } from "./rules/health.mjs";
import { postDoomedWoundCard } from "./agony.mjs";
import { isDead, killedByDamage } from "./deaths-door.mjs";
import { resetLimitedUses, actorsForNewDay } from "./uses.mjs";
import { endNewDayTimers } from "./timers.mjs";
import { weatherForNewDay } from "./weather.mjs";
import { miseryForNewDay } from "./misery.mjs";
import { runItemHooks } from "./effects.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";
import { postSmallCard } from "./chat-card.mjs";
import { oneAtATime } from "./busy.mjs";

const { DialogV2 } = foundry.applications.api;

const SYSTEM = "var-borg";
const SETTING = "day";

/** The day setting. Changing it redraws the Calendar panel. */
export function registerDays(onChange) {
  game.settings.register(SYSTEM, SETTING, {
    scope: "world",
    config: false,
    type: Number,
    default: FIRST_DAY,
    onChange
  });
}

/** Today's number. */
export function currentDay() {
  return game.settings.get(SYSTEM, SETTING) ?? FIRST_DAY;
}

/** "3 Dawning, year 1": the date of a day number (GAPS 157). */
export function formatDate(day) {
  const date = dateOfDay(day);
  return game.i18n.format("VARBORG.Calendar.Date", {
    day: date.dayOfMonth,
    month: game.i18n.localize(`VARBORG.Calendar.Month.${date.month}`),
    year: date.year
  });
}

/** "Thirdday": the weekday of a day number. */
export function weekdayName(day) {
  return game.i18n.localize(`VARBORG.Calendar.Weekday.${dateOfDay(day).weekday}`);
}

/** The characters a new day reaches: every character that is not dead. */
export function livingCharacters() {
  return game.actors.filter(actor => actor.type === "character" && !isDead(actor));
}

/**
 * Dark Master only: set the day counter directly (Set date, GAPS 291).
 * No new day happens: no food, sleep, wounds, weather or Misery.
 * @param {number} day
 */
export async function setDayCounter(day) {
  if (!game.user.isGM || !Number.isInteger(day) || day < FIRST_DAY) return;
  await game.settings.set(SYSTEM, SETTING, day);
}

/**
 * Dark Master only: ask who ate and who slept, then start the next day.
 * @param {object} [options]
 * @param {boolean} [options.awake]  The party travelled through the night:
 *   Slept starts unticked for everyone (GAPS 361).
 * @param {object} [options.answers]  Already asked (askNewDay): no dialog.
 * @returns {Promise<boolean>}  Whether a new day began (false if the dialog was closed).
 */
export async function newDay({ awake = false, answers = null } = {}) {
  // False when a new day is already being set up (REVIEW.md S2, L39), as when the dialog is closed.
  return (await oneAtATime("newDay", () => newDayNow({ awake, answers }))) ?? false;
}

/** The body of newDay, run inside the guard. */
async function newDayNow({ awake = false, answers = null } = {}) {
  if (!game.user.isGM) return false;
  const who = answers ?? await askNewDay({ awake });
  if (!who) return false;
  await startDays(who.characters, who);
  return true;
}

/**
 * The New day dialog alone: who ate and drank, and who slept. Travel asks
 * it before posting the night's card, then starts the day with the answers
 * (streamlining review S29).
 * @param {object} [options]
 * @param {boolean} [options.awake]  Slept starts unticked (GAPS 361).
 * @returns {Promise<{characters: Actor[], ate: Set<string>, slept: Set<string>}|null>}  null if closed.
 */
export async function askNewDay({ awake = false } = {}) {
  if (!game.user.isGM) return null;
  const i18n = game.i18n;
  const characters = livingCharacters();
  const day = nextDay(currentDay());

  const rows = characters.map(actor => {
    const days = actor.system.daysWithoutFood;
    const hint = days ? ` <span class="hint">${i18n.format("VARBORG.Day.SoFar", { days })}</span>` : "";
    return `<tr><td>${foundry.utils.escapeHTML(actor.name)}${hint}</td>`
      + `<td><input type="checkbox" name="ate-${actor.id}" checked></td>`
      + `<td><input type="checkbox" name="slept-${actor.id}"${awake ? "" : " checked"}></td></tr>`;
  }).join("");
  const content = characters.length
    ? `<table class="var-borg-tick-table"><thead><tr><th></th>`
      + `<th>${i18n.localize("VARBORG.Day.Ate")}</th><th>${i18n.localize("VARBORG.Day.Slept")}</th></tr></thead>`
      + `<tbody>${rows}</tbody></table>`
      + `<p class="hint">${i18n.localize("VARBORG.Day.AteHint")}</p>`
      + `<p class="hint">${i18n.localize("VARBORG.Day.SleptHint")}</p>`
      + (awake ? `<p class="hint">${i18n.localize("VARBORG.Day.TravelledAllNight")}</p>` : "")
    : `<p>${i18n.localize("VARBORG.Day.NoCharacters")}</p>`;
  const data = await DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.format("VARBORG.Day.DialogTitle", { day }) },
    content,
    ok: { label: "VARBORG.Day.Begin", icon: "fa-solid fa-sun" },
    rejectClose: false
  });
  if (!data) return null;

  const ate = new Set(characters.filter(actor => data[`ate-${actor.id}`]).map(actor => actor.id));
  const slept = new Set(characters.filter(actor => data[`slept-${actor.id}`]).map(actor => actor.id));
  return { characters, ate, slept };
}

/**
 * Start one or more new days (a Long Rest, Downtime or the New day button).
 * Dark Master only. A character who dies on one day is left out of the next.
 *
 * One dawn card says what the days bring (streamlining review S1, S4): for
 * each day its date, weather and Misery; then whose uses came back, which
 * conditions ended, and who did not sleep. None of that depends on food or
 * sleep, so it is all worked out first. Cards with a roll or a button follow
 * it: a Doomed character's wound test, starvation damage, item effects.
 * @param {Actor[]} characters  The characters the days reach.
 * @param {{ate: Set<string>, slept: Set<string>}} who  Actor ids that ate and drank, and that slept.
 * @param {number} [count]  How many days.
 */
export async function startDays(characters, { ate, slept }, count = 1) {
  if (!game.user.isGM) return;
  const first = nextDay(currentDay());
  const days = [];
  for (let i = 0; i < count; i++) {
    const day = nextDay(currentDay());
    await game.settings.set(SYSTEM, SETTING, day);
    // The clock moves on to this day's dawn (step 37), never back.
    const dawn = dawnOf(day);
    if (game.time.worldTime < dawn) await game.time.set(dawn);
    // The weather moves one hex on the flower (step 38), then the light die
    // and the sunrise die of the Miseries (step 39).
    days.push({ day, weather: await weatherForNewDay(), misery: await miseryForNewDay() });
  }
  const lines = [...await dawnForEveryone(), ...sleeplessLines(characters, slept, count)];
  await postDawnCard(first, days, lines);

  for (let i = 0; i < count; i++) {
    // Uses an item effect spent on an earlier day come back again (no line).
    if (i > 0) await dawnForEveryone();
    for (const actor of characters) {
      if (isDead(actor)) continue;
      await startDayFor(actor, ate.has(actor.id), slept.has(actor.id));
    }
  }
}

/**
 * For every actor, characters and foes: once-per-day uses come back, and
 * conditions lasting "until the next day begins" end (rules 3.16, GAPS 161).
 * @returns {Promise<string[]>}  Lines for the dawn card, for actors a player
 *   owns only: a foe's would show players what it can do (S5).
 */
async function dawnForEveryone() {
  const actors = actorsForNewDay().filter(actor => !isDead(actor));
  const back = await resetLimitedUses(actors, "newDay");
  const lines = [...back]
    .filter(([actor]) => actor.hasPlayerOwner)
    .map(([actor, names]) => game.i18n.format("VARBORG.Uses.BackToday", { name: actor.name, items: names.join(", ") }));
  return [...lines, ...await endNewDayTimers(actors)];
}

/**
 * "Ada did not sleep: Fatigued 1." for each character who did not sleep,
 * with the level they reach after the last night.
 */
function sleeplessLines(characters, slept, count) {
  return characters
    .filter(actor => !isDead(actor) && !slept.has(actor.id))
    .map(actor => {
      let level = actor.system.fatigue;
      for (let i = 0; i < count; i++) level = fatigueAfterNight(level, false);
      return game.i18n.format("VARBORG.Day.NoSleep", { name: actor.name, level });
    });
}

/**
 * The dawn card: a section for each day (its date, weather and Misery),
 * then the lines for everyone. All the days' dice go on the one card.
 * @param {number} first  The first new day.
 * @param {{day: number, weather?: object, misery?: object}[]} days
 * @param {string[]} lines  Plain text.
 */
async function postDawnCard(first, days, lines) {
  const i18n = game.i18n;
  const escape = foundry.utils.escapeHTML;
  const last = days.at(-1)?.day ?? first;
  const several = days.length > 1;
  const heading = several
    ? i18n.format("VARBORG.Day.DaysPass", { first, last })
    : i18n.format("VARBORG.Day.Begins", { day: first });
  const part = (kind, piece) => piece
    ? `<div class="dawn-part ${kind}${piece.end ? " end" : ""}"><h4>${piece.heading}</h4>${piece.body}</div>`
    : "";
  const sections = days.map(({ day, weather, misery }) => `<section class="dawn-day">`
    + (several ? `<h4 class="dawn-date">${escape(i18n.format("VARBORG.Day.DayNumber", { day }))}</h4>` : "")
    + `<p>${escape(i18n.format("VARBORG.Calendar.DawnOf", { weekday: weekdayName(day), date: formatDate(day) }))}</p>`
    + part("weather-part", weather) + part("misery-part", misery)
    + `</section>`).join("");
  const list = lines.length ? `<ul class="dawn-lines">${lines.map(line => `<li>${escape(line)}</li>`).join("")}</ul>` : "";
  const rolls = days.flatMap(({ weather, misery }) => [...(weather?.rolls ?? []), ...(misery?.rolls ?? [])]);
  await ChatMessage.create({
    content: `<div class="var-borg-card day-card dawn-card"><h3>${escape(heading)}</h3>${sections}${list}</div>`,
    rolls,
    sound: rolls.length ? CONFIG.sounds.dice : null
  });
}

/** Everything the start of a day does to one character, after the dawn card. */
async function startDayFor(actor, ate, slept) {
  const system = actor.system;
  const outcome = newDayFor({
    daysWithoutFood: system.daysWithoutFood,
    ate,
    doomed: actor.statuses.has("doomed"),
    wounds: system.wounds.value,
    maxWounds: system.wounds.max
  });

  const changes = { "system.daysWithoutFood": outcome.daysWithoutFood };
  // The dawn card already says who did not sleep.
  const fatigue = fatigueAfterNight(system.fatigue, slept);
  if (fatigue !== system.fatigue) changes["system.fatigue"] = fatigue;
  if (outcome.doom?.added) changes["system.wounds.value"] = outcome.doom.wounds;
  await actor.update(changes);
  // Already at maximum wounds, nothing changes: no card (streamlining review S2).
  if (outcome.doom?.added) await postDoomedWoundCard(actor, outcome.doom);
  if (outcome.starving) await starve(actor, outcome.daysWithoutFood);
  // Item effects at the start of the day (step 49f).
  await runItemHooks(actor, "newDay");
}

/** Starvation: d6 damage, posted with the roll. */
async function starve(actor, days) {
  const i18n = game.i18n;
  const roll = new Roll(STARVATION_DAMAGE);
  await roll.evaluate();
  const damage = roll.total;
  const from = actor.system.hp.value;
  const to = hpAfterDamage(from, damage);
  const lines = [
    i18n.format("VARBORG.Day.Starving", { name: actor.name, days, damage }),
    i18n.format("VARBORG.Day.Hp", { from, to, max: actor.system.hp.max })
  ];
  // The card first, so a wound card from reaching 0 HP follows it.
  await postSmallCard(actor, lines.map(text => ({ text, className: "sum" })), {
    heading: i18n.format("VARBORG.Day.StarvingTitle", { name: actor.name }),
    classes: "day-card",
    rolls: [roll]
  });
  // At Death's Door any damage kills (module/deaths-door.mjs) instead.
  if (await killedByDamage(actor, damage)) return;
  // At 0 HP the character data adds a wound and posts its card.
  await actor.update({ "system.hp.value": to });
}
