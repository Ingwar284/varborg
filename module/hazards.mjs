/**
 * Hazards and traps on the map (PLAN step 96, GAPS 347). The data is in
 * module/data/hazard.mjs, the sheet in module/sheets/hazard-sheet.mjs and
 * the rules maths in module/rules/hazards.mjs.
 *
 * 96a: a hazard's token is hidden from players when it is placed.
 * 96b: the token carries a trigger area, a Region with the system's
 * "Hazard" behaviour that follows the token. It is not attached to the
 * token the Foundry way: Foundry hides a hidden token's attached Regions,
 * and a hidden Region never goes off, so a hidden trap would never spring.
 * The system moves it with the token instead. A creature that moves into
 * it sets the hazard off:
 * - a foe takes the damage with Inflict damage (its armour soaks) and its
 *   condition, unless the hazard says Foes know it;
 * - a character or minion gets a Defend button with the hazard's ability
 *   and DR: Triumph none, Success half, Failure full, Ruin double, armour
 *   soaks, and its condition (with how long it lasts) and persistent
 *   damage on a Failure or Ruin (GAPS 284, 347).
 * How often it can go off is kept on the token (each placed hazard has its
 * own), and after it goes off it stays, is shown to everyone, or is
 * removed. The Region is visible to the Dark Master only, and leaves with
 * the token. Everything is done by the active Dark Master's client.
 * 96c: disabling. A player double clicks a revealed hazard while their
 * character's token stands next to it (the Dark Master uses the Disable
 * button on the sheet, with the character's token selected). The
 * character tests the hazard's Disable ability and DR: Triumph or Success
 * disables it, Failure does nothing, Ruin sets it off on them. Players
 * cannot change a hazard, so the Dark Master's Foundry does it for them
 * through the system's socket.
 * 96d: passive spotting. The first time a character's token can see a
 * hidden hazard (a clear line of sight, on the same level, and light on
 * the hazard when the scene uses token vision), the active Dark Master's
 * Foundry rolls a secret Presence test against its Spot DR, once for that
 * character, and whispers the result to the Dark Master with a Reveal
 * button (Reveal shows the token to everyone). Once a hazard is revealed,
 * whoever moves a character into it by hand is asked first.
 */

import {
  hazardMayTrigger, hazardAreaFeet, disableOutcome, spotsHazard, needsSpotTest, asksBeforeEntering
} from "./rules/hazards.mjs";
import { resolveTest } from "./rules/test-roll.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";
import { oncePerTurn } from "./rules/lasting.mjs";
import { fightsAsFoe } from "./rules/foe.mjs";
import { inflictDamage } from "./dice/morale.mjs";
import { addTimedCondition } from "./timers.mjs";
import { currentDay } from "./days.mjs";
import { addPersistentDamage } from "./persistent.mjs";
import { rollAbilityTest, registerTestFollowUp, followUpButton } from "./dice/ability-test.mjs";
import { postSmallCard } from "./chat-card.mjs";
import { userTokens, tokensNextTo } from "./chests.mjs";
import { oneAtATime } from "./busy.mjs";

const SYSTEM = "var-borg";
const SOCKET = "system.var-borg";
/** The behaviour type, declared in system.json. */
export const HAZARD_TYPE = "hazard";
/** The flag on a hazard's Region: the id of the token it belongs to. */
const REGION_FLAG = "hazardToken";
/** The flag on a hazard's token: what it remembers ({ sprung, round, day }). */
const STATE_FLAG = "hazardState";
/** The flag on a hazard's token: the actors that already made their secret Spot test. */
const SPOT_FLAG = "spotChecked";
/** The move option that says the player already chose to step in. */
const STEP_IN_OPTION = "varBorgHazardStepIn";
/** How long to wait for tokens and lighting to settle before looking for hazards. */
const SETTLE_MS = 400;

/** A hazard line's width, in feet (rules: a line is 5' wide). */
const LINE_WIDTH_FEET = 5;

/** Token changes that move or reshape its trigger area. */
const AREA_CHANGES = ["delta", "x", "y", "elevation", "width", "height", "shape", "level", "rotation"];

/** When each creature last set off each hazard, by turn: "tokenId.creatureId" → turn key. */
const lastHit = new Map();

