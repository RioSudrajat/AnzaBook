import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { resolveReaderDrmPolicy } from "@starter/shared/validators/drm";
import { expandSpotCityFilterValues } from "@starter/shared/validators/spots";
import { db } from "../db/index";
import { bookReaders, books } from "../db/schema/anzabook";
import { publisherMembers, publishers } from "../db/schema/publishers";
import { user } from "../db/schema/user";
import { _resetBookReadCooldowns } from "../services/books.service";
import { agent, originHeader, signUp } from "./helpers";

describe("Audit & Refactor Features", () => {
  it("exposes VITE_ENABLE_DRM_TOGGLE in turbo build env and resolves DRM policy cleanly (#6)", () => {
    const turboConfigPath = resolve(
      import.meta.dirname,
      "../../../../turbo.json",
    );
    const turboConfig = JSON.parse(readFileSync(turboConfigPath, "utf8")) as {
      tasks?: { build?: { env?: string[] } };
    };
    expect(turboConfig.tasks?.build?.env).toContain("VITE_ENABLE_DRM_TOGGLE");

    expect(
      resolveReaderDrmPolicy({ toggleAvailable: true, toggleState: false }),
    ).toEqual({ showToggle: true, isEnabled: false });

    expect(
      resolveReaderDrmPolicy({ toggleAvailable: true, toggleState: true }),
    ).toEqual({ showToggle: true, isEnabled: true });

    expect(
      resolveReaderDrmPolicy({ toggleAvailable: false, toggleState: false }),
    ).toEqual({ showToggle: false, isEnabled: true });

    expect(
      resolveReaderDrmPolicy({
        toggleAvailable: false,
        toggleState: true,
        isAuthorEditing: true,
      }),
    ).toEqual({ showToggle: false, isEnabled: false });
  });

  it("grants publisher owner access to Studio Penulis and manuscript drafts (#5)", async () => {
    const client = agent();
    const email = await signUp(client, "Publisher Owner Test");

    const [createdUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    expect(createdUser).toBeDefined();

    const [publisher] = await db
      .insert(publishers)
      .values({
        slug: `penerbit-test-${Date.now()}`,
        name: "Penerbit Test Studio",
        verificationStatus: "verified",
      })
      .returning({ id: publishers.id });
    expect(publisher).toBeDefined();

    await db.insert(publisherMembers).values({
      publisherId: publisher.id,
      userId: createdUser.id,
      role: "owner",
    });

    const meRes = await client.get("/api/social/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.canAccessAuthorStudio).toBe(true);

    const draftRes = await client
      .post("/api/publisher/manuscripts/drafts")
      .set(originHeader)
      .send({
        publisherId: publisher.id,
        title: "Naskah Uji Studio Penerbit",
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.title).toBe("Naskah Uji Studio Penerbit");

    const mineRes = await client.get("/api/publisher/manuscripts/mine");
    expect(mineRes.status).toBe(200);
    expect(
      mineRes.body.data.some(
        (m: { title: string }) => m.title === "Naskah Uji Studio Penerbit",
      ),
    ).toBe(true);
  });

  it("restricts Guests to Chapter 1 preview on free_open and paid books, while signed-in users read free_open in full (#8)", async () => {
    const guest = agent();

    const freeGuestPreview = await guest.get(
      "/api/books/madilog-tan-malaka/read",
    );
    expect(freeGuestPreview.status).toBe(200);
    expect(freeGuestPreview.body.data.hasFullAccess).toBe(false);
    expect(freeGuestPreview.body.data.watermark).toMatch(/^GUEST-/);
    expect(freeGuestPreview.body.data.chapters).toHaveLength(1);
    expect(freeGuestPreview.body.data.chapters[0].chapterNumber).toBe(1);
    expect(freeGuestPreview.body.data.chapters[0].isPreviewTruncated).toBe(
      true,
    );

    const freeGuestChapter2 = await guest.get(
      "/api/books/madilog-tan-malaka/read?chapter=2",
    );
    expect(freeGuestChapter2.status).toBe(403);
    expect(freeGuestChapter2.body.error.code).toBe("GUEST_SIGNIN_REQUIRED");

    const signedInReader = agent();
    await signUp(signedInReader, "Pembaca Gratis Terdaftar");
    const freeMemberRes = await signedInReader.get(
      "/api/books/madilog-tan-malaka/read",
    );
    expect(freeMemberRes.status).toBe(200);
    expect(freeMemberRes.body.data.hasFullAccess).toBe(true);
    expect(freeMemberRes.body.data.chapters[0].isPreviewTruncated).toBe(false);

    const paidPreview = await guest.get(
      "/api/books/sains-logika-seni-hidup-bermutu/read",
    );
    expect(paidPreview.status).toBe(200);
    expect(paidPreview.body.data.hasFullAccess).toBe(false);
    expect(paidPreview.body.data.chapters).toHaveLength(1);
    expect(paidPreview.body.data.chapters[0].chapterNumber).toBe(1);

    const paidChapter2 = await guest.get(
      "/api/books/sains-logika-seni-hidup-bermutu/read?chapter=2",
    );
    expect(paidChapter2.status).toBe(403);
    expect(paidChapter2.body.error.code).toBe("FORBIDDEN_DIGITAL_ACCESS");
  });

  it("tracks book readCount with short burst dedupe, respects trackRead=false, and counts separate visits (#9)", async () => {
    const slug = "madilog-tan-malaka";
    const [initialBook] = await db
      .select({
        id: books.id,
        readCount: books.readCount,
        shareCount: books.shareCount,
      })
      .from(books)
      .where(eq(books.slug, slug))
      .limit(1);
    expect(initialBook).toBeDefined();

    const readerClient = agent();
    const email = await signUp(readerClient, "Pembaca Metrik");
    const [readerUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    expect(readerUser).toBeDefined();

    const firstOpen = await readerClient.get(`/api/books/${slug}/read`);
    expect(firstOpen.status).toBe(200);
    expect(firstOpen.body.data.book.readCount).toBe(initialBook.readCount + 1);

    const [afterFirst] = await db
      .select({ readCount: books.readCount })
      .from(books)
      .where(eq(books.id, initialBook.id))
      .limit(1);
    expect(afterFirst.readCount).toBe(initialBook.readCount + 1);

    const [readerEntry] = await db
      .select({ id: bookReaders.id, openCount: bookReaders.openCount })
      .from(bookReaders)
      .where(
        and(
          eq(bookReaders.bookId, initialBook.id),
          eq(bookReaders.userId, readerUser.id),
        ),
      )
      .limit(1);
    expect(readerEntry).toBeDefined();
    expect(readerEntry.openCount).toBeGreaterThanOrEqual(1);

    // Reopening immediately within 3-second burst dedupe should not double-increment readCount
    const secondOpen = await readerClient.get(`/api/books/${slug}/read`);
    expect(secondOpen.status).toBe(200);

    const [afterBurst] = await db
      .select({ readCount: books.readCount })
      .from(books)
      .where(eq(books.id, initialBook.id))
      .limit(1);
    expect(afterBurst.readCount).toBe(afterFirst.readCount);

    // Simulate separate session (>3s later) with trackRead=false (chapter navigation / focus refetch)
    _resetBookReadCooldowns();
    await db
      .update(bookReaders)
      .set({ lastOpenedAt: new Date(Date.now() - 10_000) })
      .where(eq(bookReaders.id, readerEntry.id));

    const chapterSwitch = await readerClient.get(
      `/api/books/${slug}/read?trackRead=false`,
    );
    expect(chapterSwitch.status).toBe(200);
    expect(chapterSwitch.body.data.book.readCount).toBe(afterFirst.readCount);

    // Genuine new reading visit after >3s increments readCount cleanly
    const nextVisit = await readerClient.get(`/api/books/${slug}/read`);
    expect(nextVisit.status).toBe(200);
    expect(nextVisit.body.data.book.readCount).toBe(afterFirst.readCount + 1);

    // Public/guest share increments shareCount cleanly
    const guest = agent();
    const shareRes = await guest
      .post(`/api/books/${slug}/share`)
      .set(originHeader);
    expect(shareRes.status).toBe(200);
    expect(shareRes.body.data.shareCount).toBe(initialBook.shareCount + 1);
  });

  it("supports global spots viewer-region, country meta, countryCode filter, and place search (#2)", async () => {
    expect(expandSpotCityFilterValues("Kota Bandung")).toContain("Bandung");
    expect(expandSpotCityFilterValues("Bandung City")).toContain("Bandung");
    const client = agent();

    const regionRes = await client
      .get("/api/spots/viewer-region")
      .set("x-vercel-ip-country", "JP");
    expect(regionRes.status).toBe(200);
    expect(regionRes.body.data.countryCode).toBe("JP");

    const countriesRes = await client.get("/api/spots/meta/countries");
    expect(countriesRes.status).toBe(200);
    expect(Array.isArray(countriesRes.body.data)).toBe(true);

    const filteredRes = await client.get("/api/spots?countryCode=JP");
    expect(filteredRes.status).toBe(200);
    expect(Array.isArray(filteredRes.body.data)).toBe(true);

    const placeSearchRes = await client.get(
      "/api/spots/places/search?q=Tokyo&countryCode=ID&kind=city&limit=8",
    );
    expect(placeSearchRes.status).toBe(200);
    expect(Array.isArray(placeSearchRes.body.data)).toBe(true);

    const cityBoundaryRes = await client.get(
      "/api/spots/places/boundary?city=Bandung&countryCode=ID&bbox=107.5,-7.0,107.8,-6.8",
    );
    expect(cityBoundaryRes.status).toBe(200);
    expect(cityBoundaryRes.body.data?.geojson?.features).toEqual([]);

    const countryBoundaryRes = await client.get(
      "/api/spots/places/boundary?countryCode=SG&kind=country",
    );
    expect(countryBoundaryRes.status).toBe(200);
    expect(countryBoundaryRes.body.data?.bbox).toEqual([
      103.6, 1.16, 104.09, 1.48,
    ]);
    expect(countryBoundaryRes.body.data?.geojson?.features).toEqual([]);
  });
});
