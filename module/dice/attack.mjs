/**
 * Attacks in Foundry (rules 3.4 Attack, 4.1 Weapon Traits, GAPS 12 and 18).
 *
 * Opens a dialog (way of attacking, ability, one-handed, beyond range, DR,
 * Boon, Bane), rolls the test and, on a hit, the damage, and posts one
 * chat card. Allies cannot aid an attack (GAPS 62). All the maths lives in
 * module/rules/attack.mjs and module/rules/test-roll.mjs; this file only
 * asks, rolls and shows.
 *
 * In combat, an attack on your own turn uses an action pip and is counted
 * for the multiple-attack Bane. On someone else's turn it uses your
 * reaction pip and is not counted (GAPS 18).
 * The target is the token you have targeted. On a Triumph against a foe,
 * its armour die steps down one: straight away if you may change the foe,
 * otherwise the card gets a button for the Dark Master.
 * A hit that is not on a character gets an Inflict damage button
 * (module/dice/morale.mjs), which remembers the foe's armour die from
 * before the Triumph (GAPS 69).
 *
 * A Ruin marks the character (system.attackRuin): Bane on every attack until
 * they press Recover on the sheet, which spends one action (GAPS 17, 63).
 *
 * Conditions (rules 3.13): the attacker's own (Prone, Restrained, Fatigued,
 * Dark Vessel) and the target foe's Foe lines (Prone, Blinded, Restrained,
 * Encumbered, Fatigued) are added for you.
 *
 * Fortune (rule 3.9): the dialog can buy a Boon or Bane, and the card has
 * Fortune buttons (module/fortune.mjs). settleAttackCard works the card out
 * again after each use; pips, ammunition and the attack count are not spent
 * twice.
 *
 * Power cards (module/dice/power.mjs) use this card too: settleAttackCard
 * then uses the power's outcomes (rules 3.10: no armour lowered, no attack
 * Ruin, half damage on a Failure) and starts a Sustained power.
 */

import { useUpNextRoll as useUpNextRollBuffs } from "../outcomes.mjs";
import { DR_TABLE, tallyBoonsAndBanes, diceFormula, resolveTest } from "../rules/test-roll.mjs";
import { modifiedDr } from "../rules/test-modifiers.mjs";
import { isDamageFormula } from "../rules/equipment.mjs";
import { needsReload, canFire } from "../rules/expendable.mjs";
import {
  ATTACK_DR, attackModes, attackAbilities, weaponDr, attackDistance, attackBanes,
  countsAsTurnAttack, damageFormula, attackOutcome, attackDamage, stepDownArmourDie,
  ruinedAfterAttack, recoverCost
} from "../rules/attack.mjs";
import { actorTestModifiers, signed, modeLabel, naturalNote, diceOf, fortuneTier } from "./ability-test.mjs";
import { CARD } from "../rules/fortune.mjs";
import { newFortuneData, fortuneFlags, fortuneSection, fortuneFields, payDialogFortune } from "../fortune.mjs";
import { turnState } from "../combat.mjs";
import { markFired } from "../ammunition.mjs";
import { useUpNextTest } from "../panic.mjs";
import { attackerConditions, attackTargetConditions, totalModifiers } from "../rules/conditions.mjs";
import { conditionsOf, conditionNotes, reminderNotes } from "../conditions.mjs";
import { itemRollMods, itemReminderNotes, itemOptionalMods, optionalEffectsField, tickedMods, effectiveWeapon } from "../effects.mjs";
import { weaponTags, withExtraDamage, triumphDamage, hasAdrenaline, collectEffects } from "../rules/item-effects.mjs";
import { powerDamage, areaTargets } from "../rules/powers.mjs";
import { powerOutcomeText, powerOutcomeLines, applySustain, powerCardOutcome, payPowerEmber, spendPowerActions, emberNote } from "./power.mjs";
import { settleOutcomes, outcomeInputs } from "../outcomes.mjs";
import { damageIsHealing } from "../rules/outcomes.mjs";
import { triumphGlows } from "../rules/glow.mjs";
import { startGlow } from "../glow.mjs";
import { VB_DIALOG_CLASSES, rollInput } from "../dialog.mjs";
import { weaponCoat, poisonFromHit } from "../poison.mjs";
import { tossesItem, tossItem } from "../toss.mjs";
import { isDeckWeapon, deckCount, drawFromDeck, cardName, jokerBite, cardFeats, useSleeveAce, askWildCard, cardOutcomeEntries, cardAttackOutcomes } from "../cards.mjs";
import { cardDie, isJoker, cardHitEffects, SLEEVE_ACE } from "../rules/cards.mjs";
import { withAnimation } from "../token-animations.mjs";
import { attackAnimation } from "../canvas/action-pose.mjs";
import { fightsAsFoe } from "../rules/foe.mjs";

const { DialogV2 } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;

const SYSTEM = "var-borg";
const DIALOG_TEMPLATE = "systems/var-borg/templates/dice/attack-dialog.hbs";
const CARD_TEMPLATE = "systems/var-borg/templates/chat/attack-card.hbs";

/**
 * Ask for the attack's options, roll it and post the chat card.
 * @param {Actor} actor  The character attacking.
 * @param {Item} item    The weapon.
 * @param {object} [options]
 * @param {boolean} [options.spendPips]  Whether the attack spends the attacker's pips.
 * @param {{item: Item, use: object}} [options.power]  A power that is this
 *   melee attack (Colossal smash, GAPS 331), with its use from checkPowerUse:
 *   its ember and actions are paid instead of one action, its Boon and
 *   maximum damage count, and its outcome effects follow the result.
 * @returns {Promise<boolean|undefined>}  True once the attack card is posted.
 */
/**
 * Attacks more before the multiple-attack Bane: Press the Advantage while
 * the character has Adrenaline (step 99 B2).
 */
