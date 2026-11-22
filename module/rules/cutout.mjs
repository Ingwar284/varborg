/**
 * Cutting a figure out of etched art for a token (designer request,
 * 22 November 2026). Not a game rule. Plain JavaScript, no Foundry.
 *
 * 1. Threshold: every pixel darker than the threshold becomes black ink,
 *    every other pixel white paper (as Krita's Threshold filter).
 *    Lighten (for dark art): before the threshold, the dark and middle
 *    tones are made lighter (a curve, as Krita's Levels), so the lines in
 *    dark shadows become paper and ink again. Black stays black and white
 *    stays white.
 * 2. Close gaps (optional): the ink is thickened by a pixel or more on
 *    every side, so small gaps in the outline no longer let the clearing
 *    into the figure.
 * 3. The paper that touches the picture's edge, and all paper joined to it
 *    side by side, is the background: it becomes clear. Paper inside the
 *    figure's outline stays white.
 * 4. Specks: small islands of ink loose in the background are cleared.
 * 5. Edits by hand in the preview, kept and done again, in order, each time
 *    the cut-out is redone:
 *    - a fill: the pixel clicked turns its area over: white paper joined to
 *      it side by side becomes clear, or clear becomes white;
 *    - a brush stroke: every pixel within the brush's reach of the stroke
 *      becomes clear, white paper or ink.
 * 6. Outline (optional): a rim of paper a few pixels wide is laid around the
 *    whole figure, so a dark figure stands out on a dark map and over the
 *    token ring.
 *
 * The cut-out is a list with one value per pixel: CLEAR, INK or PAPER.
 */

export const CLEAR = 0;
export const INK = 1;
export const PAPER = 2;

/** Pixels clearer than this (alpha 0-255) are background already. */
const SEE_THROUGH = 16;

/** The brightness (0-255) of a colour, as the eye sees it. */
export function luminance(r, g, b) {
  return Math.round((0.299 * r) + (0.587 * g) + (0.114 * b));
}

/**
 * The threshold that best splits a picture into dark and light (Otsu's
 * method): the starting value of the slider.
 * @param {ArrayLike<number>} histogram  256 counts, one per brightness.
 * @returns {number}  0-255; pixels below it are ink.
 */
export function bestThreshold(histogram) {
  let total = 0, sum = 0;
  for (let i = 0; i < 256; i++) { total += histogram[i]; sum += i * histogram[i]; }
  if (!total) return 128;
  let best = 128, bestSpread = -1, darkCount = 0, darkSum = 0;
  for (let t = 1; t < 256; t++) {
    darkCount += histogram[t - 1];
    darkSum += (t - 1) * histogram[t - 1];
    const lightCount = total - darkCount;
    if (!darkCount || !lightCount) continue;
    const darkMean = darkSum / darkCount;
    const lightMean = (sum - darkSum) / lightCount;
    const spread = darkCount * lightCount * ((darkMean - lightMean) ** 2);
    if (spread > bestSpread) { bestSpread = spread; best = t; }
  }
  return best;
}

/**
 * The brightness of each tone (0-255) after lightening: a curve that lifts
 * the dark and middle tones, keeping black black and white white.
 * @param {number} amount  0-100; 0 changes nothing, 100 lifts a middle grey (128) to about 200.
 * @returns {Uint8Array}  256 values.
 */
export function lightenCurve(amount) {
  const power = 1 / (1 + (Math.min(100, Math.max(0, amount)) / 50));
  const curve = new Uint8Array(256);
  for (let i = 0; i < 256; i++) curve[i] = Math.round(255 * ((i / 255) ** power));
  return curve;
}

/** A histogram (256 counts) as it is after lightening, for the Auto threshold. */
export function lightenHistogram(histogram, amount) {
  const curve = lightenCurve(amount);
  const out = new Array(256).fill(0);
  for (let i = 0; i < 256; i++) out[curve[i]] += histogram[i];
  return out;
}