/** Called once at init. */
export function registerHazards() {
  registerTestFollowUp("hazardDisable", hazardDisableFollowUp, hazardDisableAct);
  class HazardBehavior extends foundry.data.regionBehaviors.RegionBehaviorType {
    static LOCALIZATION_PREFIXES = ["VARBORG.Hazard.Behavior"];

    static defineSchema() {
      return {};
    }

    static events = {
      // Only a creature's own move sets it off: not the hazard being placed
      // or moved onto someone.
      [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: async function (event) { await onMoveIn(this, event); }
    };
  }
  CONFIG.RegionBehavior.dataModels[HAZARD_TYPE] = HazardBehavior;
  CONFIG.RegionBehavior.typeIcons[HAZARD_TYPE] = "fa-solid fa-triangle-exclamation";

  Hooks.on("preCreateToken", hideNewHazard);
  Hooks.on("createToken", (token) => { if (isRunner() && isHazard(token)) makeArea(token); });
  Hooks.on("deleteToken", (token) => { if (isRunner() && isHazard(token)) removeArea(token); });
  Hooks.on("updateActor", onActorUpdate);
  Hooks.on("updateToken", (token, changes) => {
    if (isRunner() && isHazard(token) && AREA_CHANGES.some(key => key in changes)) refreshArea(token);
  });
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocketMessage));
  // Hazards placed before the area stopped being attached: let their areas go.
  Hooks.on("canvasReady", () => {
    if (!isRunner()) return;
    for (const token of canvas.scene?.tokens ?? []) {
      const region = isHazard(token) ? areaOf(token) : null;
      if (region && (region.hidden || region._source.attachment?.token)) refreshArea(token);
    }
  });

  // Passive spotting (96d).
  const look = foundry.utils.debounce(lookForHazards, SETTLE_MS);
  Hooks.on("canvasReady", look);
  Hooks.on("lightingRefresh", look);
  Hooks.on("createToken", look);
  Hooks.on("updateToken", (token, changes) => {
    if (["x", "y", "elevation", "level", "hidden"].some(key => key in changes)) look();
  });
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type === "hazard" && foundry.utils.hasProperty(changes, "system.disabled")) look();
  });
  Hooks.on("renderChatMessageHTML", addRevealListeners);
  Hooks.on("preMoveToken", askBeforeEntering);
}

/** Only the active Dark Master's client runs hazards, so each happens once. */
function isRunner() {
  return game.users.activeGM?.isSelf ?? false;
}

export function isHazard(token) {
  return token?.actor?.type === "hazard";
}

/** A hazard placed on the map starts hidden; a copy of a token already set keeps its own choice. */
function hideNewHazard(token, data) {
  if (token.actor?.type !== "hazard" || "hidden" in data) return;
  token.updateSource({ hidden: true });
}

/* -------------------------------------------- */
/*  The trigger area                            */
/* -------------------------------------------- */

/**
 * The Region's shape for a hazard token: a square centred on it, a circle
 * around it, or a line from it. A line starts at the edge of the token's
 * tile, as a line area does (rules: Line), so from the centre it reaches
 * half a tile further. It points the way the token is turned: unturned, to
 * the right.
 */
function areaShape(token) {
  const scene = token.parent;
  const { shape, feet } = hazardAreaFeet(token.actor.system.area.shape, token.actor.system.area.size, scene.grid.distance);
  const pixelsPerFoot = scene.grid.size / scene.grid.distance;
  if (shape === "circle") {
    const { x, y, width, height, shape: tokenShape } = token._source;
    // An emanation's radius is in pixels, measured from the token's edge.
    return { type: "emanation", base: { type: "token", x, y, width, height, shape: tokenShape }, radius: feet * pixelsPerFoot, gridBased: false };
  }
  const side = feet * pixelsPerFoot;
  // Where the token ends up, not where its animation is.
  const { x, y, width, height, rotation } = token._source;
  const centre = { x: x + (width * scene.grid.size) / 2, y: y + (height * scene.grid.size) / 2 };
  if (shape === "line") {
    const half = (Math.max(width, height) * scene.grid.size) / 2;
    return {
      type: "line", x: centre.x, y: centre.y, length: side + half,
      width: LINE_WIDTH_FEET * pixelsPerFoot, rotation: rotation ?? 0, gridBased: false
    };
  }
  return { type: "rectangle", x: centre.x - side / 2, y: centre.y - side / 2, width: side, height: side };
}

