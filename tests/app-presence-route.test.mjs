import assert from "node:assert/strict";
import test from "node:test";
import { resolveAppPresenceRouteGroup } from "../apps/web/src/lib/app-presence-route.ts";

test("excludes public marketing, legal, membership, auth, checkout, preview, and admin routes", () => {
  const excludedPaths = [
    "/",
    "/partner-program",
    "/about",
    "/privacy",
    "/terms",
    "/membership",
    "/membership/",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/admin",
    "/admin/",
    "/admin/users",
    "/admin/users/usr_123",
    "/admin/system",
    "/books/filosofi-teras/checkout/ord_123",
    "/membership/checkout/ord_456",
    "/book-preview/filosofi-teras",
    "/event-preview/bedah-buku",
    "/post-preview/note/123",
    "/tidak-ada-404",
  ];

  for (const path of excludedPaths) {
    assert.equal(
      resolveAppPresenceRouteGroup(path),
      null,
      `Expected ${path} to be excluded from app presence tracking`,
    );
  }
});

test("maps in-app routes and /app tabs to coarse route groups", () => {
  assert.equal(resolveAppPresenceRouteGroup("/app"), "feed");
  assert.equal(resolveAppPresenceRouteGroup("/app", "?tab=home"), "feed");
  assert.equal(resolveAppPresenceRouteGroup("/app", "?tab=explore"), "explore");
  assert.equal(resolveAppPresenceRouteGroup("/app", "?tab=events"), "events");
  assert.equal(resolveAppPresenceRouteGroup("/app", "?tab=library"), "library");
  assert.equal(resolveAppPresenceRouteGroup("/app", "?tab=profile"), "profile");
  assert.equal(
    resolveAppPresenceRouteGroup("/app", { tab: "settings" }),
    "settings",
  );
  assert.equal(resolveAppPresenceRouteGroup("/books/bumi-manusia"), "book");
  assert.equal(resolveAppPresenceRouteGroup("/read/bumi-manusia"), "reader");
  assert.equal(resolveAppPresenceRouteGroup("/articles/art-1"), "article");
  assert.equal(resolveAppPresenceRouteGroup("/notes/note-1"), "story");
  assert.equal(
    resolveAppPresenceRouteGroup("/discussions/article/art-1"),
    "discussion",
  );
  assert.equal(resolveAppPresenceRouteGroup("/post/quote/q-1"), "share");
  assert.equal(resolveAppPresenceRouteGroup("/events/bedah-buku"), "events");
  assert.equal(resolveAppPresenceRouteGroup("/u/selembarawan"), "profile");
  assert.equal(resolveAppPresenceRouteGroup("/p/anzabook"), "profile");
  assert.equal(resolveAppPresenceRouteGroup("/c/komunitas-baca"), "profile");
  assert.equal(resolveAppPresenceRouteGroup("/spots"), "spots");
  assert.equal(resolveAppPresenceRouteGroup("/studio"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/studio/articles/new"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/p/anzabook/studio"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/authors/new"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/publishers/new"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/communities/new"), "studio");
  assert.equal(resolveAppPresenceRouteGroup("/profile/edit"), "settings");
});
