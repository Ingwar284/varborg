/**
 * Stacked tokens: two or more tokens on the same square at the same
 * elevation. Plain maths, no Foundry (module/canvas/token-stacks.mjs draws
 * the stack and spreads it out).
 *
 * - Which tokens form a stack, and which is on top: the one being dragged,
 *   then the one you have selected, then your own, then Foundry's order.
 * - Clicking your selected token again picks the next one down.
 * - Hovering a stack spreads its tokens out in a ring (the fan).
 */

/** Draw ranks: a higher rank is drawn (and clicked) above a lower one at the same elevation. */
export const RANK = { other: 0, mine: 1, controlled: 2, preview: 3 };

/** How long the fan takes to open or close, in milliseconds. */
export const FAN_MS = 160;

/** How long the mouse rests on a stack before it fans out, in milliseconds. */
export const FAN_DELAY_MS = 350;

/** The gap kept between fanned tokens, in squares (of the largest token's width). */
const FAN_GAP = 0.06;

/** The smallest fan ring, in squares: the tokens always clear the stack's square a little. */
const FAN_MIN_RADIUS = 0.62;

/** At most this many coin edges show under the top token, however tall the stack. */
export const MAX_EDGES = 3;

/**
 * A token's draw rank.
 * @param {{preview?: boolean, controlled?: boolean, mine?: boolean}} token
 * @returns {number}
 */
export function drawRank({ preview = false, controlled = false, mine = false } = {}) {
  if (preview) return RANK.preview;
  if (controlled) return RANK.controlled;
  if (mine) return RANK.mine;
  return RANK.other;
}

/**
 * The key of a token's place: its centre's grid space and its elevation.
 * The canvas gives the space (`cell`, the grid's own row and column, so a
 * hex grid groups by hex); without it the centre's square is used.
 * @param {{cx: number, cy: number, elevation?: number, cell?: {i: number, j: number}}} token
 * @param {number} gridSize  Pixels per square.
 * @returns {string}
 */
export function stackKey({ cx, cy, elevation = 0, cell = null }, gridSize) {
  const size = gridSize > 0 ? gridSize : 1;
  const hasCell = Number.isFinite(cell?.i) && Number.isFinite(cell?.j);
  const col = hasCell ? cell.j : Math.floor(cx / size);
  const row = hasCell ? cell.i : Math.floor(cy / size);
  const height = Math.round((Number(elevation) || 0) * 100) / 100;
  return `${col},${row},${height}`;
}

/**
 * Sort tokens top first: higher rank, then higher Foundry sort, then later in the list.
 * @param {Array<{rank?: number, sort?: number, index?: number}>} tokens
 */
function topFirst(a, b) {
  return ((b.rank ?? 0) - (a.rank ?? 0))
    || ((b.sort ?? 0) - (a.sort ?? 0))
    || ((b.index ?? 0) - (a.index ?? 0));
}

/**
 * The stacks among some tokens: groups of two or more on the same square
 * at the same elevation, each listed top first.
 * @param {Array<{id: string, cx: number, cy: number, elevation?: number, rank?: number, sort?: number}>} tokens
 * @param {number} gridSize  Pixels per square.
 * @returns {Map<string, string[]>}  Stack key to token ids, top first.
 */
export function findStacks(tokens, gridSize) {
  const groups = new Map();
  tokens.forEach((token, index) => {
    const key = stackKey(token, gridSize);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...token, index });
  });
  const stacks = new Map();
  for (const [key, members] of groups) {
    if (members.length < 2) continue;
    stacks.set(key, members.sort(topFirst).map(member => member.id));
  }
  return stacks;
}

/**
 * The next token down a stack from one, going round to the top again,
 * skipping those that cannot be picked. Null when no other can be.
 * @param {string[]} order  Token ids, top first.
 * @param {string} currentId
 * @param {(id: string) => boolean} [canPick]
 * @returns {string|null}
 */
export function nextInStack(order, currentId, canPick = () => true) {
  const start = order.indexOf(currentId);
  if (start < 0) return null;
  for (let step = 1; step < order.length; step++) {
    const id = order[(start + step) % order.length];
    if (canPick(id)) return id;
  }
  return null;
}

/**
 * Where the tokens of a stack go when it fans out, in squares from the
 * stack's centre, top token first. Two sit side by side; more go round a
 * ring starting straight up and turning clockwise. The ring is wide enough
 * that neighbours do not touch.
 * @param {number} count  How many tokens.
 * @param {number} [width]  The largest token's width, in squares.
 * @returns {Array<{x: number, y: number}>}
 */
export function fanLayout(count, width = 1) {
  if (!(count > 1)) return count === 1 ? [{ x: 0, y: 0 }] : [];
  const span = width * (1 + FAN_GAP);
  const radius = Math.max(FAN_MIN_RADIUS * width, span / (2 * Math.sin(Math.PI / count)));
  const start = count === 2 ? -Math.PI : -Math.PI / 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (i * 2 * Math.PI) / count;
    return { x: round(radius * Math.cos(angle)), y: round(radius * Math.sin(angle)) };
  });
}

/**
 * How far from the stack's centre the mouse may go before the fan closes,
 * in squares: the ring plus the tokens on it.
 * @param {number} count
 * @param {number} [width]
 */
export function fanReach(count, width = 1) {
  const ring = fanLayout(count, width).reduce((most, p) => Math.max(most, Math.hypot(p.x, p.y)), 0);
  return round(ring + width * 0.6);
}

/**
 * Move the fan's openness (0 closed, 1 open) toward its target over a frame.
 * @param {number} presence
 * @param {number} target  0 or 1.
 * @param {number} ms  Time since the last frame.
 * @returns {number}
 */
export function stepFan(presence, target, ms) {
  const step = (Number(ms) || 0) / FAN_MS;
  if (target > presence) return Math.min(target, presence + step);
  return Math.max(target, presence - step);
}

/** The fan's openness with a soft start and end (smoothstep). */
export function easeFan(presence) {
  const p = Math.min(1, Math.max(0, presence));
  return p * p * (3 - 2 * p);
}

/** How many coin edges show under a stack's top token. */
export function edgeCount(count) {
  return Math.max(0, Math.min(MAX_EDGES, count - 1));
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
