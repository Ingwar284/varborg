/**
 * The Cut out token dialog (designer request, 22 November 2026), opened by
 * the scissors button on the portrait of every actor sheet.
 *
 * The art is made black and white at a threshold set with a slider (as
 * Krita's Threshold filter), the paper around the figure is cleared, and a
 * preview shows the result as the controls move:
 * - Show: the cut-out, or the token as it will look in the VÅR BORG ring.
 * - Threshold, with Auto for the best split between dark and light.
 * - Lighten (for dark art): the dark and middle tones are made lighter
 *   before the threshold, so lines in dark shadows show again.
 * - Close gaps: thicken the ink, so gaps in the outline keep the clearing out.
 * - Clear specks: small islands loose in the background go.
 * - Outline: a rim of paper around the figure, so it stands out on a dark map.
 * - Paper: the paper left inside the figure is white or bone.
 * - Use as art: the cut-out also becomes the character art.
 * - In the Cut-out preview, with the Fill tool a click on a white area makes
 *   it clear, and a click on a clear area makes it white; the Clear, White
 *   and Ink tools paint with a brush of the chosen size. Undo takes the last
 *   fill or stroke back. Scrolling zooms in where the pointer is (up to
 *   8 times); a drag with the right or middle mouse button, or with Fill,
 *   moves the zoomed picture; Fit shows all of it again. The brush keeps its
 *   size on screen, so zoomed in it paints finer lines.
 * - In the Token preview, the figure is dragged to move it and scrolled to
 *   resize it (Centre puts it back).
 * "Make token" turns the cut-out into the character's token, popping out of
 * the ring (module/token-art.mjs). The choices (but the threshold, the
 * fills, strokes and framing) are remembered until Foundry is reloaded.
 *
 * The rules of the cut-out are in module/rules/cutout.mjs. Saving needs
 * permission to upload files (the Dark Master, by default), so only such
 * users see the button.
 */

import {
  CLEAR, INK, PAPER, luminance, bestThreshold, lightenHistogram, cutOut, workingSize, clampView, zoomView
} from "./rules/cutout.mjs";
import { DEFAULT_TOKEN, TOKEN_SIZE, INNER_RADIUS } from "./rules/token-art.mjs";
import { tokenFromPicture, loadPicture, drawFromArt, save, NO_TOKEN_OPTION } from "./token-art.mjs";
import { VB_DIALOG_CLASSES } from "./dialog.mjs";

const { DialogV2 } = foundry.applications.api;

const RING_SHEET = "systems/var-borg/assets/token-ring/etched-ring.png";
const BONE = [0xec, 0xe4, 0xd2];
const BONE_CSS = "#ece4d2";

/** The last choices, kept until a reload. */
const remembered = {
  show: "cutout", grow: 0, specks: true, paper: "white", useAsArt: false, tool: "fill", brush: 12,
  lighten: 0, outline: 0
};

