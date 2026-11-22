/**
 * Moving the art inside a sheet's portrait frame by dragging it (designer
 * request, 22 November 2026). Not a game rule. Plain JavaScript, no Foundry.
 *
 * The portrait fills its frame (CSS object-fit: cover), so the art sticks
 * out of the frame on one side. Where it is shown is a CSS object-position:
 * 0% shows the left or top edge, 100% the right or bottom edge.
 */

/**
 * The position after a drag.
 * @param {object} state
 * @param {{width: number, height: number}} state.frame    The frame's size on screen.
 * @param {{width: number, height: number}} state.picture  The art's own size.
 * @param {{x: number, y: number}} state.start             The position (%) when the drag began.
 * @param {{x: number, y: number}} state.drag              How far the pointer moved (screen pixels).
 * @returns {{x: number, y: number}}  The new position, 0-100 % on each side.
 */
export function portraitShift({ frame, picture, start, drag }) {
  if (!(picture.width > 0 && picture.height > 0)) return { ...start };
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height);
  const shifted = (from, moved, spare) => {
    if (spare < 0.5) return from;
    return Math.round(Math.min(100, Math.max(0, from - ((moved / spare) * 100))) * 10) / 10;
  };
  return {
    x: shifted(start.x, drag.x, (picture.width * scale) - frame.width),
    y: shifted(start.y, drag.y, (picture.height * scale) - frame.height)
  };
}

/** The saved position for the art now shown, or the middle. */
export function portraitPosition(saved, img) {
  if (saved && saved.src === img && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    return { x: saved.x, y: saved.y };
  }
  return { x: 50, y: 50 };
}
