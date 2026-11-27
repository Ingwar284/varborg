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
 * 2. The paper that touches the picture's edge, and all paper joined to it
 *    side by side, is the background: it becomes clear. Paper inside the
 *    figure's outline stays white.
 * 3. Close gaps (optional, 1-12 pixels): while the background is found, the
 *    ink counts as that many pixels thicker on every side, so a gap in an
 *    outline up to twice as wide keeps the clearing out. Afterwards the
 *    clearing grows back by the same amount up to the real ink, so the lines
 *    keep their own thickness, no paper rim is left around the figure, and
 *    the gap itself stays white as in the art. (Nooks narrower than the gap
 *    width, such as between fingers, stay white too; Fill clears them.)
 * 4. Holes (optional): large areas of paper closed in by ink, such as the
 *    space between a bow and its string, are cleared too; small ones stay.
 *    Specks: small islands of ink loose in the background are cleared.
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
 * method): the starting value of the slider. When several thresholds split
 * it equally well (art that is already black and white has nothing between
 * its black and its white), the one in the middle of them is taken, not the
 * darkest: else such art would get a threshold of 1.
 * @param {ArrayLike<number>} histogram  256 counts, one per brightness.
 * @returns {number}  0-255; pixels below it are ink.
 */
export function bestThreshold(histogram) {
  let total = 0, sum = 0;
  for (let i = 0; i < 256; i++) { total += histogram[i]; sum += i * histogram[i]; }
  if (!total) return 128;
  let first = 128, last = 128, bestSpread = -1, darkCount = 0, darkSum = 0;
  for (let t = 1; t < 256; t++) {
    darkCount += histogram[t - 1];
    darkSum += (t - 1) * histogram[t - 1];
    const lightCount = total - darkCount;
    if (!darkCount || !lightCount) continue;
    const darkMean = darkSum / darkCount;
    const lightMean = (sum - darkSum) / lightCount;
    const spread = darkCount * lightCount * ((darkMean - lightMean) ** 2);
    // Equally good within a hair (rounding), the run of best thresholds goes on.
    if (spread > bestSpread * (1 + 1e-9)) { bestSpread = spread; first = last = t; }
    else if (spread >= bestSpread * (1 - 1e-9) && last === t - 1) last = t;
  }
  return Math.round((first + last) / 2);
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
 * @param {number} [options.grow=0]   Close gaps: pixels the ink counts as thicker while the background is found (the lines keep their thickness).
 * @param {number} [options.lighten=0]  0-100: how much the dark and middle tones are lightened first; 0 = not at all.
 * @param {number} [options.outline=0]  The width (pixels) of a rim of paper laid around the figure; 0 = none.
 * @param {number} [options.holes=0]  Enclosed paper areas of at least this many pixels are cleared too; 0 = none.
 * @param {object[]} [options.edits=[]]  Edits by hand, done in order:
 *   {type: "fill", index} (index = y × width + x), or
 *   {type: "paint", value: CLEAR|PAPER|INK, radius, points: [[x, y], …]}.
 * @returns {Uint8Array}  CLEAR, INK or PAPER per pixel.
 */
export function cutOut(picture, threshold, { speck = 0, grow = 0, edits = [], lighten = 0, outline = 0, holes = 0 } = {}) {
  const out = basePass(picture, threshold, { speck, grow, lighten, holes });
  applyEdits(out, picture.width, picture.height, edits);
  if (outline > 0) addOutline(out, picture.width, picture.height, outline);
  return out;
}

/**
 * The first stage of a cut-out: threshold, background, holes and specks,
 * before the edits by hand and the outline. It changes only when those
 * settings change, so the dialog keeps it while you draw.
 * @returns {Uint8Array}
 */
export function basePass({ brightness, alpha, width, height }, threshold, { speck = 0, grow = 0, lighten = 0, holes = 0 } = {}) {
  const size = width * height;
  const out = new Uint8Array(size);
  const curve = lightenCurve(lighten);
  for (let i = 0; i < size; i++) {
    if (alpha && alpha[i] < SEE_THROUGH) out[i] = CLEAR;
    else out[i] = curve[brightness[i]] < threshold ? INK : PAPER;
  }

  // Close gaps: the background is found with the ink counted thicker.
  const walls = grow > 0 ? thickened(out, width, height, grow) : out;

  // The background: the paper joined, side by side, to the edge or to clear pixels.
  const stack = new Int32Array(size);
  let top = 0;
  const seen = new Uint8Array(size);
  const push = i => { if (!seen[i] && walls[i] !== INK) { seen[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < width; x++) { push(x); push(((height - 1) * width) + x); }
  for (let y = 0; y < height; y++) { push(y * width); push((y * width) + width - 1); }
  for (let i = 0; i < size; i++) if (out[i] === CLEAR) push(i);
  while (top) {
    const i = stack[--top];
    const x = i % width;
    if (x > 0) push(i - 1);
    if (x < width - 1) push(i + 1);
    if (i >= width) push(i - width);
    if (i < size - width) push(i + width);
  }
  // The background grows back over the counted-on ink, up to the real ink.
  if (grow > 0) regrow(seen, out, width, height, grow);
  for (let i = 0; i < size; i++) if (seen[i] && out[i] !== INK) out[i] = CLEAR;

  if (holes > 0) clearHoles(out, width, height, holes);
  if (speck > 0) clearSpecks(out, width, height, speck);
  return out;
}

/** The second stage: the fills and strokes by hand, done in order on the cut-out itself. */
export function applyEdits(out, width, height, edits) {
  for (const change of edits) {
    if (change.type === "fill") flipRegion(out, width, height, change.index);
    else if (change.type === "paint") paintStroke(out, width, height, change);
  }
  return out;
}

/**
 * Clear the large holes: paper the clearing could not reach because ink
 * closes it in (between a bow and its string, under an arm on a hip), when
 * the area is at least `minSize` pixels. Small enclosed paper, such as a
 * face or the light patches of a fur, stays.
 */
export function clearHoles(out, width, height, minSize) {
  const size = width * height;
  const seen = new Uint8Array(size);
  const stack = new Int32Array(size);
  const area = [];
  for (let start = 0; start < size; start++) {
    if (seen[start] || out[start] !== PAPER) continue;
    area.length = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const i = stack[--top];
      area.push(i);
      const x = i % width;
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i < size - width ? i + width : -1];
      for (const j of next) if (j >= 0 && !seen[j] && out[j] === PAPER) { seen[j] = 1; stack[top++] = j; }
    }
    if (area.length >= minSize) for (const i of area) out[i] = CLEAR;
  }
}

/**
 * Lay a rim of paper, `rim` pixels wide and round at the corners, around
 * everything that is not clear. One distance map (straight steps 1,
 * diagonal steps 1.414), so a wide rim costs no more than a narrow one.
 */
export function addOutline(out, width, height, rim) {
  if (!(rim > 0)) return out;
  const far = 1e9, diagonal = Math.SQRT2;
  const dist = new Float32Array(width * height);
  for (let i = 0; i < dist.length; i++) dist[i] = out[i] === CLEAR ? far : 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width) + x;
      let d = dist[i];
      if (!d) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - width] + 1);
        if (x > 0) d = Math.min(d, dist[i - width - 1] + diagonal);
        if (x < width - 1) d = Math.min(d, dist[i - width + 1] + diagonal);
      }
      dist[i] = d;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = (y * width) + x;
      let d = dist[i];
      if (!d) continue;
      if (x < width - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < height - 1) {
        d = Math.min(d, dist[i + width] + 1);
        if (x < width - 1) d = Math.min(d, dist[i + width + 1] + diagonal);
        if (x > 0) d = Math.min(d, dist[i + width - 1] + diagonal);
      }
      dist[i] = d;
    }
  }
  const limit = rim + 1e-3;
  for (let i = 0; i < out.length; i++) if (out[i] === CLEAR && dist[i] <= limit) out[i] = PAPER;
  return out;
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

