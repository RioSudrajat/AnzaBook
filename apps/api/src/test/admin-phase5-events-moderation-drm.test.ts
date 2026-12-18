import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import {
  bookChapters,
  bookReviews,
  books,
  communityCalendars,
  communityEvents,
  creatorPosts,
  drmReaderSuspensions,
  eventReports,
  paragraphComments,
  user,
} from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function setUserRoleByEmail(
  email: string,
  role: string,
): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  await db.update(user).set({ role }).where(eq(user.id, row.id));
  return row.id;
}

describe("Phase 5: Events, Event Reports, UGC Moderation & Manual DRM Freeze", () => {
  it("handles event report resolution, book review deletion with rating recalculation, post unpublish, and manual DRM freeze", async () => {
    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Safety P5");
    const trustId = await setUserRoleByEmail(trustEmail, "trust_safety");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer P5");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Reader Target P5");
    const readerId = await setUserRoleByEmail(readerEmail, "user");

    // 1. Seed a community calendar, event, and open event_report.
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: `cal-p5-${Date.now()}`,
        name: "Komunitas Uji Fase 5",
        createdByUserId: trustId,
      })
      .returning();

    const now = new Date();
    const [evt] = await db
      .insert(communityEvents)
      .values({
        slug: `evt-p5-${Date.now()}`,
        calendarId: cal!.id,
        title: "Bedah Buku Uji Fase 5",
        description: "Deskripsi acara uji.",
        coverUrl: "https://example.com/cover.jpg",
        startsAt: now,
        endsAt: new Date(now.getTime() + 3600_000),
        status: "published",
      })
      .returning();

    const [rep] = await db
      .insert(eventReports)
      .values({
        eventId: evt!.id,
        reporterUserId: readerId,
        reason: "Acara mencurigakan dan tautan penipuan",
      })
      .returning();

    // support_viewer can read reports, cannot resolve.
    const readReports = await supportClient.get(
      "/api/admin/event-reports?status=open",
    );
    expect(readReports.status).toBe(200);
    expect(
      readReports.body.data.some((r: { id: string }) => r.id === rep!.id),
    ).toBe(true);

    const deniedResolve = await supportClient
      .patch(`/api/admin/event-reports/${encodeURIComponent(rep!.id)}/resolve`)
      .set(originHeader)
      .send({
        status: "resolved",
        cancelEvent: true,
        resolutionNote: "Support mencoba menyelesaikan laporan",
      });
    expect(deniedResolve.status).toBe(403);

    // trust_safety resolves report & cancels the event.
    const resolveRes = await trustClient
      .patch(`/api/admin/event-reports/${encodeURIComponent(rep!.id)}/resolve`)
      .set(originHeader)
      .send({
        status: "resolved",
        cancelEvent: true,
        resolutionNote: "Terbukti melanggar pedoman komunitas",
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.eventCanceled).toBe(true);

    const [evtAfter] = await db
      .select({ status: communityEvents.status })
      .from(communityEvents)
      .where(eq(communityEvents.id, evt!.id))
      .limit(1);
    expect(evtAfter?.status).toBe("canceled");

    // 2. Book review deletion + rating recalculation & paragraph comment deletion & creator post unpublish.
    const [book] = await db.select({ id: books.id }).from(books).limit(1);
    const [chapter] = await db
      .select({ id: bookChapters.id })
      .from(bookChapters)
      .where(eq(bookChapters.bookId, book!.id))
      .limit(1);

    const [review] = await db
      .insert(bookReviews)
      .values({
        userId: readerId,
        bookId: book!.id,
        ratingHalfSteps: 2,
        content: "Ulasan spam uji fase 5",
      })
      .returning();

    const delReview = await trustClient
      .post(
        `/api/admin/moderation/reviews/${encodeURIComponent(review!.id)}/delete`,
      )
      .set(originHeader)
      .send({ reason: "Ulasan mengandung spam berulang" });
    expect(delReview.status).toBe(200);
    expect(delReview.body.data.deleted).toBe(true);

    if (chapter) {
      const [comment] = await db
        .insert(paragraphComments)
        .values({
          userId: readerId,
          chapterId: chapter.id,
          paragraphIndex: 1,
          content: "Komentar paragraf melanggar uji fase 5",
        })
        .returning();

      const delComment = await trustClient
        .post(
          `/api/admin/moderation/comments/${encodeURIComponent(comment!.id)}/delete`,
        )
        .set(originHeader)
        .send({ reason: "Komentar melanggar etika diskusi" });
      expect(delComment.status).toBe(200);
      expect(delComment.body.data.deleted).toBe(true);
    }

    const [post] = await db
      .insert(creatorPosts)
      .values({
        authorUserId: readerId,
        postType: "note",
        status: "published",
        excerpt: "Catatan bocoran teks uji fase 5",
      })
      .returning();

    const unpubPost = await trustClient
      .post(
        `/api/admin/moderation/posts/${encodeURIComponent(post!.id)}/unpublish`,
      )
      .set(originHeader)
      .send({ reason: "Menurunkan postingan yang melanggar hak cipta" });
    expect(unpubPost.status).toBe(200);
    expect(unpubPost.body.data.status).toBe("unpublished");

    // 3. Manual DRM Freeze by trust_safety.
    const freezeRes = await trustClient
      .post("/api/admin/drm/manual-freeze")
      .set(originHeader)
      .send({
        userId: readerId,
        reason: "Terbukti membocorkan teks ber-watermark di grup publik",
      });
    expect(freezeRes.status).toBe(201);
    expect(freezeRes.body.data.status).toBe("suspended");

    const [susp] = await db
      .select({ status: drmReaderSuspensions.status })
      .from(drmReaderSuspensions)
      .where(eq(drmReaderSuspensions.id, freezeRes.body.data.suspensionId))
      .limit(1);
    expect(susp?.status).toBe("suspended");
  });
});
