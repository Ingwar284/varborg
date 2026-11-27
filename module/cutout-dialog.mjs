/**
 * The Cut out token dialog (designer request, 22 November 2026), opened by
 * the scissors button on the portrait of every actor sheet.
 *
 * The art is made black and white at a threshold set with a slider (as
 * Krita's Threshold filter), the paper around the figure is cleared, and a
 * preview shows the result as the controls move. Left: the preview and its
 * tools; right: the settings in three boxes.
 * - Show: the cut-out, or the token as it will look in the VÅR BORG ring.
 * - Black and white: Threshold (Auto for the best split) and Lighten.
 * - Clean up: Close gaps, Holes and Clear specks.
 * - Finish: Outline, Paper and Use as art.
 * - Cut-out preview: the Fill tool turns a white area clear or a clear area
 *   white; the Clear, White and Ink brushes paint. Scroll zooms, a drag with
 *   the right or middle button moves around, Fit shows it all. Undo takes
 *   the last fill or stroke back; Start over clears them all and puts the
 *   settings back. Hold Original (or Space) to see the art itself.
 * - Token preview: drag to move the figure, scroll to resize it, Centre to
 *   put it back; Ground shows it on clear, light or dark ground.
 * - New art: paste an image (Ctrl+V or Paste) or drop an image file on the
 *   preview to cut it out instead. It is uploaded to the world's
 *   var-borg-tokens folder, so it is kept with the cut-out's memory.
 * - Keys: Ctrl+Z undo; F, C, W, I the tools; [ and ] the brush; + and -
 *   zoom, 0 fit; T switches Cut-out and Token; hold Space for the original.
 * "Make token" turns the cut-out into the token, popping out of the ring
 * (module/token-art.mjs).
 *
 * Remembering: when the dialog closes (made or not), the settings, fills,
 * strokes and framing are kept on the actor (flag var-borg.cutout) with the
 * art they belong to, and come back when it opens again for that art, or
 * for the cut-out made from it with Use as art. The view, tool and brush are
 * remembered for everyone until Foundry is reloaded.
 *
 * The rules of the cut-out are in module/rules/cutout.mjs. Saving needs
 * permission to upload files (the Dark Master, by default), so only such
 * users see the button.
 */

import {
  CLEAR, INK, PAPER, SETTING_DEFAULTS, luminance, bestThreshold, lightenHistogram, basePass, applyEdits, addOutline, workingSize,
  clampView, zoomView, packMemory, memoryFor
} from "./rules/cutout.mjs";
import { DEFAULT_TOKEN, TOKEN_SIZE, INNER_RADIUS } from "./rules/token-art.mjs";
import { tokenFromPicture, loadPicture, drawFromArt, save, uploadToWorld, NO_TOKEN_OPTION } from "./token-art.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";

const { DialogV2 } = foundry.applications.api;

const SYSTEM = "var-borg";
const MEMORY_FLAG = "cutout";
const RING_SHEET = "systems/var-borg/assets/token-ring/etched-ring.png";
const BONE = [0xec, 0xe4, 0xd2];
const BONE_CSS = "#ece4d2";

/** The view, tool and brush (and the settings for art without a memory), kept until a reload. */
const remembered = { show: "cutout", tool: "fill", brush: 12, ground: "checker", useAsArt: false, ...SETTING_DEFAULTS };

/** The tools of the Cut-out preview: a fill, or a brush painting this value. */
const TOOLS = { fill: null, clear: CLEAR, white: PAPER, ink: INK };
const TOOL_ICONS = { fill: "fa-fill-drip", clear: "fa-eraser", white: "fa-paintbrush", ink: "fa-pen-nib" };
/** The keys of the tools. */
const TOOL_KEYS = { f: "fill", c: "clear", w: "white", i: "ink" };
/** The grounds of the Token preview. */
const GROUNDS = ["checker", "light", "dark"];

/** The scissors button on a portrait (templates/actor/portrait-cutout.hbs). */
export const CUTOUT_PARTIAL = "systems/var-borg/templates/actor/portrait-cutout.hbs";

/** Called from the init hook: load the scissors button for the sheets. */
export function registerCutout() {
  foundry.applications.handlebars.loadTemplates([CUTOUT_PARTIAL]);
}

/** The sheets' cutOutToken action (`this` is the sheet). */
export function cutOutTokenAction() {
  if (this.isEditable) return openCutout(this.actor);
}

/** Whether this user may cut out a token for this actor. */
export function canCutOut(actor) {
  return !!actor?.isOwner && game.user.can("FILES_UPLOAD") && !!actor.img && actor.img !== DEFAULT_TOKEN;
}