/**
 * The cut-out with the ink counted `reach` pixels thicker (touching corners
 * count, so it grows as a square): paper that close to ink becomes ink. Done
 * with one distance map, so a reach of 12 costs no more than a reach of 1.
 */
function thickened(out, width, height, reach) {
  const far = 0xffff;
  const dist = new Uint16Array(width * height);
  for (let i = 0; i < dist.length; i++) dist[i] = out[i] === INK ? 0 : far;
  // Forward: from the left and above; back: from the right and below.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width) + x;
      let d = dist[i];
      if (!d) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - width] + 1);
        if (x > 0) d = Math.min(d, dist[i - width - 1] + 1);
        if (x < width - 1) d = Math.min(d, dist[i - width + 1] + 1);
      }
      dist[i] = d;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = (y * width) + x;
      let d = dist[i];
      if (!d) continue;
      if (x < width - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < height - 1) {
        d = Math.min(d, dist[i + width] + 1);
        if (x < width - 1) d = Math.min(d, dist[i + width + 1] + 1);
        if (x > 0) d = Math.min(d, dist[i + width - 1] + 1);
      }
      dist[i] = d;
    }
  }
  const walls = out.slice();
  for (let i = 0; i < walls.length; i++) if (walls[i] === PAPER && dist[i] <= reach) walls[i] = INK;
  return walls;
}

