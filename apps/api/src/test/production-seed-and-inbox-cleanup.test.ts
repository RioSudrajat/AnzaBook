import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { db } from "../db";
import {
  cleanupLegacyCatalogRevisions,
  shouldRunSeedOnMigrate,
} from "../db/migrate-policy";
import {
  bookChapters,
  bookPrintEditions,
  books,
  manuscriptChapters,
  manuscriptSubmissions,
  publishers,
  readingSpots,
  user,
} from "../db/schema";
import { seedCatalog } from "../db/seed-catalog";
import { seedSpots } from "../db/seed-spots";
import { agent, originHeader, setRole, signUp } from "./helpers";

const app = createApp();

describe("Production Migrate Policy, Non-Destructive Seed & Legacy Inbox Cleanup", () => {
  const createdBookIds: string[] = [];
  const createdManuscriptIds: string[] = [];
  const createdPublisherIds: string[] = [];
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdManuscriptIds.length > 0) {
      await db
        .delete(manuscriptSubmissions)
        .where(inArray(manuscriptSubmissions.id, createdManuscriptIds));
    }
    if (createdBookIds.length > 0) {
      await db.delete(books).where(inArray(books.id, createdBookIds));
    }
    if (createdPublisherIds.length > 0) {
      await db
        .delete(publishers)
        .where(inArray(publishers.id, createdPublisherIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  });

  it("skips automatic seed in production/Vercel environments unless explicitly requested", () => {
    expect(shouldRunSeedOnMigrate({})).toBe(true);
    expect(shouldRunSeedOnMigrate({ NODE_ENV: "development" })).toBe(true);
    expect(shouldRunSeedOnMigrate({ NODE_ENV: "test" })).toBe(true);
    expect(shouldRunSeedOnMigrate({ NODE_ENV: "production" })).toBe(false);
    expect(shouldRunSeedOnMigrate({ VERCEL_ENV: "production" })).toBe(false);
    expect(shouldRunSeedOnMigrate({ VERCEL: "1" })).toBe(false);
    expect(
      shouldRunSeedOnMigrate({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        RUN_SEED_ON_MIGRATE: "true",
      }),
    ).toBe(true);
    expect(
      shouldRunSeedOnMigrate({
        NODE_ENV: "development",
        RUN_SEED_ON_MIGRATE: "false",
      }),
    ).toBe(false);
  });

  it("preserves live edits to seeded books, chapters, print editions, and reading spots when seedCatalog reruns", async () => {
    await seedCatalog(db);

    const [targetBook] = await db
      .select()
      .from(books)
      .where(eq(books.slug, "belum-ada-judul"))
      .limit(1);
    expect(targetBook).toBeDefined();

    const [firstChapter] = await db
      .select()
      .from(bookChapters)
      .where(
        and(
          eq(bookChapters.bookId, targetBook.id),
          eq(bookChapters.chapterNumber, 1),
        ),
      )
      .limit(1);
    expect(firstChapter).toBeDefined();

    const [firstEdition] = await db
      .select()
      .from(bookPrintEditions)
      .where(eq(bookPrintEditions.bookId, targetBook.id))
      .limit(1);

    const [targetSpot] = await db
      .select()
      .from(readingSpots)
      .where(eq(readingSpots.slug, "kineruku-bandung"))
      .limit(1);
    expect(targetSpot).toBeDefined();

    const originalBook = {
      title: targetBook.title,
      coverUrl: targetBook.coverUrl,
      digitalPolicy: targetBook.digitalPolicy,
      accessTier: targetBook.accessTier,
      digitalPriceIdr: targetBook.digitalPriceIdr,
      totalChapters: targetBook.totalChapters,
      synopsis: targetBook.synopsis,
    };
    const originalChapter = {
      titleId: firstChapter.titleId,
      contentId: firstChapter.contentId,
    };
    const originalEditionPrice = firstEdition?.priceIdr;
    const originalSpotName = targetSpot.name;

    try {
      await db
        .update(books)
        .set({
          coverUrl: "/api/media/custom-live-cover.webp",
          digitalPolicy: "free_open",
          accessTier: "free",
          digitalPriceIdr: null,
          totalChapters: 15,
          synopsis: "Sinopsis yang sudah diedit di live production.",
        })
        .where(eq(books.id, targetBook.id));

      await db
        .update(bookChapters)
        .set({
          titleId: "Bab 1: Judul Editan Live",
          contentId: "Konten bab 1 hasil suntingan editor live.",
        })
        .where(eq(bookChapters.id, firstChapter.id));

      if (firstEdition) {
        await db
          .update(bookPrintEditions)
          .set({ priceIdr: 99000 })
          .where(eq(bookPrintEditions.id, firstEdition.id));
      }

      await db
        .update(readingSpots)
        .set({ name: "Kineruku Bandung (Editan Admin)" })
        .where(eq(readingSpots.id, targetSpot.id));

      await seedCatalog(db);
      await seedSpots(db);

      const [bookAfter] = await db
        .select()
        .from(books)
        .where(eq(books.id, targetBook.id))
        .limit(1);
      expect(bookAfter.coverUrl).toBe("/api/media/custom-live-cover.webp");
      expect(bookAfter.digitalPolicy).toBe("free_open");
      expect(bookAfter.accessTier).toBe("free");
      expect(bookAfter.digitalPriceIdr).toBeNull();
      expect(bookAfter.totalChapters).toBe(15);
      expect(bookAfter.synopsis).toBe(
        "Sinopsis yang sudah diedit di live production.",
      );

      const [chapterAfter] = await db
        .select()
        .from(bookChapters)
        .where(eq(bookChapters.id, firstChapter.id))
        .limit(1);
      expect(chapterAfter.titleId).toBe("Bab 1: Judul Editan Live");
      expect(chapterAfter.contentId).toBe(
        "Konten bab 1 hasil suntingan editor live.",
      );

      if (firstEdition) {
        const [editionAfter] = await db
          .select()
          .from(bookPrintEditions)
          .where(eq(bookPrintEditions.id, firstEdition.id))
          .limit(1);
        expect(editionAfter.priceIdr).toBe(99000);
      }

      const [spotAfter] = await db
        .select()
        .from(readingSpots)
        .where(eq(readingSpots.id, targetSpot.id))
        .limit(1);
      expect(spotAfter.name).toBe("Kineruku Bandung (Editan Admin)");
    } finally {
      await db
        .update(books)
        .set(originalBook)
        .where(eq(books.id, targetBook.id));
      await db
        .update(bookChapters)
        .set(originalChapter)
        .where(eq(bookChapters.id, firstChapter.id));
      if (firstEdition && originalEditionPrice !== undefined) {
        await db
          .update(bookPrintEditions)
          .set({ priceIdr: originalEditionPrice })
          .where(eq(bookPrintEditions.id, firstEdition.id));
      }
      await db
        .update(readingSpots)
        .set({ name: originalSpotName })
        .where(eq(readingSpots.id, targetSpot.id));
    }
  });

  it("cleans up legacy published rev-* catalog-revision rows while keeping real published submissions and open revision drafts intact", async () => {
    const suffix = randomUUID().slice(0, 8);
    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `pub-cleanup-${suffix}`,
        name: `Penerbit Cleanup ${suffix}`,
        verificationStatus: "verified",
      })
      .returning();
    createdPublisherIds.push(pub.id);

    const [authorRow] = await db
      .insert(user)
      .values({
        id: randomUUID(),
        email: `author-cleanup-${suffix}@example.com`,
        name: "Author Cleanup",
        role: "user",
        emailVerified: true,
        authorStatus: "verified",
      })
      .returning();
    createdUserIds.push(authorRow.id);

    const [liveBook] = await db
      .insert(books)
      .values({
        slug: `live-book-${suffix}`,
        title: "Buku Live Aman",
        author: "Author Cleanup",
        authorUserId: authorRow.id,
        publisherId: pub.id,
        coverUrl: "/covers/default.svg",
        synopsis: "Buku live yang harus tetap utuh.",
        publishedYear: 2026,
        pageCount: 120,
        totalChapters: 1,
        readingMinutes: 15,
        digitalPolicy: "free_open",
        accessTier: "free",
        hasPhysical: false,
      })
      .returning();
    createdBookIds.push(liveBook.id);

    const [legacyGhost] = await db
      .insert(manuscriptSubmissions)
      .values({
        authorUserId: authorRow.id,
        publisherId: pub.id,
        slug: `rev-live-book-${suffix}-abc123`,
        title: "Buku Live Aman",
        synopsis: "Ghost row",
        proposedDigitalPolicy: "free_open",
        status: "published",
        publishedBookId: liveBook.id,
        isCatalogRevision: false,
      })
      .returning();
    createdManuscriptIds.push(legacyGhost.id);

    await db.insert(manuscriptChapters).values({
      manuscriptId: legacyGhost.id,
      chapterNumber: 1,
      titleId: "Bab 1 Ghost",
      contentId: "Konten ghost",
      estimatedMinutes: 5,
    });

    const [realPublished] = await db
      .insert(manuscriptSubmissions)
      .values({
        authorUserId: authorRow.id,
        publisherId: pub.id,
        slug: `naskah-asli-${suffix}`,
        title: "Naskah Asli Diterbitkan",
        synopsis: "Real submission",
        proposedDigitalPolicy: "free_open",
        status: "published",
        publishedBookId: liveBook.id,
        isCatalogRevision: false,
      })
      .returning();
    createdManuscriptIds.push(realPublished.id);

    const [openDraft] = await db
      .insert(manuscriptSubmissions)
      .values({
        authorUserId: authorRow.id,
        publisherId: pub.id,
        slug: `rev-live-book-${suffix}-draft1`,
        title: "Buku Live Aman (Revisi Berjalan)",
        synopsis: "Open revision",
        proposedDigitalPolicy: "free_open",
        status: "in_editing",
        publishedBookId: liveBook.id,
        isCatalogRevision: true,
      })
      .returning();
    createdManuscriptIds.push(openDraft.id);

    const deletedCount = await cleanupLegacyCatalogRevisions(db);
    expect(deletedCount).toBeGreaterThanOrEqual(1);

    const [ghostAfter] = await db
      .select()
      .from(manuscriptSubmissions)
      .where(eq(manuscriptSubmissions.id, legacyGhost.id));
    expect(ghostAfter).toBeUndefined();

    const [realAfter] = await db
      .select()
      .from(manuscriptSubmissions)
      .where(eq(manuscriptSubmissions.id, realPublished.id));
    expect(realAfter).toBeDefined();

    const [draftAfter] = await db
      .select()
      .from(manuscriptSubmissions)
      .where(eq(manuscriptSubmissions.id, openDraft.id));
    expect(draftAfter).toBeDefined();

    const [bookAfter] = await db
      .select()
      .from(books)
      .where(eq(books.id, liveBook.id));
    expect(bookAfter).toBeDefined();
  });

  it("allows publisher owners to dismiss already-published external submissions from Studio Inbox without requiring rejection first", async () => {
    const suffix = randomUUID().slice(0, 8);
    const ownerClient = agent(app);
    await signUp(ownerClient, `Owner Dismiss ${suffix}`);

    const adminClient = agent(app);
    const adminEmail = await signUp(adminClient, `Admin Dismiss ${suffix}`);
    await setRole(adminEmail, "admin");

    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, `Author Dismiss ${suffix}`);
    const [authorRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, authorEmail))
      .limit(1);
    createdUserIds.push(authorRow.id);

    const pubSlug = `pub-dismiss-${suffix}`;
    const pubRes = await ownerClient
      .post("/api/publisher/apply")
      .set(originHeader)
      .send({ name: `Penerbit Dismiss ${suffix}`, slug: pubSlug });
    expect(pubRes.status).toBe(201);
    const pubId = pubRes.body.data.id as string;
    createdPublisherIds.push(pubId);

    await adminClient
      .patch(`/api/admin/publishers/${pubId}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "verified" });

    const [publishedSubmission] = await db
      .insert(manuscriptSubmissions)
      .values({
        authorUserId: authorRow.id,
        publisherId: pubId,
        slug: `published-ext-${suffix}`,
        title: "Naskah Terbit Eksternal",
        synopsis: "Sudah terbit dan ingin dibersihkan dari kotak masuk.",
        proposedDigitalPolicy: "free_open",
        status: "published",
        isCatalogRevision: false,
      })
      .returning();
    createdManuscriptIds.push(publishedSubmission.id);

    const dismissRes = await ownerClient
      .delete(`/api/publisher/${pubSlug}/manuscripts/${publishedSubmission.id}`)
      .set(originHeader);
    expect(dismissRes.status).toBe(200);
    expect(dismissRes.body.data).toEqual({ deleted: false, detached: true });

    const [afterDismiss] = await db
      .select()
      .from(manuscriptSubmissions)
      .where(eq(manuscriptSubmissions.id, publishedSubmission.id));
    expect(afterDismiss).toBeDefined();
    expect(afterDismiss.publisherId).toBeNull();
  });
});
