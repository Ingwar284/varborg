/**
 * The party token (PLAN step 91, step 4): one token that stands for the
 * whole party on a map. Dark Master only.
 * - Unload: each member and their minions get a token around the party
 *   token (its own square first, then the nearest free squares), on its
 *   level and elevation, and the party token is hidden. Anyone already on
 *   the scene is left where they are. Vehicles are placed by hand.
 * - Gather: the tokens of the members and their minions on the scene are
 *   taken off it, and the party token comes back where the first member
 *   stood (made there if the scene has none).
 * Both are on the party token's right-click buttons (Gather also on a
 * member's token) and on the party sheet.
 */

import { ringPlacements, coveredSquares } from "./rules/party.mjs";
import { ownedMinions } from "./minions.mjs";
import { partyOf } from "./party.mjs";

/** The members and their minions, each once. */
function unloadedActors(party) {
  const actors = [];
  for (const member of party.system.memberActors) actors.push(member, ...ownedMinions(member));
  return [...new Set(actors)];
}

/** The party's token on a scene, or null. */
function partyTokenOn(scene, party) {
  return scene?.tokens.find(token => token.actorId === party.id) ?? null;
}

/**
 * Put the party's members and their minions around the party token.
 * @param {Actor} party
 * @param {TokenDocument} [partyToken]  The party token; else its token on the viewed scene.
 */
export async function unloadParty(party, partyToken = null) {
  const i18n = game.i18n;
  if (!game.user.isGM) return;
  partyToken ??= partyTokenOn(canvas.scene, party);
  if (!partyToken) {
    ui.notifications.warn(i18n.format("VARBORG.Party.NoPartyToken", { party: party.name }));
    return;
  }
  const scene = partyToken.parent;
  const onScene = new Set(scene.tokens.map(token => token.actorId));
  const actors = unloadedActors(party).filter(actor => !onScene.has(actor.id));
  if (!actors.length) {
    ui.notifications.info(i18n.format("VARBORG.Party.AllOut", { party: party.name }));
    return;
  }
  const grid = scene.grid;
  const level = partyToken._source.level;
  const taken = new Set();
  for (const token of scene.tokens) {
    if (token === partyToken || (level && token._source.level !== level)) continue;
    for (const square of coveredSquares(grid.getOffset({ x: token.x, y: token.y }), token.width, token.height)) taken.add(square);
  }
  const squares = ringPlacements(grid.getOffset({ x: partyToken.x, y: partyToken.y }), actors.length, taken);
  const data = [];
  for (const [index, actor] of actors.entries()) {
    const square = squares[index];
    if (!square) break;
    const { x, y } = grid.getTopLeftPoint(square);
    const tokenDoc = await actor.getTokenDocument({ x, y, elevation: partyToken.elevation, ...(level ? { level } : {}) }, { parent: scene });
    data.push(tokenDoc.toObject());
  }
  await scene.createEmbeddedDocuments("Token", data);
  await partyToken.update({ hidden: true });
}

/**
 * Take the party's members and their minions off a scene and show the party token again.
 * @param {Actor} party
 * @param {Scene} [scene]  Default: the viewed scene.
 */
export async function gatherParty(party, scene = canvas.scene) {
  const i18n = game.i18n;
  if (!game.user.isGM || !scene) return;
  const ids = new Set(unloadedActors(party).map(actor => actor.id));
  const tokens = scene.tokens.filter(token => ids.has(token.actorId));
  if (!tokens.length) {
    ui.notifications.info(i18n.format("VARBORG.Party.NoOneOut", { party: party.name }));
    return;
  }
  const order = party.system.members;
  const first = tokens.find(token => token.actorId === order.find(id => tokens.some(t => t.actorId === id))) ?? tokens[0];
  const spot = { x: first.x, y: first.y, elevation: first.elevation, level: first._source.level };
  if (!spot.level) delete spot.level;
  await scene.deleteEmbeddedDocuments("Token", tokens.map(token => token.id));
  const partyToken = partyTokenOn(scene, party);
  if (partyToken) {
    await partyToken.update({ ...spot, hidden: false }, { animate: false });
    return;
  }
  const tokenDoc = await party.getTokenDocument(spot, { parent: scene });
  await scene.createEmbeddedDocuments("Token", [tokenDoc.toObject()]);
}

/** A round button for the token's right-click buttons. */
function hudButton(icon, label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon vb-party-hud";
  button.dataset.tooltip = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = `<i class="${icon}" inert></i>`;
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    onClick();
  });
  return button;
}

/**
 * The Dark Master's buttons when right-clicking a token: on the party
 * token, Unload and Gather; on a member's or minion's token, Gather.
 */
function addHudButtons(hud, html) {
  if (!game.user.isGM) return;
  const token = hud.document;
  const actor = token?.actor;
  if (!actor) return;
  const party = actor.type === "party" ? actor : partyOf(actor);
  if (!party || !["party", "character", "minion"].includes(actor.type)) return;
  const column = html.querySelector(".col.left");
  if (!column) return;
  const i18n = game.i18n;
  if (actor.type === "party") {
    column.append(hudButton("fa-solid fa-people-arrows", i18n.localize("VARBORG.Party.Unload"), () => unloadParty(party, token)));
  }
  column.append(hudButton("fa-solid fa-people-group", i18n.format("VARBORG.Party.GatherNamed", { party: party.name }), () => gatherParty(party, token.parent)));
}

/** Add the party buttons to the token's right-click buttons. */
export function registerPartyToken() {
  Hooks.on("renderTokenHUD", addHudButtons);
}