/** The Region that belongs to a hazard token, if any. */
function areaOf(token) {
  return token.parent?.regions.find(region => region.getFlag(SYSTEM, REGION_FLAG) === token.id) ?? null;
}

/** Make the hazard's Region. Never hidden (it would not go off); only the Dark Master sees it. */
async function makeArea(token) {
  if (areaOf(token)) return;
  await token.parent.createEmbeddedDocuments("Region", [{
    name: token.name,
    color: "#8f3208",
    shapes: [areaShape(token)],
    levels: [token.level].filter(Boolean),
    hidden: false,
    visibility: CONST.REGION_VISIBILITY.GAMEMASTER,
    behaviors: [{ type: HAZARD_TYPE, name: token.name }],
    flags: { [SYSTEM]: { [REGION_FLAG]: token.id } }
  }]);
}

/** The token left the map: so does its Region. */
async function removeArea(token) {
  const region = areaOf(token);
  if (region) await region.delete();
}

/**
 * The token moved, or the area's shape or size changed: redraw it (or make
 * it, for a token placed before step 96b). An area made attached to its
 * token, before this was fixed, is let go and shown to its behaviour again.
 */
async function refreshArea(token) {
  const region = areaOf(token);
  if (!region) return makeArea(token);
  await region.update({
    shapes: [areaShape(token)],
    levels: [token.level].filter(Boolean),
    hidden: false,
    attachment: { token: null }
  });
}

/** A hazard's area changed on the sheet: redraw it for each of its tokens. */
function onActorUpdate(actor, changes) {
  if (!isRunner() || actor.type !== "hazard" || !foundry.utils.hasProperty(changes, "system.area")) return;
  if (actor.isToken) return refreshArea(actor.token);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) if (token.actorId === actor.id && !token.actorLink) refreshArea(token);
  }
}

/* -------------------------------------------- */
/*  Setting it off                              */
/* -------------------------------------------- */

/** This turn, for "no more than once per turn". */
function turnKey() {
  const combat = game.combat;
  return `${combat.id}.${combat.round}.${combat.turn}`;
}

/** This round, for "once per round"; null outside combat. */
function roundKey() {
  const combat = game.combat;
  return combat?.started ? `${combat.id}.${combat.round}` : null;
}

/** A creature moved into a hazard's area. */
async function onMoveIn(behavior, event) {
  if (!isRunner()) return;
  const mover = event.data?.token;
  const region = behavior.parent.region;
  const hazardToken = region.parent?.tokens.get(region.getFlag(SYSTEM, REGION_FLAG));
  if (!mover?.actor || !hazardToken?.actor || mover.id === hazardToken.id) return;
  await setOff(hazardToken, mover);
}

/**
 * Set a hazard off on a creature, if it can go off now.
 * @param {TokenDocument} hazardToken
 * @param {TokenDocument} mover  The creature that set it off.
 * @returns {Promise<boolean>} Whether it went off.
 */
export async function setOff(hazardToken, mover) {
  const hazard = hazardToken.actor;
  const actor = mover.actor;
  const isFoe = fightsAsFoe(actor);
  // Only creatures: characters, minions, foes and NPCs.
  if (!isFoe && !["character", "minion"].includes(actor.type)) return false;
  if (isFoe && hazard.system.foesKnow) return false;
  const state = hazardToken.getFlag(SYSTEM, STATE_FLAG) ?? {};
  const now = { round: roundKey(), day: currentDay() };
  if (!hazardMayTrigger(hazard.system, state, now)) return false;
  // In combat, no more than once per turn for each creature (as lingering
  // areas); outside combat, each time it moves in.
  if (game.combat?.started) {
    const key = `${hazardToken.id}.${mover.id}`;
    const turn = turnKey();
    if (!oncePerTurn(lastHit.get(key), turn)) return false;
    lastHit.set(key, turn);
  }

  await hazardToken.setFlag(SYSTEM, STATE_FLAG, { sprung: true, round: now.round, day: now.day });
  await harm(hazard, hazardToken, actor);
  await afterSetOff(hazard, hazardToken);
  return true;
}