/** Open the dialog for an actor. */
export async function openCutout(actor) {
  const i18n = game.i18n;
  if (!canCutOut(actor)) return;

  // The remembered cut-out, and the art it was made from.
  let saved = memoryFor(actor.getFlag(SYSTEM, MEMORY_FLAG), actor.img);
  let source = saved?.src ?? actor.img;
  let art = await readArt(source);
  if (!art && saved) {
    saved = null;
    source = actor.img;
    art = await readArt(source);
  }
  if (!art) return ui.notifications.warn(i18n.localize("VARBORG.Cutout.Unreadable"));
  if (saved && !memoryFor(saved, actor.img, art)) saved = null;
  const ring = await loadPicture(RING_SHEET).catch(() => null);

  /** The best split between dark and light, for the art as lightened. */
  const autoFor = lighten => bestThreshold(lightenHistogram(art.histogram, lighten));
  const speckSize = () => Math.max(4, Math.round((art.width * art.height) / 4000));
  /** Holes 1-10: holes of at least 5% down to 0.5% of the picture are cleared. */
  const holeSize = step => (step > 0 ? Math.round(art.width * art.height * (0.055 - (0.005 * step))) : 0);
  const cutCanvas = document.createElement("canvas");
  cutCanvas.width = art.width;
  cutCanvas.height = art.height;
  const tokenCanvas = document.createElement("canvas");
  tokenCanvas.width = tokenCanvas.height = TOKEN_SIZE;
  cutCanvas.classList.add("vb-cutout__canvas", "is-cut");
  tokenCanvas.classList.add("vb-cutout__canvas", "is-token");

  /** Where the settings start: the remembered cut-out, else the last choices. */
  const start = { ...remembered, ...(saved?.settings ?? {}) };
  start.threshold ??= autoFor(start.lighten);
  /** The fills and brush strokes made in the Cut-out preview, in order; the last cut-out. */
  const edits = saved ? structuredClone(saved.edits ?? []) : [];
  let lastOut = null;
  /** The figure moved (token pixels) and resized in the Token preview. */
  const framing = { x: 0, y: 0, zoom: 1, ...(saved?.framing ?? {}) };
  /** While the original art is shown instead of the cut-out (Original, or Space). */
  let comparing = false;
  /** The latest choices in the form, kept for remembering when the dialog closes. */
  let current = null;

  /*
   * The cut-out is worked out in stages, each kept until it must change, so
   * drawing stays quick: the base (threshold, background, holes, specks)
   * changes only with those settings; the finished fills and strokes are
   * added to it once each; while a stroke is being drawn, only that stroke is
   * added to a copy; the outline is laid last.
   */
  let base = null, baseKey = null;
  let committed = null, committedCount = 0, committedVersion = -1;
  /** Raised when edits are taken away (Undo, Start over), so the finished edits are done again. */
  let editsVersion = 0;
  /** The stroke being drawn, if any (the last of the edits). */
  let activeStroke = null;
  /** The finished edits with the stroke being drawn added, as far as it was painted. */
  let strokeOut = null, strokeFrom = null, strokeBase = null, strokeDone = 0;
  let image = null, pixels = null;
  /** Whether new art was pasted or dropped in. */
  let pasted = false;

  /** Cut out other art from now on: everything done to the old art is let go. */
  const useArt = (newArt, newSource) => {
    art = newArt;
    source = newSource;
    pasted = true;
    cutCanvas.width = art.width;
    cutCanvas.height = art.height;
    base = baseKey = committed = lastOut = image = pixels = null;
    activeStroke = strokeOut = strokeFrom = strokeBase = null;
    committedCount = 0;
    editsVersion++;
    edits.length = 0;
    Object.assign(framing, { x: 0, y: 0, zoom: 1 });
  };

  /** Draw the cut-out with these choices. */
  const paintCut = ({ threshold, grow, specks, paper, lighten, outline, holes }) => {
    const { width, height } = art;
    const key = [threshold, lighten, grow, holes, specks].join("|");
    if (key !== baseKey) {
      base = basePass(art, threshold, { speck: specks ? speckSize() : 0, grow, lighten, holes: holeSize(holes) });
      baseKey = key;
      committed = null;
    }
    const done = activeStroke ? edits.length - 1 : edits.length;
    if (!committed || committedVersion !== editsVersion || committedCount > done) {
      committed = applyEdits(base.slice(), width, height, edits.slice(0, done));
    } else if (committedCount < done) {
      applyEdits(committed, width, height, edits.slice(committedCount, done));
    }
    committedCount = done;
    committedVersion = editsVersion;
    let out = committed;
    if (activeStroke) {
      // Only the new part of the stroke is painted each time.
      if (!strokeOut || strokeFrom !== activeStroke || strokeBase !== committed) {
        strokeOut = committed.slice();
        strokeFrom = activeStroke;
        strokeBase = committed;
        strokeDone = 0;
      }
      const points = activeStroke.points.slice(Math.max(0, strokeDone - 1));
      applyEdits(strokeOut, width, height, [{ ...activeStroke, points }]);
      strokeDone = activeStroke.points.length;
      out = strokeOut;
    } else strokeOut = strokeFrom = null;
    if (outline > 0) out = addOutline(out === committed ? committed.slice() : out, width, height, outline);
    lastOut = out;

    // One 32-bit write per pixel (red in the low byte, alpha in the high byte).
    const ctx = cutCanvas.getContext("2d");
    if (!image) {
      image = ctx.createImageData(width, height);
      pixels = new Uint32Array(image.data.buffer);
    }
    const light = paper === "bone" ? BONE : [255, 255, 255];
    const inkColour = 0xff000000;
    const paperColour = (0xff000000 | (light[2] << 16) | (light[1] << 8) | light[0]) >>> 0;
    for (let i = 0; i < out.length; i++) {
      const value = out[i];
      pixels[i] = value === INK ? inkColour : value === PAPER ? paperColour : 0;
    }
    ctx.putImageData(image, 0, 0);
  };

  /** Show the art itself in the cut-out's place (the cut-out is drawn again on the next redraw). */
  const paintOriginal = () => {
    const ctx = cutCanvas.getContext("2d");
    ctx.clearRect(0, 0, art.width, art.height);
    ctx.drawImage(art.canvas, 0, 0);
  };

  /** Draw the token preview: the ring's background, the ring, and the figure over it. */
  const paintToken = () => {
    const ctx = tokenCanvas.getContext("2d");
    const half = TOKEN_SIZE / 2;
    ctx.clearRect(0, 0, TOKEN_SIZE, TOKEN_SIZE);
    ctx.beginPath();
    ctx.arc(half, half, INNER_RADIUS * half * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = BONE_CSS;
    ctx.fill();
    if (ring) ctx.drawImage(tintedRing(ring), 0, 0, TOKEN_SIZE, TOKEN_SIZE);
    const figure = drawFromArt(cutCanvas, framing);
    if (figure) ctx.drawImage(figure, 0, 0);
  };

  /** A slider row: label, slider and its value. */
  const slider = (name, min, max, step, value, key) => `
        <div class="form-group">
          <label for="vb-cutout-${name}" data-tooltip="VARBORG.Cutout.${key}Hint">${i18n.localize(`VARBORG.Cutout.${key}`)}</label>
          <div class="form-fields">
            <input id="vb-cutout-${name}" type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}">
            <output class="vb-cutout__value" data-for="${name}">${value}</output>
          </div>
        </div>`;
  /** A tick box row. */
  const tick = (name, checked, key) => `
        <div class="form-group">
          <label for="vb-cutout-${name}" data-tooltip="VARBORG.Cutout.${key}Hint">${i18n.localize(`VARBORG.Cutout.${key}`)}</label>
          <div class="form-fields"><input id="vb-cutout-${name}" type="checkbox" name="${name}" ${checked ? "checked" : ""}></div>
        </div>`;
  /** A row of tabs (radio buttons). */
  const tabs = (name, values, chosen, label, extraClass = "") => `
        <div class="vb-cutout__show ${extraClass}" role="radiogroup" aria-label="${i18n.localize(label)}">
          ${values.map(({ value, text, hint, icon }) => `
            <label class="vb-cutout__tab" ${hint ? `data-tooltip="${hint}"` : ""}>
              <input type="radio" name="${name}" value="${value}" ${chosen === value ? "checked" : ""}>
              <span>${icon ? `<i class="fa-solid ${icon}" inert></i> ` : ""}${i18n.localize(text)}</span>
            </label>`).join("")}
        </div>`;
  const iconButton = (cls, key, icon) => `
            <button type="button" class="vb-cutout__icon ${cls}" data-tooltip="VARBORG.Cutout.${key}" aria-label="${i18n.localize(`VARBORG.Cutout.${key}`)}">
              <i class="fa-solid ${icon}" inert></i></button>`;
  const cap = word => word[0].toUpperCase() + word.slice(1);

  const content = `
    <div class="vb-cutout" tabindex="-1">
      <div class="vb-cutout__view">
        ${tabs("show", ["cutout", "token"].map(show => ({ value: show, text: `VARBORG.Cutout.Show${show === "token" ? "Token" : "Cutout"}` })),
          remembered.show, "VARBORG.Cutout.Show")}
        <div class="vb-cutout__preview"></div>

        <div class="vb-cutout__bar" data-show="cutout">
          ${tabs("tool", Object.keys(TOOLS).map(tool => ({
            value: tool, text: `VARBORG.Cutout.Tool${cap(tool)}`, hint: `VARBORG.Cutout.Tool${cap(tool)}Hint`, icon: TOOL_ICONS[tool]
          })), remembered.tool, "VARBORG.Cutout.Tool", "vb-cutout__toolset")}
        </div>
        <div class="vb-cutout__bar" data-show="cutout">
          <label class="vb-cutout__size" data-tooltip="VARBORG.Cutout.BrushHint">
            <i class="fa-solid fa-circle-dot" inert></i>
            <input type="range" name="brush" aria-label="${i18n.localize("VARBORG.Cutout.Brush")}" min="2" max="60" step="1" value="${remembered.brush}">
          </label>
          <span class="vb-cutout__zoom">
            ${iconButton("vb-cutout__zoom-out", "ZoomOut", "fa-magnifying-glass-minus")}
            <output class="vb-cutout__zoom-value">100%</output>
            ${iconButton("vb-cutout__zoom-in", "ZoomIn", "fa-magnifying-glass-plus")}
            ${iconButton("vb-cutout__fit", "FitHint", "fa-expand")}
          </span>
        </div>
        <div class="vb-cutout__bar" data-show="cutout">
          <button type="button" class="vb-cutout__compare" data-tooltip="VARBORG.Cutout.OriginalHint">
            <i class="fa-solid fa-eye" inert></i> ${i18n.localize("VARBORG.Cutout.Original")}</button>
          <button type="button" class="vb-cutout__paste" data-tooltip="VARBORG.Cutout.PasteHint">
            <i class="fa-solid fa-paste" inert></i> ${i18n.localize("VARBORG.Cutout.Paste")}</button>
          <span class="vb-cutout__spacer"></span>
          <button type="button" class="vb-cutout__undo" data-tooltip="VARBORG.Cutout.UndoHint" disabled>
            <i class="fa-solid fa-rotate-left" inert></i> ${i18n.localize("VARBORG.Cutout.Undo")}</button>
          <button type="button" class="vb-cutout__reset" data-tooltip="VARBORG.Cutout.StartOverHint">
            <i class="fa-solid fa-arrows-rotate" inert></i> ${i18n.localize("VARBORG.Cutout.StartOver")}</button>
        </div>
        <p class="hint vb-cutout__tip" data-show="cutout">
          ${i18n.localize("VARBORG.Cutout.TipCutout")}
          <i class="fa-solid fa-keyboard vb-cutout__keys" data-tooltip="VARBORG.Cutout.Keys" aria-label="${i18n.localize("VARBORG.Cutout.Keys")}"></i>
        </p>

        <div class="vb-cutout__bar" data-show="token">
          ${tabs("ground", GROUNDS.map(ground => ({
            value: ground, text: `VARBORG.Cutout.Ground${cap(ground)}`, hint: "VARBORG.Cutout.GroundHint"
          })), remembered.ground, "VARBORG.Cutout.Ground", "vb-cutout__grounds")}
          <button type="button" class="vb-cutout__centre" data-tooltip="VARBORG.Cutout.CentreHint">
            <i class="fa-solid fa-crosshairs" inert></i> ${i18n.localize("VARBORG.Cutout.Centre")}</button>
        </div>
        <p class="hint vb-cutout__tip" data-show="token">${i18n.localize("VARBORG.Cutout.TipToken")}</p>
      </div>

      <div class="vb-cutout__controls">
        <fieldset>
          <legend>${i18n.localize("VARBORG.Cutout.SectionTones")}</legend>
          <div class="form-group">
            <label for="vb-cutout-threshold" data-tooltip="VARBORG.Cutout.ThresholdHint">${i18n.localize("VARBORG.Cutout.Threshold")}</label>
            <div class="form-fields">
              <input id="vb-cutout-threshold" type="range" name="threshold" min="1" max="254" step="1" value="${start.threshold}">
              <output class="vb-cutout__value" data-for="threshold">${start.threshold}</output>
              <button type="button" class="vb-cutout__auto" data-tooltip="VARBORG.Cutout.AutoHint">${i18n.localize("VARBORG.Cutout.Auto")}</button>
            </div>
          </div>
          ${slider("lighten", 0, 100, 5, start.lighten, "Lighten")}
        </fieldset>
        <fieldset>
          <legend>${i18n.localize("VARBORG.Cutout.SectionClean")}</legend>
          ${slider("grow", 0, 12, 1, start.grow, "Grow")}
          ${slider("holes", 0, 10, 1, start.holes, "Holes")}
          ${tick("specks", start.specks, "Specks")}
        </fieldset>
        <fieldset>
          <legend>${i18n.localize("VARBORG.Cutout.SectionFinish")}</legend>
          ${slider("outline", 0, 10, 1, start.outline, "Outline")}
          <div class="form-group">
            <label for="vb-cutout-paper" data-tooltip="VARBORG.Cutout.PaperHint">${i18n.localize("VARBORG.Cutout.Paper")}</label>
            <div class="form-fields">
              <select id="vb-cutout-paper" name="paper">
                ${["white", "bone"].map(paper => `<option value="${paper}" ${start.paper === paper ? "selected" : ""}>${
                  i18n.localize(`VARBORG.Cutout.Paper${cap(paper)}`)}</option>`).join("")}
              </select>
            </div>
          </div>
          ${tick("useAsArt", remembered.useAsArt, "UseAsArt")}
        </fieldset>
      </div>
    </div>`;

  /** The choices in the form. */
  const read = form => ({
    show: form.elements.show.value,
    threshold: form.elements.threshold.valueAsNumber,
    grow: form.elements.grow.valueAsNumber,
    lighten: form.elements.lighten.valueAsNumber,
    outline: form.elements.outline.valueAsNumber,
    holes: form.elements.holes.valueAsNumber,
    specks: form.elements.specks.checked,
    paper: form.elements.paper.value,
    useAsArt: form.elements.useAsArt.checked,
    tool: form.elements.tool.value,
    brush: form.elements.brush.valueAsNumber,
    ground: form.elements.ground.value
  });

  const choice = await DialogV2.wait({
    classes: [...VB_DIALOG_CLASSES, "var-borg-cutout"],
    window: { title: i18n.format("VARBORG.Cutout.Title", { name: actor.name }), icon: "fa-solid fa-scissors" },
    position: { width: 780 },
    content,
    buttons: [
      {
        action: "make", label: "VARBORG.Cutout.Make", icon: "fa-solid fa-circle-user", default: true,
        callback: (event, button) => read(button.form)
      },
      { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" }
    ],
    render: (event, dialog) => {
      const root = dialog.element;
      const form = root instanceof HTMLFormElement ? root : root.querySelector("form");
      const body = root.querySelector(".vb-cutout");
      const preview = root.querySelector(".vb-cutout__preview");
      const undo = root.querySelector(".vb-cutout__undo");
      let pending = false;
      const redraw = () => {
        const now = current = read(form);
        for (const output of root.querySelectorAll("output[data-for]")) output.textContent = now[output.dataset.for];
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          const latest = current = read(form);
          paintCut(latest);
          const token = latest.show === "token";
          if (token) paintToken();
          else if (comparing) paintOriginal();
          const shown = token ? tokenCanvas : cutCanvas;
          preview.classList.toggle("is-token", token);
          for (const ground of GROUNDS) preview.classList.toggle(`is-ground-${ground}`, token && latest.ground === ground);
          if (preview.firstChild !== shown) preview.replaceChildren(shown, cursor);
          for (const el of root.querySelectorAll(".vb-cutout [data-show]")) el.hidden = el.dataset.show !== latest.show;
          cutCanvas.classList.toggle("is-brush", latest.tool !== "fill");
          undo.disabled = !edits.length;
        });
      };
      /** Set a form field and redraw. */
      const setField = (name, value) => {
        const field = form.elements[name];
        if (field instanceof RadioNodeList) {
          for (const radio of field) radio.checked = radio.value === value;
        } else if (field.type === "checkbox") field.checked = !!value;
        else field.value = value;
        redraw();
      };

      root.querySelector(".vb-cutout__auto").addEventListener("click", () => {
        setField("threshold", autoFor(form.elements.lighten.valueAsNumber));
      });

      // Cut-out preview. Where a pointer is, in the art's own pixels.
      const toArt = event => {
        const box = cutCanvas.getBoundingClientRect();
        if (!box.width || !box.height) return null;
        return {
          x: ((event.clientX - box.left) / box.width) * art.width,
          y: ((event.clientY - box.top) / box.height) * art.height,
          perPixel: art.width / box.width
        };
      };
      // The brush's outline follows the pointer.
      const cursor = document.createElement("div");
      cursor.className = "vb-cutout__cursor";
      cursor.hidden = true;
      let lastPointer = null;
      const showCursor = event => {
        if (event) lastPointer = { clientX: event.clientX, clientY: event.clientY };
        const tool = form.elements.tool.value;
        if (tool === "fill" || !lastPointer) { cursor.hidden = true; return; }
        const size = form.elements.brush.valueAsNumber;
        const box = preview.getBoundingClientRect();
        cursor.hidden = false;
        cursor.style.width = cursor.style.height = `${size}px`;
        cursor.style.left = `${lastPointer.clientX - box.left - (size / 2)}px`;
        cursor.style.top = `${lastPointer.clientY - box.top - (size / 2)}px`;
      };

      // Zooming: the picture is scaled and moved inside the preview's frame.
      let view = { zoom: 1, x: 0, y: 0 };
      const fitted = () => ({ width: cutCanvas.offsetWidth || 1, height: cutCanvas.offsetHeight || 1 });
      const zoomValue = root.querySelector(".vb-cutout__zoom-value");
      const applyView = next => {
        view = clampView(next, fitted());
        cutCanvas.style.transform = view.zoom > 1 ? `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` : "";
        cutCanvas.classList.toggle("is-zoomed", view.zoom > 1);
        zoomValue.textContent = `${Math.round(view.zoom * 100)}%`;
      };
      /** The pointer, from the fitted picture's top left (its place before zooming). */
      const fromFitted = event => {
        const box = preview.getBoundingClientRect();
        return { x: event.clientX - box.left - cutCanvas.offsetLeft, y: event.clientY - box.top - cutCanvas.offsetTop };
      };
      const zoomBy = (factor, at) => {
        const size = fitted();
        applyView(zoomView(view, view.zoom * factor, at ?? { x: size.width / 2, y: size.height / 2 }, size));
      };
      const fit = () => applyView({ zoom: 1, x: 0, y: 0 });
      cutCanvas.addEventListener("wheel", event => {
        event.preventDefault();
        zoomBy(Math.exp(-event.deltaY * 0.0015), fromFitted(event));
      }, { passive: false });
      root.querySelector(".vb-cutout__zoom-in").addEventListener("click", () => zoomBy(1.5));
      root.querySelector(".vb-cutout__zoom-out").addEventListener("click", () => zoomBy(1 / 1.5));
      root.querySelector(".vb-cutout__fit").addEventListener("click", fit);
      cutCanvas.addEventListener("contextmenu", event => event.preventDefault());

      // Keys reach the dialog once the preview has been used.
      preview.addEventListener("pointerdown", () => body.focus({ preventScroll: true }));

      // Moving the zoomed picture: the right or middle button, or Fill (a drag, not a click).
      let pan = null;
      let panned = false;
      cutCanvas.addEventListener("pointerdown", event => {
        const fill = form.elements.tool.value === "fill";
        if (!(event.button === 1 || event.button === 2 || (event.button === 0 && fill))) return;
        if (event.button === 1) event.preventDefault();
        pan = { x: event.clientX, y: event.clientY, from: { ...view }, pointer: event.pointerId, moving: event.button !== 0 };
        panned = false;
        if (pan.moving) cutCanvas.setPointerCapture(event.pointerId);
      });
      cutCanvas.addEventListener("pointermove", event => {
        if (!pan) return;
        const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
        if (!pan.moving) {
          if (Math.hypot(dx, dy) < 4) return;
          pan.moving = true;
          cutCanvas.setPointerCapture(pan.pointer);
        }
        panned = true;
        cutCanvas.classList.add("is-panning");
        applyView({ ...pan.from, x: pan.from.x + dx, y: pan.from.y + dy });
      });
      const endPan = () => { pan = null; cutCanvas.classList.remove("is-panning"); };
      cutCanvas.addEventListener("pointerup", endPan);
      cutCanvas.addEventListener("pointercancel", endPan);

      // The Fill tool: a click turns the white or clear area under it over.
      cutCanvas.addEventListener("click", event => {
        if (panned) { panned = false; return; }
        if (form.elements.tool.value !== "fill" || !lastOut || comparing) return;
        const at = toArt(event);
        if (!at) return;
        const x = Math.floor(at.x), y = Math.floor(at.y);
        if (x < 0 || y < 0 || x >= art.width || y >= art.height) return;
        const index = (y * art.width) + x;
        if (lastOut[index] === INK) return;
        edits.push({ type: "fill", index });
        redraw();
      });

      // The brushes: a stroke paints clear, white or ink.
      cutCanvas.addEventListener("pointerdown", event => {
        const value = TOOLS[form.elements.tool.value];
        if (event.button !== 0 || value === null || value === undefined || comparing) return;
        const at = toArt(event);
        if (!at) return;
        cutCanvas.setPointerCapture(event.pointerId);
        const radius = (form.elements.brush.valueAsNumber / 2) * at.perPixel;
        activeStroke = { type: "paint", value, radius, points: [[at.x, at.y]] };
        edits.push(activeStroke);
        redraw();
      });
      cutCanvas.addEventListener("pointermove", event => {
        showCursor(event);
        if (!activeStroke) return;
        const at = toArt(event);
        if (!at) return;
        activeStroke.points.push([at.x, at.y]);
        redraw();
      });
      const endStroke = () => {
        if (!activeStroke) return;
        activeStroke = null;
        redraw();
      };
      cutCanvas.addEventListener("pointerup", endStroke);
      cutCanvas.addEventListener("pointercancel", endStroke);
      cutCanvas.addEventListener("pointerleave", () => { if (!activeStroke) { cursor.hidden = true; lastPointer = null; } });

      // Undo and Start over.
      const undoLast = () => {
        if (!edits.length || activeStroke) return;
        edits.pop();
        editsVersion++;
        redraw();
      };
      undo.addEventListener("click", undoLast);
      root.querySelector(".vb-cutout__reset").addEventListener("click", async () => {
        if (edits.length) {
          const sure = await DialogV2.confirm({
            classes: VB_DIALOG_CLASSES,
            window: { title: "VARBORG.Cutout.StartOver" },
            content: `<p>${i18n.format("VARBORG.Cutout.StartOverSure", { count: edits.length })}</p>`,
            rejectClose: false
          });
          if (!sure) return;
        }
        edits.length = 0;
        editsVersion++;
        Object.assign(framing, { x: 0, y: 0, zoom: 1 });
        for (const [name, value] of Object.entries(SETTING_DEFAULTS)) setField(name, value);
        setField("threshold", autoFor(SETTING_DEFAULTS.lighten));
        fit();
      });

      // Original: hold the button (or Space) to see the art itself.
      const compare = on => {
        if (comparing === on) return;
        comparing = on;
        root.querySelector(".vb-cutout__compare").classList.toggle("is-active", on);
        redraw();
      };
      const compareButton = root.querySelector(".vb-cutout__compare");
      compareButton.addEventListener("pointerdown", event => {
        compareButton.setPointerCapture(event.pointerId);
        compare(true);
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) compareButton.addEventListener(type, () => compare(false));

      // Token preview: drag to move the figure, scroll to resize it.
      let drag = null;
      tokenCanvas.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        tokenCanvas.setPointerCapture(event.pointerId);
        drag = { x: event.clientX, y: event.clientY, from: { ...framing } };
        tokenCanvas.classList.add("is-dragging");
      });
      tokenCanvas.addEventListener("pointermove", event => {
        if (!drag) return;
        const perPixel = TOKEN_SIZE / (tokenCanvas.getBoundingClientRect().width || TOKEN_SIZE);
        framing.x = drag.from.x + ((event.clientX - drag.x) * perPixel);
        framing.y = drag.from.y + ((event.clientY - drag.y) * perPixel);
        redraw();
      });
      const endDrag = () => { drag = null; tokenCanvas.classList.remove("is-dragging"); };
      tokenCanvas.addEventListener("pointerup", endDrag);
      tokenCanvas.addEventListener("pointercancel", endDrag);
      tokenCanvas.addEventListener("wheel", event => {
        event.preventDefault();
        framing.zoom = Math.min(3, Math.max(0.3, framing.zoom * Math.exp(-event.deltaY * 0.001)));
        redraw();
      }, { passive: false });
      root.querySelector(".vb-cutout__centre").addEventListener("click", () => {
        Object.assign(framing, { x: 0, y: 0, zoom: 1 });
        redraw();
      });

      // Keys. Not while typing in a field; the keys used here go no further,
      // so Foundry does not also act on them (W moving a token, say).
      body.addEventListener("keydown", event => {
        const target = event.target;
        if (target.matches?.("select, textarea, input:not([type=range]):not([type=radio]):not([type=checkbox])")) return;
        const key = event.key.toLowerCase();
        const token = form.elements.show.value === "token";
        let used = true;
        if ((event.ctrlKey || event.metaKey) && key === "v") {
          event.stopPropagation();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && key === "z" && !event.shiftKey) undoLast();
        else if (event.ctrlKey || event.metaKey || event.altKey) used = false;
        else if (key === " " && !target.matches?.("button, input[type=checkbox], input[type=radio]")) {
          if (!token) compare(true);
        }
        else if (TOOL_KEYS[key] && !token) { setField("tool", TOOL_KEYS[key]); showCursor(); }
        else if ((key === "[" || key === "]") && !token) {
          const brush = form.elements.brush;
          setField("brush", Math.min(60, Math.max(2, brush.valueAsNumber + (key === "]" ? 2 : -2))));
          showCursor();
        }
        else if ((key === "+" || key === "=") && !token) zoomBy(1.5);
        else if (key === "-" && !token) zoomBy(1 / 1.5);
        else if (key === "0" && !token) fit();
        else if (key === "t") setField("show", token ? "cutout" : "token");
        else used = false;
        if (!used) return;
        event.preventDefault();
        event.stopPropagation();
      });
      body.addEventListener("keyup", event => {
        if (event.key === " ") compare(false);
      });
      body.addEventListener("focusout", event => {
        if (!body.contains(event.relatedTarget)) compare(false);
      });

      // New art: pasted (Ctrl+V or Paste) or dropped on the preview.
      let loading = false;
      const takeFile = async file => {
        if (!file || !file.type?.startsWith("image/") || loading) return;
        loading = true;
        body.classList.add("is-loading");
        const url = URL.createObjectURL(file);
        try {
          const newArt = await readArt(url);
          if (!newArt) return ui.notifications.warn(i18n.localize("VARBORG.Cutout.PasteUnreadable"));
          const extension = (file.type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/[^a-z0-9]/gi, "");
          const named = new File([file], `${actor.id}-source-${Date.now()}.${extension}`, { type: file.type });
          const path = await uploadToWorld(named);
          if (!path) ui.notifications.warn(i18n.localize("VARBORG.Cutout.PasteNotSaved"));
          useArt(newArt, path ?? url);
          setField("threshold", autoFor(form.elements.lighten.valueAsNumber));
          fit();
          setField("show", "cutout");
        } finally {
          if (source !== url) URL.revokeObjectURL(url);
          loading = false;
          body.classList.remove("is-loading");
        }
      };
      const imageIn = items => [...(items ?? [])].find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
      body.addEventListener("paste", event => {
        const file = imageIn(event.clipboardData?.items);
        if (!file) return;
        event.preventDefault();
        event.stopPropagation();
        takeFile(file);
      });
      root.querySelector(".vb-cutout__paste").addEventListener("click", async () => {
        try {
          for (const item of await navigator.clipboard.read()) {
            const type = item.types.find(t => t.startsWith("image/"));
            if (!type) continue;
            const blob = await item.getType(type);
            return takeFile(new File([blob], "pasted", { type }));
          }
          ui.notifications.info(i18n.localize("VARBORG.Cutout.PasteNone"));
        } catch {
          // The clipboard may not be read this way here: Ctrl+V still works.
          ui.notifications.info(i18n.localize("VARBORG.Cutout.PasteNone"));
        }
      });
      preview.addEventListener("dragover", event => {
        if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
        event.preventDefault();
        event.stopPropagation();
        preview.classList.add("is-drop");
      });
      preview.addEventListener("dragleave", () => preview.classList.remove("is-drop"));
      preview.addEventListener("drop", event => {
        preview.classList.remove("is-drop");
        const file = [...(event.dataTransfer?.files ?? [])].find(f => f.type.startsWith("image/"));
        if (!file) return;
        event.preventDefault();
        event.stopPropagation();
        takeFile(file);
      });

      body.addEventListener("input", redraw);
      body.addEventListener("change", redraw);
      redraw();
      body.focus({ preventScroll: true });
    },
    rejectClose: false
  });

  const finalChoice = choice && typeof choice === "object" ? choice : current;
  if (finalChoice) {
    const { show, tool, brush, ground, useAsArt } = finalChoice;
    Object.assign(remembered, { show, tool, brush, ground, useAsArt });
    for (const name of Object.keys(SETTING_DEFAULTS)) remembered[name] = finalChoice[name];
  }

  let madeArt = actor.img !== source ? actor.img : null;
  if (choice && typeof choice === "object") {
    paintCut(choice);
    try {
      if (choice.useAsArt) {
        const path = await save(cutCanvas, actor);
        if (!path) ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
        else {
          await actor.update({ img: path }, { [NO_TOKEN_OPTION]: true });
          madeArt = path;
        }
      }
      const made = await tokenFromPicture(actor, cutCanvas, framing);
      if (made) ui.notifications.info(i18n.format("VARBORG.Cutout.Done", { name: actor.name }));
      else ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
    } catch (error) {
      console.error("VÅR BORG | Could not make the cut-out token", error);
      ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
    }
  }
  const made = !!(choice && typeof choice === "object");
  const framed = framing.x !== 0 || framing.y !== 0 || framing.zoom !== 1;
  const settingsChanged = !!finalChoice && ["threshold", ...Object.keys(SETTING_DEFAULTS)]
    .some(name => finalChoice[name] !== start[name]);
  await remember(actor, { src: source, madeArt, width: art.width, height: art.height, settings: finalChoice, edits, framing },
    { untouched: !made && !pasted && !edits.length && !framed && !settingsChanged });
}

