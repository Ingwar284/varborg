/**
 * The NPC sheet (ApplicationV2, step 95). It is the foe sheet (step 95c,
 * GAPS 346) with the NPC's own parts added:
 * - its description, personality traits, physical mark and idiosyncrasy
 *   (GAPS 343), each with a dice button that rolls it on its rules 2.7
 *   table (step 95a);
 * - the affinity bar (step 95b, GAPS 344): the affinity towards the party,
 *   2 … 12, in its five bands; click a number to set it, or reroll the 2d6;
 * - the foe's statistics, attacks, gloom abilities, passives and loot, with
 *   all the foe sheet's buttons (step 95c). A foe dragged onto the sheet
 *   (from the Actors sidebar or a compendium) gives the NPC its
 *   statistics, attacks, gloom abilities and passives, in place of the
 *   NPC's own.
 *
 * Players who can see the NPC (Limited or Observer) see its name, art and
 * description only (GAPS 344).
 *
 * With Merchant ticked (step 95d, GAPS 345) the Loot section is the
 * Stock, with prices, and Silver the Purse; players next to its token open
 * its shop (module/merchant.mjs). The Dark Master sees the shop from the
 * title bar.
 */

import FoeSheet from "./foe-sheet.mjs";
import { rollDetail } from "../personality.mjs";
import { isLoot } from "../foe-loot.mjs";
import { showShop } from "../merchant.mjs";
import {
  NPC_DETAIL_FIELDS, NPC_CHANCE_FIELDS, AFFINITY_MIN, AFFINITY_MAX, AFFINITY_FORMULA, affinityBand,
  FOE_STAT_ITEM_TYPES, foeStatsUpdate
} from "../rules/npc.mjs";

const TEMPLATES = "systems/var-borg/templates/actor";

/** The label of each Details field (the character sheet's own). */
const DETAIL_LABELS = {
  personality: "VARBORG.Sheet.Personality",
  physicalMark: "VARBORG.Sheet.PhysicalMark",
  idiosyncrasy: "VARBORG.Sheet.Idiosyncrasy"
};

