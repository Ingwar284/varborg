/**
 * How a token's picture moves when it acts or something happens to it.
 * Plain JavaScript, no Foundry, so it can be tested on its own. Only the
 * picture moves; the token's real position is untouched. Purely for show:
 * no rules here.
 *
 * - attack:   draws back a little, lunges toward its target, and returns.
 * - triumph:  an attack Triumph: a bigger lunge with a bright gold flash.
 * - fumble:   an attack Ruin: overshoots, wobbles, and stumbles back.
 * - power:    swells and lifts a little, glows ember orange, and a ring
 *             spreads out from it.
 * - spell:    the same, in a pale arcane blue.
 * - hurt:     shakes side to side and flashes red, fading out.
 * - heal:     glows green-gold and lifts a little, as a ring draws in.
 * - fall:     drops to 0 HP: sags and tilts, and fades to the dimness it
 *             keeps while down (DOWN_ALPHA).
 * - dodge:    a defence Success: a quick sidestep away from the attack.
 * - stumble:  a defence Ruin: lurches and wobbles.
 * - shield:   raises a shield: braces (squat and wide) with a steel flash.
 * - tremble:  panics or loses its nerve: a quick small shiver.
 * - recoil:   a ranged attack: a small kick back as it shoots or throws
 *             (the shot itself is projectilePose).
 * - wound:    gains a wound (HP back to max): a heavy shake, dark red.
 * - fortune:  spends Fortune: gold motes rise around it.
 * - drop:     a loot chest appears: falls in and bounces.
 *
 * Also: projectilePose (the streak of a ranged attack) and ripplePose (a
 * wave crossing an area once when a power or spell is cast in it).
 */

/** How long each animation lasts, in milliseconds. */
export const ACTION_DURATION = {
  attack: 450, triumph: 600, fumble: 750,
  power: 750, spell: 750,
  hurt: 500, heal: 850, fall: 900,
  dodge: 400, stumble: 650, shield: 450, tremble: 650,
  recoil: 350, wound: 800, fortune: 900, drop: 700
};

/** How long a ranged attack's streak and an area's ripple last, in milliseconds. */
export const PROJECTILE_DURATION = 420;
export const RIPPLE_DURATION = 900;

/** How far a Prone token's picture is turned onto its side, in degrees. */
export const PRONE_ANGLE = 80;

/** The colour each animation glows or flashes in (0xRRGGBB). */
export const ACTION_COLOUR = {
  triumph: 0xffe08a, power: 0xe8873a, spell: 0x9fb8ff,
  hurt: 0xff3030, heal: 0xb8e86a, shield: 0xc4d0da,
  wound: 0x8a0010, fortune: 0xffd257
};

/** The colour of a ranged attack's streak, by its animation. */
export const PROJECTILE_COLOUR = { attack: 0xf2ead8, triumph: 0xffe08a, fumble: 0xb0a898 };

/** The animations there are. */
export const ACTION_KINDS = Object.keys(ACTION_DURATION);

/** How see-through a token stays while it is down (0 HP or Death's Door). */
export const DOWN_ALPHA = 0.55;