function freeAttacks(actor) {
  if (!actor?.system?.statBonuses?.pressTheAdvantage?.set) return 0;
  return hasAdrenaline(collectEffects(actor.items), game.combat?.started ? game.combat.id : "") ? 1 : 0;
}

export async function rollAttack(actor, item, { spendPips = true, power = null } = {}) {
  // A character's grenade is tossed, not attacked with (GAPS 314, module/toss.mjs).
  if (tossesItem(actor, item)) return tossItem(actor, item);
  const i18n = game.i18n;
  // After the owner's feats: Brawler, Long shot (step 50a3).
  const weapon = effectiveWeapon(item);
  if (needsReload(weapon) && !canFire(weapon)) {
    ui.notifications.warn(i18n.format("VARBORG.Attack.Empty", { name: item.name }));
    return;
  }
  // A deck of cards with none left must be shuffled first (Razor deck, GAPS 318).
  const deck = isDeckWeapon(item);
  const count = deck ? deckCount(item) : null;
  // Court cards, Wild card, Ace up the sleeve, The blue knave, Marked suit (step 69b3a).
  const cardFeatsHad = deck ? cardFeats(actor) : null;
  // An empty deck can still throw the ace up the sleeve.
  if (count && !count.left && !cardFeatsHad.sleeveAce) {
    ui.notifications.warn(i18n.format(count.missing ? "VARBORG.Cards.NoCardsDeck" : "VARBORG.Cards.DeckEmpty", { name: item.name }));
    return;
  }

  const turn = turnState(actor);
  const attacksBefore = turn.onOwnTurn ? turn.combatant.attacksThisTurn : 0;
  // Every targeted creature (playtest feedback): with several, one attack
  // roll and one damage roll count for all, and each gets its own button.
  // The target's own conditions only count when there is one target.
  const targets = [...new Set([...game.user.targets].map(token => token.actor).filter(other => other && other !== actor))];
  const target = targets.length === 1 ? targets[0] : null;
  const several = areaTargets(targets.map(other => ({ uuid: other.uuid, name: other.name, type: other.type, armour: other.system?.armour })), actor.uuid);

  const ruined = actor.system.attackRuin;
  // Item effects for the player to tick when they apply (PLAN step 49d),
  // for the weapon's usual ability.
  const usualMode = power ? "melee" : attackModes(weapon)[0];
  const optional = itemOptionalMods(actor, {
    roll: "attack", ability: attackAbilities(weapon, usualMode)[0], weapon: weaponTags(weapon, usualMode),
    weaponId: item.id, targetCategory: target?.system?.category ?? "", damageType: weapon.damageType ?? "",
    targetStatuses: [...(target?.statuses ?? [])], targetUuid: target?.uuid ?? ""
  });
  const optionalEffects = await optionalEffectsField(optional);
  const powerNote = power ? powerAttackNote(power.item) : null;
  const options = await askAttackOptions(actor, item, {
    turn, attacksBefore, target, ruined, optionalEffects, powerNote, meleeOnly: Boolean(power),
    // Ace up the sleeve: offered while unused; with an empty deck it is the only card (step 69b3a).
    sleeveAce: cardFeatsHad?.sleeveAce ? { forced: !count.left } : null
  });
  if (!options) return;
  const { mode, ability } = options;

  // Fortune can buy a Boon or Bane before rolling (rule 3.9).
  const paid = await payDialogFortune(actor, options.data);
  if (!paid) return;
  // A power that is this attack pays its ember now (GAPS 331).
  if (power) {
    if (!(await payPowerEmber(actor, power.use, paid))) return;
    if (power.use.marksUsed) await power.item.update({ "system.usedOutside": true });
  }

  // Everything that changes the test.
  const automatic = actorTestModifiers(actor, ability);
  const banes = attackBanes({ weapon, mode, attacksBefore, onOwnTurn: turn.onOwnTurn, beyondRange: options.beyondRange, ruined, freeAttacks: freeAttacks(actor) });
  const conditions = attackConditions(actor, target, mode, ability, item);
  conditions.own.push(...tickedMods(optional, options.data));
  const fromConditions = totalModifiers([...conditions.own, ...conditions.target]);
  const { boons: boonCount, banes: baneCount, mode: diceRule } = tallyBoonsAndBanes({
    boonFlags: [options.boon, paid.boon, Boolean(power?.item.system.attackBoon)],
    baneFlags: [options.bane, paid.bane, automatic.encumberedBane, banes.multiple, banes.range, banes.ruin],
    counts: [fromConditions]
  });
  const abilityScore = actor.system.abilities[ability];
  const extraDr = weaponDr(weapon, options.oneHanded);
  const dr = modifiedDr(options.dr, extraDr + automatic.armourDr + fromConditions.dr);

  const roll = await new Roll(`${diceFormula(diceRule)} + @ability`, { ability: abilityScore }).evaluate();
  // Adrenaline Rush and Rattled count for this attack, then end (GAPS 80).
  await useUpNextTest(actor);
  // "Next roll only" buffs are used up (GAPS 235).
  await useUpNextRollBuffs(actor, ["attack"]);

  // Firing empties a weapon with Reload (GAPS 53). In combat, its
  // ammunition is rolled for when the combat ends (GAPS 39).
  if (mode === "shoot" && needsReload(weapon)) await item.update({ "system.loaded": false });
  if (mode === "shoot") await markFired(actor, item);

  // A deck draws its top card as you throw, and the card sets the damage
  // (Razor deck). It stays the card if Fortune rerolls the attack. A Joker
  // bites the thrower whatever the result (provisional, GAPS 321).
  // Ace up the sleeve replaces the draw, once per encounter (step 69b3a).
  const sleeve = Boolean(cardFeatsHad?.sleeveAce && (options.data.sleeveAce || !count.left));
  if (sleeve) await useSleeveAce(cardFeatsHad.sleeveAce);
  const drawn = sleeve ? SLEEVE_ACE : deck ? await drawFromDeck(item) : null;
  // Wild card: a Joker may be named as any other card, and then does not bite.
  const named = drawn && isJoker(drawn) && cardFeatsHad.wildCard ? await askWildCard() : "";
  const card = named || drawn;
  const bite = card && isJoker(card) ? await jokerBite(actor) : null;
  const cardLabel = named ? i18n.format("VARBORG.Cards.NamedJoker", { card: cardName(named) }) : card ? cardName(card) : "";
  const cardDieUsed = card ? cardDie(card, { courtCards: cardFeatsHad.courtCards }) : "";
  // The blue knave and Marked suit: what the card does on a hit, as notes.
  const hitNotes = card ? cardHitEffects(card, cardFeatsHad).map(key => i18n.format("VARBORG.Cards.OnHit", { text: i18n.localize(`VARBORG.Cards.Effect.${key}`) })) : [];

  // Action and reaction pips, and the count for the multiple-attack Bane.
  let pipNote = null;
  // A power that is this attack spends the power's actions (GAPS 331).
  if (power) {
    pipNote = await spendPowerActions(turn, power.use);
    if (turn.combatant && countsAsTurnAttack(turn.onOwnTurn)) await turn.combatant.recordAttack();
  }
  // A thrall's attack: the thrall's own actions pay, but it counts toward
  // the Gravecaller's multiple-attack Bane (GAPS 213).
  else if (turn.combatant && !spendPips) {
    if (countsAsTurnAttack(turn.onOwnTurn)) await turn.combatant.recordAttack();
  } else if (turn.combatant) {
    const kind = turn.onOwnTurn ? "actions" : "reactions";
    const left = kind === "actions" ? turn.combatant.actionsLeft : turn.combatant.reactionsLeft;
    if (left < 1) ui.notifications.warn(i18n.localize(turn.onOwnTurn ? "VARBORG.Attack.NoActions" : "VARBORG.Attack.NoReaction"));
    await turn.combatant.adjustPips(kind, -1);
    if (countsAsTurnAttack(turn.onOwnTurn)) await turn.combatant.recordAttack();
    pipNote = i18n.localize(turn.onOwnTurn ? "VARBORG.Attack.UsedAction" : "VARBORG.Attack.UsedReaction");
  }

  const abilityLabel = i18n.localize(`VARBORG.Ability.${ability}`);
  const title = i18n.format("VARBORG.Attack.CardTitle", { name: power ? `${power.item.name}: ${item.name}` : item.name });
  const notes = [
    powerNote,
    power ? emberNote(power.use, Boolean(turn.combatant)) : null,
    card ? i18n.format("VARBORG.Cards.Drew", { card: cardLabel, die: cardDieUsed, left: deckCount(item).left }) : null,
    sleeve ? i18n.localize("VARBORG.Cards.SleeveAceUsed") : null,
    bite?.line,
    ...hitNotes,
    extraDr ? drNote(weapon, options.oneHanded) : null,
    automatic.armourDr ? i18n.format("VARBORG.Attack.ArmourNote", { armour: signed(automatic.armourDr), name: automatic.armourName }) : null,
    automatic.encumberedBane ? i18n.localize("VARBORG.Test.EncumberedBane") : null,
    banes.multiple ? i18n.format("VARBORG.Attack.MultipleBane", { count: attacksBefore + 1 }) : null,
    banes.range ? i18n.format("VARBORG.Attack.RangeBane", { feet: attackDistance(weapon, mode) }) : null,
    banes.ruin ? i18n.localize("VARBORG.Attack.RuinBane") : null,
    ...conditionNotes(conditions.own),
    ...conditionNotes(conditions.target, target?.name),
    several ? i18n.localize("VARBORG.Attack.SeveralConditions") : null,
    paid.note
  ].filter(Boolean);

  // Everything the card needs that Fortune cannot change.
  // An item effect can replace the weapon's dice (Couched Lance, step 50c).
  const setDamage = conditions.own.findLast(mod => mod.setDamage)?.setDamage;
  const weaponDie = card ? cardDieUsed : weapon.damage;
  const formula = setDamage || damageFormula(weaponDie, options.beyondRange);
  const foe = fightsAsFoe(target) ? target : null;
  const inputs = {
    formula: `${diceFormula(diceRule)} + @ability`,
    rollData: { ability: abilityScore },
    diceRule, abilityScore, dr,
    // Extra damage from item effects (step 49e), such as "d8 + 2".
    damageFormula: isDamageFormula(formula) ? withExtraDamage(formula, conditions.own) : null,
    // A power's maximum weapon damage (Colossal smash, GAPS 331).
    maximumDamage: Boolean(power?.item.system.maximumDamage),
    // Extra damage only on a Triumph, added after doubling (Holy smite, step 51a).
    triumphDamage: triumphDamage(conditions.own),
    weaponDamage: weaponDie,
    // The weapon's damage type, for the foe's resistances (step 52a).
    damageType: weapon.damageType ?? "",
    // A melee hit, for the foe's retaliation passives (step 52b).
    melee: mode === "melee",
    // The weapon's tags, for the foe's resists by weapon (step 52c).
    weaponTags: weaponTags(weapon, mode),
    ruinedBefore: ruined,
    // Characters defend instead, so only a foe or no target gets Inflict damage.
    inflicts: target?.type !== "character",
    foe: foe ? { uuid: foe.uuid, name: foe.name, armourBefore: foe.system.armour } : null,
    // Several targets: one button each (playtest feedback).
    area: several,
    // The conditions a deck attack's card gives its one target (step 69b3c).
    // A power that is this attack: its outcome effects follow the result (GAPS 331).
    outcomes: power ? outcomeInputs(actor, power.item)
      : card && !several ? cardAttackOutcomes(actor, item, cardOutcomeEntries(cardHitEffects(card, cardFeatsHad))) : null,
    areaDamageType: weapon.damageType ?? "",
    attackName: item.name,
    context: {
      title,
      how: i18n.format("VARBORG.Attack.How", { mode: i18n.localize(`VARBORG.Weapon.Kind.${mode}`), ability: abilityLabel }),
      target: targets.length ? i18n.format("VARBORG.Attack.Against", { name: targets.map(other => other.name).join(", ") }) : null,
      modeLabel: modeLabel(diceRule, boonCount, baneCount),
      ability: signed(abilityScore),
      abilityLabel,
      drNote: dr !== options.dr ? i18n.format("VARBORG.Attack.DRFrom", { dr: options.dr }) : null,
      notes,
      // A deck never needs retrieving: the next card is drawn.
      thrownNote: mode === "throw" && !deck ? i18n.localize("VARBORG.Attack.Retrieve") : null,
      pipNote
    }
  };

  const data = newFortuneData(CARD.ATTACK, actor, inputs, { dice: diceOf(roll), damage: null, maximized: false }, foe?.uuid ?? null);
  const { content, rolls } = await settleAttackCard(actor, data);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: title,
    content,
    rolls: [roll, ...(bite ? [bite.roll] : []), ...rolls],
    sound: CONFIG.sounds.dice,
    flags: withAnimation(fortuneFlags(data), attackAnimation(data.state.tier), { ranged: mode !== "melee" })
  });
  // Holy smite: a Triumph with extra light damage lights the weapon up (GAPS 330).
  if (data.state.tier === "triumph" && triumphGlows(conditions.own)) await startGlow(actor, item);
  // A poisoned weapon: its next hit poisons the creatures hit (GAPS 283).
  if (weaponCoat(item) && attackOutcome(data.state.tier).hit) await poisonFromHit(actor, item, targets);
  return true;
}