/** The damage and condition: a foe takes them, a character or minion defends. */
async function harm(hazard, hazardToken, actor) {
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const { damage, defend, persistent } = hazard.system;
  const lasts = damage.lasts?.kind ? damage.lasts : null;
  const name = hazardToken.name;
  const roll = damage.formula ? await new Roll(damage.formula).evaluate().catch(() => null) : null;
  const total = roll?.total ?? 0;
  const text = esc(i18n.format("VARBORG.Hazard.SetOff", { name: actor.name, hazard: name }));
  const speaker = { alias: name };

  if (fightsAsFoe(actor)) {
    await ChatMessage.create({ speaker, content: `<div class="var-borg-card"><p>${text}</p></div>`, rolls: roll ? [roll] : [] });
    if (total) await inflictDamage(actor, total, actor.system.armour ?? "", name, damage.type, ["area"]);
    if (damage.condition) {
      const line = await addTimedCondition(actor, damage.condition, lasts);
      if (line) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="var-borg-card"><p>${esc(line)}</p></div>` });
    }
    if (persistent.formula && await addPersistentDamage(actor, persistent.type, persistent.formula)) {
      const line = i18n.format("VARBORG.Hazard.PersistentTaken", {
        name: actor.name, formula: persistent.formula, type: i18n.localize(`VARBORG.DamageType.${persistent.type}`).toLowerCase()
      });
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="var-borg-card"><p>${esc(line)}</p></div>` });
    }
    return;
  }

  const ability = i18n.localize(`VARBORG.Ability.${defend.ability}`);
  const button = `<button type="button" data-action="areaDefend" data-actor-uuid="${actor.uuid}" data-damage="${total}"`
    + ` data-name="${esc(name)}" data-damage-type="${damage.type}" data-defence-ability="${defend.ability}"`
    + ` data-defence-dr="${defend.dr}" data-half-on-success="true" data-condition="${damage.condition}"`
    + ` data-timer-kind="${lasts?.kind ?? ""}" data-timer-rounds="${esc(lasts?.rounds ?? "")}"`
    + ` data-persistent-formula="${esc(persistent.formula)}" data-persistent-type="${persistent.type}">`
    + `<i class="fa-solid fa-shield-halved"></i> ${esc(i18n.format("VARBORG.Hazard.DefendButton", { name: actor.name, ability, dr: defend.dr }))}</button>`;
  const damageLine = roll
    ? `<p>${esc(i18n.format("VARBORG.Hazard.DamageLine", { formula: damage.formula, damage: total }))}</p>`
    : "";
  const persistentLine = persistent.formula
    ? `<p class="hint">${esc(i18n.format("VARBORG.Hazard.PersistentThreat", {
      formula: persistent.formula, type: i18n.localize(`VARBORG.DamageType.${persistent.type}`).toLowerCase()
    }))}</p>`
    : "";
  await ChatMessage.create({
    speaker,
    content: `<div class="var-borg-card"><p>${text}</p>${damageLine}${persistentLine}${button}</div>`,
    rolls: roll ? [roll] : [],
    sound: roll ? CONFIG.sounds.dice : null
  });
}

/** After it goes off: it stays, is shown to everyone, or leaves the map. */
async function afterSetOff(hazard, hazardToken) {
  switch (hazard.system.after) {
    case "show":
      if (hazardToken.hidden) await hazardToken.update({ hidden: false });
      return;
    case "remove":
      await hazardToken.delete();
      return;
  }
}

/* -------------------------------------------- */
/*  Disabling (96c)                             */
/* -------------------------------------------- */

/**
 * The character who tries to disable a hazard: one of the user's tokens
 * next to it (a player's selected or owned tokens; the Dark Master's
 * selected ones). Warns and returns null when there is none.
 */
function disabler(hazardToken) {
  const i18n = game.i18n;
  const name = hazardToken.name;
  const tokens = (game.user.isGM
    ? canvas.tokens.controlled.map(token => token.document)
    : userTokens(hazardToken.parent)
  ).filter(token => token.actor?.type === "character" && token.id !== hazardToken.id);
  if (!tokens.length) {
    ui.notifications.warn(i18n.format(game.user.isGM ? "VARBORG.Hazard.SelectCharacter" : "VARBORG.Hazard.NoToken", { name }));
    return null;
  }
  const near = tokens.find(token => tokensNextTo(token, hazardToken));
  if (!near) ui.notifications.warn(i18n.format("VARBORG.Hazard.TooFar", { name }));
  return near ?? null;
}

