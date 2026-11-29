/**
 * Trading with an NPC merchant (step 95e, GAPS 345): Haggler, buying and
 * selling. The prices are in module/rules/trade.mjs; the shop window is in
 * module/merchant.mjs.
 *
 * - Haggler: a customer with the Haggler feat, not yet used this visit,
 *   tests Presence DR12 from the shop. The result is kept on the character
 *   (flags.var-borg.haggle) until the Dark Master brings once-per-visit uses
 *   back (GAPS 190); a Ruin (flags.var-borg.haggleRuin) lasts until the
 *   character's next Downtime. On a Success the player chooses: buy at
 *   three-quarters, or sell gear at three-quarters.
 * - Buying and selling: a box asks how many (for a stack), each at the
 *   item's price; trinkets are offered first (a d10 each), and the player
 *   accepts or not. The Dark Master's Foundry makes every trade (players
 *   cannot change the merchant), working the price out again; it refuses
 *   a trade the customer or the merchant cannot pay for. Each trade posts
 *   a chat line.
 */

import { smallCardHtml } from "./chat-card.mjs";
import { saleKind, buyPrice, sellPrice, hasSaleValue, TRINKET_DIE } from "./rules/trade.mjs";
import { castingDr } from "./rules/spells.mjs";
import { canHold } from "./rules/chests.mjs";
import { asLoot, isLoot } from "./foe-loot.mjs";
import { movedItemData } from "./vehicles.mjs";
import { inOrder } from "./busy.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";
import { rollAbilityTest, registerTestFollowUp, followUpButton } from "./dice/ability-test.mjs";

const SOCKET = "system.var-borg";
const SYSTEM = "var-borg";
/** This visit's Haggler result, and a Ruin that lasts until Downtime. */
const HAGGLE_FLAG = "haggle";
const RUIN_FLAG = "haggleRuin";
/** The Haggler feat in the Feats compendium. */
const HAGGLER_ID = "vbGFGen020000000";
const HAGGLE_DR = 12;

const { DialogV2 } = foundry.applications.api;
const esc = foundry.utils.escapeHTML;

/** Listen for trades (on the Dark Master's Foundry) and refusals (on the player's). */
export function registerTrade() {
  registerTestFollowUp("haggle", haggleFollowUp, haggleAct);
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocketMessage));
}

/* -------------------------------------------- */
/*  Haggler                                      */
/* -------------------------------------------- */

/** The customer's Haggler feat, if it has one. */
export function hagglerOf(actor) {
  return actor?.itemTypes?.feat?.find(item => item._stats?.compendiumSource?.endsWith(HAGGLER_ID) || item.name === "Haggler") ?? null;
}

/**
 * The customer's Haggler results, as module/rules/trade.mjs takes them.
 * @param {Actor} actor
 * @returns {{tier: string, choice: string, ruined: boolean}}
 */
export function haggleOf(actor) {
  const deal = actor?.getFlag?.(SYSTEM, HAGGLE_FLAG) ?? {};
  return {
    tier: deal.tier === "ruin" ? "" : (deal.tier ?? ""),
    choice: deal.choice ?? "",
    ruined: Boolean(actor?.getFlag?.(SYSTEM, RUIN_FLAG))
  };
}

/** The line the shop shows for the customer's Haggler deal, or "". */
export function haggleLine(actor) {
  const deal = actor?.getFlag?.(SYSTEM, HAGGLE_FLAG);
  const ruined = actor?.getFlag?.(SYSTEM, RUIN_FLAG);
  const i18n = game.i18n;
  const parts = [];
  if (deal?.tier && deal.tier !== "ruin") parts.push(i18n.localize(`VARBORG.Trade.Deal.${deal.tier}${deal.tier === "success" ? `.${deal.choice || "none"}` : ""}`));
  if (ruined) parts.push(i18n.localize("VARBORG.Trade.Deal.ruin"));
  return parts.join(" ");
}

/** Can the customer haggle now: it has Haggler, unused this visit? */
export function canHaggle(actor) {
  const feat = hagglerOf(actor);
  return Boolean(feat && actor.isOwner && !feat.system.frequencyUsed && !actor.getFlag(SYSTEM, HAGGLE_FLAG));
}

/**
 * Test Presence DR12 for Haggler and keep the result on the character.
 * @param {Actor} actor  The customer.
 */
export async function haggle(actor) {
  if (!canHaggle(actor)) return;
  const i18n = game.i18n;
  const feat = hagglerOf(actor);
  const result = await rollAbilityTest(actor, "presence", {
    dr: HAGGLE_DR, purpose: feat.name,
    followUp: { kind: "haggle", ruinBefore: Boolean(actor.getFlag(SYSTEM, RUIN_FLAG)) }
  });
  if (!result) return;
  await feat.update({ "system.frequencyUsed": true });
}

