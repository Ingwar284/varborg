/**
 * The tactics view: a tilted battlemap with upright figures (visual only).
 *
 * A personal switch that turns the battlemap into a tilted diamond board,
 * with tokens standing upright as standees or lying as raised coins (pegs),
 * drawn by module/canvas/token.mjs.
 * Foundry pans and zooms by setting the canvas stage's pivot and scale; this
 * adds a rotation and skew to the same stage, so clicks, drags, rulers and
 * templates are still worked out through Foundry's own maths.
 * Purely visual: it changes nothing in the rules.
 */

import { tacticsTransform, figureFor, FIGURES, LIFT_PER_SQUARE, toMap, setQuarters } from "../rules/tactics-view.mjs";

const SYSTEM = "var-borg";
/** The client setting that switches the tactics view on or off. */
export const TACTICS_VIEW = "tacticsView";

/** The client setting: how many quarter turns this user has turned the board (0 to 3). */
export const TACTICS_QUARTERS = "tacticsQuarters";

/** The world setting: how tokens stand by default ("standee" or "peg"). */
export const FIGURE_DEFAULT = "tacticsFigureDefault";
/** The scene flag: the view a scene opens in ("" = each user's own choice, "flat" or "tactics"). */
export const START_VIEW = "startView";
const START_VIEWS = ["", "flat", "tactics"];

/** Token flags: the token's own figure ("" = world default) and its standing art. */
export const TACTICS_FIGURE = "tacticsFigure";
export const STANDING_ART = "standingArt";

/** The world setting: how tall one grid distance of height looks, in grid squares. */
export const HEIGHT_SCALE = "tacticsHeightScale";

/** How tall one grid distance (5 ft) of height looks, in grid squares. */
export function heightScale() {
  try { return Number(game.settings.get(SYSTEM, HEIGHT_SCALE)) || LIFT_PER_SQUARE; }
  catch { return LIFT_PER_SQUARE; }
}

/** Whether this user has the tactics view on. */
export function tacticsViewOn() {
  try { return game.settings.get(SYSTEM, TACTICS_VIEW) === true; }
  catch { return false; }
}

/** How this token stands: "standee" or "peg". */
export function tokenFigure(tokenDocument) {
  let worldDefault;
  try { worldDefault = game.settings.get(SYSTEM, FIGURE_DEFAULT); } catch { worldDefault = undefined; }
  return figureFor(tokenDocument?.getFlag?.(SYSTEM, TACTICS_FIGURE), worldDefault);
}

/** The standing art of a token: its own, else its actor's prototype token's, else none. */
export function standingArtOf(tokenDocument) {
  return tokenDocument?.getFlag?.(SYSTEM, STANDING_ART)
    || tokenDocument?.actor?.prototypeToken?.flags?.[SYSTEM]?.[STANDING_ART]
    || "";
}

/** Redraw every token's picture (the view, the default or a token's figure changed). */
export function refreshFigures(tokens = canvas?.tokens?.placeables ?? []) {
  for (const token of tokens) {
    token.renderFlags?.set({
      refreshMesh: true, refreshPosition: true, refreshRotation: true, refreshState: true,
      refreshSize: true, refreshShape: true, refreshBars: true, refreshEffects: true
    });
  }
}

/** Put the tilt on the canvas stage, or take it off. */
export function applyTacticsView() {
  const stage = canvas?.stage;
  if (!stage) return;
  try { setQuarters(game.settings.get(SYSTEM, TACTICS_QUARTERS)); } catch { setQuarters(0); }
  tiltStage();
  refreshFigures();
  Hooks.callAll("varBorgTacticsView", tacticsViewOn());
}

/** Put the tilt (at the board's turn now) on the canvas stage, or take it off. */
export function tiltStage() {
  const stage = canvas?.stage;
  if (!stage) return;
  if (tacticsViewOn()) {
    const { rotation, skewX, skewY } = tacticsTransform();
    stage.rotation = rotation;
    stage.skew.set(skewX, skewY);
  } else {
    stage.rotation = 0;
    stage.skew.set(0, 0);
  }
}

/**
 * The view switch in the token controls. Turning the board and showcase
 * mode fold out beside it on hover (module/canvas/tactics-controls.mjs).
 */
function addTacticsButton(controls) {
  const tools = controls.tokens?.tools;
  if (!tools) return;
  const order = Object.keys(tools).length;
  tools.varBorgTacticsView = {
    name: "varBorgTacticsView",
    title: "VARBORG.TacticsView.Button",
    icon: "fa-solid fa-cube",
    order,
    toggle: true,
    active: tacticsViewOn(),
    visible: true,
    onChange: (event, toggled) => game.settings.set(SYSTEM, TACTICS_VIEW, toggled)
  };
}