/** The tools of the Cut-out preview: a fill, or a brush painting this value. */
const TOOLS = { fill: null, clear: CLEAR, white: PAPER, ink: INK };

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
  const art = await readArt(actor.img);
  if (!art) return ui.notifications.warn(i18n.localize("VARBORG.Cutout.Unreadable"));
  const ring = await loadPicture(RING_SHEET).catch(() => null);

  /** The best split between dark and light, for the art as lightened. */
  const autoFor = lighten => bestThreshold(lightenHistogram(art.histogram, lighten));
  const speckSize = Math.max(4, Math.round((art.width * art.height) / 4000));
  const cutCanvas = document.createElement("canvas");
  cutCanvas.width = art.width;
  cutCanvas.height = art.height;
  const tokenCanvas = document.createElement("canvas");
  tokenCanvas.width = tokenCanvas.height = TOKEN_SIZE;
  cutCanvas.classList.add("vb-cutout__canvas", "is-cut");
  tokenCanvas.classList.add("vb-cutout__canvas", "is-token");

  /** The fills and brush strokes made in the Cut-out preview, in order; the last cut-out. */
  const edits = [];
  let lastOut = null;
  /** The figure moved (token pixels) and resized in the Token preview. */
  const framing = { x: 0, y: 0, zoom: 1 };

  /** Draw the cut-out with these choices. */
  const paintCut = ({ threshold, grow, specks, paper, lighten, outline }) => {
    const out = lastOut = cutOut(art, threshold, { speck: specks ? speckSize : 0, grow, edits, lighten, outline });
    const ctx = cutCanvas.getContext("2d");
    const image = ctx.createImageData(art.width, art.height);
    const light = paper === "bone" ? BONE : [255, 255, 255];
    const data = image.data;
    for (let i = 0, j = 0; i < out.length; i++, j += 4) {
      if (out[i] === INK) { data[j] = data[j + 1] = data[j + 2] = 0; data[j + 3] = 255; }
      else if (out[i] === PAPER) { data[j] = light[0]; data[j + 1] = light[1]; data[j + 2] = light[2]; data[j + 3] = 255; }
    }
    ctx.putImageData(image, 0, 0);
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

  const content = `
    <div class="vb-cutout">
      <div class="vb-cutout__show" role="radiogroup" aria-label="${i18n.localize("VARBORG.Cutout.Show")}">
        ${["cutout", "token"].map(show => `
          <label class="vb-cutout__tab">
            <input type="radio" name="show" value="${show}" ${remembered.show === show ? "checked" : ""}>
            <span>${i18n.localize(`VARBORG.Cutout.Show${show === "token" ? "Token" : "Cutout"}`)}</span>
          </label>`).join("")}
      </div>
      <div class="vb-cutout__preview"></div>
      <div class="vb-cutout__tools">
        <p class="hint vb-cutout__tip" data-show="cutout">${i18n.localize("VARBORG.Cutout.TipCutout")}</p>
        <p class="hint vb-cutout__tip" data-show="token">${i18n.localize("VARBORG.Cutout.TipToken")}</p>
        <span class="vb-cutout__zoom" data-show="cutout">
          <button type="button" class="vb-cutout__zoom-out" data-tooltip="VARBORG.Cutout.ZoomOut" aria-label="${i18n.localize("VARBORG.Cutout.ZoomOut")}">
            <i class="fa-solid fa-magnifying-glass-minus" inert></i></button>
          <output class="vb-cutout__zoom-value">100%</output>
          <button type="button" class="vb-cutout__zoom-in" data-tooltip="VARBORG.Cutout.ZoomIn" aria-label="${i18n.localize("VARBORG.Cutout.ZoomIn")}">
            <i class="fa-solid fa-magnifying-glass-plus" inert></i></button>
          <button type="button" class="vb-cutout__fit" data-tooltip="VARBORG.Cutout.FitHint">${i18n.localize("VARBORG.Cutout.Fit")}</button>
        </span>
        <button type="button" class="vb-cutout__undo" data-show="cutout" data-tooltip="VARBORG.Cutout.UndoHint" disabled>
          <i class="fa-solid fa-rotate-left" inert></i> ${i18n.localize("VARBORG.Cutout.Undo")}</button>
        <button type="button" class="vb-cutout__centre" data-show="token" data-tooltip="VARBORG.Cutout.CentreHint">
          <i class="fa-solid fa-crosshairs" inert></i> ${i18n.localize("VARBORG.Cutout.Centre")}</button>
      </div>
      <div class="vb-cutout__brush" data-show="cutout">
        <div class="vb-cutout__show vb-cutout__toolset" role="radiogroup" aria-label="${i18n.localize("VARBORG.Cutout.Tool")}">
          ${Object.keys(TOOLS).map(tool => {
            const key = `VARBORG.Cutout.Tool${tool[0].toUpperCase()}${tool.slice(1)}`;
            return `
            <label class="vb-cutout__tab" data-tooltip="${key}Hint">
              <input type="radio" name="tool" value="${tool}" ${remembered.tool === tool ? "checked" : ""}>
              <span>${i18n.localize(key)}</span>
            </label>`;
          }).join("")}
        </div>
        <label class="vb-cutout__size" data-tooltip="VARBORG.Cutout.BrushHint">
          <span>${i18n.localize("VARBORG.Cutout.Brush")}</span>
          <input type="range" name="brush" min="2" max="60" step="1" value="${remembered.brush}">
        </label>
      </div>
      <div class="form-group">
        <label for="vb-cutout-threshold" data-tooltip="VARBORG.Cutout.ThresholdHint">${i18n.localize("VARBORG.Cutout.Threshold")}</label>
        <div class="form-fields">
          <input id="vb-cutout-threshold" type="range" name="threshold" min="1" max="254" step="1" value="${autoFor(remembered.lighten)}">
          <output class="vb-cutout__value" data-for="threshold">${autoFor(remembered.lighten)}</output>
          <button type="button" class="vb-cutout__auto" data-tooltip="VARBORG.Cutout.AutoHint">${i18n.localize("VARBORG.Cutout.Auto")}</button>
        </div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-lighten" data-tooltip="VARBORG.Cutout.LightenHint">${i18n.localize("VARBORG.Cutout.Lighten")}</label>
        <div class="form-fields">
          <input id="vb-cutout-lighten" type="range" name="lighten" min="0" max="100" step="5" value="${remembered.lighten}">
          <output class="vb-cutout__value" data-for="lighten">${remembered.lighten}</output>
        </div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-grow" data-tooltip="VARBORG.Cutout.GrowHint">${i18n.localize("VARBORG.Cutout.Grow")}</label>
        <div class="form-fields">
          <input id="vb-cutout-grow" type="range" name="grow" min="0" max="3" step="1" value="${remembered.grow}">
          <output class="vb-cutout__value" data-for="grow">${remembered.grow}</output>
        </div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-specks" data-tooltip="VARBORG.Cutout.SpecksHint">${i18n.localize("VARBORG.Cutout.Specks")}</label>
        <div class="form-fields"><input id="vb-cutout-specks" type="checkbox" name="specks" ${remembered.specks ? "checked" : ""}></div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-outline" data-tooltip="VARBORG.Cutout.OutlineHint">${i18n.localize("VARBORG.Cutout.Outline")}</label>
        <div class="form-fields">
          <input id="vb-cutout-outline" type="range" name="outline" min="0" max="10" step="1" value="${remembered.outline}">
          <output class="vb-cutout__value" data-for="outline">${remembered.outline}</output>
        </div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-paper" data-tooltip="VARBORG.Cutout.PaperHint">${i18n.localize("VARBORG.Cutout.Paper")}</label>
        <div class="form-fields">
          <select id="vb-cutout-paper" name="paper">
            ${["white", "bone"].map(paper => `<option value="${paper}" ${remembered.paper === paper ? "selected" : ""}>${
              i18n.localize(`VARBORG.Cutout.Paper${paper === "bone" ? "Bone" : "White"}`)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label for="vb-cutout-art" data-tooltip="VARBORG.Cutout.UseAsArtHint">${i18n.localize("VARBORG.Cutout.UseAsArt")}</label>
        <div class="form-fields"><input id="vb-cutout-art" type="checkbox" name="useAsArt" ${remembered.useAsArt ? "checked" : ""}></div>
      </div>
      <p class="hint">${i18n.localize("VARBORG.Cutout.Hint")}</p>
    </div>`;

  /** The choices in the form. */
  const read = form => ({
    show: form.elements.show.value,
    threshold: form.elements.threshold.valueAsNumber,
    grow: form.elements.grow.valueAsNumber,
    lighten: form.elements.lighten.valueAsNumber,
    outline: form.elements.outline.valueAsNumber,
    specks: form.elements.specks.checked,
    paper: form.elements.paper.value,
    useAsArt: form.elements.useAsArt.checked,
    tool: form.elements.tool.value,
    brush: form.elements.brush.valueAsNumber
  });

  const choice = await DialogV2.wait({
    classes: [...VB_DIALOG_CLASSES, "var-borg-cutout"],
    window: { title: i18n.format("VARBORG.Cutout.Title", { name: actor.name }), icon: "fa-solid fa-scissors" },
    position: { width: 400 },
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
      const preview = root.querySelector(".vb-cutout__preview");
      let pending = false;
      const redraw = () => {
        const now = read(form);
        for (const output of root.querySelectorAll("output[data-for]")) output.textContent = now[output.dataset.for];
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          const latest = read(form);
          paintCut(latest);
          const shown = latest.show === "token" ? tokenCanvas : cutCanvas;
          if (latest.show === "token") paintToken();
          preview.classList.toggle("is-token", latest.show === "token");
          if (preview.firstChild !== shown) preview.replaceChildren(shown, cursor);
          for (const el of root.querySelectorAll(".vb-cutout [data-show]")) el.hidden = el.dataset.show !== latest.show;
          cutCanvas.classList.toggle("is-brush", latest.tool !== "fill");
          undo.disabled = !edits.length;
        });
      };
      const undo = root.querySelector(".vb-cutout__undo");
      root.querySelector(".vb-cutout__auto").addEventListener("click", () => {
        form.elements.threshold.value = autoFor(form.elements.lighten.valueAsNumber);
        redraw();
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
      const showCursor = event => {
        const tool = form.elements.tool.value;
        if (tool === "fill") { cursor.hidden = true; return; }
        const size = form.elements.brush.valueAsNumber;
        const box = preview.getBoundingClientRect();
        cursor.hidden = false;
        cursor.style.width = cursor.style.height = `${size}px`;
        cursor.style.left = `${event.clientX - box.left - (size / 2)}px`;
        cursor.style.top = `${event.clientY - box.top - (size / 2)}px`;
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
      cutCanvas.addEventListener("wheel", event => {
        event.preventDefault();
        zoomBy(Math.exp(-event.deltaY * 0.0015), fromFitted(event));
      }, { passive: false });
      root.querySelector(".vb-cutout__zoom-in").addEventListener("click", () => zoomBy(1.5));
      root.querySelector(".vb-cutout__zoom-out").addEventListener("click", () => zoomBy(1 / 1.5));
      root.querySelector(".vb-cutout__fit").addEventListener("click", () => applyView({ zoom: 1, x: 0, y: 0 }));
      cutCanvas.addEventListener("contextmenu", event => event.preventDefault());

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
        if (form.elements.tool.value !== "fill" || !lastOut) return;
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
      let stroke = null;
      cutCanvas.addEventListener("pointerdown", event => {
        const value = TOOLS[form.elements.tool.value];
        if (event.button !== 0 || value === null || value === undefined) return;
        const at = toArt(event);
        if (!at) return;
        cutCanvas.setPointerCapture(event.pointerId);
        const radius = (form.elements.brush.valueAsNumber / 2) * at.perPixel;
        stroke = { type: "paint", value, radius, points: [[at.x, at.y]] };
        edits.push(stroke);
        redraw();
      });
      cutCanvas.addEventListener("pointermove", event => {
        showCursor(event);
        if (!stroke) return;
        const at = toArt(event);
        if (!at) return;
        stroke.points.push([at.x, at.y]);
        redraw();
      });
      const endStroke = () => { stroke = null; };
      cutCanvas.addEventListener("pointerup", endStroke);
      cutCanvas.addEventListener("pointercancel", endStroke);
      cutCanvas.addEventListener("pointerleave", () => { if (!stroke) cursor.hidden = true; });
      undo.addEventListener("click", () => {
        edits.pop();
        redraw();
      });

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
      root.querySelector(".vb-cutout").addEventListener("input", redraw);
      root.querySelector(".vb-cutout").addEventListener("change", redraw);
      redraw();
    },
    rejectClose: false
  });
  if (!choice || typeof choice !== "object") return;
  Object.assign(remembered, {
    show: choice.show, grow: choice.grow, specks: choice.specks, paper: choice.paper,
    useAsArt: choice.useAsArt, tool: choice.tool, brush: choice.brush,
    lighten: choice.lighten, outline: choice.outline
  });

  paintCut(choice);
  try {
    if (choice.useAsArt) {
      const path = await save(cutCanvas, actor);
      if (!path) return ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
      await actor.update({ img: path }, { [NO_TOKEN_OPTION]: true });
    }
    const made = await tokenFromPicture(actor, cutCanvas, framing);
    if (made) ui.notifications.info(i18n.format("VARBORG.Cutout.Done", { name: actor.name }));
    else ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
  } catch (error) {
    console.error("VÅR BORG | Could not make the cut-out token", error);
    ui.notifications.warn(i18n.localize("VARBORG.Cutout.Failed"));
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
 * The art's brightness and alpha per pixel at its working size, with a
 * histogram of the visible pixels; null when the art cannot be read.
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
  return { brightness, alpha, width, height, histogram };
}