/** Ease in and out, 0 to 1. */
function smooth(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** How far forward a lunge reaches at time t (draw back, lunge, hold, return). */
function lunge(t, reach) {
  if (t < 0.3) return -0.1 * smooth(t / 0.3);
  if (t < 0.45) return -0.1 + (reach + 0.1) * smooth((t - 0.3) / 0.15);
  if (t < 0.55) return reach;
  return reach * (1 - smooth((t - 0.55) / 0.45));
}

/**
 * The pose of the token picture.
 * @param {string} kind  One of ACTION_KINDS.
 * @param {number} t     0 to 1: how far through the animation it is.
 * @param {{x: number, y: number}} [direction]  A unit vector (screen
 *   coordinates: positive y is down). For an attack, toward the target;
 *   for a dodge or stumble, away from the attacker.
 * @returns {{dx: number, dy: number, scaleX: number, scaleY: number, angle: number,
 *   alpha: number, tint: number, ring: number, ringAlpha: number}}
 *   dx and dy in grid squares; scaleX and scaleY multiply the picture's
 *   size; angle in degrees; alpha multiplies its opacity; tint is how
 *   strongly the picture takes the animation's colour (0 to 1); ring is
 *   the ring's radius in token widths (0 = no ring), ringAlpha its opacity;
 *   motes are small dots {x, y (token widths from the centre), alpha, size
 *   (token widths)}.
 */
export function actionPose(kind, t, direction = { x: 0, y: 1 }) {
  const pose = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, angle: 0, alpha: 1, tint: 0, ring: 0, ringAlpha: 0, motes: [] };
  if (!(t > 0 && t < 1)) return pose;
  const scale = s => { pose.scaleX = pose.scaleY = s; };
  switch (kind) {
    case "attack": {
      const reach = lunge(t, 0.35);
      pose.dx = direction.x * reach;
      pose.dy = direction.y * reach;
      scale(1 + 0.06 * Math.max(0, reach) / 0.35);
      break;
    }
    case "triumph": {
      const reach = lunge(t, 0.5);
      pose.dx = direction.x * reach;
      pose.dy = direction.y * reach;
      scale(1 + 0.12 * Math.max(0, reach) / 0.5);
      pose.tint = 0.7 * Math.max(0, reach) / 0.5;
      break;
    }
    case "fumble": {
      // Lunges too far (0–0.35), then wobbles back home.
      const reach = t < 0.35 ? 0.5 * smooth(t / 0.35) : 0.5 * (1 - smooth((t - 0.35) / 0.65));
      pose.dx = direction.x * reach;
      pose.dy = direction.y * reach;
      const wobble = t < 0.35 ? 0 : (1 - t) / 0.65;
      pose.angle = 14 * Math.sin(5 * Math.PI * (t - 0.35)) * wobble;
      break;
    }
    case "power":
    case "spell": {
      const swell = Math.sin(Math.PI * t);
      scale(1 + 0.12 * swell);
      pose.dy = -0.08 * swell;
      pose.tint = 0.45 * swell;
      pose.ring = 0.5 + 0.6 * smooth(t);
      pose.ringAlpha = 0.8 * (1 - t);
      break;
    }
    case "hurt": {
      const fade = 1 - t;
      pose.dx = 0.08 * Math.sin(8 * Math.PI * t) * fade;
      pose.tint = 0.7 * fade;
      scale(1 - 0.04 * fade);
      break;
    }
    case "heal": {
      const swell = Math.sin(Math.PI * t);
      pose.dy = -0.06 * swell;
      scale(1 + 0.05 * swell);
      pose.tint = 0.5 * swell;
      // The ring draws in toward the token.
      pose.ring = 1.1 - 0.6 * smooth(t);
      pose.ringAlpha = 0.7 * swell;
      break;
    }
    case "fall": {
      const sag = Math.sin(Math.PI * t);
      pose.angle = 12 * sag;
      pose.dy = 0.06 * sag;
      pose.scaleX = 1 + 0.04 * sag;
      pose.scaleY = 1 - 0.12 * sag;
      pose.alpha = 1 - (1 - DOWN_ALPHA) * smooth(t);
      break;
    }
    case "dodge": {
      // Sideways to the attack: out quickly, back a little slower.
      const side = { x: -direction.y, y: direction.x };
      const out = t < 0.35 ? smooth(t / 0.35) : 1 - smooth((t - 0.35) / 0.65);
      pose.dx = side.x * 0.28 * out;
      pose.dy = side.y * 0.28 * out;
      pose.angle = -8 * out;
      break;
    }
    case "stumble": {
      const fade = 1 - t;
      const lurch = Math.sin(Math.PI * Math.min(1, t / 0.5));
      pose.dx = direction.x * 0.15 * lurch;
      pose.dy = direction.y * 0.15 * lurch + 0.04 * lurch;
      pose.angle = 15 * Math.sin(4 * Math.PI * t) * fade;
      break;
    }
    case "shield": {
      const brace = Math.sin(Math.PI * t);
      pose.scaleX = 1 + 0.08 * brace;
      pose.scaleY = 1 - 0.08 * brace;
      pose.tint = 0.6 * brace;
      break;
    }
    case "tremble": {
      const fade = 1 - t;
      pose.dx = 0.03 * Math.sin(24 * Math.PI * t) * fade;
      scale(1 - 0.04 * Math.sin(Math.PI * t));
      break;
    }
    case "recoil": {
      // Kicks back at once, then eases home.
      const back = t < 0.2 ? smooth(t / 0.2) : 1 - smooth((t - 0.2) / 0.8);
      pose.dx = -direction.x * 0.1 * back;
      pose.dy = -direction.y * 0.1 * back;
      break;
    }
    case "wound": {
      const fade = 1 - t;
      pose.dx = 0.14 * Math.sin(7 * Math.PI * t) * fade;
      pose.dy = 0.05 * Math.sin(Math.PI * t);
      pose.tint = 0.85 * fade;
      pose.scaleX = 1 + 0.03 * fade;
      pose.scaleY = 1 - 0.1 * fade;
      break;
    }
    case "fortune": {
      const glow = Math.sin(Math.PI * t);
      pose.tint = 0.3 * glow;
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * 2 * Math.PI + 0.4;
        const rise = 0.15 + 0.55 * smooth(t + (i % 2) * 0.08);
        pose.motes.push({
          x: Math.cos(angle) * 0.38,
          y: Math.sin(angle) * 0.2 - rise,
          alpha: glow,
          size: 0.035 + 0.015 * (i % 3)
        });
      }
      break;
    }
    case "drop": {
      // Falls from above (0 to 0.5), squashes on landing, springs back.
      if (t < 0.5) {
        const fall = smooth(t / 0.5);
        pose.dy = -0.8 * (1 - fall * fall);
        pose.alpha = Math.min(1, t / 0.15);
      } else {
        const bounce = Math.sin(Math.PI * (t - 0.5) / 0.5) * (1 - (t - 0.5) / 0.5);
        pose.scaleX = 1 + 0.12 * bounce;
        pose.scaleY = 1 - 0.15 * bounce;
        pose.dy = 0.04 * bounce;
      }
      break;
    }
  }
  return pose;
}