/**
 * The Gravecaller's Thrall attack (GAPS 213): their thrall's weapon (d4),
 * made with Sanity at DR12, through the usual attack dialog and card. It
 * spends none of the Gravecaller's actions but counts toward their
 * multiple-attack Bane.
 * @param {Actor} actor  The Gravecaller.
 */
export async function rollThrallAttack(actor) {
  const { ownedThralls } = await import("../minions.mjs");
  const thrall = ownedThralls(actor)[0];
  const weapon = thrall?.items.find(item => item.type === "weapon") ?? null;
  const system = weapon ? weapon.toObject().system : { kind: "melee", damage: "d4", damageType: "slashing" };
  const item = {
    id: weapon?.id ?? "thrallAttack",
    name: `${thrall?.name ?? game.i18n.localize("VARBORG.Thrall.Name")}: ${weapon?.name ?? game.i18n.localize("VARBORG.Thrall.Attack")}`,
    type: "weapon",
    actor,
    _stats: {},
    system: { ...system, kind: "melee", thrown: 0, reload: 0, attackAbility: "sanity" },
    update: async () => null
  };
  return rollAttack(actor, item, { spendPips: false });
}

/**
 * Work the attack card out from its stored inputs, dice and damage: roll
 * what is missing (new dice after a Fortune reroll, damage on a new hit),
 * then make the character's Ruin and the foe's armour match the result,
 * taking back what an earlier result did (GAPS 103). Used for the first
 * card and after each Fortune use; registered with module/fortune.mjs.
 * @param {Actor} actor  The attacker.
 * @param {object} data  The card's Fortune data (changed in place).
 * @returns {Promise<{content: string, rolls: Roll[]}>} The new rolls.
 */
