/**
 * The party in the Actors sidebar (PLAN step 91, step 2): a party works
 * like a folder. Under it come its members, and under each member their
 * minions and vehicles. They are shown only there, not in their own folder
 * or the loose list. A fold arrow on the party opens or shuts it (kept for
 * each user). While searching, everything that matches is shown, and a
 * party with a match in it is shown too.
 *
 * Dropping a character from the sidebar on a party's entry puts it in that
 * party (Dark Master only, module/party.mjs addToParty).
 *
 * Foundry draws the list as usual; afterwards the entries are moved under
 * their party. Each entry keeps working: click to open, drag to the map.
 */

import { partyRows } from "./rules/party.mjs";
import { allParties, companionsOf, addToParty } from "./party.mjs";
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
  for (const party of allParties()) {
    const partyEntry = entryOf(element, party.id);
    if (!partyEntry) continue;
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
    group.className = "vb-party-group";
    group.classList.toggle("vb-folded", isFolded);
    group.dataset.partyId = party.id;
    group.append(list);
    partyEntry.after(group);
  }
}

export default class VarBorgActorDirectory extends ActorDirectory {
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

  /** A character dropped on a party's entry joins that party. Anything else as usual. */
  async _onDrop(event) {
    const partyEntry = event.target.closest?.("li.vb-party");
    if (partyEntry) {
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
      const party = game.actors.get(partyEntry.dataset.entryId);
      if (data.type === "Actor" && party) {
        const actor = await this._getDroppedEntryFromData(data);
        if (actor && actor !== party && !actor.pack && actor.type === "character") return addToParty(party, actor);
      }
    }
    return super._onDrop(event);
  }
}

/** Use this Actors sidebar instead of Foundry's own (in the init hook). */
export function registerPartyDirectory() {
  CONFIG.ui.actors = VarBorgActorDirectory;
}
