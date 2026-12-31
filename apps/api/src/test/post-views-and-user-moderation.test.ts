import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { analyticsDailyRollups, user, userReports } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

describe("story view counts and user mute/report moderation", () => {
  it("increments viewCount on published notes only when trackView is enabled and skips drafts", async () => {
    const author = agent();
    const reader = agent();
    await signUp(author, "Penulis Tayangan");
    await signUp(reader, "Pembaca Tayangan");

    const createNoteRes = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: "Catatan singkat untuk uji jumlah tayangan.",
      });
    expect(createNoteRes.status).toBe(201);
    const noteId = createNoteRes.body.data.id as string;
    expect(createNoteRes.body.data.viewCount).toBe(0);

    const firstView = await reader.get(
      `/api/creator/discussions/note/${noteId}`,
    );
    expect(firstView.status).toBe(200);
    expect(firstView.body.data.viewCount).toBe(1);
    expect(firstView.body.data.creatorPost.viewCount).toBe(1);

    const skippedView = await reader.get(
      `/api/creator/discussions/note/${noteId}?trackView=false`,
    );
    expect(skippedView.status).toBe(200);
    expect(skippedView.body.data.viewCount).toBe(1);

    const secondView = await reader.get(
      `/api/creator/discussions/note/${noteId}`,
    );
    expect(secondView.status).toBe(200);
    expect(secondView.body.data.viewCount).toBe(2);

    const draftRes = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "draft",
        bodyText: "Draf belum terbit.",
      });
    expect(draftRes.status).toBe(201);
    const draftId = draftRes.body.data.id as string;

    const draftView = await author.get(
      `/api/creator/discussions/note/${draftId}`,
    );
    expect(draftView.status).toBe(200);
    expect(draftView.body.data.viewCount).toBe(0);
  });

  it("exposes article and note view counts plus daily rollups in studio analytics", async () => {
    const creator = agent();
    const viewer = agent();
    const creatorEmail = await signUp(creator, "Penulis Analitik Tayangan");
    await signUp(viewer, "Pembaca Analitik Tayangan");

    const [creatorRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, creatorEmail));
    expect(creatorRow).toBeDefined();
    const creatorId = creatorRow!.id;

    await db
      .update(user)
      .set({ authorStatus: "verified" })
      .where(eq(user.id, creatorId));

    const articleRes = await creator
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "free",
        title: "Artikel Uji Tayangan",
        excerpt: "Ringkasan uji tayangan artikel.",
        bodyText: "Isi artikel uji tayangan untuk memeriksa metrik pembaca.",
      });
    expect(articleRes.status).toBe(201);
    const articleId = articleRes.body.data.id as string;

    const noteRes = await creator
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: "Cerita singkat uji tayangan untuk analitik studio.",
      });
    expect(noteRes.status).toBe(201);
    const noteId = noteRes.body.data.id as string;

    // 2 article views + 1 note view
    expect(
      (await viewer.get(`/api/creator/discussions/article/${articleId}`))
        .status,
    ).toBe(200);
    expect(
      (await viewer.get(`/api/creator/discussions/article/${articleId}`))
        .status,
    ).toBe(200);
    expect(
      (await viewer.get(`/api/creator/discussions/note/${noteId}`)).status,
    ).toBe(200);

    const [authorRollup] = await db
      .select()
      .from(analyticsDailyRollups)
      .where(
        and(
          eq(analyticsDailyRollups.entityType, "author"),
          eq(analyticsDailyRollups.entityId, creatorId),
        ),
      );
    expect(authorRollup?.viewsCount).toBe(3);

    const analyticsRes = await creator.get(
      "/api/creator/analytics?entityType=author&days=30",
    );
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.breakdown.articleViews).toBe(2);
    expect(analyticsRes.body.data.breakdown.noteViews).toBe(1);
    expect(analyticsRes.body.data.topArticles[0]).toMatchObject({
      id: articleId,
      viewCount: 2,
    });
    expect(analyticsRes.body.data.topNotes[0]).toMatchObject({
      id: noteId,
      viewCount: 1,
    });
  });

  it("hides muted authors from home feeds while keeping their profile accessible", async () => {
    const viewer = agent();
    const author = agent();
    await signUp(viewer, "Pembaca Bisukan");
    const authorEmail = await signUp(author, "Penulis Bisukan");

    const [authorRow] = await db
      .select({ id: user.id, username: user.username })
      .from(user)
      .where(eq(user.email, authorEmail));
    expect(authorRow).toBeDefined();
    const authorId = authorRow!.id;

    const selfMuteRes = await viewer
      .post(`/api/creator/users/${authorId}/mute`)
      .set(originHeader);
    expect(selfMuteRes.status).toBe(201);
    expect(selfMuteRes.body.data.muted).toBe(true);

    const [viewerMe] = await Promise.all([viewer.get("/api/social/me")]);
    const ownSelfMute = await viewer
      .post(`/api/creator/users/${viewerMe.body.data.id}/mute`)
      .set(originHeader);
    expect(ownSelfMute.status).toBe(400);

    const followRes = await viewer
      .post(`/api/social/users/${authorId}/follow`)
      .set(originHeader)
      .send({ isSubscribedUpdates: true });
    expect(followRes.status).toBe(200);

    const noteRes = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: "Catatan dari akun yang dibisukan.",
      });
    expect(noteRes.status).toBe(201);
    const noteId = noteRes.body.data.id as string;

    const mutedListRes = await viewer.get("/api/creator/mutes");
    expect(mutedListRes.status).toBe(200);
    expect(
      mutedListRes.body.data.some(
        (m: { userId: string }) => m.userId === authorId,
      ),
    ).toBe(true);

    const followingFeedMuted = await viewer.get(
      "/api/creator/feed?mode=following",
    );
    expect(followingFeedMuted.status).toBe(200);
    expect(
      followingFeedMuted.body.data.items.some(
        (item: { id: string }) => item.id === noteId,
      ),
    ).toBe(false);

    const forYouFeedMuted = await viewer.get("/api/creator/feed?mode=for_you");
    expect(forYouFeedMuted.status).toBe(200);
    expect(
      forYouFeedMuted.body.data.items.some(
        (item: { id: string }) => item.id === noteId,
      ),
    ).toBe(false);

    const profileRes = await viewer.get(
      `/api/social/users/${authorRow!.username || authorId}`,
    );
    expect(profileRes.status).toBe(200);

    const unmuteRes = await viewer
      .delete(`/api/creator/users/${authorId}/mute`)
      .set(originHeader);
    expect(unmuteRes.status).toBe(200);
    expect(unmuteRes.body.data.unmuted).toBe(true);

    const followingFeedUnmuted = await viewer.get(
      "/api/creator/feed?mode=following",
    );
    expect(followingFeedUnmuted.status).toBe(200);
    expect(
      followingFeedUnmuted.body.data.items.some(
        (item: { id: string }) => item.id === noteId,
      ),
    ).toBe(true);
  });

  it("creates and deduplicates user reports and rejects self or invalid reports", async () => {
    const reporter = agent();
    const target = agent();
    await signUp(reporter, "Pelapor Akun");
    await signUp(target, "Terlapor Akun");

    const reporterMe = await reporter.get("/api/social/me");
    const targetMe = await target.get("/api/social/me");
    const reporterId = reporterMe.body.data.id as string;
    const targetId = targetMe.body.data.id as string;

    const selfReport = await reporter
      .post(`/api/creator/users/${reporterId}/report`)
      .set(originHeader)
      .send({ reason: "spam" });
    expect(selfReport.status).toBe(400);

    const badReason = await reporter
      .post(`/api/creator/users/${targetId}/report`)
      .set(originHeader)
      .send({ reason: "not_a_reason" });
    expect(badReason.status).toBe(422);

    const missingUser = await reporter
      .post("/api/creator/users/nonexistent-user-id/report")
      .set(originHeader)
      .send({ reason: "spam" });
    expect(missingUser.status).toBe(404);

    const report1 = await reporter
      .post(`/api/creator/users/${targetId}/report`)
      .set(originHeader)
      .send({ reason: "impersonation", details: "Akun tiruan." });
    expect(report1.status).toBe(201);

    const report2 = await reporter
      .post(`/api/creator/users/${targetId}/report`)
      .set(originHeader)
      .send({ reason: "spam" });
    expect(report2.status).toBe(201);
    expect(report2.body.data.id).toBe(report1.body.data.id);

    const rows = await db
      .select()
      .from(userReports)
      .where(
        and(
          eq(userReports.reporterUserId, reporterId),
          eq(userReports.reportedUserId, targetId),
        ),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("open");
    expect(rows[0]!.reason).toBe("impersonation");
  });
});