export async function settleAttackCard(actor, data) {
  const i18n = game.i18n;
  const { inputs, state, applied } = data;
  const rolls = [];
  if (!state.dice) {
    const roll = await new Roll(inputs.formula, inputs.rollData).evaluate();
    rolls.push(roll);
    state.dice = diceOf(roll);
  }
  const result = resolveTest({ dice: state.dice.map(die => die.value), mode: inputs.diceRule, ability: inputs.abilityScore, dr: inputs.dr, flipped: Boolean(state.flipped) });
  let tier = fortuneTier(result.tier, state.softened);
  // Field notes: Study the specimen cannot Ruin against a noted kind (GAPS 214).
  if (inputs.noRuin && tier === "ruin") tier = "failure";
  // Overcharge: a Success counts as a Triumph (GAPS 231).
  if (inputs.upgradeSuccess && tier === "success") tier = "triumph";
  state.tier = tier;
  // A power uses its own outcomes (rules 3.10).
  const power = inputs.power ?? null;
  const outcome = power ? powerCardOutcome(tier, inputs.damageTimes) : attackOutcome(tier);

  // Damage, on a hit. Fortune can make it the most the dice can show.
  // A power without damage dice deals none.
  const invalid = power ? Boolean(inputs.damageInvalid) : !inputs.damageFormula;
  let damage = null;
  if (outcome.hit && invalid) damage = { invalid: true, formula: inputs.weaponDamage };
  else if (outcome.hit && inputs.damageFormula) {
    if (state.damage === null) {
      const damageRoll = await new Roll(inputs.damageFormula).evaluate({ maximize: state.maximized || Boolean(inputs.maximumDamage) });
      rolls.push(damageRoll);
      state.damage = damageRoll.total;
      state.triumphExtra = null;
    }
    damage = {
      formula: inputs.damageFormula,
      rolled: state.damage,
      total: power ? powerDamage(state.damage, tier, inputs.damageTimes) : attackDamage(state.damage, tier),
      doubled: outcome.multiplier === 2,
      halved: outcome.multiplier === 0.5,
      // A power's own multiplier, such as Dead Man's Gamble's triple damage.
      times: [0, 0.5, 1, 2].includes(outcome.multiplier) ? null : outcome.multiplier,
      maximized: state.maximized || Boolean(inputs.maximumDamage)
    };
    // Holy smite: an extra die on a Triumph, after doubling (step 51a).
    if (!power && tier === "triumph" && inputs.triumphDamage) {
      if (state.triumphExtra === null || state.triumphExtra === undefined) {
        const extraRoll = await new Roll(inputs.triumphDamage).evaluate({ maximize: state.maximized });
        rolls.push(extraRoll);
        state.triumphExtra = extraRoll.total;
      }
      damage.extra = { formula: inputs.triumphDamage, value: state.triumphExtra, before: damage.total };
      damage.total += state.triumphExtra;
    }
  }

  // A power's damage chosen as healing (Lay on hands, GAPS 334): no
  // Inflict or Defend buttons, and the card calls it healing.
  if (damage && !damage.invalid && power && damageIsHealing(inputs.outcomes?.entries, tier, inputs.outcomes?.chosen)) damage.healing = true;

  // Cards thrown at several foes, each with its own damage (Deal the table,
  // Royal flush, step 69b3b): one roll per foe, kept through Fortune.
  const perTarget = {};
  if (outcome.hit && inputs.perTarget) {
    if (!state.perTarget) {
      state.perTarget = [];
      for (const entry of inputs.perTarget) {
        if (!entry.formula) { state.perTarget.push(0); continue; }
        const perRoll = await new Roll(entry.formula).evaluate({ maximize: state.maximized });
        rolls.push(perRoll);
        state.perTarget.push(perRoll.total);
      }
    }
    inputs.perTarget.forEach((entry, i) => {
      if (entry.formula) perTarget[entry.uuid] = powerDamage(state.perTarget[i] ?? 0, tier, inputs.damageTimes);
    });
    damage = {
      formula: i18n.localize("VARBORG.Cards.PerTarget"),
      rolled: inputs.perTarget.filter(entry => entry.formula).map(entry => `${entry.name} ${entry.formula}`).join(", "),
      total: inputs.perTarget.filter(entry => entry.formula)
        .map(entry => i18n.format("VARBORG.Cards.DamageEach", { name: entry.name, total: perTarget[entry.uuid] })).join(", "),
      doubled: false,
      halved: false,
      maximized: state.maximized
    };
  }

  // A Ruin leaves you with Bane on attacks until you Recover (rules 3.4).
  const nowRuined = power ? Boolean(inputs.ruinedBefore) : ruinedAfterAttack(inputs.ruinedBefore, tier);
  if (nowRuined !== (applied.ruin ?? inputs.ruinedBefore)) await actor.update({ "system.attackRuin": nowRuined });
  applied.ruin = nowRuined;

  // A Triumph lowers the target foe's armour die by one (GAPS 12). If an
  // earlier Triumph lowered it and this result is not one, it goes back.
  let armour = null;
  const foe = inputs.foe ? await fromUuid(inputs.foe.uuid) : null;
  const from = inputs.foe?.armourBefore;
  if (outcome.lowerArmour && inputs.foe) {
    if (!from) armour = { text: i18n.format("VARBORG.Attack.NoArmourToLower", { name: inputs.foe.name }) };
    else {
      const to = stepDownArmourDie(from);
      const change = { name: inputs.foe.name, from: armourLabel(from), to: armourLabel(to) };
      if (!applied.armourLowered && foe?.isOwner) {
        await foe.update({ "system.armour": to });
        applied.armourLowered = true;
      }
      armour = applied.armourLowered
        ? { text: i18n.format("VARBORG.Attack.ArmourLowered", change) }
        : { button: i18n.format("VARBORG.Attack.LowerArmourButton", change), uuid: inputs.foe.uuid };
    }
  } else if (applied.armourLowered && foe) {
    await foe.update({ "system.armour": from });
    applied.armourLowered = false;
    armour = { text: i18n.format("VARBORG.Fortune.ArmourBack", { name: inputs.foe.name, die: armourLabel(from) }) };
  }

  // Several foes hit by one weapon attack: a Triumph lowers each one's armour.
  const areaArmour = !power && inputs.area ? await lowerAreaArmour(inputs.area.foes, outcome.lowerArmour, applied) : [];

  // A Sustained power starts when it takes effect.
  const sustainNote = power ? await applySustain(actor, data, tier) : null;
  // What the result gives its targets and user, following Fortune (GAPS 219).
  // A deck attack's card can give conditions too (step 69b3c).
  const given = power || inputs.outcomes ? await settleOutcomes(data, tier, { damage: damage && !damage.invalid ? damage.total : 0 }) : { lines: [], rolls: [] };
  rolls.push(...given.rolls);

  // Inflict damage on a foe. A Triumph's hit is soaked by the armour die
  // the foe had before the Triumph lowered it (GAPS 69).
  let inflict = null;
  // Damage that ignores armour (Sacred flame), unless armour counts on
  // this result (Assassinate's Failure, GAPS 356).
  const ignoresArmour = Boolean(inputs.ignoresArmour) && !(inputs.armourOnFailure && tier === "failure");
  // An area power or spell: one button per target, one damage (GAPS 141, 218).
  let area = null;
  if (damage && !damage.invalid && !damage.healing && inputs.area) {
    area = {
      hint: i18n.localize(power ? "VARBORG.Area.Hint" : "VARBORG.Attack.SeveralHint"),
      foes: inputs.area.foes.filter(target => !inputs.perTarget || target.uuid in perTarget).map(target => ({
        key: target.uuid,
        damage: perTarget[target.uuid] ?? damage.total,
        foeUuid: target.uuid,
        armour: ignoresArmour ? "" : target.armour,
        attack: inputs.attackName,
        // For the foe's immunities and resistances (step 52a).
        damageType: inputs.areaDamageType ?? "",
        // A spell's damage, for resists against spells (Aether Ward, step 52e);
        // a weapon's tags for a weapon attack on several foes.
        weaponTags: inputs.power?.kind === "spell" ? "spell,area" : inputs.power ? "area" : (inputs.weaponTags ?? []).join(","),
        melee: !power && Boolean(inputs.melee),
        triumph: !power && tier === "triumph",
        label: i18n.format("VARBORG.FoeDamage.InflictOn", { damage: perTarget[target.uuid] ?? damage.total, name: target.name })
      })),
      defenders: inputs.area.defenders.filter(target => !inputs.perTarget || target.uuid in perTarget).map(target => ({
        uuid: target.uuid,
        damage: perTarget[target.uuid] ?? damage.total,
        name: inputs.attackName,
        casterUuid: actor.uuid,
        damageType: inputs.areaDamageType ?? "",
        label: i18n.format("VARBORG.Area.DefendAs", { name: target.name, damage: perTarget[target.uuid] ?? damage.total })
      }))
    };
  } else if (damage && !damage.invalid && !damage.healing && inputs.inflicts) {
    inflict = {
      damage: damage.total,
      foeUuid: inputs.foe?.uuid ?? "",
      armour: ignoresArmour ? "" : from ?? "",
      attack: inputs.attackName,
      // For the foe's immunities and resistances (step 52a): the weapon's,
      // power's or spell's damage type.
      damageType: inputs.damageType ?? inputs.areaDamageType ?? "",
      melee: Boolean(inputs.melee),
      // A Triumph's hit, for Undying ("anything but … an attack Triumph", step 52h).
      triumph: tier === "triumph",
      weaponTags: inputs.power?.kind === "spell" ? "spell" : (inputs.weaponTags ?? []).join(","),
      label: inputs.foe
        ? i18n.format("VARBORG.FoeDamage.InflictOn", { damage: damage.total, name: inputs.foe.name })
        : i18n.format("VARBORG.FoeDamage.Inflict", { damage: damage.total })
    };
  }

  const content = await renderTemplate(CARD_TEMPLATE, {
    ...inputs.context,
    dice: state.dice,
    kept: result.kept,
    total: result.total,
    dr: inputs.dr,
    tier,
    tierLabel: i18n.localize(`VARBORG.Tier.${tier}`),
    outcomeText: power ? powerOutcomeText(power, tier) : i18n.localize(`VARBORG.Attack.Outcome.${tier}`),
    tierOutcomes: power ? powerOutcomeLines(power, tier) : null,
    description: power?.description || null,
    // A single-target card can be pointed at another foe (player feedback).
    retarget: !inputs.area,
    sustainNote,
    outcomeLines: given.lines,
    // A spell's Ruin: the Shadowblight table (rules 3.11, module/shadowblight.mjs).
    shadowblight: power?.kind === "spell" && tier === "ruin" ? { actorUuid: actor.uuid } : null,
    naturalNote: naturalNote(result),
    damage,
    inflict,
    area,
    armour,
    areaArmour,
    ruinNote: nowRuined && !inputs.ruinedBefore ? i18n.localize("VARBORG.Attack.RuinedNow") : null,
    // Powers are not weapon attacks: no maximum damage (GAPS 119).
    fortune: await fortuneSection(data, {
      tier, natural: result.natural, damage: Boolean(damage && !damage.invalid), maximized: state.maximized || Boolean(inputs.maximumDamage), attack: !power
    })
  });
  return { content, rolls };
}