/**
 * Grow the background back by up to `reach` pixels (touching corners count)
 * over pixels that are not real ink. Beyond the picture's edge counts as
 * background. One pass, however far it reaches.
 */
function regrow(seen, out, width, height, reach) {
  const size = width * height;
  const steps = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  for (let i = 0; i < size; i++) if (seen[i]) queue[tail++] = i;
  // Pixels on the picture's edge are one step from the background beyond it.
  const edge = i => {
    if (seen[i] || out[i] === INK) return;
    seen[i] = 1;
    steps[i] = 1;
    queue[tail++] = i;
  };
  for (let x = 0; x < width; x++) { edge(x); edge(((height - 1) * width) + x); }
  for (let y = 0; y < height; y++) { edge(y * width); edge((y * width) + width - 1); }
  while (head < tail) {
    const i = queue[head++];
    if (steps[i] >= reach) continue;
    const x = i % width, y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        const j = (ny * width) + nx;
        if (seen[j] || out[j] === INK) continue;
        seen[j] = 1;
        steps[j] = steps[i] + 1;
        queue[tail++] = j;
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

/* -------------------------------------------- */
/*  Remembering a cut-out per actor             */
/* -------------------------------------------- */

/** The settings of the right-hand column, and where Start over puts them. */
export const SETTING_DEFAULTS = { lighten: 0, grow: 0, holes: 0, specks: true, outline: 0, paper: "white" };

const round = (value, places) => Math.round(value * (10 ** places)) / (10 ** places);

/**
 * What is kept on the actor (flag var-borg.cutout) when the dialog closes,
 * so it opens again as it was left: the art it was made from, the
 * settings, the fills and strokes, and the framing. Numbers are rounded to
 * keep it small.
 * @param {object} state
 * @param {string} state.src        The art the cut-out is made from.
 * @param {string|null} [state.madeArt]  The cut-out saved as the actor's art (Use as art), if any.
 * @param {number} state.width      The working size of the art (the fills are pixels of it).
 * @param {number} state.height
 * @param {object} state.settings   threshold, lighten, grow, holes, specks, outline, paper.
 * @param {object[]} state.edits
 * @param {{x: number, y: number, zoom: number}} state.framing
 */
export function packMemory({ src, madeArt = null, width, height, settings, edits, framing }) {
  const { threshold, lighten, grow, holes, specks, outline, paper } = settings;
  return {
    src, madeArt, width, height,
    settings: { threshold, lighten, grow, holes, specks, outline, paper },
    edits: edits.map(change => (change.type === "fill"
      ? { type: "fill", index: change.index }
      : { type: "paint", value: change.value, radius: round(change.radius, 2),
        points: change.points.map(([x, y]) => [round(x, 1), round(y, 1)]) })),
    framing: { x: round(framing.x, 1), y: round(framing.y, 1), zoom: round(framing.zoom, 3) }
  };
}

/**
 * The remembered cut-out to open with, or null to start afresh: only when
 * the actor still shows the art it was made from, or the cut-out made from
 * it, and the art is still the same size.
 */
export function memoryFor(saved, img, size = null) {
  if (!saved || typeof saved !== "object" || !saved.src) return null;
  if (saved.src !== img && (!saved.madeArt || saved.madeArt !== img)) return null;
  if (size && (saved.width !== size.width || saved.height !== size.height)) return null;
  return saved;
}