/**
 * The Haggler test's follow-up (GAPS 359): the deal is set from the result,
 * and set again if Fortune changes it. A Success offers Buying or Selling
 * as buttons on the card.
 */
async function haggleFollowUp(actor, followUp, { to }) {
  const i18n = game.i18n;
  await actor.update({
    [`flags.${SYSTEM}.${HAGGLE_FLAG}`]: { tier: to, choice: "" },
    [`flags.${SYSTEM}.${RUIN_FLAG}`]: to === "ruin" || followUp.ruinBefore
  });
  if (to === "success") {
    return `<p class="sum">${esc(i18n.localize("VARBORG.Trade.ChooseDeal"))}</p><div class="card-buttons">`
      + followUpButton(i18n.localize("VARBORG.Trade.ChooseBuy"), { icon: "fa-solid fa-cart-shopping", value: "buy" })
      + followUpButton(i18n.localize("VARBORG.Trade.ChooseSell"), { icon: "fa-solid fa-coins", value: "sell" })
      + `</div>`;
  }
  return `<p class="sum">${esc(i18n.format("VARBORG.Trade.HaggleCard", { name: actor.name, deal: haggleLine(actor) || i18n.localize("VARBORG.Trade.Deal.failure") }))}</p>`;
}

/** A Success's choice: buying or selling. */
async function haggleAct(actor, followUp, tier, { value }) {
  await actor.update({ [`flags.${SYSTEM}.${HAGGLE_FLAG}`]: { tier, choice: value === "sell" ? "sell" : "buy" } });
  return `<p class="sum">${esc(game.i18n.format("VARBORG.Trade.HaggleCard", { name: actor.name, deal: haggleLine(actor) }))}</p>`;
}

/**
 * Haggler deals end: this visit's when once-per-visit uses come back, a
 * Ruin at Downtime. Called from module/uses.mjs.
 * @param {Actor[]} actors
 * @param {string} event  "visit" or "downtime" (others do nothing).
 */
export async function endHaggles(actors, event) {
  const flag = { visit: HAGGLE_FLAG, downtime: RUIN_FLAG }[event];
  if (!flag) return;
  for (const actor of actors) {
    if (actor.isOwner && actor.getFlag(SYSTEM, flag) !== undefined) await actor.unsetFlag(SYSTEM, flag);
  }
}

/* -------------------------------------------- */
/*  Prices                                       */
/* -------------------------------------------- */

/** An item's facts for the price rules. */
function priceFacts(item) {
  const system = item.system ?? {};
  return {
    kind: saleKind({ type: item.type, pack: item.flags?.[SYSTEM]?.pack ?? "" }),
    price: system.price ?? 0,
    dr: item.type === "scroll" ? castingDr(system) : 0,
    saleValue: system.saleValue ?? 0
  };
}

/** How many of an item there are (1 for an item without a quantity). */
export function stackOf(item) {
  return "quantity" in (item.system ?? {}) ? Math.max(0, item.system.quantity ?? 0) : 1;
}

/** What the customer pays for so many of the merchant's item. */
export function buyPriceOf(item, quantity, customer) {
  return buyPrice({ ...priceFacts(item), quantity, haggle: haggleOf(customer) });
}

/**
 * What the merchant pays for so many of the customer's item; null for a
 * trinket, whose price is rolled when it is offered.
 */
export function sellPriceOf(item, quantity, customer, trinketRolls = null) {
  const facts = priceFacts(item);
  if (facts.kind === "trinket" && !trinketRolls) return null;
  return sellPrice({ ...facts, quantity, trinketRolls: trinketRolls ?? [], haggle: haggleOf(customer) });
}

