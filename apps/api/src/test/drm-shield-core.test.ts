import { describe, expect, it } from "vitest";
import {
  isTouchContextMenuEvent,
  shouldActivateDragShield,
} from "../../../web/src/features/reader/drm-shield-core";

describe("drm-shield mobile selection guard", () => {
  it("allows touch and pen contextmenu events so mobile long-press selection can highlight prose", () => {
    expect(
      isTouchContextMenuEvent({
        pointerType: "touch",
        clientOs: "android",
        isCoarsePointer: true,
      }),
    ).toBe(true);

    expect(
      isTouchContextMenuEvent({
        pointerType: "pen",
        clientOs: "ios",
        isCoarsePointer: true,
      }),
    ).toBe(true);

    expect(
      isTouchContextMenuEvent({
        pointerType: "",
        firesTouchEvents: true,
        clientOs: "unknown",
        isCoarsePointer: false,
      }),
    ).toBe(true);

    expect(
      isTouchContextMenuEvent({
        pointerType: undefined,
        firesTouchEvents: false,
        clientOs: "android",
        isCoarsePointer: true,
      }),
    ).toBe(true);

    expect(
      isTouchContextMenuEvent({
        pointerType: "",
        firesTouchEvents: false,
        clientOs: "ios",
        isCoarsePointer: true,
      }),
    ).toBe(true);

    expect(
      isTouchContextMenuEvent({
        pointerType: undefined,
        clientOs: "unknown",
        isCoarsePointer: true,
      }),
    ).toBe(true);
  });

  it("still blocks mouse right-click contextmenu on desktop and tablets with a mouse", () => {
    expect(
      isTouchContextMenuEvent({
        pointerType: "mouse",
        clientOs: "windows",
        isCoarsePointer: false,
      }),
    ).toBe(false);

    expect(
      isTouchContextMenuEvent({
        pointerType: "mouse",
        clientOs: "android",
        isCoarsePointer: true,
      }),
    ).toBe(false);

    expect(
      isTouchContextMenuEvent({
        pointerType: undefined,
        firesTouchEvents: false,
        clientOs: "macos",
        isCoarsePointer: false,
      }),
    ).toBe(false);
  });

  it("does not trigger drag DRM lock on mobile/coarse pointers while preserving desktop drag protection", () => {
    expect(shouldActivateDragShield("android", true)).toBe(false);
    expect(shouldActivateDragShield("ios", true)).toBe(false);
    expect(shouldActivateDragShield("unknown", true)).toBe(false);
    expect(shouldActivateDragShield("windows", false)).toBe(true);
    expect(shouldActivateDragShield("macos", false)).toBe(true);
    expect(shouldActivateDragShield("linux", false)).toBe(true);
  });
});
