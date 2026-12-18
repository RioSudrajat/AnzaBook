import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { books, communityCalendars, publishers, user } from "../db/schema";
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

describe("Phase 4: Digital Catalog, Weekly Bulletin & 3-Pillar Partner Management", () => {
  it("enforces catalog & partner RBAC, book bulletin/archive audit, and publisher/community member CRUD", async () => {
    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial Lead P4");
    await setUserRoleByEmail(editorialEmail, "editorial_lead");

    const curatorClient = agent(app);
    const curatorEmail = await signUp(curatorClient, "Community Curator P4");
    const curatorId = await setUserRoleByEmail(
      curatorEmail,
      "community_curator",
    );

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer P4");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const candidateClient = agent(app);
    const candidateEmail = await signUp(candidateClient, "Partner Manager P4");

    // 1. Catalog summary & list readable by support_viewer, but mutation denied.
    const summaryRes = await supportClient.get("/api/admin/catalog/summary");
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalBooks).toBeGreaterThanOrEqual(1);

    const booksListRes = await supportClient.get("/api/admin/catalog/books");
    expect(booksListRes.status).toBe(200);
    const firstBookId = booksListRes.body.data[0].id as string;

    const deniedBookPatch = await supportClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(firstBookId)}`)
      .set(originHeader)
      .send({
        isWeeklyBulletin: true,
        reason: "Support mencoba ubah buletin",
      });
    expect(deniedBookPatch.status).toBe(403);

    // 2. editorial_lead sets weekly bulletin & excerpt, then verifies /api/admin/manuscripts stays 404.
    const updateBookRes = await editorialClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(firstBookId)}`)
      .set(originHeader)
      .send({
        isWeeklyBulletin: true,
        bulletinExcerpt: "Pilihan redaksi minggu ini untuk pembaca AnzaBook.",
        reason: "Kurasi Buletin Mingguan edisi Desember",
      });
    expect(updateBookRes.status).toBe(200);
    expect(updateBookRes.body.data.isWeeklyBulletin).toBe(true);
    expect(updateBookRes.body.data.bulletinExcerpt).toContain(
      "Pilihan redaksi",
    );

    const manuscripts404 = await editorialClient.get("/api/admin/manuscripts");
    expect(manuscripts404.status).toBe(404);

    // 3. Publisher members CRUD via admin console.
    const [pub] = await db
      .select({ id: publishers.id })
      .from(publishers)
      .limit(1);
    expect(pub).toBeDefined();

    const addPubMember = await editorialClient
      .post(
        `/api/admin/partners/publishers/${encodeURIComponent(pub!.id)}/members`,
      )
      .set(originHeader)
      .send({
        email: candidateEmail,
        role: "editor",
        reason: "Penugasan editor baru penerbit mitra",
      });
    expect(addPubMember.status).toBe(201);
    const pubMemberId = addPubMember.body.data.id as string;

    const listPubMembers = await supportClient.get(
      `/api/admin/partners/publishers/${encodeURIComponent(pub!.id)}/members`,
    );
    expect(listPubMembers.status).toBe(200);
    expect(
      listPubMembers.body.data.some(
        (m: { id: string }) => m.id === pubMemberId,
      ),
    ).toBe(true);

    const removePubMember = await editorialClient
      .delete(
        `/api/admin/partners/publishers/${encodeURIComponent(pub!.id)}/members/${encodeURIComponent(pubMemberId)}`,
      )
      .set(originHeader);
    expect(removePubMember.status).toBe(200);

    // 4. Community calendar members CRUD via community_curator.
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: `komunitas-p4-${Date.now()}`,
        name: "Komunitas Uji Fase 4",
        createdByUserId: curatorId,
      })
      .returning();

    const addComMember = await curatorClient
      .post(
        `/api/admin/partners/communities/${encodeURIComponent(cal!.id)}/members`,
      )
      .set(originHeader)
      .send({
        email: candidateEmail,
        role: "admin",
        reason: "Penunjukan admin cadangan komunitas",
      });
    expect(addComMember.status).toBe(201);
    const comMemberId = addComMember.body.data.id as string;

    const removeComMember = await curatorClient
      .delete(
        `/api/admin/partners/communities/${encodeURIComponent(cal!.id)}/members/${encodeURIComponent(comMemberId)}`,
      )
      .set(originHeader);
    expect(removeComMember.status).toBe(200);

    // Sanity check book still exists cleanly.
    const [bookAfter] = await db
      .select({ isWeeklyBulletin: books.isWeeklyBulletin })
      .from(books)
      .where(eq(books.id, firstBookId))
      .limit(1);
    expect(bookAfter?.isWeeklyBulletin).toBe(true);
  });
});