/** The customer's items a merchant will look at: carried, not dropped, not a container with things in it. */
export function sellableItems(customer) {
  if (!customer) return [];
  const holders = new Set(customer.items.map(item => item.system?.storedIn).filter(Boolean));
  return customer.items
    .filter(item => canHold(item.type) && !isLoot(item) && !holders.has(item.id))
    .filter(item => hasSaleValue(priceFacts(item)))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------- */
/*  Buying and selling (the player's side)       */
/* -------------------------------------------- */

/**
 * Ask how many of a stack, each at a price. Returns 1 at once for a single
 * item; null if closed.
 */
async function askQuantity(item, { title, each, ok }) {
  const stack = stackOf(item);
  if (stack <= 1) return stack === 1 ? 1 : null;
  const i18n = game.i18n;
  const data = await DialogV2.input({
    classes: VB_DIALOG_CLASSES,
    window: { title, icon: "fa-solid fa-scale-balanced" },
    position: { width: 340 },
    content: `<p>${esc(each)}</p><div class="form-group"><label>${esc(i18n.format("VARBORG.Trade.HowMany", { stack }))}</label>`
      + `<input type="number" name="quantity" value="1" min="1" max="${stack}" step="1" autofocus></div>`,
    ok: { label: ok, icon: "fa-solid fa-check" },
    rejectClose: false
  });
  if (!data) return null;
  const quantity = Math.floor(Number(data.quantity));
  return Number.isFinite(quantity) ? Math.min(stack, Math.max(1, quantity)) : null;
}

/** The customer buys from the merchant's stock. */
export async function buyItem(merchant, customer, item) {
  const i18n = game.i18n;
  if (!readyToTrade(customer)) return;
  const each = buyPriceOf(item, 1, customer);
  const quantity = await askQuantity(item, {
    title: i18n.format("VARBORG.Trade.BuyTitle", { item: item.name }),
    each: i18n.format("VARBORG.Trade.EachBuy", { silver: each }),
    ok: "VARBORG.Trade.Buy"
  });
  if (!quantity) return;
  const price = buyPriceOf(item, quantity, customer);
  if (price > (customer.system.silver ?? 0)) {
    ui.notifications.warn(i18n.format("VARBORG.Trade.CannotAfford", { name: customer.name, silver: price }));
    return;
  }
  await request({ action: "shopBuy", merchantUuid: merchant.uuid, customerUuid: customer.uuid, itemId: item.id, quantity });
}

/**
 * "In hand" or "Worn" for an item the customer is using, else "" (streamlining
 * review S32): the shop marks it, and selling it asks first.
 */
export function inUseLabel(item) {
  if (!item?.system?.equipped) return "";
  return ["left", "right", "both"].includes(item.system.place) ? "VARBORG.Trade.InHand" : "VARBORG.Trade.Worn";
}

/** The customer sells to the merchant. Trinkets are offered first: a d10 each. */
export async function sellItem(merchant, customer, item) {
  const i18n = game.i18n;
  if (!readyToTrade(customer)) return;
  // Something in hand or worn: ask before it goes (S32).
  if (inUseLabel(item)) {
    const sure = await DialogV2.confirm({
      classes: VB_DIALOG_CLASSES,
      window: { title: i18n.format("VARBORG.Trade.SellTitle", { item: item.name }) },
      content: `<p>${esc(i18n.format("VARBORG.Trade.SellInUse", { name: customer.name, item: item.name, use: i18n.localize(inUseLabel(item)).toLowerCase() }))}</p>`,
      rejectClose: false
    });
    if (!sure) return;
  }
  const trinket = priceFacts(item).kind === "trinket";
  const each = trinket ? null : sellPriceOf(item, 1, customer);
  const quantity = await askQuantity(item, {
    title: i18n.format("VARBORG.Trade.SellTitle", { item: item.name }),
    each: trinket ? i18n.localize("VARBORG.Trade.EachTrinket") : i18n.format("VARBORG.Trade.EachSell", { silver: each }),
    ok: "VARBORG.Trade.Sell"
  });
  if (!quantity) return;
  let trinketRolls = null;
  if (trinket) {
    const roll = await new Roll(`${quantity}d${TRINKET_DIE}`).evaluate();
    trinketRolls = roll.dice[0]?.results.map(result => result.result) ?? [];
    const offer = sellPriceOf(item, quantity, customer, trinketRolls);
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: merchant }),
      flavor: i18n.format("VARBORG.Trade.TrinketOffer", { name: merchant.name, item: item.name, silver: offer })
    });
    const accepted = await DialogV2.confirm({
      classes: VB_DIALOG_CLASSES,
      window: { title: i18n.format("VARBORG.Trade.SellTitle", { item: item.name }) },
      content: `<p>${esc(i18n.format("VARBORG.Trade.TrinketAccept", { name: merchant.name, silver: offer }))}</p>`,
      rejectClose: false
    });
    if (!accepted) return;
  }
  await request({ action: "shopSell", merchantUuid: merchant.uuid, customerUuid: customer.uuid, itemId: item.id, quantity, trinketRolls });
}

/** A customer must have silver, and a Dark Master must be logged in to make the trade. */
function readyToTrade(customer) {
  const i18n = game.i18n;
  if (typeof customer?.system?.silver !== "number") {
    ui.notifications.warn(i18n.localize("VARBORG.Trade.NoCustomer"));
    return false;
  }
  if (!game.users.activeGM) {
    ui.notifications.warn(i18n.localize("VARBORG.Chest.NeedGM"));
    return false;
  }
  return true;
}

/** The Dark Master's Foundry makes the trade: this one, or another's through the socket. */
async function request(message) {
  const full = { ...message, userId: game.user.id };
  if (game.user === game.users.activeGM) return makeTrade(full);
  game.socket.emit(SOCKET, full);
}

/* -------------------------------------------- */
/*  Making the trade (the Dark Master's side)    */
/* -------------------------------------------- */

