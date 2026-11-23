/**
 * The landing scene (designer's request, 23 November 2026).
 *
 * A world setting, Landing scene, names one scene. While that scene is on
 * the canvas, a main menu covers the screen, like a game's title screen
 * (redone as a minimalist menu, 23 November 2026):
 * - On the left: the title, today's date and time of day, today's
 *   calendar notes this user may see, the menu (The Party, The Dusklands,
 *   Emberglow, The Calendar, The Weather, Omens and Miseries, The
 *   Chronicle, The World), and one quiet status line (weather, Misery,
 *   region and travel method). The two maps are module/travel-maps.mjs;
 *   each has a Main menu button back to this scene.
 * - On the right: the etching, as a picture only (the menu does the work).
 * - The party's portraits sit beside The Party, each in an HP ring; dark
 *   with a skull at Death's Door, grey when dead. Each opens its sheet.
 * - The sun glows by day and dims with each Misery; at night the print
 *   darkens and the moon, in today's phase, takes the sun's place behind
 *   the woman (her outline is cut out of it).
 * - The Chronicle swaps the menu for the last seven days of the day log.
 *
 * While the menu is up, Foundry's hotbar, the players list and the
 * system's on-screen extras are hidden; for players the left toolbar and
 * the scene list are hidden too. The Dark Master keeps them, to move on.
 * "Create landing scene" in the settings makes a scene with the etching as
 * its background and picks it. Nothing here changes any rule.
 */

import { openIfClosed } from "./panels.mjs";
import { allParties, partyOf } from "./party.mjs";
import { calendarContext } from "./calendar.mjs";
import { weatherContext } from "./weather.mjs";
import { miseryContext } from "./misery.mjs";
import { WEATHER_ICONS } from "./torch.mjs";
import { loggedDay } from "./day-log.mjs";
import { currentDay, formatDate, weekdayName } from "./days.mjs";
import { currentOverland } from "./travel.mjs";
import { visibleNotes } from "./calendar-notes.mjs";
import { atDeathsDoor, isDead } from "./deaths-door.mjs";
import { registerTravelMaps, openMap, SCENE_LOOK } from "./travel-maps.mjs";

const SYSTEM = "var-borg";
const SETTING = "landingScene";
const WIKI_SETTING = "worldWikiUrl";
const WIKI_PLACE = "worldWikiPlace";
const ID = "vb-landing";

/** The etching and its size in pixels. */
const ART = "systems/var-borg/assets/landing/luyken-sun.webp";
const ART_WIDTH = 648;
const ART_HEIGHT = 843;

/** The wiki the tower opens, until the Dark Master names another. */
const DEFAULT_WIKI = "https://www.legendkeeper.com/p/cm466swr502bv0jn89a8x9pp3/";

/** What each menu item opens. */
const OPEN = {
  party: () => openParty(),
  dusklands: () => openMap("dusklands"),
  emberglow: () => openMap("emberglow"),
  calendar: () => openIfClosed("calendar"),
  weather: () => openIfClosed("overland"),
  omens: () => openIfClosed("misery"),
  chronicle: () => toggleChronicle(),
  wiki: () => openWiki()
};

/** The menu, top to bottom: the party first. */
const MENU = ["party", "dusklands", "emberglow", "calendar", "weather", "omens", "chronicle", "wiki"];

/**
 * The woman's outline where she stands in front of the sun, in etching
 * pixels: traced from the art (where the sun's bright paper ends), so the
 * moon can be drawn behind her.
 */
const WOMAN_OVER_SUN = "322,140 328,140 340,144 343,147 346,147 356,153 374,153 388,159 393,164 395,164 403,170 424,189 434,195 441,202 445,210 447,211 447,215 450,217 452,221 452,226 457,228 457,232 451,232 453,248 448,253 448,255 445,255 440,258 438,263 429,273 420,273 418,271 412,270 405,272 388,271 381,275 387,276 387,281 382,281 380,279 377,282 370,283 368,294 360,310 361,315 368,323 371,331 375,335 380,335 380,339 375,340 375,346 373,351 353,357 330,359 307,357 282,350 263,341 242,326 229,313 213,290 226,290 227,284 231,276 247,254 253,242 257,239 257,237 265,227 272,223 269,221 267,223 262,223 260,221 258,224 250,224 247,222 247,218 251,218 254,220 256,214 268,214 268,211 266,210 263,203 261,201 258,204 254,204 253,199 255,199 258,194 262,194 262,197 268,200 270,194 270,187 276,184 286,185 292,190 296,190 299,192 301,188 300,178 298,175 300,159 303,156 303,153 307,152 307,148 309,146 315,142 321,141";

