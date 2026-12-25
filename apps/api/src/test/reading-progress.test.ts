import {
  STANDARD_WORDS_PER_PAGE,
  bookProgressPercent,
  classifyReadingTempo,
  computeReadingWpm,
  computeWordWeightedProgress,
  wordsToStandardPages,
} from "@starter/shared/reading-progress";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { books, publishers, readingSessions, user } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const freeSlug = "kecerdasan-sosial-homo-sapiens";
const secondFreeSlug = "madilog-tan-malaka";
const premiumSlug = "merobek-langit-dogma";

async function bookId(client: ReturnType<typeof agent>, slug: string) {
  const result = await client.get(`/api/books/${slug}`);
  expect(result.status).toBe(200);
  return result.body.data.id as string;
}

describe("reading checkpoints and history", () => {
  it("allows a progress PUT preflight from the web app", async () => {
    const result = await agent()
      .options(`/api/reading/progress/${randomUUID()}`)
      .set(originHeader)
      .set("Access-Control-Request-Method", "PUT");
    expect(result.status).toBe(204);
    expect(result.headers["access-control-allow-methods"].split(",")).toContain(
      "PUT",
    );
  });

  it("saves latest positions and orders the shared reading shelf without exposing another account's activity", async () => {
    const reader = agent();
    const otherReader = agent();
    await signUp(reader, "Pemilik Posisi Baca");
    await signUp(otherReader, "Pembaca Lain");
    const firstId = await bookId(reader, freeSlug);
    const secondId = await bookId(reader, secondFreeSlug);
    const time = Date.now();
    const checkpoint = (
      id: string,
      capturedAt: number,
      lastScrollPercent: number,
    ) =>
      reader.put(`/api/reading/progress/${id}`).set(originHeader).send({
        capturedAt,
        lastChapterNumber: 1,
        lastPageNumber: 1,
        lastScrollPercent,
        layout: "scroll",
      });

    expect((await checkpoint(firstId, time - 3, 80)).status).toBe(200);
    expect((await checkpoint(firstId, time - 2, 0)).status).toBe(200);
    expect((await checkpoint(secondId, time - 1, 25)).status).toBe(200);
    expect((await checkpoint(firstId, time - 3, 80)).status).toBe(200);
    const latest = await reader.get(`/api/reading/progress/${firstId}`);
    expect(latest.body.data).toMatchObject({
      lastScrollPercent: 0,
      layout: "scroll",
    });

    const shelves = await reader.get("/api/shelves");
    expect(shelves.body.data).toMatchObject([
      { bookId: secondId, shelfStatus: "reading" },
      { bookId: firstId, shelfStatus: "reading" },
    ]);
    expect(shelves.body.data[1].progressPercent).toBeGreaterThan(0);
    expect((await otherReader.get("/api/shelves")).body.data).toEqual([]);
    expect(
      (await otherReader.get(`/api/reading/progress/${firstId}`)).body.data,
    ).toBeNull();
  });

  it("keeps preview checkpoints separate from full reading positions", async () => {
    const reader = agent();
    await signUp(reader, "Pembaca Cuplikan");
    const id = await bookId(reader, premiumSlug);
    const endpoint = `/api/reading/progress/${id}`;

    const forbidden = await reader
      .put(endpoint)
      .set(originHeader)
      .send({ lastChapterNumber: 1 });
    expect(forbidden.status).toBe(403);
    const preview = await reader
      .put(`${endpoint}?scope=preview`)
      .set(originHeader)
      .send({
        lastChapterNumber: 1,
        lastParagraphIndex: 0,
        lastScrollPercent: 30,
        layout: "scroll",
      });
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({
      lastParagraphIndex: 0,
      lastScrollPercent: 30,
    });
    expect((await reader.get(endpoint)).body.data).toBeNull();
    expect(
      (await reader.get(`${endpoint}?scope=preview`)).body.data
        .lastScrollPercent,
    ).toBe(30);
    const previewShelf = (await reader.get("/api/shelves")).body.data[0];
    expect(previewShelf).toMatchObject({
      bookId: id,
      shelfStatus: "reading",
      progressPercent: 0,
      previewProgressPercent: 30,
    });
    expect(previewShelf.previewBookPercent).toBeGreaterThan(0);
    expect(previewShelf.previewBookPercent).toBeLessThan(15);

    // Reaching 100% of preview text ("Akhir cuplikan") yields whole-book preview %, never 100%
    const endPreview = await reader
      .put(`${endpoint}?scope=preview`)
      .set(originHeader)
      .send({
        lastChapterNumber: 1,
        lastParagraphIndex: 0,
        lastScrollPercent: 100,
        layout: "scroll",
      });
    expect(endPreview.status).toBe(200);
    const endedShelf = (await reader.get("/api/shelves")).body.data[0];
    expect(endedShelf.previewProgressPercent).toBe(100);
    expect(endedShelf.previewBookPercent).toBeGreaterThan(0);
    expect(endedShelf.previewBookPercent).toBeLessThan(20);
    const inaccessibleChapter = await reader
      .put(`${endpoint}?scope=preview`)
      .set(originHeader)
      .send({
        lastChapterNumber: 2,
      });
    expect(inaccessibleChapter.status).toBe(403);
  });

  it("records each session once and returns only the selected book's sessions", async () => {
    const reader = agent();
    const otherReader = agent();
    await signUp(reader, "Pemilik Riwayat Baca");
    await signUp(otherReader, "Pembaca Berbeda");
    const firstId = await bookId(reader, freeSlug);
    const secondId = await bookId(reader, secondFreeSlug);
    const sessionId = randomUUID();
    const session = {
      sessionId,
      bookId: firstId,
      pagesRead: 1,
      durationSeconds: 12,
      avgWpm: 120,
    };
    const record = (client: ReturnType<typeof agent>, input: typeof session) =>
      client.post("/api/reading").set(originHeader).send(input);

    expect((await record(reader, session)).status).toBe(201);
    expect((await record(reader, session)).status).toBe(201);
    expect(
      (
        await record(reader, {
          ...session,
          bookId: secondId,
          sessionId: randomUUID(),
        })
      ).status,
    ).toBe(201);
    expect((await record(otherReader, session)).status).toBe(409);
    const history = await reader.get(`/api/reading/sessions/${firstId}`);
    expect(history.body.data).toMatchObject([
      { id: sessionId, bookId: firstId },
    ]);
    expect(
      (await otherReader.get(`/api/reading/sessions/${firstId}`)).body.data,
    ).toEqual([]);
  });

  it("counts consecutive Jakarta reading days instead of all historical days", async () => {
    const reader = agent();
    await signUp(reader, "Pembaca Harian");
    const id = await bookId(reader, freeSlug);
    for (const daysAgo of [0, 1, 4]) {
      const sessionId = randomUUID();
      const created = await reader.post("/api/reading").set(originHeader).send({
        sessionId,
        bookId: id,
        pagesRead: 1,
        durationSeconds: 60,
        avgWpm: 150,
      });
      expect(created.status).toBe(201);
      await db
        .update(readingSessions)
        .set({ createdAt: new Date(Date.now() - daysAgo * 86_400_000) })
        .where(eq(readingSessions.id, sessionId));
    }
    const history = await reader.get("/api/reading");
    expect(history.body.summary.currentStreakDays).toBe(2);
  });

  it("retains all reading sessions in DB while limiting per-book list endpoint to 10 most recent", async () => {
    const reader = agent();
    await signUp(reader, "Pembaca Batas Sesi");
    const id = await bookId(reader, freeSlug);

    // Create 12 sessions for this book
    const sessionIds: string[] = [];
    for (let i = 0; i < 12; i++) {
      const sessionId = randomUUID();
      sessionIds.push(sessionId);
      const res = await reader
        .post("/api/reading")
        .set(originHeader)
        .send({
          sessionId,
          bookId: id,
          pagesRead: i + 1,
          durationSeconds: (i + 1) * 30,
          avgWpm: 150,
        });
      expect(res.status).toBe(201);
    }

    const sessionsResponse = await reader.get(`/api/reading/sessions/${id}`);
    expect(sessionsResponse.status).toBe(200);
    expect(sessionsResponse.body.data).toHaveLength(10);

    const authSession = await reader.get("/api/auth/get-session");
    const userId = authSession.body.user.id;

    // All 12 sessions must be retained (no destructive pruning)
    const dbRows = await db
      .select({ id: readingSessions.id })
      .from(readingSessions)
      .where(
        and(eq(readingSessions.bookId, id), eq(readingSessions.userId, userId)),
      );
    expect(dbRows).toHaveLength(12);
    expect(dbRows.some((r) => r.id === sessionIds[0])).toBe(true);
    expect(dbRows.some((r) => r.id === sessionIds[11])).toBe(true);
  });

  it("persists extended reading telemetry and derives standard pages from wordsRead", async () => {
    const reader = agent();
    await signUp(reader, "Pembaca Telemetri");
    const id = await bookId(reader, freeSlug);

    const res = await reader.post("/api/reading").set(originHeader).send({
      bookId: id,
      title: "Sesi Pagi Bab 1-2",
      wordsRead: 1000,
      durationSeconds: 300,
      avgWpm: 200,
      startProgressPercent: 10,
      endProgressPercent: 25,
      startChapterNumber: 1,
      endChapterNumber: 2,
      highlightsCount: 3,
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: "Sesi Pagi Bab 1-2",
      wordsRead: 1000,
      pagesRead: 4, // 1000 / 250 standard words per page
      startProgressPercent: 10,
      endProgressPercent: 25,
      startChapterNumber: 1,
      endChapterNumber: 2,
      highlightsCount: 3,
    });

    const listRes = await reader.get(`/api/reading/sessions/${id}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data[0]).toMatchObject({
      title: "Sesi Pagi Bab 1-2",
      wordsRead: 1000,
      pagesRead: 4,
      highlightsCount: 3,
    });
  });

  it("resets reading progress and shelf status when restarting a book without deleting session history", async () => {
    const reader = agent();
    await signUp(reader, "Pembaca Restart");
    const id = await bookId(reader, freeSlug);

    // Set progress to finished
    await reader.put(`/api/reading/progress/${id}`).set(originHeader).send({
      lastChapterNumber: 1,
      lastPageNumber: 1,
      lastScrollPercent: 100,
      layout: "scroll",
    });

    // Add a session
    await reader.post("/api/reading").set(originHeader).send({
      sessionId: randomUUID(),
      bookId: id,
      pagesRead: 10,
      durationSeconds: 300,
      avgWpm: 180,
    });

    // Call restart
    const restartRes = await reader
      .post(`/api/reading/restart/${id}`)
      .set(originHeader);
    expect(restartRes.status).toBe(200);
    expect(restartRes.body.data).toMatchObject({
      shelfStatus: "reading",
      progressPercent: 0,
    });

    // Check shelf status
    const shelves = await reader.get("/api/shelves");
    const shelfItem = shelves.body.data.find(
      (item: { bookId: string }) => item.bookId === id,
    );
    expect(shelfItem).toMatchObject({
      shelfStatus: "reading",
      progressPercent: 0,
    });

    // Check sessions history is preserved
    const sessions = await reader.get(`/api/reading/sessions/${id}`);
    expect(sessions.body.data).toHaveLength(1);
  });

  it("hydrates authorAvatar, authorUsername, and publisherLogoUrl from author user and publisher on shelves", async () => {
    const reader = agent();
    const author = agent();
    await signUp(reader, "Pembaca Cek Avatar");
    await signUp(author, "Penulis Cek Avatar");

    const authorMe = await author.get("/api/social/me");
    expect(authorMe.status).toBe(200);
    const authorId = authorMe.body.data.id as string;
    const authorUsername = authorMe.body.data.username as string;
    const authorImage =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    await db
      .update(user)
      .set({ image: authorImage })
      .where(eq(user.id, authorId));

    const id = await bookId(reader, freeSlug);
    const [original] = await db
      .select({
        authorAvatar: books.authorAvatar,
        authorUserId: books.authorUserId,
        publisherId: books.publisherId,
      })
      .from(books)
      .where(eq(books.id, id))
      .limit(1);

    let expectedPublisherLogo: string | null = null;
    if (original?.publisherId) {
      const [pub] = await db
        .select({ logoUrl: publishers.logoUrl })
        .from(publishers)
        .where(eq(publishers.id, original.publisherId))
        .limit(1);
      expectedPublisherLogo = pub?.logoUrl ?? null;
    }

    try {
      await db
        .update(books)
        .set({ authorAvatar: null, authorUserId: authorId })
        .where(eq(books.id, id));

      const upsertRes = await reader
        .post("/api/shelves")
        .set(originHeader)
        .send({ bookId: id, shelfStatus: "reading" });
      expect(upsertRes.status).toBe(200);
      expect(upsertRes.body.data.book.authorAvatar).toBe(authorImage);
      expect(upsertRes.body.data.book.authorUsername).toBe(authorUsername);
      expect(upsertRes.body.data.book.publisherLogoUrl).toBe(
        expectedPublisherLogo,
      );

      const listRes = await reader.get("/api/shelves");
      expect(listRes.status).toBe(200);
      const item = listRes.body.data.find(
        (entry: { bookId: string }) => entry.bookId === id,
      );
      expect(item).toBeDefined();
      expect(item.book.authorAvatar).toBe(authorImage);
      expect(item.book.authorUsername).toBe(authorUsername);
      expect(item.book.publisherLogoUrl).toBe(expectedPublisherLogo);
    } finally {
      if (original) {
        await db
          .update(books)
          .set({
            authorAvatar: original.authorAvatar,
            authorUserId: original.authorUserId,
          })
          .where(eq(books.id, id));
      }
    }
  });
});

describe("reading telemetry helpers", () => {
  it("converts words to standard pages using 250 words/page", () => {
    expect(STANDARD_WORDS_PER_PAGE).toBe(250);
    expect(wordsToStandardPages(0)).toBe(0);
    expect(wordsToStandardPages(-10)).toBe(0);
    expect(wordsToStandardPages(250)).toBe(1);
    expect(wordsToStandardPages(625)).toBe(3);
  });

  it("computes word-weighted book progress across unequal chapters", () => {
    // Chapter 1: 1000 words, Chapter 2: 3000 words (total 4000)
    expect(computeWordWeightedProgress([1000, 3000], 0, 0.5)).toBe(13); // 500/4000 = 12.5% -> 13%
    expect(computeWordWeightedProgress([1000, 3000], 1, 0)).toBe(25); // 1000/4000 = 25%
    expect(computeWordWeightedProgress([1000, 3000], 1, 1)).toBe(100);
    expect(computeWordWeightedProgress([], 0, 0.5)).toBe(0);
    expect(bookProgressPercent(1, 4, 50)).toBe(37);
  });

  it("computes reading WPM and classifies tempo", () => {
    expect(computeReadingWpm(500, 120)).toBe(250);
    expect(computeReadingWpm(0, 120)).toBeNull();
    expect(computeReadingWpm(500, 0)).toBeNull();

    expect(classifyReadingTempo(150)).toBe("reflective");
    expect(classifyReadingTempo(180)).toBe("steady");
    expect(classifyReadingTempo(280)).toBe("steady");
    expect(classifyReadingTempo(320)).toBe("brisk");
  });
});
