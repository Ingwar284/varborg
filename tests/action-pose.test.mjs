/**
 * Tests for module/canvas/action-pose.mjs (token attack, power, spell and
 * hurt animation poses).
 * Run with: node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actionPose, directionTo, facing, attackAnimation, defenceAnimation, hpAnimation, projectilePose, ripplePose,
  ACTION_KINDS, DOWN_ALPHA
} from "../module/canvas/action-pose.mjs";

const still = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, angle: 0, alpha: 1, tint: 0, ring: 0, ringAlpha: 0, motes: [] };
const close = (a, b) => Math.abs(a - b) < 1e-9;

test("still at the start and the end", () => {
  for (const kind of ACTION_KINDS) {
    assert.deepEqual(actionPose(kind, 0), still);
    assert.deepEqual(actionPose(kind, 1), still);
  }
});

test("an unknown kind does not move", () => {
  assert.deepEqual(actionPose("dance", 0.5), still);
});

test("an attack draws back, then lunges toward the target", () => {
  const right = { x: 1, y: 0 };
  assert.ok(actionPose("attack", 0.25, right).dx < 0);
  assert.ok(close(actionPose("attack", 0.5, right).dx, 0.35));
  assert.ok(close(actionPose("attack", 0.5, right).dy, 0));
  assert.ok(close(actionPose("attack", 0.5, { x: 0, y: -1 }).dy, -0.35));
});

test("an attack returns home smoothly", () => {
  const right = { x: 1, y: 0 };
  assert.ok(actionPose("attack", 0.7, right).dx > actionPose("attack", 0.9, right).dx);
  assert.ok(actionPose("attack", 0.99, right).dx < 0.01);
});

test("a power or spell swells, glows and sends out a fading ring", () => {
  for (const kind of ["power", "spell"]) {
    const mid = actionPose(kind, 0.5);
    assert.ok(mid.scaleX > 1.1 && mid.scaleY > 1.1);
    assert.ok(mid.tint > 0.4);
    assert.ok(mid.dy < 0);
    assert.ok(actionPose(kind, 0.8).ring > actionPose(kind, 0.2).ring);
    assert.ok(actionPose(kind, 0.8).ringAlpha < actionPose(kind, 0.2).ringAlpha);
  }
});

test("being hurt flashes red and fades out", () => {
  assert.ok(actionPose("hurt", 0.1).tint > actionPose("hurt", 0.8).tint);
  assert.ok(actionPose("hurt", 0.1).tint > 0.5);
  assert.equal(actionPose("hurt", 0.5).ring, 0);
});

test("being hurt shakes side to side", () => {
  const samples = [0.05, 0.1, 0.15, 0.2, 0.3].map(t => actionPose("hurt", t).dx);
  assert.ok(samples.some(dx => dx > 0));
  assert.ok(samples.some(dx => dx < 0));
});

test("direction to a point", () => {
  assert.deepEqual(directionTo({ x: 0, y: 0 }, { x: 3, y: 4 }), { x: 0.6, y: 0.8 });
  assert.equal(directionTo({ x: 1, y: 1 }, { x: 1, y: 1 }), null);
});

test("facing from rotation", () => {
  const down = facing(0);
  assert.ok(close(down.x, 0) && close(down.y, 1));
  const left = facing(90);
  assert.ok(close(left.x, -1) && close(left.y, 0));
});

test("a Triumph lunges further than an attack, with a flash", () => {
  const right = { x: 1, y: 0 };
  assert.ok(actionPose("triumph", 0.5, right).dx > actionPose("attack", 0.5, right).dx);
  assert.ok(actionPose("triumph", 0.5, right).tint > 0.5);
  assert.equal(actionPose("attack", 0.5, right).tint, 0);
});

test("a fumble overshoots and wobbles", () => {
  const right = { x: 1, y: 0 };
  assert.ok(close(actionPose("fumble", 0.35, right).dx, 0.5));
  const angles = [0.45, 0.55, 0.65, 0.75].map(t => actionPose("fumble", t, right).angle);
  assert.ok(angles.some(a => a > 1) && angles.some(a => a < -1));
});

test("healing glows and the ring draws in", () => {
  assert.ok(actionPose("heal", 0.5).tint > 0.4);
  assert.ok(actionPose("heal", 0.8).ring < actionPose("heal", 0.2).ring);
  assert.ok(actionPose("heal", 0.5).dy < 0);
});

test("falling sags, tilts and fades to the down dimness", () => {
  const mid = actionPose("fall", 0.5);
  assert.ok(mid.angle > 10 && mid.scaleY < 0.9);
  assert.ok(Math.abs(actionPose("fall", 0.999).alpha - DOWN_ALPHA) < 0.01);
});

test("a dodge steps sideways to the attack and comes back", () => {
  // Attacked from the left (moving right): the dodge is up or down.
  const mid = actionPose("dodge", 0.35, { x: 1, y: 0 });
  assert.ok(close(mid.dx, 0));
  assert.ok(Math.abs(mid.dy) > 0.2);
  assert.ok(Math.abs(actionPose("dodge", 0.99, { x: 1, y: 0 }).dy) < 0.01);
});

test("a stumble wobbles, a shield braces, a tremble shivers", () => {
  const angles = [0.1, 0.2, 0.3, 0.4].map(t => actionPose("stumble", t).angle);
  assert.ok(angles.some(a => a > 1) && angles.some(a => a < -1));
  const brace = actionPose("shield", 0.5);
  assert.ok(brace.scaleX > 1.05 && brace.scaleY < 0.95 && brace.tint > 0.5);
  const shiver = [0.02, 0.04, 0.06].map(t => actionPose("tremble", t).dx);
  assert.ok(shiver.some(dx => dx > 0) && shiver.some(dx => dx < 0));
});

test("attack and defence animations follow the result", () => {
  assert.equal(attackAnimation("triumph"), "triumph");
  assert.equal(attackAnimation("success"), "attack");
  assert.equal(attackAnimation("failure"), "attack");
  assert.equal(attackAnimation("ruin"), "fumble");
  assert.equal(defenceAnimation("triumph"), "dodge");
  assert.equal(defenceAnimation("success"), "dodge");
  assert.equal(defenceAnimation("failure"), null);
  assert.equal(defenceAnimation("ruin"), "stumble");
});

test("HP changes: fall, hurt, heal", () => {
  assert.equal(hpAnimation(5, 0, 0, true), "fall");
  assert.equal(hpAnimation(5, 0, 0, false), "hurt");
  assert.equal(hpAnimation(5, 2, 2, true), "hurt");
  // A wound puts HP back to max: a wound, not healed.
  assert.equal(hpAnimation(3, 0, 10, true), "wound");
  // Abandon Shell: stays at 1 HP.
  assert.equal(hpAnimation(3, 0, 1, true), "wound");
  // A vehicle or chest does not fall or wound.
  assert.equal(hpAnimation(3, 0, 10, false), "hurt");
  assert.equal(hpAnimation(2, 6, 6, true), "heal");
  // Asked above max, capped where it was: nothing.
  assert.equal(hpAnimation(10, 12, 10, true), null);
  assert.equal(hpAnimation(0, 0, 0, true), null);
  assert.equal(hpAnimation(undefined, 3, 3, true), null);
});

test("a ranged attack kicks back away from the target", () => {
  const right = { x: 1, y: 0 };
  assert.ok(actionPose("recoil", 0.2, right).dx < -0.05);
  assert.ok(Math.abs(actionPose("recoil", 0.99, right).dx) < 0.01);
});

test("a wound shakes harder and darker than a hurt", () => {
  const most = kind => Math.max(...[0.03, 0.07, 0.1, 0.2].map(t => Math.abs(actionPose(kind, t).dx)));
  assert.ok(most("wound") > most("hurt"));
  assert.ok(actionPose("wound", 0.1).tint > actionPose("hurt", 0.1).tint);
});

test("Fortune sends gold motes rising", () => {
  const early = actionPose("fortune", 0.2).motes;
  const late = actionPose("fortune", 0.7).motes;
  assert.equal(early.length, 6);
  assert.ok(late[0].y < early[0].y);
  assert.ok(early.every(mote => mote.alpha > 0 && mote.size > 0));
});

test("a loot chest falls in, then bounces", () => {
  assert.ok(actionPose("drop", 0.1).dy < -0.5);
  assert.ok(actionPose("drop", 0.05).alpha < 1);
  assert.ok(actionPose("drop", 0.6).scaleY < 0.95);
});

test("a streak flies to the target; a fumble falls short", () => {
  assert.equal(projectilePose(0.7).head, 1);
  assert.ok(projectilePose(0.35).head > projectilePose(0.35).tail);
  assert.ok(projectilePose(0.7, "fumble").head < 0.5);
  assert.ok(projectilePose(0.9, "fumble").drop > 0);
  assert.equal(projectilePose(0.9).drop, 0);
  assert.equal(projectilePose(1).alpha, 0);
});

test("a ripple crosses the area once and fades", () => {
  assert.equal(ripplePose(0).radius, 0);
  assert.equal(ripplePose(1).radius, 1);
  assert.ok(ripplePose(0.5).fillAlpha > ripplePose(0.95).fillAlpha);
  assert.equal(ripplePose(1).ringAlpha, 0);
});