/** The moon at night: the sun's size and place (centre 330, 225; radius 128). */
const MOON = { x: 330 - 141, y: 225 - 141, size: 282 };

/** How many days the chronicle looks back, today included. */
const CHRONICLE_DAYS = 7;

/** Whether the chronicle is open in place of the menu (for this user, until the scene changes). */
let chronicleOpen = false;

/** Keeps the menu clear of the sidebar as it opens and closes. */
let sidebarWatch = null;

/* -------------------------------------------- */
/*  Settings                                     */
/* -------------------------------------------- */

/** The settings and the hooks. Called at init. */
export function registerLanding() {
  game.settings.register(SYSTEM, SETTING, {
    name: "VARBORG.Landing.SettingName",
    hint: "VARBORG.Landing.SettingHint",
    scope: "world",
    config: true,
    type: String,
    // Filled with the world's scenes once they are loaded (fillSceneChoices).
    choices: { "": "VARBORG.Landing.None" },
    default: "",
    onChange: refreshLanding
  });

  game.settings.register(SYSTEM, WIKI_SETTING, {
    name: "VARBORG.Landing.WikiSettingName",
    hint: "VARBORG.Landing.WikiSettingHint",
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_WIKI,
    // The toolbar's World wiki button and the menu's The World show only while an address is set.
    onChange: () => {
      ui.controls?.render({ reset: true });
      refreshLanding();
    }
  });

  // Where this user last left the wiki window, and its size.
  game.settings.register(SYSTEM, WIKI_PLACE, {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });
  Hooks.on("getSceneControlButtons", addWikiButton);

  // The Dusklands and Emberglow maps, opened from the menu; their Main menu button comes back here.
  registerTravelMaps({ backToMenu: () => landingScene()?.view(), landingScene });

  /** The menu "window": it creates the scene and opens nothing else. */
  class CreateLandingScene extends foundry.applications.api.ApplicationV2 {
    /** @override */
    async render() {
      await createLandingScene();
      return this;
    }
  }
  game.settings.registerMenu(SYSTEM, "createLandingScene", {
    name: "VARBORG.Landing.CreateMenuName",
    label: "VARBORG.Landing.CreateLabel",
    hint: "VARBORG.Landing.CreateHint",
    icon: "fa-solid fa-sun",
    type: CreateLandingScene,
    restricted: true
  });

  Hooks.once("setup", fillSceneChoices);
  for (const hook of ["createScene", "deleteScene"]) Hooks.on(hook, fillSceneChoices);
  Hooks.on("updateScene", (scene, changes) => {
    if ("name" in changes) fillSceneChoices();
  });

  Hooks.on("canvasReady", onCanvasReady);
  Hooks.on("canvasTearDown", removeOverlay);

  // The live details follow the clock, the system's settings and the party.
  Hooks.on("updateWorldTime", refreshDetails);
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(hook, setting => {
      if (setting.key?.startsWith(`${SYSTEM}.`)) refreshDetails();
    });
  }
  // Death's Door is a status effect: its coming and going redraws the portraits.
  for (const hook of ["createActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(hook, effect => {
      if (effect.parent?.type === "character") refreshDetails();
    });
  }
  for (const hook of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(hook, actor => {
      if (["party", "character"].includes(actor.type)) refreshDetails();
    });
  }
}

/** Offer every scene in the world as the landing scene. */
function fillSceneChoices() {
  const setting = game.settings.settings.get(`${SYSTEM}.${SETTING}`);
  if (!setting || !game.scenes) return;
  const choices = { "": "VARBORG.Landing.None" };
  for (const scene of game.scenes.contents.sort((a, b) => a.name.localeCompare(b.name))) choices[scene.id] = scene.name;
  setting.choices = choices;
}

/** The landing scene, if one is set and still exists. */
function landingScene() {
  const id = game.settings.get(SYSTEM, SETTING);
  return id ? game.scenes.get(id) ?? null : null;
}

