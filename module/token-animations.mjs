/**
 * Token animations. Purely for show: no rules here.
 *
 * Cards: some chat cards carry a flag naming an animation and the tokens
 * it concerns (withAnimation). When the card appears, every computer
 * plays it on the speaker's token:
 * - attack cards: a lunge toward the first target (or the way the token
 *   faces); a Triumph lunges harder with a gold flash, a Ruin fumbles.
 *   A foe's Attack card lunges too;
 * - power cards (and a foe's Gloom ability) glow ember orange, spells blue;
 * - defence cards: a Success or Triumph dodges sideways to the attacker,
 *   a Ruin stumbles;
 * - Raise shield braces with a steel flash;
 * - a Panic result and a demoralised foe's Morale card tremble.
 *
 * HP: the client that changes an actor's HP marks the change (markHpChange,
 * from the actor's _preUpdate in module/actor.mjs); every computer then
 * plays it on the actor's tokens: hurt (shake, red), heal (green-gold
 * glow), or fall (sag and fade) when a character, foe or minion drops to
 * 0 HP. While at 0 HP the token stays dimmer (module/canvas/token.mjs).
 *
 * Lasting marks (module/canvas/lasting-marks.mjs): cover, sustaining a
 * power or spell, and persistent damage. They are worked out again on
 * every computer when the actor, its items or its effects change.
 *
 * Also: a ranged attack kicks the attacker back and sends a streak to the
 * target (a Ruin falls short); a power or spell cast in an area sends a
 * wave across it; spending Fortune sends up gold motes; gaining a wound
 * shakes hard and dark red; a loot chest falls in and bounces; a Prone
 * token lies on its side (module/canvas/token.mjs, module/canvas/map-fx.mjs).
 *
 * Each user can switch the animations and marks off (setting "Token
 * animations and marks"). The poses are in module/canvas/action-pose.mjs; the
 * playing in module/canvas/token.mjs.
 */

import { registerActionAnimations, canFall, ACTION_ANIMATIONS } from "./canvas/token.mjs";
import { directionTo, facing, hpAnimation, ACTION_COLOUR } from "./canvas/action-pose.mjs";
import { playProjectile, playAreaRipple } from "./canvas/map-fx.mjs";

const SYSTEM = "var-borg";
const FLAG = "animation";
/** The update option that says how this change moved HP (hurt, heal, fall). */
const HP_OPTION = "varBorgHpAnimation";
/** The update option that says this change spent Fortune. */
const FORTUNE_OPTION = "varBorgFortuneSpent";
/** How far a ranged attack with no target shoots, in grid squares. */
const UNTARGETED_SHOT = 3;

/** Animations that move toward the targets. */
const TOWARD_TARGET = ["attack", "triumph", "fumble"];
/** Animations that move away from the attacker. */
const AWAY_FROM_ATTACKER = ["dodge", "stumble"];

/** Register the setting and the hooks. Called once at init. */
export function registerTokenAnimations() {
  registerActionAnimations();
  Hooks.on("createChatMessage", playCardAnimation);
  Hooks.on("updateActor", onActorUpdate);
  Hooks.on("createToken", onTokenCreated);
  for (const event of ["create", "update", "delete"]) {
    Hooks.on(`${event}Item`, item => refreshMarks(item.parent));
    Hooks.on(`${event}ActiveEffect`, effect => refreshMarks(effect.parent?.documentName === "Actor" ? effect.parent : effect.parent?.parent));
  }
}

/** Redraw the lasting marks on an actor's tokens on the scene shown. */
function refreshMarks(actor) {
  if (!canvas.ready || actor?.documentName !== "Actor") return;
  for (const token of actor.getActiveTokens()) token.varBorgRefreshMarks?.();
}

/**
 * Add the animation flag to a chat card's flags, with the tokens this user
 * has targeted. With no kind, the flags are returned unchanged.
 * @param {object} flags   The card's flags (may be empty).
 * @param {string|null} kind  One of ACTION_KINDS (module/canvas/action-pose.mjs).
 * @param {object} [extra]
 * @param {Actor|null} [extra.from]  The attacker, for a dodge or stumble.
 * @param {boolean} [extra.ranged]    An attack that shoots or throws.
 * @param {object|null} [extra.area]  The area it was cast in (Region data, as aimArea gives it).
 * @returns {object} The flags, with the animation added.
 */
export function withAnimation(flags, kind, { from = null, ranged = false, area = null } = {}) {
  if (!kind) return flags;
  const targets = [...(game.user.targets ?? [])].map(token => token.document.uuid);
  const fromToken = from ? (from.token?.uuid ?? from.getActiveTokens?.()[0]?.document.uuid ?? null) : null;
  const shapes = area?.shapes?.length ? area.shapes : null;
  const own = flags[SYSTEM] ?? {};
  return { ...flags, [SYSTEM]: { ...own, [FLAG]: { kind, targets, from: fromToken, ranged: Boolean(ranged), area: shapes } } };
}