async function onSocketMessage(message) {
  if (message?.action === "shopNotice") {
    if (message.userId === game.user.id) ui.notifications.warn(game.i18n.format(message.key, message.data ?? {}));
    return;
  }
  if (!["shopBuy", "shopSell"].includes(message?.action) || game.user !== game.users.activeGM) return;
  return makeTrade(message);
}

/** Tell the player who asked why a trade was refused. */
function refuse(message, key, data = {}) {
  if (message.userId === game.user.id) ui.notifications.warn(game.i18n.format(key, data));
  else game.socket.emit(SOCKET, { action: "shopNotice", userId: message.userId, key, data });
}

/** One trade at a time for each merchant. */
function makeTrade(message) {
  return inOrder(`shop:${message.merchantUuid}`, () => trade(message));
}

async function trade(message) {
  const user = game.users.get(message.userId);
  const merchant = await fromUuid(message.merchantUuid);
  const customer = await fromUuid(message.customerUuid);
  if (!user || merchant?.type !== "npc" || !merchant.system.merchant || !customer) return;
  if (!customer.testUserPermission(user, "OWNER") || typeof customer.system.silver !== "number") return;
  const buying = message.action === "shopBuy";
  const seller = buying ? merchant : customer;
  const item = seller.items.get(message.itemId);
  if (!item) return refuse(message, "VARBORG.Trade.Gone", { name: seller.name });
  if (buying ? !isLoot(item) : !sellableItems(customer).includes(item)) return;
  const stack = stackOf(item);
  const quantity = Math.min(stack, Math.max(1, Math.floor(Number(message.quantity) || 0)));
  if (!quantity || stack < 1) return;

  let price;
  if (buying) {
    price = buyPriceOf(item, quantity, customer);
    if (price > customer.system.silver) return refuse(message, "VARBORG.Trade.CannotAfford", { name: customer.name, silver: price });
  } else {
    const rolls = Array.isArray(message.trinketRolls) ? message.trinketRolls.map(Number) : null;
    price = sellPriceOf(item, quantity, customer, rolls) ?? 0;
    if (price > (merchant.system.silver ?? 0)) return refuse(message, "VARBORG.Trade.PurseShort", { name: merchant.name, silver: price });
  }

  // The goods: so many off the stack (or the whole item), to the other side.
  const buyer = buying ? customer : merchant;
  const data = movedItemData(item);
  if ("quantity" in data.system) data.system.quantity = quantity;
  await buyer.createEmbeddedDocuments("Item", [buying ? data : asLoot(data)]);
  if (quantity >= stack) await item.delete();
  else await item.update({ "system.quantity": stack - quantity });

  // The silver.
  const customerSilver = customer.system.silver + (buying ? -price : price);
  const purse = (merchant.system.silver ?? 0) + (buying ? price : -price);
  await customer.update({ "system.silver": customerSilver });
  await merchant.update({ "system.silver": purse });

  const what = quantity > 1 ? `${item.name} ×${quantity}` : item.name;
  await addToReceipt(merchant, customer, game.i18n.format(buying ? "VARBORG.Trade.ReceiptBought" : "VARBORG.Trade.ReceiptSold", { item: what, silver: price }));
}

/** A receipt grows while it is among this many of the latest chat messages. */
const RECEIPT_RECENT = 10;

/**
 * One receipt card per visit (streamlining review S31): each trade adds a
 * line to the customer's receipt with this merchant, and the silver they
 * have now. A visit's receipt grows while it is recent (among the last
 * RECEIPT_RECENT messages, the same day); otherwise a new one starts, so
 * the newest trade is always in view. Runs on the Dark Master's client.
 */
async function addToReceipt(merchant, customer, line) {
  const i18n = game.i18n;
  const day = game.settings.get(SYSTEM, "day");
  const recent = game.messages.contents.slice(-RECEIPT_RECENT).reverse();
  const old = recent.find(message => {
    const receipt = message.getFlag(SYSTEM, "receipt");
    return receipt && receipt.merchantUuid === merchant.uuid && receipt.customerUuid === customer.uuid && receipt.day === day;
  });
  const lines = [...(old?.getFlag(SYSTEM, "receipt").lines ?? []), line];
  const content = smallCardHtml([...lines, { text: i18n.format("VARBORG.Trade.ReceiptSilver", { name: customer.name, silver: customer.system.silver }), className: "sum" }], {
    heading: i18n.format("VARBORG.Trade.ReceiptTitle", { customer: customer.name, merchant: merchant.name }),
    classes: "receipt-card"
  });
  const flags = { [SYSTEM]: { receipt: { merchantUuid: merchant.uuid, customerUuid: customer.uuid, day, lines } } };
  if (old) await old.update({ content, flags });
  else await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: merchant }), content, flags });
}
