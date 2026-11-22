/**
 * Token pictures made from a character's art or name (designer request,
 * 22 November 2026). Not a game rule: table set-up. Plain JavaScript, no
 * Foundry, so it can be tested. module/token-art.mjs draws the pictures.
 *
 * - A character with no token picture gets one from a picture in the
 *   world's token art folder whose file name matches its name; with none,
 *   a name badge (its initials on bone paper).
 * - When the character art changes, the token is made from it, inside
 *   Foundry's dynamic token ring. Art with a transparent background pops
 *   out: the top half of the figure breaks over the ring, the bottom half
 *   stays inside it. Art with a background is cropped to the circle.
 * - A token picture chosen by hand is never replaced.
 *
 * The geometry follows Foundry's ring: in a square subject picture the
 * circle inside the ring has a radius of two thirds of half the side
 * (TokenRing's default subject thickness, 0.6666).
 */

/** Foundry's default token picture (CONST.DEFAULT_TOKEN). */
export const DEFAULT_TOKEN = "icons/svg/mystery-man.svg";

/** The side of a made token picture, in pixels. */
export const TOKEN_SIZE = 512;

/** The circle inside the ring, as a share of half the picture's side. */
export const INNER_RADIUS = 0.66;

/** The picture file types looked for in the token art folder. */
const PICTURE = /\.(webp|png|jpe?g|gif|avif|svg)$/i;

/**
 * A name made comparable: no accents, lower case, words split by single
 * spaces ("Åsa  Gråbe-Kil" → "asa grabe kil").
 * @param {string} name
 * @returns {string}
 */
export function normaliseName(name) {
  return String(name ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[øØ]/g, "o").replace(/[æÆ]/g, "ae").replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The picture in a folder listing that matches a name: its file name,
 * without the extension and an ending word "token", is the same name.
 * @param {string} name      The character's name.
 * @param {string[]} files   File paths in the token art folder.
 * @returns {string|null}
 */
export function matchingPicture(name, files) {
  const wanted = normaliseName(name);
  if (!wanted) return null;
  for (const path of files ?? []) {
    if (!PICTURE.test(path)) continue;
    let base = String(path).split("/").pop().replace(PICTURE, "");
    try { base = decodeURIComponent(base); } catch { /* keep as is */ }
    const found = normaliseName(base).replace(/ token$/, "");
    if (found === wanted) return path;
  }
  return null;
}

/**
 * The initials on a name badge: the first letters of the first and last
 * words, or the first two letters of a single word.
 * @param {string} name
 * @returns {string}
 */
export function initials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(word => /\p{L}|\p{N}/u.test(word));
  if (!words.length) return "?";
  const first = [...words[0].replace(/^[^\p{L}\p{N}]+/u, "")];
  if (words.length === 1) return first.slice(0, 2).join("").toLocaleUpperCase();
  const last = [...words.at(-1).replace(/^[^\p{L}\p{N}]+/u, "")];
  return `${first[0] ?? ""}${last[0] ?? ""}`.toLocaleUpperCase();
}

/**
 * Whether art has a transparent background: at least a third of the
 * pixels along its edge are (almost) clear.
 * @param {ArrayLike<number>} edgeAlphas  The alpha (0-255) of the pixels along the edge.
 * @returns {boolean}
 */
export function isCutout(edgeAlphas) {
  if (!edgeAlphas?.length) return false;
  let clear = 0;
  for (const alpha of edgeAlphas) if (alpha < 16) clear++;
  return clear / edgeAlphas.length >= 1 / 3;
}

/**
 * The box around the visible part of a picture.
 * @param {ArrayLike<number>} alphas  Alpha (0-255) of every pixel, row by row.
 * @param {number} width
 * @param {number} height
 * @returns {{x: number, y: number, width: number, height: number}|null}  Null when nothing shows.
 */
export function visibleBox(alphas, width, height) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alphas[(y * width) + x] < 16) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * The square taken from art with a background, to fill the circle: as
 * large as fits, centred across, and in a tall picture a little above the
 * middle, where a portrait's face usually is.
 * @param {number} width
 * @param {number} height
 * @returns {{x: number, y: number, size: number}}
 */
export function portraitCrop(width, height) {
  const size = Math.min(width, height);
  return {
    x: Math.round((width - size) / 2),
    y: Math.round((height - size) * 0.2),
    size
  };
}

/**
 * Where a figure with a transparent background is drawn in the token
 * picture, so it stands on the bottom of the circle and its top breaks
 * over the ring. Kept whole inside the picture.
 * @param {{width: number, height: number}} figure  The visible box of the figure.
 * @param {number} [side=TOKEN_SIZE]                The token picture's side.
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function popOutPlacement(figure, side = TOKEN_SIZE) {
  const half = side / 2;
  const radius = INNER_RADIUS * half;
  const floor = half + (radius * 0.97);        // just above the circle's bottom
  const ceiling = side * 0.03;                 // a little room at the top
  const tallest = floor - ceiling;
  const widest = side * 0.94;
  const scale = Math.min(tallest / figure.height, widest / figure.width);
  const width = figure.width * scale;
  const height = figure.height * scale;
  return { x: (side - width) / 2, y: floor - height, width, height };
}

/**
 * A placement moved and resized by hand (the Token preview of the Cut out
 * token dialog): made `zoom` times as large around the `anchor` point,
 * then moved by `x` and `y` token pixels.
 * @param {{x: number, y: number, width: number, height: number}} rect
 * @param {{x?: number, y?: number, zoom?: number}} [framing]
 * @param {{x: number, y: number}} [anchor]  The point that stays put; the middle of `rect` by default.
 */
export function framed(rect, { x = 0, y = 0, zoom = 1 } = {}, anchor = null) {
  const ax = anchor?.x ?? (rect.x + (rect.width / 2));
  const ay = anchor?.y ?? (rect.y + (rect.height / 2));
  return {
    x: ax + ((rect.x - ax) * zoom) + x,
    y: ay + ((rect.y - ay) * zoom) + y,
    width: rect.width * zoom,
    height: rect.height * zoom
  };
}

/**
 * What to do with a character's token picture after a change.
 * @param {object} state
 * @param {string} state.texture       The token picture now.
 * @param {string} [state.madePath]    The picture the system made last, if any.
 * @param {string} state.img           The character art now.
 * @param {string} [state.oldImg]      The character art before this change.
 * @param {boolean} state.imgChanged   Whether the art changed.
 * @param {boolean} state.nameChanged  Whether the name changed.
 * @param {string} [state.madeKind]    "art" or "badge": what the system made last.
 * @returns {"art"|"name"|null}  Make it from the art, from the name, or leave it.
 */
export function tokenAction({ texture, madePath, img, oldImg, imgChanged, nameChanged, madeKind }) {
  const handPicked = texture && texture !== DEFAULT_TOKEN && texture !== madePath
    && texture !== img && texture !== oldImg;
  if (handPicked) return null;
  const hasArt = img && img !== DEFAULT_TOKEN;
  if (imgChanged) return hasArt ? "art" : "name";
  const ours = texture === madePath && !!madePath;
  if (!texture || texture === DEFAULT_TOKEN) return hasArt ? "art" : "name";
  if (texture === img && hasArt && !ours) return "art";
  if (nameChanged && ours && madeKind === "badge") return "name";
  return null;
}