/**
 * Try to disable a hazard (GAPS 347). One attempt at a time per hazard.
 * @param {TokenDocument} hazardToken
 */
export function tryDisable(hazardToken) {
  return oneAtATime(`disable:${hazardToken.uuid}`, () => tryDisableNow(hazardToken));
}

async function tryDisableNow(hazardToken) {
  const i18n = game.i18n;
  const hazard = hazardToken.actor;
  if (!hazard) return;
  const name = hazardToken.name;
  if (hazard.system.disabled) {
    ui.notifications.info(i18n.format("VARBORG.Hazard.AlreadyDisabled", { name }));
    return;
  }
  if (!game.user.isGM && hazardToken.hidden) return;
  const token = disabler(hazardToken);
  if (!token) return;
  if (!game.user.isGM && !game.users.activeGM) {
    ui.notifications.warn(i18n.localize("VARBORG.Hazard.NeedGM"));
    return;
  }
  const actor = token.actor;
  const { ability, dr, method } = hazard.system.disable;
  await rollAbilityTest(actor, ability, {
    dr, purpose: i18n.format("VARBORG.Hazard.DisablePurpose", { name, method: method || "" }).trim(), kind: "disable",
    followUp: { kind: "hazardDisable", hazardUuid: hazardToken.uuid, moverUuid: token.uuid, name, disabled: false }
  });
}

/**
 * The disable test's follow-up (GAPS 359): a Success disables the hazard,
 * switched back on if Fortune changes it; a Ruin sets it off on the one
 * trying, by a button, so Fortune can be spent first.
 */
async function hazardDisableFollowUp(actor, followUp, { to }) {
  const outcome = disableOutcome(to);
  if (outcome === "disabled" && !followUp.disabled) {
    await sendDisable(followUp, "disabled");
    followUp.disabled = true;
  } else if (outcome !== "disabled" && followUp.disabled) {
    await sendDisable(followUp, "enabled");
    followUp.disabled = false;
  }
  const line = {
    disabled: "VARBORG.Hazard.DisableDone",
    nothing: "VARBORG.Hazard.DisableFailed",
    setOff: "VARBORG.Hazard.DisableRuin"
  }[outcome];
  const text = game.i18n.format(line, { name: actor.name, hazard: followUp.name });
  return `<p class="sum">${foundry.utils.escapeHTML(text)}</p>`
    + (outcome === "setOff" ? `<div class="card-buttons">${followUpButton(game.i18n.localize("VARBORG.Hazard.SetOffButton"), { icon: "fa-solid fa-burst" })}</div>` : "");
}

/** The Ruin's button: the hazard goes off on the one trying. */
async function hazardDisableAct(actor, followUp) {
  await sendDisable(followUp, "setOff");
}

/** Disable, switch back on or set off the hazard, on the Dark Master's client. */
async function sendDisable({ hazardUuid, moverUuid }, outcome) {
  const message = { action: "hazardDisable", outcome, hazardUuid, moverUuid, userId: game.user.id };
  if (game.user.isGM) await disableOrSetOff(message);
  else game.socket.emit(SOCKET, message);
}

/** The Dark Master's side: disable the hazard, or set it off on the one trying. */
async function disableOrSetOff({ outcome, hazardUuid, moverUuid }) {
  const hazardToken = await fromUuid(hazardUuid);
  const mover = await fromUuid(moverUuid);
  if (!isHazard(hazardToken) || !mover?.actor) return;
  if (outcome === "disabled") await hazardToken.actor.update({ "system.disabled": true });
  // Fortune changed a Success that had disabled it (GAPS 359).
  else if (outcome === "enabled") await hazardToken.actor.update({ "system.disabled": false });
  else if (outcome === "setOff") await setOff(hazardToken, mover);
}