/**
 * Cut a figure out of a picture.
 * @param {object} picture
 * @param {ArrayLike<number>} picture.brightness  0-255 per pixel, row by row.
 * @param {ArrayLike<number>} [picture.alpha]     0-255 per pixel; none = all opaque.
 * @param {number} picture.width
 * @param {number} picture.height
 * @param {number} threshold          Pixels darker than this are ink.
 * @param {object} [options]
 * @param {number} [options.speck=0]  Islands smaller than this many pixels, loose in the background, are cleared.
 * @param {number} [options.grow=0]   Pixels by which the ink is thickened on every side (close gaps).
 * @param {number} [options.lighten=0]  0-100: how much the dark and middle tones are lightened first; 0 = not at all.
 * @param {number} [options.outline=0]  The width (pixels) of a rim of paper laid around the figure; 0 = none.
 * @param {object[]} [options.edits=[]]  Edits by hand, done in order:
 *   {type: "fill", index} (index = y × width + x), or
 *   {type: "paint", value: CLEAR|PAPER|INK, radius, points: [[x, y], …]}.
 * @returns {Uint8Array}  CLEAR, INK or PAPER per pixel.
 */
export function cutOut({ brightness, alpha, width, height }, threshold, { speck = 0, grow = 0, edits = [], lighten = 0, outline = 0 } = {}) {
  const size = width * height;
  const out = new Uint8Array(size);
  const curve = lightenCurve(lighten);
  for (let i = 0; i < size; i++) {
    if (alpha && alpha[i] < SEE_THROUGH) out[i] = CLEAR;
    else out[i] = curve[brightness[i]] < threshold ? INK : PAPER;
  }

  for (let step = 0; step < grow; step++) thicken(out, width, height);

  // Clear the paper joined, side by side, to the edge or to clear pixels.
  const stack = new Int32Array(size);
  let top = 0;
  const seen = new Uint8Array(size);
  const push = i => { if (!seen[i] && out[i] !== INK) { seen[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < width; x++) { push(x); push(((height - 1) * width) + x); }
  for (let y = 0; y < height; y++) { push(y * width); push((y * width) + width - 1); }
  for (let i = 0; i < size; i++) if (out[i] === CLEAR) push(i);
  while (top) {
    const i = stack[--top];
    out[i] = CLEAR;
    const x = i % width;
    if (x > 0) push(i - 1);
    if (x < width - 1) push(i + 1);
    if (i >= width) push(i - width);
    if (i < size - width) push(i + width);
  }

  if (speck > 0) clearSpecks(out, width, height, speck);
  for (const change of edits) {
    if (change.type === "fill") flipRegion(out, width, height, change.index);
    else if (change.type === "paint") paintStroke(out, width, height, change);
  }
  if (outline > 0) addOutline(out, width, height, outline);
  return out;
}

/** Lay a rim of paper, `width` pixels wide and round at the corners, around everything that is not clear. */
export function addOutline(out, width, height, rim) {
  const before = out.slice();
  const r = Math.max(0, rim);
  const reach = Math.ceil(r);
  const offsets = [];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) if ((dx * dx) + (dy * dy) <= r * r) offsets.push(dx, dy);
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width) + x;
      if (before[i] === CLEAR) continue;
      // Only the figure's edge: a pixel with a clear neighbour.
      const edge = (x > 0 && before[i - 1] === CLEAR) || (x < width - 1 && before[i + 1] === CLEAR)
        || (y > 0 && before[i - width] === CLEAR) || (y < height - 1 && before[i + width] === CLEAR);
      if (!edge) continue;
      for (let k = 0; k < offsets.length; k += 2) {
        const nx = x + offsets[k], ny = y + offsets[k + 1];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = (ny * width) + nx;
        if (out[j] === CLEAR) out[j] = PAPER;
      }
    }
  }
}

/**
 * Paint a brush stroke: every pixel within `radius` of the line through
 * the points becomes `value`.
 * @param {Uint8Array} out
 * @param {number} width
 * @param {number} height
 * @param {{value: number, radius: number, points: number[][]}} stroke
 */
