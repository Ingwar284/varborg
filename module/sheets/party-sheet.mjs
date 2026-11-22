/**
 * The party sheet (ApplicationV2, PLAN step 91): the party's name and
 * picture, and tabs.
 * - Overview: one row per member with their key numbers (HP, Wounds,
 *   Fortune, silver, the five abilities, conditions), and under each their
 *   minions and vehicles. Click a name or picture to open that sheet.
 *   Above them, rolls for everyone: Test for everyone and Chance die for
 *   everyone (module/party-rolls.mjs), and for the Dark Master the usual
 *   Rest and New day windows (module/rest.mjs, module/days.mjs), and
 *   Unload and Gather for the party token on the viewed scene
 *   (module/party-token.mjs).
 * - Notes: what the party is up to.
 * More tabs (a stash, a base) can be added to PARTS and TABS later.
 *
 * The Dark Master adds a character by dragging it onto the sheet, and takes
 * one out with the cross on its row. Players of the members may look.
 */

import { addToParty, removeFromParty, memberSummary } from "../party.mjs";
import { canCutOut, cutOutTokenAction } from "../cutout-dialog.mjs";
import { activatePortraitDrag } from "../portrait-drag.mjs";
import { rollPartyTest, rollPartyChance } from "../party-rolls.mjs";
import { rest } from "../rest.mjs";
import { newDay } from "../days.mjs";
import { unloadParty, gatherParty } from "../party-token.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const TEMPLATES = "systems/var-borg/templates/actor";

export default class PartySheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "foe", "party"],
    position: { width: 720, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      cutOutToken: cutOutTokenAction,
      openActor: PartySheet.#onOpenActor,
      removeMember: PartySheet.#onRemoveMember,
      partyTest: PartySheet.#onPartyTest,
      partyChance: PartySheet.#onPartyChance,
      partyRest: PartySheet.#onRest,
      partyNewDay: PartySheet.#onNewDay,
      partyUnload: PartySheet.#onUnload,
      partyGather: PartySheet.#onGather
    }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/party-header.hbs` },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    overview: { template: `${TEMPLATES}/party-overview.hbs`, scrollable: [""] },
    notes: { template: `${TEMPLATES}/party-notes.hbs`, scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "overview", icon: "fa-solid fa-users" },
        { id: "notes", icon: "fa-solid fa-feather" }
      ],
      initial: "overview",
      labelPrefix: "VARBORG.Party.Tab"
    }
  };

  /** @override */
  /** The portrait's art can be dragged into place (module/portrait-drag.mjs). */
  async _onRender(context, options) {
    await super._onRender(context, options);
    activatePortraitDrag(this);
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    context.actor = actor;
    context.system = actor.system;
    context.isGM = game.user.isGM;
    context.editable = this.isEditable;
    context.members = actor.system.memberActors.map(memberSummary);
    context.canCutOut = this.isEditable && canCutOut(this.actor);
    return context;
  }

  /** A character dropped on the sheet joins the party (Dark Master only). */
  async _onDropActor(event, actor) {
    return addToParty(this.document, actor);
  }

  /** The party holds no items yet (a stash may come later). */
  async _onDropItem(event, item) {
    return null;
  }

  /** A name or picture opens that actor's sheet. */
  static #onOpenActor(event, target) {
    const id = target.closest("[data-actor-id]")?.dataset.actorId;
    game.actors.get(id)?.sheet.render(true);
  }

  /** The cross on a member's row takes them out of the party. */
  static #onRemoveMember(event, target) {
    const id = target.closest("[data-actor-id]")?.dataset.actorId;
    if (id) removeFromParty(this.document, id);
  }

  /** Test for everyone: one ability and DR, one card. */
  static #onPartyTest(event, target) {
    rollPartyTest(this.document);
  }

  /** Chance die for everyone. */
  static #onPartyChance(event, target) {
    rollPartyChance(this.document);
  }

  /** The Dark Master's Rest window, as from the table panel. */
  static #onRest(event, target) {
    rest();
  }

  /** The Dark Master's New day window, as from the table panel. */
  static #onNewDay(event, target) {
    newDay();
  }

  /** Unload the party around its token on the viewed scene. */
  static #onUnload(event, target) {
    unloadParty(this.document);
  }

  /** Gather the party back into its token on the viewed scene. */
  static #onGather(event, target) {
    gatherParty(this.document);
  }
}
