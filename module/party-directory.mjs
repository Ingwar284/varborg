/**
 * The party in the Actors sidebar (PLAN step 91, step 2): a party works
 * like a folder. Under it come its members, and under each member their
 * minions and vehicles. They are shown only there, not in their own folder
 * or the loose list. A fold arrow on the party opens or shuts it (kept for
 * each user). While searching, everything that matches is shown, and a
 * party with a match in it is shown too. Parties always sit at the top of
 * the list, by name, outside any folder (designer's request).
 *
 * Dropping a character from the sidebar on a party's entry puts it in that
 * party (Dark Master only, module/party.mjs addToParty). Dragging a member
 * out of its party, onto any other spot in the list, takes it out again.
 *
 * Foundry draws the list as usual; afterwards the entries are moved under
 * their party. Each entry keeps working: click to open, drag to the map.
 */

import { partyRows } from "./rules/party.mjs";
import { allParties, companionsOf, addToParty, removeFromParty, partyOf } from "./party.mjs";
import { partyFolded, setPartyFolded } from "./settings.mjs";

const ActorDirectory = foundry.applications.sidebar.tabs.ActorDirectory;

/** The entry of an actor in the drawn list. */
function entryOf(element, id) {
  return element.querySelector(`li.directory-item.entry[data-entry-id="${id}"]`);
}

/**
 * Move the members, minions and vehicles of each party under it.
 * @param {HTMLElement} element  The Actors sidebar.
 */
function nestParties(element) {
  const i18n = game.i18n;
  const folded = new Set(partyFolded());
  const placed = new Set();
  const blocks = [];
  const parties = allParties().toSorted((a, b) => a.name.localeCompare(b.name));
  for (const party of parties) {
    const partyEntry = entryOf(element, party.id);
    if (!partyEntry) continue;
    blocks.push(partyEntry);
    const members = party.system.memberActors.map(member => {
      const { minions, vehicles } = companionsOf(member);
      return { id: member.id, companions: [...minions, ...vehicles].map(actor => actor.id) };
    });
    const list = document.createElement("ol");
    list.className = "subdirectory plain vb-party-list";
    for (const { id, depth } of partyRows(party.id, members, placed)) {
      const entry = entryOf(element, id);
      if (!entry) continue;
      entry.classList.add("vb-party-entry", `vb-party-depth-${depth}`);
      list.append(entry);
    }

    const isFolded = folded.has(party.id);
    partyEntry.classList.add("vb-party");
    partyEntry.classList.toggle("vb-folded", isFolded);
    const label = i18n.localize(isFolded ? "VARBORG.Party.Unfold" : "VARBORG.Party.Fold");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = `vb-party-fold icon fa-solid ${isFolded ? "fa-caret-right" : "fa-caret-down"}`;
    toggle.dataset.tooltip = label;
    toggle.setAttribute("aria-label", label);
    toggle.disabled = !list.children.length;
    toggle.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      setPartyFolded(party.id, !partyEntry.classList.contains("vb-folded"));
      ui.actors.render({ parts: ["directory"] });
    });
    partyEntry.prepend(toggle);

    if (!list.children.length) continue;
    const group = document.createElement("li");
    blocks.push(group);
    group.className = "vb-party-group";
    group.classList.toggle("vb-folded", isFolded);
    group.dataset.partyId = party.id;
    group.append(list);
    partyEntry.after(group);
  }
  // Parties first, each followed by its group, above every folder and actor.
  element.querySelector(".directory-list")?.prepend(...blocks);
}

export default class VarBorgActorDirectory extends ActorDirectory {
  /**
   * Foundry redraws the list only when one of these changes on an actor.
   * Added to its own: a party's members, a minion's owner, and who is
   * aboard a vehicle, so the party folder follows them without a reload.
   */
  static DEFAULT_OPTIONS = {
    renderUpdateKeys: ["name", "img", "ownership", "sort", "folder", "system.members", "system.owner", "system.occupants"]
  };

  /** After Foundry draws the list, move each party's actors under it. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (options.parts?.includes("directory")) {
      nestParties(this.element);
      // Search again, so a search typed before the redraw still applies to the moved entries.
      const search = this.element.querySelector("search input");
      if (search?.value) search.dispatchEvent(new Event("input"));
    }
  }

  /**
   * Search as usual, then open every party while searching, and show a
   * party when something under it matches.
   */
  _onSearchFilter(event, query, rgx, html) {
    super._onSearchFilter(event, query, rgx, html);
    const list = html.querySelector(".directory-list") ?? html;
    list.classList?.toggle("vb-searching", Boolean(query));
    if (!query) return;
    for (const group of html.querySelectorAll(".vb-party-group")) {
      const found = [...group.querySelectorAll(".directory-item.entry")].some(entry => entry.style.display !== "none");
      const partyEntry = group.previousElementSibling;
      if (found && partyEntry) partyEntry.style.display = "flex";
    }
  }

  /**
   * A character dropped on a party's entry joins that party. A member
   * dragged out of its party (dropped anywhere in the list outside the
   * party and its group) leaves it, and lands where it was dropped.
   * Anything else as usual.
   */
  async _onDrop(event) {
    // Read now: the drag data is gone once anything has been waited for.
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const dragged = data.type === "Actor" && data.uuid ? fromUuidSync(data.uuid) : null;
    const character = dragged?.type === "character" && !dragged.pack && dragged.collection === game.actors ? dragged : null;

    const partyEntry = event.target.closest?.("li.vb-party");
    if (partyEntry) {
      const party = game.actors.get(partyEntry.dataset.entryId);
      if (party && character) return addToParty(party, character);
    }

    const block = event.target.closest?.("li.vb-party, li.vb-party-group");
    const blockParty = block?.classList.contains("vb-party") ? block.dataset.entryId : block?.dataset.partyId;
    const leaving = character ? partyOf(character) : null;
    const result = await super._onDrop(event);
    if (leaving && leaving.id !== blockParty && leaving.isOwner) {
      await removeFromParty(leaving, character.id);
      ui.notifications.info(game.i18n.format("VARBORG.Party.Left", { name: character.name, party: leaving.name }));
    }
    return result;
  }
}

/** Use this Actors sidebar instead of Foundry's own (in the init hook). */
export function registerPartyDirectory() {
  CONFIG.ui.actors = VarBorgActorDirectory;
}