/** Whether the canvas shows the landing scene now. */
function onLanding() {
  const scene = landingScene();
  return Boolean(scene && canvas.ready && canvas.scene?.id === scene.id);
}

/** Make a scene with the etching as its background, and pick it. */
async function createLandingScene() {
  if (!game.user.isGM) return;
  const name = game.i18n.localize("VARBORG.Landing.SceneName");
  const scene = await Scene.create({
    name,
    width: ART_WIDTH,
    height: ART_HEIGHT,
    padding: 0,
    grid: { type: CONST.GRID_TYPES.GRIDLESS },
    tokenVision: false,
    levels: [{ name, background: { src: ART, color: SCENE_LOOK.color } }],
    transition: { type: SCENE_LOOK.transition }
  });
  if (!scene) return;
  await game.settings.set(SYSTEM, SETTING, scene.id);
  ui.notifications.info(game.i18n.format("VARBORG.Landing.Created", { name }));
}

/* -------------------------------------------- */
/*  The menu screen                              */
/* -------------------------------------------- */

/** A setting changed: show or hide the menu at once. */
function refreshLanding() {
  if (!canvas.ready) return;
  onCanvasReady();
}

/** A scene was drawn: put up the menu, or take it away. */
function onCanvasReady() {
  removeOverlay();
  chronicleOpen = false;
  if (!onLanding()) return;
  document.body.append(buildOverlay());
  document.body.classList.add("vb-landing-active");
  document.body.classList.toggle("vb-landing-player", !game.user.isGM);
  refreshDetails();
  // Keep the picture clear of the sidebar, open or closed.
  const sidebar = document.getElementById("sidebar");
  if (sidebar && window.ResizeObserver) {
    sidebarWatch = new ResizeObserver(fitBesideSidebar);
    sidebarWatch.observe(sidebar);
  }
  fitBesideSidebar();
}

/** Take the menu away and give Foundry's interface back. */
function removeOverlay() {
  document.getElementById(ID)?.remove();
  document.body.classList.remove("vb-landing-active", "vb-landing-player");
  sidebarWatch?.disconnect();
  sidebarWatch = null;
}

/** The menu screen stops where the sidebar begins. */
function fitBesideSidebar() {
  const root = document.getElementById(ID);
  const sidebar = document.getElementById("sidebar");
  if (!root || !sidebar) return;
  root.style.right = `${Math.max(0, window.innerWidth - sidebar.getBoundingClientRect().left)}px`;
}

/** The menu screen: the menu on the left, the etching on the right. */
function buildOverlay() {
  const esc = foundry.utils.escapeHTML;
  const root = document.createElement("div");
  root.id = ID;
  root.className = "vb-landing";

  const items = MENU.map(key => `
    <li class="vb-landing__item${key === "party" ? " is-main" : ""}" data-item="${key}">
      <button type="button" data-spot="${key}">${esc(label(key))}</button>
      ${key === "party" ? `<span class="vb-landing__party"></span>` : ""}
    </li>`).join("");

  root.innerHTML = `
    <div class="vb-landing__menu">
      <header class="vb-landing__header"></header>
      <nav class="vb-landing__nav" aria-label="${esc(game.i18n.localize("VARBORG.Landing.Title"))}">
        <ul>${items}</ul>
      </nav>
      <section class="vb-landing__chronicle"></section>
      <p class="vb-landing__status"></p>
    </div>
    <div class="vb-landing__print">
      <img src="${ART}" alt="">
      <svg class="vb-landing__sky" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <radialGradient id="vb-landing-glow">
            <stop offset="0.55" class="vb-landing__glow-core"/>
            <stop offset="1" class="vb-landing__glow-edge"/>
          </radialGradient>
          <radialGradient id="vb-landing-shadow" cx="0.5" cy="0.35" r="0.75">
            <stop offset="0.5" class="vb-landing__shadow-clear"/>
            <stop offset="1" class="vb-landing__shadow-dark"/>
          </radialGradient>
        </defs>
        <rect class="vb-landing__veil" width="${ART_WIDTH}" height="${ART_HEIGHT}"/>
        <rect class="vb-landing__shadow" width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#vb-landing-shadow)"/>
        <circle class="vb-landing__eclipse" cx="330" cy="225" r="128"/>
        <circle class="vb-landing__glow" cx="330" cy="225" r="160" fill="url(#vb-landing-glow)"/>
      </svg>
      <div class="vb-landing__moon-slot"></div>
    </div>`;

  // One listener for the menu and the portraits.
  root.addEventListener("click", event => {
    const member = event.target.closest("[data-member]")?.dataset.member;
    if (member) return openMember(member);
    const key = event.target.closest("[data-spot]")?.dataset.spot;
    OPEN[key]?.();
  });

  return root;
}