export function paintStroke(out, width, height, { value, radius, points }) {
  if (![CLEAR, INK, PAPER].includes(value) || !points?.length) return;
  const r = Math.max(0.5, radius);
  const disc = (cx, cy) => {
    const top = Math.max(0, Math.floor(cy - r)), bottom = Math.min(height - 1, Math.ceil(cy + r));
    const left = Math.max(0, Math.floor(cx - r)), right = Math.min(width - 1, Math.ceil(cx + r));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        if (((x - cx) ** 2) + ((y - cy) ** 2) <= r * r) out[(y * width) + x] = value;
      }
    }
  };
  // Discs close enough together along each line to leave no gap.
  const step = Math.max(0.5, r / 2);
  let [px, py] = points[0];
  disc(px, py);
  for (const [x, y] of points.slice(1)) {
    const steps = Math.ceil(Math.hypot(x - px, y - py) / step);
    for (let s = 1; s <= steps; s++) disc(px + (((x - px) * s) / steps), py + (((y - py) * s) / steps));
    px = x;
    py = y;
  }
}

/**
 * Turn over the area at a pixel: white paper joined to it side by side
 * becomes clear, or clear becomes white paper. Ink is left alone.
 * @returns {boolean}  Whether anything changed.
 */
export function flipRegion(out, width, height, index) {
  const size = width * height;
  if (!(index >= 0 && index < size)) return false;
  const from = out[index];
  if (from === INK) return false;
  const to = from === PAPER ? CLEAR : PAPER;
  const stack = [index];
  out[index] = to;
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    const next = [];
    if (x > 0) next.push(i - 1);
    if (x < width - 1) next.push(i + 1);
    if (i >= width) next.push(i - width);
    if (i < size - width) next.push(i + width);
    for (const j of next) if (out[j] === from) { out[j] = to; stack.push(j); }
  }
  return true;
}

/** Thicken the ink by one pixel: paper next to ink (touching corners count) becomes ink. */
function thicken(out, width, height) {
  const before = out.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width) + x;
      if (before[i] !== PAPER) continue;
      search: for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (before[(ny * width) + nx] === INK) { out[i] = INK; break search; }
        }
      }
    }
  }
}

/** Clear islands of ink and paper (touching corners count) smaller than `speck` pixels. */
function clearSpecks(out, width, height, speck) {
  const size = width * height;
  const seen = new Uint8Array(size);
  const stack = new Int32Array(size);
  const island = [];
  for (let start = 0; start < size; start++) {
    if (seen[start] || out[start] === CLEAR) continue;
    island.length = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const i = stack[--top];
      island.push(i);
      const x = i % width, y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = (ny * width) + nx;
          if (!seen[j] && out[j] !== CLEAR) { seen[j] = 1; stack[top++] = j; }
        }
      }
    }
    if (island.length < speck) for (const i of island) out[i] = CLEAR;
  }
}

/**
 * The size of the picture the cut-out is worked on: the art made smaller
 * so its long side is at most `longest` pixels, never larger.
 * @returns {{width: number, height: number}}
 */
export function workingSize(width, height, longest = 1024) {
  const scale = Math.min(1, longest / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/* -------------------------------------------- */
/*  Zooming the preview                         */
/* -------------------------------------------- */

/** How far the Cut-out preview zooms in. */
export const MAX_ZOOM = 8;

/**
 * Keep a zoomed view on the picture: the picture never shows a gap at an
 * edge. A view is {zoom, x, y}: the picture is zoom times its fitted size,
 * and moved x and y screen pixels (0 or less).
 * @param {{zoom: number, x: number, y: number}} view
 * @param {{width: number, height: number}} size  The fitted size on screen.
 */
export function clampView({ zoom, x, y }, size) {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const keep = (value, side) => Math.min(0, Math.max(side - (side * z), value));
  return { zoom: z, x: keep(x, size.width), y: keep(y, size.height) };
}

/**
 * Zoom a view to a new zoom, keeping the point under the pointer in place.
 * @param {{zoom: number, x: number, y: number}} view
 * @param {number} zoom                           The new zoom (kept between 1 and MAX_ZOOM).
 * @param {{x: number, y: number}} at             The pointer, from the fitted picture's top left.
 * @param {{width: number, height: number}} size  The fitted size on screen.
 */
export function zoomView(view, zoom, at, size) {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const ratio = z / view.zoom;
  return clampView({ zoom: z, x: at.x - ((at.x - view.x) * ratio), y: at.y - ((at.y - view.y) * ratio) }, size);
}
