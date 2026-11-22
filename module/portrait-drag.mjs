/**
 * Dragging the art inside a sheet's portrait to choose which part shows
 * (designer request, 22 November 2026). Every actor sheet calls
 * activatePortraitDrag from its _onRender.
 *
 * - A click still opens the file picker to change the art; a drag of more
 *   than a few pixels moves the art instead, and the click is not passed on.
 * - The position is saved on the actor (flag var-borg.portrait) with the
 *   art it belongs to, so new art starts in the middle again.
 * - Everyone sees the saved position; only those who may edit the sheet drag.
 *
 * The maths is in module/rules/portrait.mjs.
 */

import { portraitShift, portraitPosition } from "./rules/portrait.mjs";

const SYSTEM = "var-borg";
const FLAG = "portrait";
/** Pixels the pointer must move before a click becomes a drag. */
const DRAG_START = 4;

/** Show the saved position on the sheet's portrait and let editors drag it. */
export function activatePortraitDrag(sheet) {
  const actor = sheet.actor;
  const img = sheet.element.querySelector(".sheet-header img.portrait");
  if (!actor || !img) return;
  const place = ({ x, y }) => { img.style.objectPosition = `${x}% ${y}%`; };
  place(portraitPosition(actor.getFlag(SYSTEM, FLAG), actor.img));
  // A part of the sheet that was not drawn again keeps its listeners.
  if (!sheet.isEditable || img.dataset.vbPortraitDrag) return;
  img.dataset.vbPortraitDrag = "1";

  img.draggable = false;
  img.dataset.tooltip = "VARBORG.Portrait.Drag";
  let drag = null;
  let moved = false;

  img.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    drag = {
      x: event.clientX, y: event.clientY, pointer: event.pointerId,
      start: portraitPosition(actor.getFlag(SYSTEM, FLAG), actor.img), now: null
    };
    moved = false;
  });
  img.addEventListener("pointermove", event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!moved) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      moved = true;
      img.setPointerCapture(drag.pointer);
      img.classList.add("is-dragging");
    }
    drag.now = portraitShift({
      frame: { width: img.clientWidth, height: img.clientHeight },
      picture: { width: img.naturalWidth, height: img.naturalHeight },
      start: drag.start, drag: { x: dx, y: dy }
    });
    place(drag.now);
  });
  const end = async () => {
    const done = drag;
    drag = null;
    img.classList.remove("is-dragging");
    if (!moved || !done?.now) return;
    await actor.update({ [`flags.${SYSTEM}.${FLAG}`]: { src: actor.img, ...done.now } });
  };
  img.addEventListener("pointerup", end);
  img.addEventListener("pointercancel", end);
  // After a drag, the click that follows must not open the file picker.
  img.addEventListener("click", event => {
    if (!moved) return;
    moved = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });
}