/**
 * Keep the cut-out on the actor, if anything about it changed. An actor
 * with no memory yet gets one only when something was done: a token made,
 * a fill or stroke, the figure framed, or a setting changed.
 */
async function remember(actor, state, { untouched = false } = {}) {
  if (!state.settings) return;
  try {
    const memory = packMemory(state);
    const before = actor.getFlag(SYSTEM, MEMORY_FLAG);
    if (!before && untouched) return;
    if (before && JSON.stringify(before) === JSON.stringify(memory)) return;
    // Every part is given in full, so the update replaces the whole memory.
    await actor.update({ [`flags.${SYSTEM}.${MEMORY_FLAG}`]: memory });
  } catch (error) {
    console.warn("VÅR BORG | Could not remember the cut-out", error);
  }
}

/** The ring from the ring sheet's right half, its paper tinted bone as Foundry shows it. */
function tintedRing(sheet) {
  const size = sheet.naturalHeight || sheet.height;
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const ctx = out.getContext("2d");
  ctx.drawImage(sheet, size, 0, size, size, 0, 0, size, size);
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = BONE_CSS;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(sheet, size, 0, size, size, 0, 0, size, size);
  return out;
}

/**
 * The art at its working size (a canvas, for Original), and its brightness
 * and alpha per pixel with a histogram of the visible pixels; null when the
 * art cannot be read.
 */
async function readArt(src) {
  let picture;
  try { picture = await loadPicture(src); } catch { return null; }
  const { width, height } = workingSize(picture.naturalWidth || picture.width, picture.naturalHeight || picture.height);
  const canvasEl = document.createElement("canvas");
  canvasEl.width = width;
  canvasEl.height = height;
  const ctx = canvasEl.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(picture, 0, 0, width, height);
  let data;
  try { data = ctx.getImageData(0, 0, width, height).data; } catch { return null; }
  const brightness = new Uint8Array(width * height);
  const alpha = new Uint8Array(width * height);
  const histogram = new Array(256).fill(0);
  for (let i = 0; i < brightness.length; i++) {
    brightness[i] = luminance(data[i * 4], data[(i * 4) + 1], data[(i * 4) + 2]);
    alpha[i] = data[(i * 4) + 3];
    if (alpha[i] >= 16) histogram[brightness[i]]++;
  }
  return { brightness, alpha, width, height, histogram, canvas: canvasEl };
}