/**
 * A weapon attack on several foes: a Triumph lowers each foe's armour die
 * by one (GAPS 12), and a later result that is not a Triumph puts it back.
 * Foes this user cannot change are left for the Dark Master, with a line.
 * @param {{uuid: string, name: string, armour: string}[]} foes  Armour as before the attack.
 * @param {boolean} lower     Whether the result lowers armour.
 * @param {object} applied    The card's applied record (changed in place).
 * @returns {Promise<string[]>} Card lines.
 */
async function lowerAreaArmour(foes, lower, applied) {
  const i18n = game.i18n;
  applied.areaArmour ??= {};
  const lines = [];
  for (const entry of foes) {
    const foe = await fromUuid(entry.uuid);
    const done = Boolean(applied.areaArmour[entry.uuid]);
    if (lower) {
      if (!entry.armour) {
        lines.push(i18n.format("VARBORG.Attack.NoArmourToLower", { name: entry.name }));
        continue;
      }
      const change = { name: entry.name, from: armourLabel(entry.armour), to: armourLabel(stepDownArmourDie(entry.armour)) };
      if (!done && foe?.isOwner) {
        await foe.update({ "system.armour": stepDownArmourDie(entry.armour) });
        applied.areaArmour[entry.uuid] = true;
      }
      lines.push(i18n.format(applied.areaArmour[entry.uuid] ? "VARBORG.Attack.ArmourLowered" : "VARBORG.Attack.ArmourToLower", change));
    } else if (done && foe) {
      await foe.update({ "system.armour": entry.armour });
      applied.areaArmour[entry.uuid] = false;
      lines.push(i18n.format("VARBORG.Fortune.ArmourBack", { name: entry.name, die: armourLabel(entry.armour) }));
    }
  }
  return lines;
}

