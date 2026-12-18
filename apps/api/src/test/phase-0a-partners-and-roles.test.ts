import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { hasStaffAccess, parseUserRoles } from "@starter/shared/permissions";
import { createApp } from "../app";
import { db } from "../db";
import { user } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Phase 0A: Global partners, author profile persistence, and multi-role helpers", () => {
  it("parses multi-role strings and detects staff access without strict === equality", () => {
    expect(parseUserRoles("user")).toEqual(["user"]);
    expect(parseUserRoles("user, admin")).toEqual(["user", "admin"]);
    expect(hasStaffAccess("user")).toBe(false);
    expect(hasStaffAccess(null)).toBe(false);
    expect(hasStaffAccess("admin")).toBe(true);
    expect(hasStaffAccess("user,admin")).toBe(true);
  });

  it("supports global publisher registration (countryCode, registrationType, registrationNumber)", async () => {
    const client = agent(app);
    await signUp(client, "Global Publisher Owner");
    const slug = `global-press-${randomUUID().slice(0, 8)}`;

    const res = await client
      .post("/api/publisher/apply")
      .set(originHeader)
      .send({
        name: "Global Literary Press",
        slug,
        countryCode: "sg",
        registrationType: "isbn_prefix",
        registrationNumber: "978-981-18",
        city: "Singapore",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.countryCode).toBe("SG");
    expect(res.body.data.registrationType).toBe("isbn_prefix");
    expect(res.body.data.registrationNumber).toBe("978-981-18");
    expect(res.body.data.ikapiNumber).toBeNull();
  });

  it("persists displayName, avatarImage, locationCity, and socialLinks on author application", async () => {
    const client = agent(app);
    const email = await signUp(client, "Calon Penulis");

    const res = await client
      .post("/api/social/author-applications")
      .set(originHeader)
      .send({
        displayName: "Nadia Aksara",
        bio: "Menulis esai sejarah literasi dan fiksi spekulatif di Indonesia.",
        portfolioUrl: "https://example.com/nadia",
        avatarImage: "https://example.com/avatar.jpg",
        locationCity: "Bandung",
        socialLinks: {
          twitter: "@nadiaaksara",
          instagram: "@nadia.aksara",
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.displayName).toBe("Nadia Aksara");

    const [pendingUser] = await db
      .select()
      .from(user)
      .where(eq(user.email, email))
      .limit(1);

    expect(pendingUser).toBeDefined();
    // Staged until admin approval: live user profile is not prematurely overwritten while pending.
    expect(pendingUser.authorStatus).toBe("pending");
    expect(pendingUser.name).toBe("Calon Penulis");
  });
});
