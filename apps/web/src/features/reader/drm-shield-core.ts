import type { DrmClientOs } from "@starter/shared/validators/drm";

export type ContextMenuInput = {
  pointerType?: string | null;
  firesTouchEvents?: boolean | null;
  clientOs: DrmClientOs;
  isCoarsePointer: boolean;
};

/**
 * Allows touch/pen long-press selection on mobile browsers (which fire contextmenu)
 * while still blocking explicit mouse right-clicks on desktop and tablets with a mouse.
 */
export function isTouchContextMenuEvent({
  pointerType,
  firesTouchEvents,
  clientOs,
  isCoarsePointer,
}: ContextMenuInput): boolean {
  if (pointerType === "mouse") return false;
  if (pointerType === "touch" || pointerType === "pen") return true;
  if (firesTouchEvents === true) return true;
  return clientOs === "android" || clientOs === "ios" || isCoarsePointer;
}

/**
 * Avoids locking touch readers when dragging text selection handles occasionally emits dragstart.
 */
export function shouldActivateDragShield(
  clientOs: DrmClientOs,
  isCoarsePointer: boolean,
): boolean {
  return clientOs !== "android" && clientOs !== "ios" && !isCoarsePointer;
}