export default class NpcSheet extends FoeSheet {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "foe", "npc"],
    position: { width: 560, height: 700 },
    // Players with Limited permission see the name, art and description.
    viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED,
    actions: {
      rollDetail: NpcSheet.#onRollDetail,
      setAffinity: NpcSheet.#onSetAffinity,
      rerollAffinity: NpcSheet.#onRerollAffinity,
      openShop: NpcSheet.#onOpenShop
    }
  };

  static PARTS = {
    main: {
      template: `${TEMPLATES}/npc-sheet.hbs`,
      templates: [`${TEMPLATES}/item-description-row.hbs`, `${TEMPLATES}/foe-meta.hbs`, `${TEMPLATES}/foe-body.hbs`],
      scrollable: [""]
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    context.editable = this.isEditable;
    // Owners (the Dark Master) see everything; others the description only.
    context.showDetails = actor.isOwner;
    context.details = NPC_DETAIL_FIELDS.map(field => ({
      field,
      label: DETAIL_LABELS[field],
      value: actor.system.details[field],
      tooltip: NPC_CHANCE_FIELDS.includes(field) ? "VARBORG.Npc.RollChanceTooltip" : "VARBORG.Personality.RollTooltip"
    }));
    context.affinity = affinityContext(actor.system.affinity);
    // A merchant's loot is its stock, with prices, and its silver its purse (step 95d).
    context.merchant = actor.system.merchant;
    if (context.merchant) {
      context.lootText = {
        heading: "VARBORG.Merchant.Stock",
        hint: "VARBORG.Merchant.StockHint",
        silver: "VARBORG.Merchant.Purse",
        empty: "VARBORG.Merchant.NoStock",
        dropHint: "VARBORG.Merchant.StockDropHint"
      };
      for (const row of context.loot) {
        row.price = game.i18n.format("VARBORG.Chest.SilverAmount", { silver: row.item.system.price ?? 0 });
      }
    }
    return context;
  }

  /** The Dark Master's shop button in the title bar: see the shop as players do. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    if (game.user.isGM) {
      const label = game.i18n.localize("VARBORG.Merchant.OpenShop");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "header-control icon fa-solid fa-scale-balanced npc-shop-button";
      button.dataset.action = "openShop";
      button.dataset.tooltip = label;
      button.setAttribute("aria-label", label);
      const before = frame.querySelector(".window-header [data-action=toggleControls]")
        ?? frame.querySelector(".window-header [data-action=close]");
      if (before) before.before(button);
      else frame.querySelector(".window-header")?.append(button);
    }
    return frame;
  }

  /** The shop button shows only on a merchant. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const button = this.window?.header?.querySelector(".npc-shop-button");
    if (button) button.hidden = !this.document.system.merchant;
  }

  /**
   * A foe dropped on the sheet gives the NPC its statistics, attacks, gloom
   * abilities and passives (GAPS 346), after asking. Other actors are
   * ignored.
   */
  async _onDropActor(event, actor) {
    if (actor?.type !== "foe" || !this.isEditable) return null;
    const npc = this.document;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "VARBORG.Npc.FromFoe.Title" },
      content: `<p>${foundry.utils.escapeHTML(game.i18n.format("VARBORG.Npc.FromFoe.Confirm", { foe: actor.name, name: npc.name }))}</p>`
    });
    if (!confirmed) return null;

    // The NPC's own attacks, gloom abilities and passives go; its loot stays.
    const isStatItem = item => FOE_STAT_ITEM_TYPES.includes(item.type) && !isLoot(item);
    const old = npc.items.filter(isStatItem).map(item => item.id);
    const fresh = actor.items.filter(isStatItem).map(item => {
      const data = item.toObject();
      delete data._id;
      return data;
    });
    await npc.update(foeStatsUpdate(actor.toObject().system));
    if (old.length) await npc.deleteEmbeddedDocuments("Item", old);
    if (fresh.length) await npc.createEmbeddedDocuments("Item", fresh);
    ui.notifications.info(game.i18n.format("VARBORG.Npc.FromFoe.Done", { foe: actor.name, name: npc.name }));
    return npc;
  }

  /** A number on the affinity bar: set the affinity to it. */
  static async #onSetAffinity(event, button) {
    const value = Number(button.dataset.value);
    if (!this.isEditable || value === this.document.system.affinity) return;
    await this.document.update({ "system.affinity": value });
  }

  /** The reroll button: a new 2d6, shown to the Dark Master only. */
  static async #onRerollAffinity(event, button) {
    if (!this.isEditable) return;
    const roll = await new Roll(AFFINITY_FORMULA).evaluate();
    const band = affinityBand(roll.total);
    const flavor = game.i18n.format("VARBORG.Npc.Affinity.RollFlavour", {
      band: game.i18n.localize(`VARBORG.Npc.Affinity.${band.key}`)
    });
    await roll.toMessage(
      { speaker: ChatMessage.getSpeaker({ actor: this.document }), flavor },
      { rollMode: CONST.DICE_ROLL_MODES.PRIVATE }
    );
    await this.document.update({ "system.affinity": roll.total });
  }

  /** The shop button: the shop, with the selected token's actor as the customer. */
  static #onOpenShop() {
    const merchant = this.document;
    const customer = canvas.tokens?.controlled.map(token => token.actor).find(actor => actor && actor !== merchant) ?? null;
    showShop(merchant, customer);
  }

  /** A dice button: roll that field on its table (shown to the Dark Master only). */
  static async #onRollDetail(event, button) {
    await rollDetail(this.document, button.dataset.field);
  }
}

/**
 * The affinity bar: one cell per number 2 … 12, coloured by its band, and
 * the current band's name and meaning.
 * @param {number} value
 */
function affinityContext(value) {
  const band = affinityBand(value);
  const cells = [];
  for (let n = AFFINITY_MIN; n <= AFFINITY_MAX; n++) {
    const cellBand = affinityBand(n);
    cells.push({ value: n, band: cellBand.key, current: n === value, tooltip: `VARBORG.Npc.Affinity.${cellBand.key}` });
  }
  return {
    value,
    band: band.key,
    label: `VARBORG.Npc.Affinity.${band.key}`,
    hint: `VARBORG.Npc.Affinity.${band.key}Hint`,
    cells
  };
}