/** A menu item's name. */
function label(key) {
  return game.i18n.localize(`VARBORG.Landing.Spot.${key}`);
}

/* -------------------------------------------- */
/*  The live details                             */
/* -------------------------------------------- */

/** Redraw the date, the sun, the party, the status line and the chronicle, if the menu is up. */
function refreshDetails() {
  const root = document.getElementById(ID);
  if (!root) return;
  const esc = foundry.utils.escapeHTML;
  const i18n = game.i18n;
  const calendar = calendarContext();
  const weather = weatherContext();
  const misery = miseryContext();

  // The sun and the print: the stylesheet reads these.
  root.dataset.phase = calendar.phaseKey;
  root.dataset.misery = String(Math.min(misery.level ?? 0, 7));
  root.classList.toggle("is-sunless", Boolean(misery.sunless || misery.end));
  root.classList.toggle("is-chronicle", chronicleOpen);

  // The title, the date and today's notes this user may see.
  const notes = visibleNotes(calendar.day)
    .map(note => `<li>${esc(note.text)}</li>`)
    .join("");
  root.querySelector(".vb-landing__header").innerHTML = `
    <h1 class="vb-landing__title">${esc(i18n.localize("VARBORG.Landing.Title"))}</h1>
    <p class="vb-landing__date">
      ${esc(i18n.format("VARBORG.Landing.DateLine", { weekday: calendar.weekday, date: calendar.date, phase: calendar.phase }))}
    </p>
    ${notes ? `<ul class="vb-landing__notes">${notes}</ul>` : ""}`;

  // The World only while a wiki address is set.
  const wiki = root.querySelector('.vb-landing__item[data-item="wiki"]');
  if (wiki) wiki.hidden = !game.settings.get(SYSTEM, WIKI_SETTING)?.trim();

  // The party's portraits beside The Party.
  root.querySelector(".vb-landing__party").innerHTML = partyHTML();

  // One quiet line: today's weather, the Misery, the region and travel method.
  const overland = currentOverland();
  const status = [
    weather.on ? [weather.name, weather.hazard].filter(Boolean).join(": ") : "",
    misery.name,
    misery.sunless ? i18n.localize("VARBORG.Misery.SunlessLabel") : "",
    `${i18n.localize(`VARBORG.Travel.RegionTile.${overland.region}`)}, ${i18n.localize(`VARBORG.Travel.Method.${overland.method}`)}`
  ].filter(Boolean);
  root.querySelector(".vb-landing__status").textContent = status.join(" · ");

  // After dusk the moon, in today's phase, takes the sun's place behind the woman.
  const moon = calendar.phaseKey === "night" && calendar.moon?.svg
    ? `<svg class="vb-landing__moon" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <mask id="vb-landing-moon-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${ART_WIDTH}" height="${ART_HEIGHT}">
            <rect width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="white"/>
            <polygon points="${WOMAN_OVER_SUN}" fill="black"/>
          </mask>
        </defs>
        <g mask="url(#vb-landing-moon-cut)">
          ${calendar.moon.svg.replace("<svg ", `<svg x="${MOON.x}" y="${MOON.y}" width="${MOON.size}" height="${MOON.size}" `)}
        </g>
      </svg>`
    : "";
  root.querySelector(".vb-landing__moon-slot").innerHTML = moon;

  // The chronicle, in place of the menu.
  root.querySelector(".vb-landing__chronicle").innerHTML = chronicleOpen ? chronicleHTML() : "";
}

