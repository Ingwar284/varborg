/**
 * The height painter: plain maths, no Foundry.
 * The Dark Master paints grid squares; they become one Region's shapes.
 */

/** A grid square's key, for remembering which squares a stroke painted. */
export function cellKey({ i, j }) {
  return `${i},${j}`;
}

/**
 * Squares (grid offsets: i = row, j = column) merged into runs along each
 * row, so a painted area becomes a few long rectangles instead of many squares.
 * @param {Array<{i: number, j: number}>} cells
 * @returns {Array<{i: number, j: number, length: number}>}  Each run: its row, first column and length.
 */
export function cellRuns(cells) {
  const rows = new Map();
  for (const { i, j } of cells) {
    if (!rows.has(i)) rows.set(i, new Set());
    rows.get(i).add(j);
  }
  const runs = [];
  for (const i of [...rows.keys()].sort((a, b) => a - b)) {
    const columns = [...rows.get(i)].sort((a, b) => a - b);
    let start = columns[0], previous = columns[0];
    for (const j of columns.slice(1)) {
      if (j === previous + 1) {
        previous = j;
        continue;
      }
      runs.push({ i, j: start, length: previous - start + 1 });
      start = previous = j;
    }
    runs.push({ i, j: start, length: previous - start + 1 });
  }
  return runs;
}

/**
 * A Region colour for a height, so heights tell apart at a glance: low ground
 * green, through yellow, to red for high; sunken ground blue. Returned as
 * hue, saturation and value (0 to 1).
 * @param {number} height  In feet.
 * @param {number} [top=30]  The height that is fully red.
 */
export function heightHue(height, top = 30) {
  if (height < 0) return [0.6, 0.6, 0.8];
  const share = Math.min(1, Math.max(0, height / top));
  return [0.33 * (1 - share), 0.65, 0.85];
}

/** A square's grid offset from its key ("i,j"). */
export function parseCellKey(key) {
  const [i, j] = String(key).split(",").map(Number);
  return { i, j };
}

/** Square keys with more added (each once, in order). */
export function addCells(keys, more) {
  return [...new Set([...keys, ...more])];
}

/** Square keys with some taken out. */
export function removeCells(keys, less) {
  const gone = new Set(less);
  return keys.filter(key => !gone.has(key));
}