/**
 * Mark an actor update that spends Fortune, so every computer sends up
 * gold motes.
 */
export function markFortuneSpent(actor, changes, options) {
  const next = changes.system?.fortune;
  const now = actor.system?.fortune;
  if (typeof next === "number" && typeof now === "number" && next < now) options[FORTUNE_OPTION] = true;
}

/**
 * Mark an actor update that changes HP, so every computer animates it.
 * @param {Actor} actor     The actor.
 * @param {number} before   HP before the change.
 * @param {number} asked    HP the change asked for.
 * @param {number} after    HP after the data model adjusted it (wounds, caps).
 * @param {object} options  The update options (changed: the mark).
 */
export function markHpChange(actor, before, asked, after, options) {
  const kind = hpAnimation(before, asked, after, canFall(actor));
  if (kind) options[HP_OPTION] = kind;
}

/** The speaker's token on the scene shown, if any. */
function speakerToken(message) {
  if (!canvas.ready) return null;
  const { scene, token, actor } = message.speaker ?? {};
  if (token && (!scene || scene === canvas.scene?.id)) {
    const found = canvas.tokens.get(token);
    if (found) return found;
  }
  return game.actors.get(actor)?.getActiveTokens()?.[0] ?? null;
}

/** A token on the same scene as `token`, from its uuid. */
function tokenOnScene(uuid, token) {
  const object = uuid ? fromUuidSync(uuid)?.object : null;
  return object && object !== token && object.document.parent === token.document.parent ? object : null;
}

/** A new card with an animation flag: play it on the speaker's token. */
function playCardAnimation(message) {
  const animation = message.getFlag(SYSTEM, FLAG);
  if (!animation) return;
  const token = speakerToken(message);
  if (!token?.varBorgPlayAction) return;
  let direction = null;
  if (TOWARD_TARGET.includes(animation.kind)) {
    const target = (animation.targets ?? []).map(uuid => tokenOnScene(uuid, token)).find(Boolean);
    if (target) direction = directionTo(token.center, target.center);
  } else if (AWAY_FROM_ATTACKER.includes(animation.kind)) {
    const attacker = tokenOnScene(animation.from, token);
    if (attacker) direction = directionTo(attacker.center, token.center);
  }
  direction ??= facing(token.document.rotation);
  const shown = token.visible && game.settings.get(SYSTEM, ACTION_ANIMATIONS);
  if (animation.ranged && TOWARD_TARGET.includes(animation.kind)) {
    // Shoots or throws: a kick back and a streak, not a lunge.
    token.varBorgPlayAction("recoil", direction);
    if (shown) {
      const target = (animation.targets ?? []).map(uuid => tokenOnScene(uuid, token)).find(Boolean);
      const reach = UNTARGETED_SHOT * canvas.grid.size;
      const to = target?.center ?? { x: token.center.x + direction.x * reach, y: token.center.y + direction.y * reach };
      playProjectile(token.center, to, animation.kind);
    }
    return;
  }
  token.varBorgPlayAction(animation.kind, direction);
  if (shown && animation.area) playAreaRipple(animation.area, token.center, ACTION_COLOUR[animation.kind] ?? ACTION_COLOUR.spell);
}

/** A loot chest put on the scene shown: it falls in once it is drawn. */
function onTokenCreated(document) {
  if (document.actor?.type !== "chest" || document.parent !== canvas.scene) return;
  let tries = 0;
  const play = () => {
    const token = document.object;
    if (token?.mesh && !token.destroyed) return token.varBorgPlayAction?.("drop");
    if (++tries < 60) requestAnimationFrame(play);
  };
  requestAnimationFrame(play);
}

/** HP changed: redraw the tokens (dimmer at 0 HP) and play the animation. */
function onActorUpdate(actor, changed, options) {
  if (!canvas.ready) return;
  // Cover taken or a shield raised or lowered: the marks.
  if (foundry.utils.hasProperty(changed, "system.cover") || foundry.utils.hasProperty(changed, "system.shieldRaised")) refreshMarks(actor);
  if (options?.[FORTUNE_OPTION]) for (const token of actor.getActiveTokens()) token.varBorgPlayAction?.("fortune");
  if (!foundry.utils.hasProperty(changed, "system.hp")) return;
  for (const token of actor.getActiveTokens()) {
    token.renderFlags.set({ refreshMesh: true });
    if (options?.[HP_OPTION]) token.varBorgPlayAction?.(options[HP_OPTION]);
  }
}