/** Each party member's portrait in an HP ring; dark with a skull at Death's Door, grey when dead. */
function partyHTML() {
  const esc = foundry.utils.escapeHTML;
  const i18n = game.i18n;
  const members = shownParty()?.system.memberActors?.filter(Boolean) ?? [];
  return members.map(actor => {
    const hp = actor.system.hp ?? {};
    const fraction = hp.max > 0 ? Math.max(0, Math.min(1, hp.value / hp.max)) : 0;
    const dead = isDead(actor);
    const door = !dead && atDeathsDoor(actor);
    const state = dead ? i18n.localize("VARBORG.Landing.Dead")
      : door ? i18n.localize("VARBORG.Landing.AtDeathsDoor")
        : i18n.format("VARBORG.Landing.Hp", { value: hp.value ?? 0, max: hp.max ?? 0 });
    const tip = `${actor.name} · ${state}`;
    return `
      <button type="button" class="vb-landing__member${door ? " is-door" : ""}${dead ? " is-dead" : ""}"
        data-member="${actor.id}" style="--vb-landing-hp: ${fraction.toFixed(3)}"
        data-tooltip="${esc(tip)}" aria-label="${esc(tip)}">
        <img src="${esc(actor.img)}" alt="">
        ${door || dead ? `<i class="fa-solid fa-skull vb-landing__member-mark" aria-hidden="true"></i>` : ""}
      </button>`;
  }).join("");
}

/** The Chronicle: open it in place of the menu, or go back to the menu. */
function toggleChronicle() {
  chronicleOpen = !chronicleOpen;
  refreshDetails();
  // Keyboard users land on the first button of what is now shown.
  const root = document.getElementById(ID);
  const target = chronicleOpen ? ".vb-landing__chronicle button" : '.vb-landing__item[data-item="chronicle"] button';
  root?.querySelector(target)?.focus();
}

/**
 * The chronicle: the last days from the day log (module/day-log.mjs),
 * newest first, with each day's weather and Misery.
 */
function chronicleHTML() {
  const esc = foundry.utils.escapeHTML;
  const i18n = game.i18n;
  const today = currentDay();
  const rows = [];
  for (let day = today; day >= Math.max(1, today - CHRONICLE_DAYS + 1); day--) {
    const entry = loggedDay(day);
    const icon = entry?.kind ? WEATHER_ICONS[entry.kind] : "";
    const weather = entry?.weather
      ? `<i class="${icon}" aria-hidden="true"></i> ${esc(entry.weather)}${entry.hazard ? `: ${esc(entry.hazard)}` : ""}`
      : "";
    rows.push(`
      <li class="${day === today ? "is-today" : ""}">
        <span class="vb-landing__chronicle-date">${esc(weekdayName(day))}, ${esc(formatDate(day))}</span>
        ${entry
          ? `<span class="vb-landing__chronicle-line">${weather}${weather ? " · " : ""}${esc(entry.misery)}</span>`
          : `<span class="vb-landing__chronicle-line is-none">${esc(i18n.localize("VARBORG.Landing.ChronicleNone"))}</span>`}
      </li>`);
  }
  return `
    <h2>${esc(label("chronicle"))}</h2>
    <ol>${rows.join("")}</ol>
    <button type="button" data-spot="chronicle" class="vb-landing__back">
      <i class="fa-solid fa-arrow-left" aria-hidden="true"></i> ${esc(i18n.localize("VARBORG.Landing.Back"))}
    </button>`;
}

/* -------------------------------------------- */
/*  What the menu opens                          */
/* -------------------------------------------- */


/**
 * The party sheet: the party of this user's character, or else the first
 * party this user may see.
 */
function openParty() {
  const party = shownParty();
  if (!party) {
    ui.notifications.info(game.i18n.localize("VARBORG.Landing.NoParty"));
    return;
  }
  party.sheet.render({ force: true });
}

/** The party the landing scene shows: this user's, or else the first one this user may see. */
function shownParty() {
  return partyOf(game.user.character) ?? allParties().find(actor => actor.visible) ?? null;
}

/** A party member's sheet, if this user may see it. */
function openMember(id) {
  const actor = game.actors.get(id);
  if (actor?.visible) actor.sheet.render({ force: true });
}

/** The world wiki in a window over the map. */
function openWiki() {
  const url = game.settings.get(SYSTEM, WIKI_SETTING)?.trim();
  if (!url) {
    ui.notifications.info(game.i18n.localize("VARBORG.Landing.NoWiki"));
    return;
  }
  const open = foundry.applications.instances.get(WikiWindow.DEFAULT_OPTIONS.id);
  if (open) open.bringToFront();
  else new WikiWindow({ url }).render({ force: true });
}