async function onSocketMessage(message) {
  if (!isRunner() || message?.action !== "hazardDisable") return;
  // Only the owner of the character who tried may ask.
  const user = game.users.get(message.userId);
  const mover = await fromUuid(message.moverUuid);
  if (!user || !mover?.actor?.testUserPermission(user, "OWNER")) return;
  await disableOrSetOff(message);
}

/* -------------------------------------------- */
/*  Passive spotting (96d)                      */
/* -------------------------------------------- */

let looking = false;
let lookAgain = false;

/**
 * On the scene the Dark Master is viewing: each character that can now see
 * a hidden hazard for the first time makes its secret Spot test.
 */
async function lookForHazards() {
  if (!isRunner() || !canvas.ready || !canvas.scene) return;
  if (looking) {
    lookAgain = true;
    return;
  }
  looking = true;
  lookAgain = false;
  try {
    const tokens = canvas.scene.tokens;
    const hazards = tokens.filter(token => isHazard(token) && token.hidden && !token.actor.system.disabled);
    const characters = tokens.filter(token => token.actor?.type === "character" && !token.hidden);
    for (const hazardToken of hazards) {
      const checked = hazardToken.getFlag(SYSTEM, SPOT_FLAG) ?? [];
      const state = { hidden: hazardToken.hidden, disabled: hazardToken.actor.system.disabled };
      const seers = [];
      for (const token of characters) {
        const actorId = token.actor.id;
        if (seers.some(seer => seer.actor.id === actorId)) continue;
        if (!needsSpotTest(state, checked, actorId)) continue;
        if (canSee(token, hazardToken)) seers.push(token);
      }
      if (!seers.length) continue;
      await hazardToken.setFlag(SYSTEM, SPOT_FLAG, [...checked, ...seers.map(token => token.actor.id)]);
      for (const token of seers) await secretSpotTest(token.actor, hazardToken);
    }
  } catch (error) {
    console.error("VÅR BORG | Could not check hazards", error);
  } finally {
    looking = false;
  }
  if (lookAgain) lookForHazards();
}

/**
 * Whether a character's token can see a hazard's token: the same level, no
 * wall blocking sight between them, and (when the scene uses token vision)
 * light on the hazard. No darkvision: a hazard in the dark is not seen.
 */
function canSee(token, hazardToken) {
  const viewer = token.object;
  if (!viewer || !hazardToken.object) return false;
  if ((token.level ?? null) !== (hazardToken.level ?? null)) return false;
  const point = hazardToken.getCenterPoint();
  point.elevation = hazardToken.elevation;
  if (viewer.checkCollision(point, { type: "sight", mode: "any" })) return false;
  if (!canvas.scene.tokenVision) return true;
  return canvas.effects.testInsideLight(point) && !canvas.effects.testInsideDarkness(point);
}

/** The secret test: d20 + the hazard's Spot ability (Presence) against its DR, whispered to the Dark Master. */
async function secretSpotTest(actor, hazardToken) {
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const { ability, dr } = hazardToken.actor.system.spot;
  const score = actor.system.abilities?.[ability] ?? 0;
  const roll = await new Roll("1d20").evaluate();
  const result = resolveTest({ dice: [roll.total], ability: score, dr });
  const spotted = spotsHazard(result.tier);
  const line = i18n.format(spotted ? "VARBORG.Hazard.Spotted" : "VARBORG.Hazard.NotSpotted", {
    name: actor.name, hazard: hazardToken.name
  });
  const sum = i18n.format("VARBORG.Hazard.SpotRoll", {
    ability: i18n.localize(`VARBORG.Ability.${ability}`), die: roll.total, score, total: result.total, dr,
    tier: i18n.localize(`VARBORG.Tier.${result.tier}`)
  });
  const button = spotted
    ? `<button type="button" data-action="hazardReveal" data-token-uuid="${hazardToken.uuid}">`
      + `<i class="fa-solid fa-eye"></i> ${esc(i18n.format("VARBORG.Hazard.Reveal", { hazard: hazardToken.name }))}</button>`
    : "";
  const description = hazardToken.actor.system.description;
  await ChatMessage.create({
    speaker: { alias: i18n.localize("VARBORG.Hazard.SecretSpeaker") },
    whisper: ChatMessage.getWhisperRecipients("GM").map(user => user.id),
    content: `<div class="var-borg-card"><h3>${esc(i18n.localize("VARBORG.Hazard.SecretHeading"))}</h3>`
      + `<p>${esc(line)}</p><p class="hint">${esc(sum)}</p>`
      + (spotted && description ? `<p class="hint">${esc(description)}</p>` : "")
      + `${button}</div>`
  });
}

