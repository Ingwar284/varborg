/**
 * NPC merchants (step 95d, GAPS 345).
 *
 * - An NPC with the Merchant box ticked is a merchant. Its loot is its
 *   stock and its silver its purse: both finite.
 * - A player whose token stands next to the merchant's token opens its
 *   shop by double clicking the merchant's token, as with a chest
 *   (module/chests.mjs). The Dark Master opens the NPC sheet instead, and
 *   can see the shop from the sheet's title bar.
 * - The shop shows the merchant, its purse and stock with what the
 *   customer pays for each, the customer's silver and what they could
 *   sell, with what the merchant pays. Buying, selling and Haggler are in
 *   module/trade.mjs (step 95e).
 *
 * The shop window redraws when the merchant or the customer changes.
 */

import { userTokens, tokensNextTo } from "./chests.mjs";
import { lootOf } from "./foe-loot.mjs";
import {
  buyItem, sellItem, haggle, canHaggle, haggleLine, buyPriceOf, sellPriceOf, sellableItems, stackOf, inUseLabel
} from "./trade.mjs";

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/** Is this actor a merchant NPC? */
export function isMerchant(actor) {
  return actor?.type === "npc" && actor.system.merchant === true;
}

/** Redraw open shops when their merchant or customer changes. */
export function registerMerchants() {
  const redraw = actor => {
    if (!actor) return;
    for (const app of foundry.applications.instances.values()) {
      if (app instanceof MerchantShop && app.rendered && app.involves(actor)) app.render();
    }
  };
  Hooks.on("updateActor", actor => redraw(actor));
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => redraw(item.parent));
  // A merchant who stops being one, or is deleted, closes its shop.
  Hooks.on("updateActor", actor => {
    if (actor.type === "npc" && !isMerchant(actor)) closeShops(actor);
  });
  Hooks.on("deleteActor", actor => closeShops(actor));
}

function closeShops(actor) {
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof MerchantShop && app.merchant === actor) app.close();
  }
}

/**
 * Open a merchant's shop from its token. A player's token must stand next
 * to it; that token's actor is the customer (the selected one first). The
 * Dark Master opens the shop with no customer, or the selected token's.
 * @param {TokenDocument} merchantToken
 */
export function openShop(merchantToken) {
  const merchant = merchantToken.actor;
  if (!isMerchant(merchant)) return;
  const i18n = game.i18n;
  let customer = null;
  if (game.user.isGM) {
    customer = canvas.tokens?.controlled.map(token => token.actor).find(actor => actor && actor !== merchant) ?? null;
  } else {
    const mine = userTokens(merchantToken.parent);
    if (!mine.length) {
      ui.notifications.warn(i18n.format("VARBORG.Merchant.NoToken", { name: merchant.name }));
      return;
    }
    const near = mine.find(token => tokensNextTo(token, merchantToken));
    if (!near) {
      ui.notifications.warn(i18n.format("VARBORG.Merchant.TooFar", { name: merchant.name }));
      return;
    }
    customer = near.actor;
  }
  showShop(merchant, customer);
}

/**
 * Show a merchant's shop for a customer, bringing an open one to the front.
 * @param {Actor} merchant
 * @param {Actor|null} customer
 */
export function showShop(merchant, customer) {
  const id = `var-borg-shop-${merchant.id}-${customer?.id ?? "none"}`;
  const open = foundry.applications.instances.get(id);
  if (open) {
    open.render({ force: true });
    open.bringToFront();
    return open;
  }
  const shop = new MerchantShop({ id, merchant, customer });
  shop.render({ force: true });
  return shop;
}

/** The shop window: the merchant's stock and purse, and the customer's silver. */
export class MerchantShop extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["var-borg", "themed", "theme-light", "merchant-shop"],
    window: { icon: "fa-solid fa-scale-balanced", resizable: true },
    position: { width: 480, height: 640 },
    actions: {
      buy: MerchantShop.#onBuy,
      sell: MerchantShop.#onSell,
      haggle: MerchantShop.#onHaggle
    }
  };

  static PARTS = {
    main: { template: "systems/var-borg/templates/apps/merchant-shop.hbs", scrollable: [".shop-lists"] }
  };

  constructor({ merchant, customer = null, ...options } = {}) {
    super(options);
    this.merchant = merchant;
    this.customer = customer;
  }

  get title() {
    return game.i18n.format("VARBORG.Merchant.ShopTitle", { name: this.merchant.name });
  }

  /** Does this shop show this actor (as merchant or customer)? */
  involves(actor) {
    return actor === this.merchant || (this.customer && actor === this.customer);
  }

  async _prepareContext(options) {
    const merchant = this.merchant;
    const customer = this.customer;
    const canTrade = Boolean(customer?.isOwner && typeof customer.system?.silver === "number");
    const silverLabel = silver => game.i18n.format("VARBORG.Chest.SilverAmount", { silver });
    // The Haggler line: the deal in force, and the Haggle button when it can be used.
    const deal = canTrade ? haggleLine(customer) : "";
    const mayHaggle = canTrade && canHaggle(customer);
    return {
      merchant,
      description: merchant.system.description,
      purse: merchant.system.silver ?? 0,
      // The stock, at what this customer pays for one (Haggler counted).
      stock: lootOf(merchant).map(item => ({
        item,
        quantity: item.system.quantity > 1 ? item.system.quantity : 0,
        typeLabel: `TYPES.Item.${item.type}`,
        price: silverLabel(customer ? buyPriceOf(item, 1, customer) : (item.system.price ?? 0)),
        soldOut: stackOf(item) < 1
      })),
      customer,
      canTrade,
      hasCustomerSilver: typeof customer?.system?.silver === "number",
      customerSilver: customer?.system?.silver ?? 0,
      // What the customer could sell, at what the merchant pays for one.
      wares: canTrade ? sellableItems(customer).map(item => {
        const each = sellPriceOf(item, 1, customer);
        return {
          item,
          quantity: item.system.quantity > 1 ? item.system.quantity : 0,
          price: each === null ? game.i18n.localize("VARBORG.Trade.TrinketPrice") : silverLabel(each),
          inUse: inUseLabel(item),
          soldOut: stackOf(item) < 1
        };
      }) : [],
      deal,
      canHaggle: mayHaggle,
      showHaggle: Boolean(deal || mayHaggle)
    };
  }

  /** The Buy button on a row of the stock. */
  static async #onBuy(event, button) {
    const item = this.merchant.items.get(button.closest("[data-item-id]")?.dataset.itemId);
    if (item && this.customer) await buyItem(this.merchant, this.customer, item);
  }

  /** The Sell button on a row of the customer's things. */
  static async #onSell(event, button) {
    const item = this.customer?.items.get(button.closest("[data-item-id]")?.dataset.itemId);
    if (item) await sellItem(this.merchant, this.customer, item);
  }

  /** The Haggle button: test Presence DR12 for Haggler (once per visit). */
  static async #onHaggle() {
    if (this.customer) await haggle(this.customer);
  }
}
