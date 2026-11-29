import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { auth } from "../lib/auth";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Public cache headers & live session checks", () => {
  it("keeps cookieCache disabled so DB role and ban updates take effect immediately", () => {
    const sessionOpts = (
      auth.options as { session?: { cookieCache?: { enabled?: boolean } } }
    ).session;
    expect(sessionOpts?.cookieCache?.enabled).not.toBe(true);
  });

  it("sets public SWR Cache-Control on anonymous public endpoints and private no-store on authenticated or personal endpoints", async () => {
    for (const path of [
      "/api/books?limit=5",
      "/api/books/meta/authors",
      "/api/books/meta/collections",
      "/api/books/meta/categories",
      "/api/spots/meta/cities",
      "/api/social/explore",
      "/api/events?limit=4",
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("public");
      expect(res.headers["cache-control"]).toContain("stale-while-revalidate");
      expect(res.headers["vary"]).toContain("Cookie");
    }

    const authedClient = agent(app);
    await signUp(authedClient, "Cache Tester");

    const authedExplore = await authedClient.get("/api/social/explore");
    expect(authedExplore.status).toBe(200);
    expect(authedExplore.headers["cache-control"]).toContain("no-store");

    const authedNotes = await authedClient.get("/api/notes");
    expect(authedNotes.status).toBe(200);
    expect(authedNotes.headers["cache-control"]).toContain("no-store");

    const authedMe = await authedClient.get("/api/social/me");
    expect(authedMe.status).toBe(200);
    expect(authedMe.headers["cache-control"]).toContain("no-store");

    const signOutRes = await authedClient
      .post("/api/auth/sign-out")
      .set(originHeader);
    expect(signOutRes.status).toBe(200);
  });
});