/**
 * The animation for an attack card, by its result.
 * @param {string} tier  triumph, success, failure or ruin.
 * @returns {string}
 */
export function attackAnimation(tier) {
  if (tier === "triumph") return "triumph";
  if (tier === "ruin") return "fumble";
  return "attack";
}

/**
 * The animation for a defence card, by its result: a Success or Triumph
 * dodges, a Ruin stumbles, a Failure has none (the damage shakes it later).
 * @returns {string|null}
 */
export function defenceAnimation(tier) {
  if (tier === "success" || tier === "triumph") return "dodge";
  if (tier === "ruin") return "stumble";
  return null;
}

/**
 * What an HP change looks like, or null for none.
 * @param {number} before     HP before the change.
 * @param {number} asked      HP the change asked for.
 * @param {number} after      HP it ends at (a wound can put it back to max).
 * @param {boolean} canFall   Whether this kind of actor falls at 0 HP.
 * @returns {"fall"|"wound"|"hurt"|"heal"|null}
 */
export function hpAnimation(before, asked, after, canFall) {
  if (![before, asked, after].every(Number.isFinite)) return null;
  if (canFall && after <= 0 && before > 0) return "fall";
  // It would have dropped to 0 HP but stayed up: a wound (HP back to max),
  // or a foe that stays at 1 HP (Abandon Shell).
  if (canFall && asked <= 0 && before > 0) return "wound";
  if (asked < before) return "hurt";
  if (after > before) return "heal";
  return null;
}

/**
 * The streak of a ranged attack at time t.
 * @param {number} t     0 to 1.
 * @param {string} kind  attack, triumph or fumble (a fumble falls short).
 * @returns {{head: number, tail: number, alpha: number, drop: number}}
 *   head and tail as fractions of the way to the target; drop is how far
 *   it has fallen below the line, in grid squares (a fumble only).
 */
export function projectilePose(t, kind = "attack") {
  const p = Math.min(1, Math.max(0, t));
  const reach = kind === "fumble" ? 0.45 : 1;
  const head = reach * Math.min(1, p / 0.7);
  const tail = Math.max(0, head - 0.25 * reach);
  const alpha = p < 0.7 ? 1 : (1 - p) / 0.3;
  const drop = kind === "fumble" ? 0.6 * p * p : 0;
  return { head, tail, alpha, drop };
}

/**
 * The wave crossing an area at time t.
 * @param {number} t  0 to 1.
 * @returns {{radius: number, ringAlpha: number, fillAlpha: number}}
 *   radius as a fraction of the way to the area's far edge.
 */
export function ripplePose(t) {
  const p = Math.min(1, Math.max(0, t));
  return {
    radius: smooth(p),
    ringAlpha: p >= 1 ? 0 : 0.9 * (1 - p * p),
    fillAlpha: 0.3 * Math.sin(Math.PI * p)
  };
}

/**
 * The unit vector from one point to another, or null when they are the
 * same point.
 * @returns {{x: number, y: number}|null}
 */
export function directionTo(from, to) {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const length = Math.hypot(x, y);
  return length > 0 ? { x: x / length, y: y / length } : null;
}

/**
 * The way a token faces, as a unit vector, from its rotation in degrees
 * (Foundry: 0 faces down, turning clockwise).
 * @returns {{x: number, y: number}}
 */
export function facing(rotation) {
  const radians = (Number(rotation) || 0) * Math.PI / 180;
  return { x: -Math.sin(radians), y: Math.cos(radians) };
}