/** The figure and standing art fields, on the Appearance tab of Token config and Prototype Token config. */
function addTokenFields(app, element) {
  const token = app.token;
  if (!token || element.querySelector(".var-borg-tactics-figure")) return;
  const imageGroup = element.querySelector('[name="texture.src"]')?.closest(".form-group");
  if (!imageGroup) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const own = token.flags?.[SYSTEM]?.[TACTICS_FIGURE] ?? "";
  const art = foundry.utils.escapeHTML(token.flags?.[SYSTEM]?.[STANDING_ART] ?? "");
  const options = ["", ...FIGURES].map(value => {
    const label = t(value ? `Figure.${value}` : "Figure.default");
    return `<option value="${value}" ${value === own ? "selected" : ""}>${label}</option>`;
  }).join("");
  imageGroup.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-tactics-figure">
      <label for="${app.id}-vb-figure">${t("FigureLabel")}</label>
      <div class="form-fields">
        <select id="${app.id}-vb-figure" name="flags.${SYSTEM}.${TACTICS_FIGURE}">${options}</select>
      </div>
      <p class="hint">${t("FigureHint")}</p>
    </div>
    <div class="form-group var-borg-tactics-figure">
      <label for="${app.id}-vb-standing">${t("StandingArt")}</label>
      <div class="form-fields">
        <file-picker id="${app.id}-vb-standing" name="flags.${SYSTEM}.${STANDING_ART}" type="image" value="${art}"></file-picker>
      </div>
      <p class="hint">${t("StandingArtHint")}</p>
    </div>`);
}

/** A token's own figure or art changed: redraw it. */
function onTokenUpdate(tokenDocument, changes) {
  const flags = changes.flags?.[SYSTEM];
  if (!flags || !(TACTICS_FIGURE in flags || STANDING_ART in flags || `-=${TACTICS_FIGURE}` in flags || `-=${STANDING_ART}` in flags)) return;
  if (tokenDocument.object) refreshFigures([tokenDocument.object]);
}

/** An actor's prototype standing art changed: redraw its tokens. */
function onActorUpdate(actor, changes) {
  if (!changes.prototypeToken?.flags?.[SYSTEM]) return;
  refreshFigures(actor.getActiveTokens());
}

/**
 * The token HUD (right click) in the tactics view. Foundry places it at the
 * token's square as if the map were flat, which on the tilted board is
 * somewhere else on screen: place it around the figure as drawn instead.
 */
function tacticsTokenHUD(Base) {
  return class VarBorgTokenHUD extends Base {
    /** @inheritDoc */
    _updatePosition(position) {
      position = super._updatePosition(position);
      const mesh = this.object?.mesh;
      if (!tacticsViewOn() || !mesh || mesh.destroyed) return position;
      // The HUD layer is not tilted: it starts where the map's corner is on screen, at the map's zoom.
      const origin = canvas.primary.getGlobalPosition();
      const zoom = canvas.stage.scale.x || 1;
      const ui = canvas.dimensions.uiScale;
      const bounds = mesh.getBounds();
      Object.assign(position, {
        left: (bounds.x - origin.x) / zoom,
        top: (bounds.y - origin.y) / zoom,
        width: bounds.width / zoom / ui,
        height: bounds.height / zoom / ui,
        scale: ui
      });
      return position;
    }
  };
}

/**
 * Panning with the arrow keys or by pushing the mouse to the screen edge:
 * Foundry moves along the map's own directions, which on the tilted board
 * is diagonal on screen. In the tactics view these move along the screen.
 */
function panAlongScreen() {
  const Canvas = foundry.canvas.Canvas;
  const animatePan = Canvas.prototype.animatePan;
  let edgePanning = false;
  Canvas.prototype.animatePan = function(view = {}) {
    const byKeys = (game.keyboard?.panKeys?.size ?? 0) > 0;
    if (!tacticsViewOn() || !(byKeys || edgePanning) || !Number.isFinite(view.x) || !Number.isFinite(view.y)) {
      return animatePan.call(this, view);
    }
    // The same distance, along the screen direction that was asked for.
    const pivot = this.stage.pivot;
    const along = toMap({ x: view.x - pivot.x, y: view.y - pivot.y });
    return animatePan.call(this, { ...view, x: pivot.x + along.x, y: pivot.y + along.y });
  };
  const onDragCanvasPan = Canvas.prototype._onDragCanvasPan;
  Canvas.prototype._onDragCanvasPan = function(event) {
    edgePanning = true;
    try { return onDragCanvasPan.call(this, event); }
    finally { edgePanning = false; }
  };
}

/** The "Opens in" field in Scene config: each user's own choice, the normal view or the tactics view. */
function addSceneField(app, element) {
  const scene = app.document;
  if (!scene || element.querySelector(".var-borg-start-view")) return;
  const anchor = (element.querySelector('[name="navigation"]') ?? element.querySelector('[name="name"]'))?.closest(".form-group");
  if (!anchor) return;
  const t = key => foundry.utils.escapeHTML(game.i18n.localize(`VARBORG.TacticsView.${key}`));
  const chosen = scene.getFlag(SYSTEM, START_VIEW) ?? "";
  const labels = { "": "StartView.own", flat: "StartView.flat", tactics: "StartView.tactics" };
  const options = START_VIEWS.map(value =>
    `<option value="${value}" ${value === chosen ? "selected" : ""}>${t(labels[value])}</option>`).join("");
  anchor.insertAdjacentHTML("afterend", `
    <div class="form-group var-borg-start-view">
      <label for="${app.id}-vb-start-view">${t("StartViewLabel")}</label>
      <div class="form-fields">
        <select id="${app.id}-vb-start-view" name="flags.${SYSTEM}.${START_VIEW}">${options}</select>
      </div>
      <p class="hint">${t("StartViewHint")}</p>
    </div>`);
}

/** The scene last opened, so its starting view is set once (not again on a Level change or redraw). */
let openedScene = null;

/** A scene opened: switch to the view it opens in, if it sets one. */
async function startSceneView() {
  const scene = canvas?.scene;
  if (!scene || scene.id === openedScene) return;
  openedScene = scene.id;
  const start = scene.getFlag(SYSTEM, START_VIEW);
  if (start !== "flat" && start !== "tactics") return;
  const wanted = start === "tactics";
  if (tacticsViewOn() !== wanted) await game.settings.set(SYSTEM, TACTICS_VIEW, wanted);
}

/** Register the setting, the button and the hooks. */
export function registerTacticsView() {
  game.settings.register(SYSTEM, TACTICS_VIEW, {
    name: "VARBORG.Settings.TacticsView.Name",
    hint: "VARBORG.Settings.TacticsView.Hint",
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: true,
    type: Boolean,
    // On for everyone who has not chosen; each user can switch it off.
    default: true,
    onChange: () => {
      applyTacticsView();
      // Keep the button in step when the setting is changed from the settings window.
      const tool = ui.controls?.controls?.tokens?.tools?.varBorgTacticsView;
      if (tool) tool.active = tacticsViewOn();
      ui.controls?.render();
    }
  });
  game.settings.register(SYSTEM, TACTICS_QUARTERS, {
    // Stored per player (not per browser), so two logins on one computer keep their own.
    scope: "user",
    config: false,
    type: Number,
    default: 0,
    // Turn the board, and redraw the figures, ground and walls for it.
    onChange: () => applyTacticsView()
  });
  game.settings.register(SYSTEM, FIGURE_DEFAULT, {
    name: "VARBORG.Settings.TacticsFigureDefault.Name",
    hint: "VARBORG.Settings.TacticsFigureDefault.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      standee: "VARBORG.TacticsView.Figure.standee",
      peg: "VARBORG.TacticsView.Figure.peg"
    },
    default: "standee",
    onChange: () => refreshFigures()
  });
  game.settings.register(SYSTEM, HEIGHT_SCALE, {
    name: "VARBORG.Settings.TacticsHeightScale.Name",
    hint: "VARBORG.Settings.TacticsHeightScale.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0.25, max: 1.5, step: 0.05 },
    default: LIFT_PER_SQUARE,
    // Raise the ground and the figures again.
    onChange: () => applyTacticsView()
  });
  CONFIG.Token.hudClass = tacticsTokenHUD(CONFIG.Token.hudClass);
  panAlongScreen();
  Hooks.on("getSceneControlButtons", addTacticsButton);
  Hooks.on("renderTokenConfig", addTokenFields);
  Hooks.on("renderPrototypeTokenConfig", addTokenFields);
  Hooks.on("updateToken", onTokenUpdate);
  Hooks.on("updateActor", onActorUpdate);
  Hooks.on("canvasReady", applyTacticsView);
  // A scene can open in the normal or the tactics view.
  Hooks.on("renderSceneConfig", addSceneField);
  Hooks.on("canvasReady", startSceneView);
}
