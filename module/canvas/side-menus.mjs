/**
 * Buttons of the system's own at the foot of the leftmost control column
 * (the one with the token, tile, wall … buttons), each with a fold-out.
 *
 * - The tactics view switch (everyone): a click turns the view on or off;
 *   hovering or focusing it opens the turning and showcase buttons beside it
 *   (module/canvas/tactics-controls.mjs).
 * - Dark Master tools (Dark Master only): a click, hover or focus opens a
 *   menu of tools only the Dark Master uses (group Panic test, encounter
 *   builder, treasure).
 *
 * Foundry draws that column from a fixed template, so the buttons are added
 * to it each time it is drawn. Each fold-out is its own panel on the page,
 * so the control column cannot clip it.
 */

/**
 * The menus, in the order they appear.
 * @type {{id: string, icon: string, label: string, gmOnly?: boolean, pressed?: () => boolean,
 *   onClick?: () => void, labels?: boolean,
 *   items: {id: string, icon: string, label: string, run: () => void, active?: () => boolean}[]}[]}
 */
const menus = [];
/** Each menu's fold-out panel, by menu id. */
const panels = new Map();
/** A pending close, so the mouse can cross from the button to the panel. */
let closing = null;

const esc = text => foundry.utils.escapeHTML(text);
const loc = key => game.i18n.localize(key);

/** Add a button with a fold-out to the column. Called at init. */
export function addSideMenu(menu) {
  menus.push(menu);
}

/** The menus this user sees. */
function visibleMenus() {
  return menus.filter(menu => !menu.gmOnly || game.user?.isGM);
}

/* -------------------------------------------- */
/*  The buttons in the column                    */
/* -------------------------------------------- */

/** Add the buttons to the column, or bring them up to date. */
function addButtons() {
  // The column is itself the list (<menu id="scene-controls-layers">).
  const list = document.querySelector("#scene-controls-layers");
  if (!list) return;
  for (const [index, menu] of visibleMenus().entries()) {
    let button = list.querySelector(`[data-vb-side="${menu.id}"]`);
    if (!button) {
      const item = document.createElement("li");
      if (index === 0) item.classList.add("vb-side-first");
      item.innerHTML = `<button type="button" class="control ui-control layer icon vb-side-button ${menu.icon}" data-vb-side="${menu.id}" aria-label="${esc(loc(menu.label))}" aria-haspopup="true" aria-expanded="false" data-tooltip data-tooltip-direction="UP"></button>`;
      // (Its name shows above it, as the fold-out opens to its right.)
      list.append(item);
      button = item.firstElementChild;
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (menu.onClick) menu.onClick();
        else if (panelOf(menu).classList.contains("is-open")) closeNow(menu);
        else openPanel(menu, button);
      });
      button.addEventListener("pointerenter", () => openPanel(menu, button));
      button.addEventListener("pointerleave", closeSoon);
      button.addEventListener("focus", () => openPanel(menu, button));
      button.addEventListener("blur", closeSoon);
      button.addEventListener("keydown", event => onKey(event, menu, button));
    }
    if (menu.pressed) button.setAttribute("aria-pressed", String(menu.pressed()));
  }
  refreshSideMenus();
}

/** Arrow keys move into the open panel; Escape closes it. */
function onKey(event, menu, button) {
  if (event.key === "Escape") {
    closeNow(menu);
    button.focus();
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    openPanel(menu, button);
    panelOf(menu).querySelector("button")?.focus();
  }
}

/* -------------------------------------------- */
/*  The fold-out panels                          */
/* -------------------------------------------- */

/** A menu's fold-out panel, made once. */
function panelOf(menu) {
  let panel = panels.get(menu.id);
  if (panel?.isConnected) return panel;
  panel = document.createElement("div");
  panel.className = `vb-tactics-flyout${menu.labels ? " vb-tactics-flyout--labels" : ""}`;
  panel.dataset.vbSidePanel = menu.id;
  panel.setAttribute("role", "toolbar");
  panel.setAttribute("aria-label", loc(menu.label));
  panel.innerHTML = menu.items.map(({ id, icon, label }) => {
    const text = esc(loc(label));
    const tip = menu.labels ? "" : ` data-tooltip="${text}" data-tooltip-direction="UP"`;
    const shown = menu.labels ? `<span>${text}</span>` : "";
    return `<button type="button" class="vb-tactics-flyout__button" data-vb-item="${id}" aria-label="${text}"${tip}><i class="${icon}" aria-hidden="true"></i>${shown}</button>`;
  }).join("");
  for (const item of menu.items) {
    panel.querySelector(`[data-vb-item="${item.id}"]`)?.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      // A menu of tools closes once one is chosen; the tactics buttons stay for another turn.
      if (menu.labels) closeNow(menu);
      item.run();
    });
  }
  panel.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    closeNow(menu);
    document.querySelector(`[data-vb-side="${menu.id}"]`)?.focus();
  });
  // Stays open while the mouse or keyboard is on it.
  panel.addEventListener("pointerenter", keepOpen);
  panel.addEventListener("pointerleave", closeSoon);
  panel.addEventListener("focusin", keepOpen);
  panel.addEventListener("focusout", closeSoon);
  document.body.append(panel);
  panels.set(menu.id, panel);
  return panel;
}

/** Open a menu's panel just to the right of its button (closing any other). */
function openPanel(menu, button) {
  keepOpen();
  for (const other of visibleMenus()) if (other !== menu) closeNow(other);
  const panel = panelOf(menu);
  const box = button.getBoundingClientRect();
  panel.style.left = `${Math.round(box.right + 6)}px`;
  panel.style.top = `${Math.round(box.top)}px`;
  panel.classList.add("is-open");
  button.setAttribute("aria-expanded", "true");
  refreshSideMenus();
}

/** Close a menu's panel at once. */
function closeNow(menu) {
  panels.get(menu.id)?.classList.remove("is-open");
  document.querySelector(`[data-vb-side="${menu.id}"]`)?.setAttribute("aria-expanded", "false");
}

/** Cancel a pending close. */
function keepOpen() {
  if (closing) clearTimeout(closing);
  closing = null;
}

/** Close the panels shortly, unless the mouse or focus comes back to a button or panel. */
function closeSoon() {
  keepOpen();
  closing = setTimeout(() => {
    closing = null;
    for (const menu of visibleMenus()) {
      const panel = panels.get(menu.id);
      const button = document.querySelector(`[data-vb-side="${menu.id}"]`);
      if (panel?.matches(":hover, :focus-within") || button?.matches(":hover, :focus")) continue;
      closeNow(menu);
    }
  }, 250);
}

/** Bring the pressed buttons up to date (the view switch, showcase mode). */
export function refreshSideMenus() {
  for (const menu of visibleMenus()) {
    if (menu.pressed) document.querySelector(`[data-vb-side="${menu.id}"]`)?.setAttribute("aria-pressed", String(menu.pressed()));
    const panel = panels.get(menu.id);
    for (const item of menu.items) {
      if (!item.active) continue;
      const button = panel?.querySelector(`[data-vb-item="${item.id}"]`);
      if (!button) continue;
      button.classList.toggle("is-active", item.active());
      button.setAttribute("aria-pressed", String(item.active()));
    }
  }
}

/** Add the buttons each time Foundry draws the controls. Called once at init. */
export function registerSideMenus() {
  Hooks.on("renderSceneControls", addButtons);
}