/**
 * The conditions on this attack: the attacker's own, and the target's Foe
 * lines when the target is a foe (rules 3.13). Injuries count by the
 * ability used (GAPS 88). The attacker's item effects count with their own
 * conditions (PLAN step 49c).
 * @returns {{own: object[], target: object[]}}
 */
function attackConditions(actor, target, mode, ability, item) {
  const own = conditionsOf(actor);
  const against = fightsAsFoe(target) ? conditionsOf(target) : null;
  // The weapon's tags and item (the chosen weapon) and the target's category (step 49h).
  const effectContext = {
    roll: "attack", ability, weapon: weaponTags(item.system, mode),
    weaponId: item.id, targetCategory: target?.system?.category ?? "", damageType: item.system.damageType ?? "",
    // The target's conditions (Hit 'em where it hurts, step 51a), and who it is (step 51e).
    targetStatuses: [...(target?.statuses ?? [])], targetUuid: target?.uuid ?? ""
  };
  return {
    // Unbroken: Frightened gives no Bane on attacks (step 50f).
    own: [...attackerConditions(actor.system.statBonuses?.frightenedAttackIgnored?.set > 0
      ? new Set([...own.conditions].filter(id => id !== "frightened")) : own.conditions, own.fatigue, ability), ...itemRollMods(actor, effectContext)],
    target: against ? attackTargetConditions(against.conditions, against.fatigue, mode) : []
  };
}

