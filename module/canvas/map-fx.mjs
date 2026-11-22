/**
 * Short effects drawn on the map rather than on one token, on this
 * computer only (module/token-animations.mjs plays them on every one):
 * - the streak of a ranged attack, from the attacker toward the target;
 * - a wave crossing an area once when a power or spell is cast in it.
 * The shapes over time are in module/canvas/action-pose.mjs. Purely for
 * show: no rules here.
 */

import { projectilePose, ripplePose, PROJECTILE_DURATION, RIPPLE_DURATION, PROJECTILE_COLOUR } from "./action-pose.mjs";

/**
 * Run a drawing on every frame for `duration` milliseconds, then remove it.
 * @param {PIXI.Container} object       Added to the map, above the ground.
 * @param {number} duration
 * @param {(t: number) => void} draw    Called with 0 to 1.
 */
function playOnMap(object, duration, draw) {
  canvas.interface.addChild(object);
  let elapsed = 0;
  const tick = () => {
    elapsed += canvas.app.ticker.deltaMS;
    const t = Math.min(1, elapsed / duration);
    if (object.destroyed) return canvas.app.ticker.remove(tick);
    draw(t);
    if (t >= 1) {
      canvas.app.ticker.remove(tick);
      object.destroy({ children: true });
    }
  };
  canvas.app.ticker.add(tick);
  draw(0);
}

/**
 * A ranged attack's streak.
 * @param {{x: number, y: number}} from  The attacker's centre.
 * @param {{x: number, y: number}} to    The target's centre (or a point ahead).
 * @param {string} kind  attack, triumph or fumble.
 */
export function playProjectile(from, to, kind = "attack") {
  if (!canvas.ready) return;
  const streak = new PIXI.Graphics();
  const colour = PROJECTILE_COLOUR[kind] ?? PROJECTILE_COLOUR.attack;
  const unit = canvas.grid.size;
  const width = unit * (kind === "triumph" ? 0.07 : 0.045);
  const at = fraction => ({ x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction });
  playOnMap(streak, PROJECTILE_DURATION, t => {
    const pose = projectilePose(t, kind);
    const head = at(pose.head);
    const tail = at(pose.tail);
    const drop = pose.drop * unit;
    streak.clear();
    if (!(pose.alpha > 0) || pose.head <= pose.tail) return;
    // A soft wide line under a bright thin one.
    streak.lineStyle(width * 2.5, colour, 0.25 * pose.alpha);
    streak.moveTo(tail.x, tail.y + drop * 0.6).lineTo(head.x, head.y + drop);
    streak.lineStyle(width, colour, pose.alpha);
    streak.moveTo(tail.x, tail.y + drop * 0.6).lineTo(head.x, head.y + drop);
    streak.lineStyle(0);
    streak.beginFill(0xffffff, pose.alpha);
    streak.drawCircle(head.x, head.y + drop, width * 0.9);
    streak.endFill();
  });
}

/**
 * A wave crossing an area once, from where it was cast.
 * @param {object[]} shapes             The area's Region shapes.
 * @param {{x: number, y: number}} origin  Where the wave starts (the caster).
 * @param {number} colour               0xRRGGBB.
 */
export function playAreaRipple(shapes, origin, colour) {
  if (!canvas.ready || !shapes?.length) return;
  let polygons;
  try {
    const region = new CONFIG.Region.documentClass({ name: "ripple", shapes }, { parent: canvas.scene });
    polygons = region.polygons;
  } catch (error) {
    console.error("VÅR BORG | Area ripple failed", error);
    return;
  }
  if (!polygons?.length) return;
  // The wave reaches the area's farthest corner from the caster.
  let far = 0;
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.points.length; i += 2) {
      far = Math.max(far, Math.hypot(polygon.points[i] - origin.x, polygon.points[i + 1] - origin.y));
    }
  }
  if (!(far > 0)) return;
  const group = new PIXI.Container();
  const fill = new PIXI.Graphics();
  const wave = new PIXI.Graphics();
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  for (const polygon of polygons) mask.drawPolygon(polygon);
  mask.endFill();
  wave.mask = mask;
  group.addChild(fill, wave, mask);
  const unit = canvas.grid.size;
  playOnMap(group, RIPPLE_DURATION, t => {
    const pose = ripplePose(t);
    fill.clear();
    fill.beginFill(colour, pose.fillAlpha);
    for (const polygon of polygons) fill.drawPolygon(polygon);
    fill.endFill();
    wave.clear();
    if (pose.ringAlpha > 0) {
      wave.lineStyle(unit * 0.35, colour, 0.35 * pose.ringAlpha);
      wave.drawCircle(origin.x, origin.y, far * pose.radius);
      wave.lineStyle(unit * 0.08, colour, pose.ringAlpha);
      wave.drawCircle(origin.x, origin.y, far * pose.radius);
    }
  });
}