/** The Reveal button on the secret card: shows the hazard to everyone. Dark Master only. */
function addRevealListeners(message, html) {
  const button = html.querySelector("button[data-action='hazardReveal']");
  if (!button) return;
  if (!game.user.isGM) {
    button.remove();
    return;
  }
  button.addEventListener("click", async () => {
    const token = await fromUuid(button.dataset.tokenUuid);
    if (!token) {
      ui.notifications.warn(game.i18n.localize("VARBORG.Hazard.Gone"));
      return;
    }
    button.disabled = true;
    if (token.hidden) await token.update({ hidden: false });
  });
}

/* -------------------------------------------- */
/*  Asked before stepping in (96d)              */
/* -------------------------------------------- */

/** The revealed, working hazards this move would step into. */
function revealedHazardsEntered(token, movement) {
  const scene = token.parent;
  const waypoints = [movement.origin, ...(movement.pending?.waypoints ?? [])];
  if (!scene || waypoints.length < 2) return [];
  const ENTER = CONST.REGION_MOVEMENT_SEGMENTS.ENTER;
  const entered = [];
  for (const region of scene.regions) {
    const hazardToken = scene.tokens.get(region.getFlag(SYSTEM, REGION_FLAG));
    if (!isHazard(hazardToken) || hazardToken.id === token.id) continue;
    if (!asksBeforeEntering({ hidden: hazardToken.hidden, disabled: hazardToken.actor.system.disabled })) continue;
    const segments = token.segmentizeRegionMovementPath(region, waypoints);
    if (segments.some(segment => segment.type === ENTER)) entered.push(hazardToken);
  }
  return entered;
}

/** The waypoint fields a move is made again with. */
const WAYPOINT_FIELDS = ["x", "y", "elevation", "width", "height", "depth", "shape", "level", "action", "snapped", "explicit", "checkpoint"];

/**
 * Before a character is moved by hand into a revealed hazard: stop the
 * move and ask whoever moves it. "Step in" makes the same move again; it
 * then goes off as usual (GAPS 347).
 * @returns {false|void}
 */
function askBeforeEntering(token, movement, options) {
  if (options?.[STEP_IN_OPTION] || !["dragging", "keyboard"].includes(movement.method)) return;
  if (token.actor?.type !== "character") return;
  let entered;
  try {
    entered = revealedHazardsEntered(token, movement);
  } catch (error) {
    console.error("VÅR BORG | Could not check the move for hazards", error);
    return;
  }
  if (!entered.length) return;
  const waypoints = (movement.pending?.waypoints ?? []).map(waypoint => Object.fromEntries(
    WAYPOINT_FIELDS.filter(key => waypoint[key] !== undefined).map(key => [key, waypoint[key]])
  ));
  const moveOptions = {
    method: movement.method,
    constrainOptions: movement.constrainOptions,
    terrainOptions: movement.terrainOptions,
    measureOptions: movement.measureOptions,
    autoRotate: movement.autoRotate,
    showRuler: movement.showRuler,
    [STEP_IN_OPTION]: true
  };
  askToStepIn(token, entered, waypoints, moveOptions);
  return false;
}

async function askToStepIn(token, hazards, waypoints, moveOptions) {
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const names = hazards.map(hazard => hazard.name).join(", ");
  const go = await foundry.applications.api.DialogV2.confirm({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.localize("VARBORG.Hazard.StepInTitle"), icon: "fa-solid fa-triangle-exclamation" },
    content: `<p>${esc(i18n.format("VARBORG.Hazard.StepInAsk", { name: token.name, hazard: names }))}</p>`,
    yes: { label: i18n.localize("VARBORG.Hazard.StepIn"), icon: "fa-solid fa-shoe-prints" },
    no: { label: i18n.localize("VARBORG.Hazard.StayBack"), default: true },
    rejectClose: false
  });
  if (go) await token.move(waypoints, moveOptions);
}
