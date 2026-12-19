import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveShellDisplayUser,
  syncSessionAfterProfileUpdate,
} from "../apps/web/src/lib/sync-profile-session.ts";

test("resolveShellDisplayUser returns null when signed out", () => {
  assert.equal(resolveShellDisplayUser(null, undefined), null);
  assert.equal(
    resolveShellDisplayUser(null, {
      name: "Selembar Awan",
      image: "data:image/jpeg;base64,abc",
    }),
    null,
  );
});

test("resolveShellDisplayUser falls back to session user while profile is loading", () => {
  const sessionUser = {
    id: "u1",
    name: "Selembar Awan",
    email: "rio@example.com",
    role: "user",
    image: null,
  };
  assert.equal(resolveShellDisplayUser(sessionUser, undefined), sessionUser);
});

test("resolveShellDisplayUser overlays fresh social profile name and image without touching role or id", () => {
  const sessionUser = {
    id: "u1",
    name: "Old Name",
    email: "rio@example.com",
    role: "super_admin",
    image: null,
  };
  const resolved = resolveShellDisplayUser(sessionUser, {
    name: "Selembar Awan",
    image: "data:image/jpeg;base64,ZmFrZQ==",
  });
  assert.deepEqual(resolved, {
    id: "u1",
    name: "Selembar Awan",
    email: "rio@example.com",
    role: "super_admin",
    image: "data:image/jpeg;base64,ZmFrZQ==",
  });
});

test("resolveShellDisplayUser clears image when social profile explicitly has null image", () => {
  const sessionUser = {
    id: "u1",
    name: "Selembar Awan",
    email: "rio@example.com",
    role: "user",
    image: "https://example.com/old.jpg",
  };
  const resolved = resolveShellDisplayUser(sessionUser, {
    name: "Selembar Awan",
    image: null,
  });
  assert.equal(resolved?.image, null);
});

test("syncSessionAfterProfileUpdate updates cached session and invalidates router", async () => {
  const calls = [];
  let cachedSession = {
    session: { id: "s1" },
    user: {
      id: "u1",
      name: "Old Name",
      email: "rio@example.com",
      image: null,
      username: "oldname",
    },
  };

  const queryClient = {
    getQueryData(key) {
      assert.deepEqual(key, ["auth", "session"]);
      return cachedSession;
    },
    setQueryData(key, updater) {
      assert.deepEqual(key, ["auth", "session"]);
      calls.push("setQueryData");
      cachedSession = updater(cachedSession);
    },
    async invalidateQueries(opts) {
      calls.push(["invalidateQueries", opts.queryKey]);
    },
  };

  const router = {
    async invalidate() {
      calls.push("router.invalidate");
    },
  };

  await syncSessionAfterProfileUpdate({
    queryClient,
    router,
    updated: {
      name: "Selembar Awan",
      image: "data:image/jpeg;base64,ZmFrZQ==",
      username: "selembarawan",
    },
  });

  assert.deepEqual(cachedSession.user, {
    id: "u1",
    name: "Selembar Awan",
    email: "rio@example.com",
    image: "data:image/jpeg;base64,ZmFrZQ==",
    username: "selembarawan",
  });
  assert.deepEqual(calls, ["setQueryData", "router.invalidate"]);
});

test("syncSessionAfterProfileUpdate invalidates session query before router when cache is empty", async () => {
  const calls = [];
  const queryClient = {
    getQueryData() {
      return undefined;
    },
    setQueryData() {
      calls.push("setQueryData");
    },
    async invalidateQueries(opts) {
      calls.push(["invalidateQueries", opts.queryKey]);
    },
  };
  const router = {
    async invalidate() {
      calls.push("router.invalidate");
    },
  };

  await syncSessionAfterProfileUpdate({
    queryClient,
    router,
    updated: {
      name: "Selembar Awan",
      image: "data:image/jpeg;base64,ZmFrZQ==",
    },
  });

  assert.deepEqual(calls, [
    ["invalidateQueries", ["auth", "session"]],
    "router.invalidate",
  ]);
});
