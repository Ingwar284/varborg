/**
 * The chest sheet (ApplicationV2): the chest's name, its silver and the
 * list of what is inside. Players open it by double clicking the chest's
 * token while standing next to it (module/chests.mjs), and drag items out
 * onto their own sheet, or from their sheet into the chest.
 *
 * Only the Dark Master can rename the chest, change its silver, edit or delete items in it, or drop new items in from the Items
 * sidebar or a compendium. The Dark Master also has a gem button in the
 * title bar that rolls treasure into the chest (module/treasure.mjs).
 * Players take the chest's silver with the Take the silver button, or part
 * of it with Take an amount, and an item with its Take button; anyone
 * can share the silver with Split evenly.
 */

import { onPostItem } from "../item-chat.mjs";
import { canCutOut, cutOutTokenAction } from "../cutout-dialog.mjs";
import { activatePortraitDrag } from "../portrait-drag.mjs";
import { canHold } from "../rules/chests.mjs";
import { splitChestSilver, takeItem, takeSilver, takeSomeSilver } from "../chests.mjs";
import { openTreasureDialog } from "../treasure.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const TEMPLATES = "systems/var-borg/templates/actor";

/** The buttons a player may use on a chest they do not own. */
const PLAYER_BUTTONS = ["takeSilver", "takeSomeSilver", "splitSilver", "takeItem", "postItem"]
  .map(action => `button[data-action="${action}"]`).join(", ");

export default class ChestSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "foe", "chest"],
    position: { width: 460, height: 560 },
    window: { resizable: true },
    form: { submitOnChange: true },
    // Players do not own chests, but may open one they stand next to.
    viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE,
    actions: {
      cutOutToken: cutOutTokenAction,
      postItem: onPostItem,
      editItem: ChestSheet.#onEditItem,
      deleteItem: ChestSheet.#onDeleteItem,
      rollTreasure: ChestSheet.#onRollTreasure,
      takeSilver: ChestSheet.#onTakeSilver,
      takeSomeSilver: ChestSheet.#onTakeSomeSilver,
      takeItem: ChestSheet.#onTakeItem,
      splitSilver: ChestSheet.#onSplitSilver
    }
  };

  static PARTS = {
    main: { template: `${TEMPLATES}/chest-sheet.hbs`, scrollable: [""] }
  };

  /** @override */
  /** The portrait's art can be dragged into place (module/portrait-drag.mjs). */
  async _onRender(context, options) {
    await super._onRender(context, options);
    activatePortraitDrag(this);
  }

  /**
   * Players do not own the chest, so Foundry greys out every button on it.
   * The buttons a player may use stay live: the Dark Master's Foundry makes
   * the change for them (module/chests.mjs).
   * @override
   */
  _toggleDisabled(disabled) {
    super._toggleDisabled(disabled);
    if (!disabled) return;
    for (const button of this.element.querySelectorAll(PLAYER_BUTTONS)) button.disabled = false;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    context.actor = actor;
    context.system = actor.system;
    context.isGM = game.user.isGM;
    context.silver = actor.system.silver ?? 0;
    context.contents = actor.items.contents
      .toSorted((a, b) => a.sort - b.sort)
      .map(item => ({
        item,
        typeLabel: `TYPES.Item.${item.type}`,
        quantity: item.system.quantity > 1 ? item.system.quantity : null
      }));
    context.canCutOut = this.isEditable && canCutOut(this.actor);
    return context;
  }

  /** The Dark Master's Roll treasure button in the title bar, before the menu and close buttons. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    if (game.user.isGM) {
      const label = game.i18n.localize("VARBORG.Treasure.ChestButton");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "header-control icon fa-solid fa-gem";
      button.dataset.action = "rollTreasure";
      button.dataset.tooltip = label;
      button.setAttribute("aria-label", label);
      const before = frame.querySelector(".window-header [data-action=toggleControls]")
        ?? frame.querySelector(".window-header [data-action=close]");
      if (before) before.before(button);
      else frame.querySelector(".window-header")?.append(button);
    }
    return frame;
  }

  /** Anyone who has the chest open may drop items on it. */
  _canDragDrop(selector) {
    return true;
  }

  /**
   * An item from the Items sidebar or a compendium (not from an actor: those
   * are moved in module/chests.mjs). Only the Dark Master adds new items.
   * @override
   */
  async _onDropItem(event, item) {
    if (this.document.uuid === item.parent?.uuid) {
      return this.document.isOwner ? super._onDropItem(event, item) : null;
    }
    if (!canHold(item.type)) {
      ui.notifications.warn(game.i18n.format("VARBORG.Chest.CannotHold", { item: item.name }));
      return null;
    }
    if (!this.document.isOwner) {
      ui.notifications.warn(game.i18n.localize("VARBORG.Chest.OnlyGMAdds"));
      return null;
    }
    return super._onDropItem(event, item);
  }

  /** Actors cannot be put in a chest. */
  async _onDropActor(event, actor) {
    return null;
  }

  /** The pencil button opens the item's own sheet. */
  static #onEditItem(event, button) {
    this.#itemFor(button)?.sheet.render(true);
  }

  /** The bin button asks first, then deletes the item. */
  static async #onDeleteItem(event, button) {
    await this.#itemFor(button)?.deleteDialog();
  }

  /** The gem button: roll treasure into this chest. */
  static #onRollTreasure(event, button) {
    openTreasureDialog({ chest: this.document });
  }

  /** A player takes the chest's silver. */
  static #onTakeSilver(event, button) {
    takeSilver(this.document);
  }

  /** A player takes an amount of the chest's silver, asked in a dialog. */
  static #onTakeSomeSilver(event, button) {
    takeSomeSilver(this.document);
  }

  /** A player's Take button on an item: it goes to their token next to the chest. */
  static #onTakeItem(event, button) {
    takeItem(this.document, this.#itemFor(button));
  }

  /** Split evenly: the silver goes to the characters of the players logged in. */
  static #onSplitSilver(event, button) {
    splitChestSilver(this.document);
  }

  /** The item a button in the list belongs to. */
  #itemFor(element) {
    return this.document.items.get(element.closest("[data-item-id]")?.dataset.itemId);
  }
}