/** The toolbar button: open the wiki, or close it if it is open. */
function toggleWiki() {
  const open = foundry.applications.instances.get(WikiWindow.DEFAULT_OPTIONS.id);
  if (open) open.close();
  else openWiki();
}

/** A World wiki button in the token controls (left toolbar), after the panels' buttons. */
function addWikiButton(controls) {
  const tools = controls.tokens?.tools;
  if (!tools) return;
  tools.varBorgWiki = {
    name: "varBorgWiki",
    title: "VARBORG.Landing.WikiOpen",
    icon: "fa-solid fa-chess-rook",
    order: Object.keys(tools).length,
    button: true,
    visible: Boolean(game.settings.get(SYSTEM, WIKI_SETTING)?.trim()),
    onChange: toggleWiki
  };
}

/**
 * A framed window showing the world wiki (step 3). Over the page, an ink
 * bar with Home (back to the wiki's first page) and Open in browser; while
 * a page loads, a veil with the sun turning. The window opens where this
 * user last left it, at the size they left it.
 */
class WikiWindow extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "vb-landing-wiki",
    classes: ["var-borg", "themed", "theme-light", "vb-wiki"],
    window: {
      title: "VARBORG.Landing.WikiTitle",
      icon: "fa-solid fa-chess-rook",
      resizable: true
    },
    position: { width: 960, height: 720 },
    actions: {
      wikiHome() {
        this.goHome();
      },
      openInBrowser() {
        window.open(this.options.url, "_blank", "noopener");
      }
    }
  };

  /** Save the place and size a moment after the window stops moving. */
  #savePlace = foundry.utils.debounce(position => {
    const { left, top, width, height } = position;
    game.settings.set(SYSTEM, WIKI_PLACE, { left, top, width, height });
  }, 500);

  /** @override */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    // Where this user last left the window, if it still fits on the screen.
    const saved = game.settings.get(SYSTEM, WIKI_PLACE) ?? {};
    const fits = Number.isFinite(saved.left) && Number.isFinite(saved.top)
      && saved.left < window.innerWidth - 100 && saved.top < window.innerHeight - 100;
    if (fits) initialized.position = { ...initialized.position, ...saved };
    return initialized;
  }

  /** @override */
  async _renderHTML() {
    const esc = foundry.utils.escapeHTML;
    const i18n = game.i18n;
    const wrap = document.createElement("div");
    wrap.className = "vb-wiki__body is-loading";
    wrap.innerHTML = `
      <nav class="vb-wiki__bar">
        <button type="button" data-action="wikiHome">
          <i class="fa-solid fa-house" aria-hidden="true"></i> ${esc(i18n.localize("VARBORG.Landing.WikiHome"))}
        </button>
        <span class="vb-wiki__address">${esc(this.options.url.replace(/^https?:\/\//, ""))}</span>
        <button type="button" data-action="openInBrowser">
          <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i> ${esc(i18n.localize("VARBORG.Landing.OpenInBrowser"))}
        </button>
      </nav>
      <div class="vb-wiki__stage">
        <iframe class="vb-wiki__frame" referrerpolicy="no-referrer"
          title="${esc(i18n.localize("VARBORG.Landing.WikiTitle"))}"></iframe>
        <div class="vb-wiki__veil" aria-live="polite">
          <i class="fa-solid fa-sun" aria-hidden="true"></i>
          <span>${esc(i18n.localize("VARBORG.Landing.WikiLoading"))}</span>
        </div>
      </div>`;
    const frame = wrap.querySelector("iframe");
    frame.addEventListener("load", () => wrap.classList.remove("is-loading"));
    frame.src = this.options.url;
    return wrap;
  }

  /** @override */
  _replaceHTML(result, content) {
    // Keep the frame once it is loaded, so a redraw does not reload the page.
    if (!content.querySelector("iframe")) content.replaceChildren(result);
  }

  /** @override */
  _onPosition(position) {
    super._onPosition(position);
    this.#savePlace(position);
  }

  /** Back to the wiki's first page, with the veil while it loads. */
  goHome() {
    const body = this.element.querySelector(".vb-wiki__body");
    const frame = this.element.querySelector("iframe");
    if (!frame) return;
    body?.classList.add("is-loading");
    // Setting the same address again reloads it, wherever the reader had gone.
    frame.src = "about:blank";
    frame.src = this.options.url;
  }
}