/**
 * The attack dialog. Returns the chosen options, or null if it was closed.
 * @returns {Promise<{mode: string, ability: string, oneHanded: boolean, beyondRange: boolean,
 *   dr: number, boon: boolean, bane: boolean, data: object}|null>}  data is the whole form.
 */
async function askAttackOptions(actor, item, { turn, attacksBefore, target, ruined, optionalEffects = "", sleeveAce = null, powerNote = null, meleeOnly = false }) {
  const i18n = game.i18n;
  // After the owner's feats: Brawler, Long shot (step 50a3).
  const weapon = effectiveWeapon(item);
  // A power that is a melee attack attacks in melee only (GAPS 331).
  const modes = meleeOnly ? ["melee"] : attackModes(weapon);
  // Finesse gives the same choice whichever way you attack.
  const abilities = attackAbilities(weapon, modes[0]);
  const distances = modes
    .map(mode => ({ mode, feet: attackDistance(weapon, mode) }))
    .filter(d => d.feet > 0)
    .map(d => i18n.format("VARBORG.Attack.DistanceOf", { mode: i18n.localize(`VARBORG.Weapon.Kind.${d.mode}`), feet: d.feet }));

  // Would the next attack have the multiple-attack Bane? Shown up front.
  const multiple = attackBanes({ weapon, mode: modes[0], attacksBefore, onOwnTurn: turn.onOwnTurn, freeAttacks: freeAttacks(actor) }).multiple;
  let turnNote = null;
  if (turn.combatant) {
    turnNote = turn.onOwnTurn
      ? i18n.format("VARBORG.Attack.TurnNote", { count: attacksBefore })
      : i18n.localize("VARBORG.Attack.ReactionNote");
  }

  // For the usual way of attacking; the card shows the final numbers.
  const conditions = attackConditions(actor, target, modes[0], abilities[0], item);

  const content = await renderTemplate(DIALOG_TEMPLATE, {
    powerNote,
    modes: modes.length > 1 ? modes.map(mode => ({ value: mode, label: `VARBORG.Weapon.Kind.${mode}` })) : null,
    abilities: abilities.length > 1 ? abilities.map(a => ({ value: a, label: `VARBORG.Ability.${a}` })) : null,
    // With two ways of attacking, "as usual" picks the ability that way normally uses.
    usualAbility: modes.length > 1 ? i18n.format("VARBORG.Attack.UsualAbility", {
      list: modes.map(mode => `${i18n.localize(`VARBORG.Weapon.Kind.${mode}`)} ${i18n.localize(`VARBORG.Ability.${attackAbilities(weapon, mode)[0]}`)}`).join(", ")
    }) : null,
    versatile: weapon.versatile,
    // Held in one hand on the Equipment tab: ticked to start with (GAPS 287).
    oneHandedHeld: weapon.versatile && ["left", "right"].includes(item.system.place),
    distance: distances.length ? distances.join(", ") : null,
    drs: DR_TABLE.map(dr => ({
      value: dr,
      label: i18n.format("VARBORG.Test.DROption", { dr, name: i18n.localize(`VARBORG.DR.${dr}`) }),
      selected: dr === ATTACK_DR
    })),
    heavyNote: weapon.heavy ? i18n.localize("VARBORG.Attack.HeavyNote") : null,
    multipleNote: multiple ? i18n.localize(weapon.agile ? "VARBORG.Attack.MultipleNoteAgile" : "VARBORG.Attack.MultipleNote") : null,
    turnNote,
    ruinNote: ruined ? i18n.localize("VARBORG.Attack.RuinNote") : null,
    conditionNotes: [...conditionNotes(conditions.own), ...conditionNotes(conditions.target, target?.name)],
    reminders: [...reminderNotes(actor, "attack"), ...itemReminderNotes(actor, { roll: "attack", ability: abilities[0], weapon: weaponTags(weapon, modes[0]), weaponId: item.id, damageType: weapon.damageType ?? "" })],
    optionalEffects,
    sleeveAce,
    target: target ? i18n.format("VARBORG.Attack.Against", { name: target.name }) : i18n.localize("VARBORG.Attack.NoTarget"),
    fortuneFields: await fortuneFields(actor, "attack")
  });

  const data = await rollInput({
    classes: VB_DIALOG_CLASSES,
    window: { title: i18n.format("VARBORG.Attack.DialogTitle", { name: item.name }) },
    content,
    ok: { label: "VARBORG.Attack.Roll", icon: "fa-solid fa-khanda" },
    rejectClose: false
  });
  if (!data) return null;

  const mode = modes.includes(data.mode) ? data.mode : modes[0];
  // Without Finesse (or left "as usual") the way of attacking decides the ability.
  const choices = attackAbilities(weapon, mode);
  const ability = choices.includes(data.ability) ? data.ability : choices[0];
  return {
    mode,
    ability,
    oneHanded: Boolean(weapon.versatile && data.oneHanded),
    beyondRange: Boolean(data.beyondRange),
    dr: Number(data.dr),
    boon: Boolean(data.boon),
    bane: Boolean(data.bane),
    data
  };
}

/**
 * The Recover button: end an attack Ruin. In combat it must be your own
 * turn, and it spends one action (rules 3.4, GAPS 17 and 63).
 * @param {Actor} actor  The ruined character.
 */
