/**
 * Trading with an NPC merchant (step 95e, GAPS 345). Plain rules maths, no
 * Foundry, so it can be tested on its own.
 *
 * Rules (Selling, 4. Economy): buying is at the listed price. Gear sells
 * for half its price, valuables for their listed value, trinkets for
 * 1–10 s, spell scrolls for 5 × their DR, a relic for its first value.
 *
 * Haggler (Presence DR12, once per visit; it works on gear and services,
 * not on valuables or relics):
 * - Triumph: buy at three-quarters of the price, sell gear at full price.
 * - Success: one of those, the player's choice: buy at three-quarters, or
 *   sell gear at three-quarters instead of half.
 * - Failure: the usual prices.
 * - Ruin: a quarter more when buying, until the next Downtime.
 *
 * Designer's rulings (25 November 2026): a stack is traded so many at a
 * time, each at the item's price; every price is rounded down, once, on
 * the whole trade.
 */

/** What kind of thing an item is, for its sale price. */
export const SALE_KINDS = ["gear", "valuable", "trinket", "scroll", "relic"];

/** Haggler's tiers that leave a deal for the visit, and the Success choices. */
export const HAGGLE_TIERS = ["triumph", "success", "failure", "ruin"];
export const HAGGLE_CHOICES = ["buy", "sell"];

/** The price factors (GAPS 345, Haggler). */
const GEAR_SALE = 1 / 2;
const HAGGLED_BUY = 3 / 4;
const HAGGLED_GEAR_SALE = 3 / 4;
const RUINED_BUY = 5 / 4;
/** Scrolls sell for 5 × DR; trinkets for a d10 each. */
export const SCROLL_SALE_PER_DR = 5;
export const TRINKET_DIE = 10;

/**
 * The sale kind of an item.
 * @param {{type: string, pack?: string}} item  Its type, and the compendium
 *   it came from ("valuables" or "trinkets", flags.var-borg.pack).
 * @returns {"gear"|"valuable"|"trinket"|"scroll"|"relic"}
 */
export function saleKind({ type, pack = "" } = {}) {
  if (type === "relic") return "relic";
  if (type === "scroll") return "scroll";
  if (pack === "valuables") return "valuable";
  if (pack === "trinkets") return "trinket";
  return "gear";
}

/**
 * Is an item worth anything to a merchant? Trinkets (rolled when offered)
 * and spell scrolls (by DR) always are; a relic when it has a sale value;
 * anything else when it has a price. Items worth nothing (rags, foes'
 * attacks, Grave insult) are not offered for sale (GAPS 348).
 * @param {{kind: string, price?: number, saleValue?: number}} facts
 * @returns {boolean}
 */
export function hasSaleValue({ kind = "gear", price = 0, saleValue = 0 } = {}) {
  if (kind === "trinket" || kind === "scroll") return true;
  if (kind === "relic") return Number(saleValue) > 0;
  return Number(price) > 0;
}

/**
 * The price factors a character's Haggler results give.
 * @param {object} [haggle]
 * @param {string} [haggle.tier]    This visit's result: triumph, success or failure ("" for none).
 * @param {string} [haggle.choice]  On a Success: "buy" or "sell".
 * @param {boolean} [haggle.ruined] A Ruin not yet ended by a Downtime.
 * @returns {{buy: number, gearSale: number}}
 */
export function haggleFactors({ tier = "", choice = "", ruined = false } = {}) {
  let buy = 1;
  let gearSale = GEAR_SALE;
  if (tier === "triumph") {
    buy = HAGGLED_BUY;
    gearSale = 1;
  } else if (tier === "success" && choice === "buy") buy = HAGGLED_BUY;
  else if (tier === "success" && choice === "sell") gearSale = HAGGLED_GEAR_SALE;
  if (ruined) buy *= RUINED_BUY;
  return { buy, gearSale };
}

/** A whole number of items, at least 0. */
function count(quantity) {
  const n = Math.floor(Number(quantity));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** A whole price, at least 0. */
function silver(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * What a character pays a merchant for so many of an item. Haggler counts
 * for everything but valuables and relics.
 * @param {object} facts
 * @param {string} facts.kind      Its sale kind (saleKind).
 * @param {number} facts.price     Its listed price, each.
 * @param {number} facts.quantity  How many.
 * @param {object} [facts.haggle]  As for haggleFactors.
 * @returns {number}  Whole silver, rounded down.
 */
export function buyPrice({ kind = "gear", price, quantity, haggle } = {}) {
  const factor = kind === "valuable" || kind === "relic" ? 1 : haggleFactors(haggle).buy;
  return Math.floor(silver(price) * count(quantity) * factor + 1e-9);
}

/**
 * What a merchant pays a character for so many of an item. Haggler counts
 * for gear only.
 * @param {object} facts
 * @param {string} facts.kind         Its sale kind (saleKind).
 * @param {number} [facts.price]      Its listed price, each (gear, valuables).
 * @param {number} facts.quantity     How many.
 * @param {number} [facts.dr]         A scroll's DR.
 * @param {number} [facts.saleValue]  A relic's first value.
 * @param {number[]} [facts.trinketRolls]  A d10 for each trinket, rolled when offered.
 * @param {object} [facts.haggle]     As for haggleFactors.
 * @returns {number}  Whole silver, rounded down.
 */
export function sellPrice({ kind = "gear", price, quantity, dr, saleValue, trinketRolls = [], haggle } = {}) {
  const n = count(quantity);
  let total;
  switch (kind) {
    case "valuable": total = silver(price) * n; break;
    case "trinket": total = trinketRolls.slice(0, n).reduce((sum, roll) => sum + Math.min(TRINKET_DIE, silver(roll)), 0); break;
    case "scroll": total = SCROLL_SALE_PER_DR * silver(dr) * n; break;
    case "relic": total = silver(saleValue) * n; break;
    default: total = silver(price) * n * haggleFactors(haggle).gearSale;
  }
  return Math.floor(total + 1e-9);
}