export async function recoverFromRuin(actor) {
  const i18n = game.i18n;
  if (!actor.system.attackRuin) return;
  const turn = turnState(actor);
  const cost = recoverCost({ inCombat: Boolean(turn.combatant), onOwnTurn: turn.onOwnTurn });
  if (!cost.allowed) {
    ui.notifications.warn(i18n.localize("VARBORG.Attack.RecoverNotYourTurn"));
    return;
  }
  if (cost.actions) {
    if (turn.combatant.actionsLeft < cost.actions) ui.notifications.warn(i18n.localize("VARBORG.Attack.RecoverNoActions"));
    await turn.combatant.adjustPips("actions", -cost.actions);
  }
  await actor.update({ "system.attackRuin": false });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="var-borg-card"><p>${i18n.format("VARBORG.Attack.Recovered", { name: actor.name })}</p>`
      + (cost.actions ? `<p class="modifier">${i18n.localize("VARBORG.Attack.UsedAction")}</p>` : "")
      + "</div>"
  });
}

/**
 * The chat card's "Lower armour" button, for the Dark Master when the
 * attacker could not change the foe. Hooked to renderChatMessageHTML.
 */
export function addAttackCardListeners(message, html) {
  addRetargetListener(message, html);
  const button = html.querySelector("button[data-action='lowerArmour']");
  if (!button) return;
  // Cards from before Fortune remember it in their own flag.
  const lowered = message.getFlag(SYSTEM, "fortune")?.applied?.armourLowered ?? message.getFlag(SYSTEM, "armourLowered");
  if (lowered) {
    button.disabled = true;
    return;
  }
  button.addEventListener("click", async () => {
    const foe = await fromUuid(button.dataset.uuid);
    if (!foe?.isOwner) {
      ui.notifications.warn(game.i18n.localize("VARBORG.Attack.GMOnly"));
      return;
    }
    button.disabled = true;
    await foe.update({ "system.armour": stepDownArmourDie(foe.system.armour) });
    // Fortune reads this to put the armour back if a reroll loses the Triumph.
    await message.update({ [`flags.${SYSTEM}.armourLowered`]: true, [`flags.${SYSTEM}.fortune.applied.armourLowered`]: true });
  });
}

/**
 * The retarget button (player feedback): only the card's owner and the
 * Dark Master see it, and only until damage is inflicted.
 */
function addRetargetListener(message, html) {
  const button = html.querySelector("button[data-action='retargetAttack']");
  if (!button) return;
  if (!message.isOwner || message.getFlag(SYSTEM, "damageInflicted")) {
    button.remove();
    return;
  }
  button.addEventListener("click", async () => {
    button.disabled = true;
    const done = await retargetAttack(message);
    if (!done) button.disabled = false;
  });
}

/**
 * Point an attack card at the foe targeted now (player feedback). The roll
 * stays the same: the DR and the old target's condition notes are not
 * worked out again. A Triumph's lowered armour moves to the new foe.
 * @param {ChatMessage} message  An attack card.
 * @returns {Promise<boolean>} Whether the card changed.
 */
export async function retargetAttack(message) {
  const i18n = game.i18n;
  const data = foundry.utils.deepClone(message.getFlag(SYSTEM, "fortune"));
  if (!data || data.card !== CARD.ATTACK || data.inputs.area) return false;
  if (message.getFlag(SYSTEM, "damageInflicted")) return false;
  const target = [...game.user.targets][0]?.actor ?? null;
  if (!fightsAsFoe(target)) {
    ui.notifications.warn(i18n.localize("VARBORG.Attack.RetargetNone"));
    return false;
  }
  if (target.uuid === data.inputs.foe?.uuid) return false;

  // A Triumph already lowered the old foe's armour: it goes back first.
  const lowered = data.applied.armourLowered || message.getFlag(SYSTEM, "armourLowered");
  if (lowered && data.inputs.foe) {
    const old = await fromUuid(data.inputs.foe.uuid);
    if (old && !old.isOwner) {
      ui.notifications.warn(i18n.localize("VARBORG.Attack.GMOnly"));
      return false;
    }
    if (old) await old.update({ "system.armour": data.inputs.foe.armourBefore });
  }
  data.applied.armourLowered = false;

  data.inputs.foe = { uuid: target.uuid, name: target.name, armourBefore: target.system.armour };
  data.foeUuid = target.uuid;
  data.inputs.inflicts = true;
  data.inputs.context.target = i18n.format("VARBORG.Attack.Against", { name: target.name });
  data.inputs.context.retargetNote = i18n.format("VARBORG.Attack.Retargeted", { name: target.name });

  const actor = await fromUuid(data.actorUuid);
  if (!actor) return false;
  const { content, rolls } = await settleAttackCard(actor, data);
  await message.update({
    content,
    rolls: [...message.rolls, ...rolls].map(roll => roll.toJSON()),
    [`flags.${SYSTEM}.armourLowered`]: false,
    [`flags.${SYSTEM}.fortune`]: data
  });
  return true;
}

/** "d2", or "none" for no armour. */
function armourLabel(die) {
  return game.i18n.localize(`VARBORG.Foe.Armour.${die || "none"}`);
}

/** "+2 DR: Heavy" or "+2 DR: Versatile, one-handed", or both. */
function drNote(weapon, oneHanded) {
  const i18n = game.i18n;
  const parts = [];
  if (weapon.heavy) parts.push(i18n.localize("VARBORG.Attack.HeavyDR"));
  if (weapon.versatile && oneHanded) parts.push(i18n.localize("VARBORG.Attack.OneHandedDR"));
  return parts.join(" · ");
}

/**
 * The line saying what a power that is a melee attack adds (GAPS 331),
 * such as "Colossal smash: Boon, maximum weapon damage."
 * @param {Item} power
 * @returns {string}
 */
function powerAttackNote(power) {
  const i18n = game.i18n;
  const parts = [
    power.system.attackBoon ? i18n.localize("VARBORG.Power.AttackNoteBoon") : null,
    power.system.maximumDamage ? i18n.localize("VARBORG.Power.AttackNoteMaximum") : null
  ].filter(Boolean);
  return parts.length ? i18n.format("VARBORG.Power.AttackNote", { name: power.name, parts: parts.join(", ") }) : power.name;
}
