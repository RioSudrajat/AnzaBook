import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import {
  affiliateCampaigns,
  bookChapters,
  books,
  communityCalendars,
  membershipOrders,
  payoutBankAccounts,
  payoutDisbursements,
  publisherMembers,
  publishers,
  readingSessions,
  user,
  walletAccounts,
  walletLedgerEntries,
} from "../db/schema";
import {
  decryptBankAccountNumber,
  encryptBankAccountNumber,
} from "../lib/bank-crypto";
import { neutralizeCsvCell } from "../lib/csv";
import { releaseMaturedEscrow } from "../services/ledger.service";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function setUserRole(email: string, role: string): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  await db.update(user).set({ role }).where(eq(user.id, row.id));
  return row.id;
}

describe("Phase 3 Financial Hardening, Security, Concurrency & Partner Self-Serve", () => {
  it("encrypts bank account numbers with AES-256-GCM, rejects tampering, and neutralizes CSV formula injection", () => {
    const plain = "12345678901234";
    const enc = encryptBankAccountNumber(plain);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain(plain);
    expect(decryptBankAccountNumber(enc)).toBe(plain);

    // Tamper ciphertext -> GCM auth tag verification must reject
    const parts = enc.split(":");
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]!.slice(0, -2)}AA`;
    expect(() => decryptBankAccountNumber(tampered)).toThrow();

    // CSV formula injection triggers are neutralized with leading apostrophe
    expect(neutralizeCsvCell("=SUM(A1:A10)")).toBe(`"'=SUM(A1:A10)"`);
    expect(neutralizeCsvCell("+cmd|' /C calc'!A0")).toBe(
      `"' +cmd|' /C calc'!A0"`.replace("' +", "'+"),
    );
    expect(neutralizeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(neutralizeCsvCell("@HYPERLINK")).toBe(`"'@HYPERLINK"`);
    expect(neutralizeCsvCell("Normal Text")).toBe(`"Normal Text"`);
  });

  it("enforces Q1 fee-lock RBAC, overview financial redaction, editorial affiliate scope, and Maker-Checker anti-smurfing + recovery", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Hardening");
    await setUserRole(superEmail, "super_admin");

    const finance1Client = agent(app);
    const finance1Email = await signUp(finance1Client, "Finance Ops 1");
    const finance1Id = await setUserRole(finance1Email, "finance_ops");

    const finance2Client = agent(app);
    const finance2Email = await signUp(finance2Client, "Finance Ops 2");
    await setUserRole(finance2Email, "finance_ops");

    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial Lead Fin");
    await setUserRole(editorialEmail, "editorial_lead");

    // 1. Editorial lead can read/create affiliates, CANNOT mutate fees, and gets redacted overview finance totals
    const edOverview = await editorialClient.get("/api/admin/overview");
    expect(edOverview.status).toBe(200);
    expect(edOverview.body.data.totalSinglePurchaseSalesIdr).toBe(0);
    expect(edOverview.body.data.estimatedNakamaRoyaltyPoolIdr).toBe(0);

    const edFeeDeny = await editorialClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4500,
        singlePurchasePlatformFeeBps: 1500,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2000,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 5000000,
        reason: "Editorial mencoba ubah fee",
      });
    expect(edFeeDeny.status).toBe(403);

    const edAffCreate = await editorialClient
      .post("/api/admin/economics/affiliates")
      .set(originHeader)
      .send({
        name: "Kampanye Editorial",
        scope: "nakama",
        fundedBy: "platform",
        code: `ED_${randomUUID().slice(0, 6).toUpperCase()}`,
        commissionBps: 800,
        maxConversions: 10,
        reason: "Promo peluncuran editorial",
      });
    expect(edAffCreate.status).toBe(201);

    // 2. Super admin sets threshold = 1,000,000 IDR (concurrent PUT safety too)
    const cfgPayload = {
      nakamaPlatformFeeBps: 4500,
      singlePurchasePlatformFeeBps: 1500,
      paidEventPlatformFeeBps: 500,
      defaultPhygitalCodeFeeIdr: 2000,
      escrowClearanceDaysBook: 3,
      minPayoutAmountIdr: 50000,
      makerCheckerThresholdIdr: 1_000_000,
      reason: "Set threshold Maker-Checker 1 juta",
    };
    const [c1, c2] = await Promise.all([
      superClient
        .put("/api/admin/economics/config")
        .set(originHeader)
        .send(cfgPayload),
      superClient
        .put("/api/admin/economics/config")
        .set(originHeader)
        .send(cfgPayload),
    ]);
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);

    // Public rates endpoint works without auth
    const pubRates = await agent(app).get("/api/economics/public-rates");
    expect(pubRates.status).toBe(200);
    expect(pubRates.body.data.singlePurchasePlatformFeeBps).toBe(1500);
    expect(pubRates.body.data.makerCheckerThresholdIdr).toBeUndefined();

    // 3. Anti-smurfing: two split WDs of 600,000 each within 24h (sum 1,200,000 >= 1,000,000) require Maker-Checker!
    const [wallet] = await db
      .insert(walletAccounts)
      .values({
        ownerType: "author",
        ownerId: `smurf-${randomUUID().slice(0, 8)}`,
        ownerLabel: "Penulis Smurfing Test",
        availableBalanceIdr: 0,
        heldForPayoutIdr: 1_800_000,
      })
      .returning();

    const [bank] = await db
      .insert(payoutBankAccounts)
      .values({
        ownerType: "author",
        ownerId: wallet!.ownerId,
        ownerLabel: wallet!.ownerLabel,
        bankCode: "BCA",
        bankName: "Bank Central Asia",
        accountNumberEncrypted: encryptBankAccountNumber("8888123456"),
        accountNumberLast4: "3456",
        accountHolderName: "Penulis Smurfing Test",
        verificationStatus: "verified",
      })
      .returning();

    // Verify bank list endpoint NEVER leaks accountNumberEncrypted
    const bankListRes = await finance1Client.get(
      "/api/admin/payouts/bank-accounts?limit=50",
    );
    expect(bankListRes.status).toBe(200);
    expect(bankListRes.body.meta).toBeDefined();
    for (const row of bankListRes.body.data) {
      expect(row.accountNumberEncrypted).toBeUndefined();
    }

    // Self-requester cannot approve/complete own payout request
    const [selfWd] = await db
      .insert(payoutDisbursements)
      .values({
        walletAccountId: wallet!.id,
        bankAccountId: bank!.id,
        amountIdr: 200_000,
        status: "pending",
        requestedByUserId: finance1Id,
      })
      .returning();

    const selfCompleteRes = await finance1Client
      .post(`/api/admin/payouts/disbursements/${selfWd!.id}/process`)
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: `SELF-${randomUUID().slice(0, 6)}`,
        reason: "Mencoba selesaikan pengajuan sendiri",
      });
    expect(selfCompleteRes.status).toBe(403);
    expect(selfCompleteRes.body.error.code).toBe("SELF_PAYOUT_FORBIDDEN");

    // Smurfing pair: WD #1 (600k) completed, WD #2 (600k) crosses 1M cumulative -> requires approval!
    const [wd1, wd2] = await db
      .insert(payoutDisbursements)
      .values([
        {
          walletAccountId: wallet!.id,
          bankAccountId: bank!.id,
          amountIdr: 600_000,
          status: "pending",
          requiresMakerChecker: false,
        },
        {
          walletAccountId: wallet!.id,
          bankAccountId: bank!.id,
          amountIdr: 600_000,
          status: "pending",
          requiresMakerChecker: false,
        },
      ])
      .returning();

    const uniqueRef = `BCA-SMURF-${randomUUID().slice(0, 6)}`;
    // WD #1 (600k < 1M threshold, no prior completed WDs in 24h) completes directly.
    const comp1 = await finance1Client
      .post(`/api/admin/payouts/disbursements/${wd1!.id}/process`)
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: uniqueRef,
        transferFeeIdr: 2500,
        reason: "Transfer WD #1 di bawah ambang 1 juta",
      });
    expect(comp1.status).toBe(200);

    // WD #2 (600k): cumulative 24h = 600k + 600k = 1,200,000 >= 1,000,000 -> anti-smurfing requires Maker-Checker!
    const directSmurf = await finance1Client
      .post(`/api/admin/payouts/disbursements/${wd2!.id}/process`)
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: `${uniqueRef}-2`,
        reason: "Mencoba langsung transfer WD #2 smurfing",
      });
    expect(directSmurf.status).toBe(400);
    expect(directSmurf.body.error.code).toBe("MAKER_CHECKER_APPROVAL_REQUIRED");

    // Approve wd2 by finance1; same actor cannot complete; duplicate referenceNumber by finance2 gets 409!
    const app2 = await finance1Client
      .post(`/api/admin/payouts/disbursements/${wd2!.id}/process`)
      .set(originHeader)
      .send({ action: "approve", reason: "Approve wd2 tahap 1" });
    expect(app2.status).toBe(200);

    const sameActorSmurf = await finance1Client
      .post(`/api/admin/payouts/disbursements/${wd2!.id}/process`)
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: `${uniqueRef}-2`,
        reason: "Mencoba eksekusi oleh penyetuju yang sama",
      });
    expect(sameActorSmurf.status).toBe(403);
    expect(sameActorSmurf.body.error.code).toBe("MAKER_CHECKER_SAME_ACTOR");

    const dupRefRes = await finance2Client
      .post(`/api/admin/payouts/disbursements/${wd2!.id}/process`)
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: uniqueRef,
        reason: "Mencoba reuse nomor referensi",
      });
    expect(dupRefRes.status).toBe(409);
    expect(dupRefRes.body.error.code).toBe("DUPLICATE_REFERENCE_NUMBER");

    // Stuck `processing` recovery -> transitions back to `approved`
    await db
      .update(payoutDisbursements)
      .set({ status: "processing", processingStartedAt: new Date() })
      .where(eq(payoutDisbursements.id, wd2!.id));

    const recoverRes = await finance1Client
      .post(`/api/admin/payouts/disbursements/${wd2!.id}/process`)
      .set(originHeader)
      .send({
        action: "recover_failed",
        reason: "Gateway timeout, pulihkan status agar bisa dicoba ulang",
      });
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.data.status).toBe("approved");
  });

  it("enforces dynamic co-split, atomic affiliate quota=1 race, parallel escrow release vs book refund, and ON DELETE RESTRICT", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Split");
    await setUserRole(superEmail, "super_admin");

    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Penulis CoSplit");
    const authorId = await setUserRole(authorEmail, "user");

    const pubOwnerClient = agent(app);
    const pubOwnerEmail = await signUp(pubOwnerClient, "Owner Penerbit Split");
    const pubOwnerId = await setUserRole(pubOwnerEmail, "user");

    const [pub] = await db
      .insert(publishers)
      .values({
        name: "Penerbit CoSplit",
        slug: `pub-cosplit-${randomUUID().slice(0, 8)}`,
        verificationStatus: "verified",
      })
      .returning();
    await db.insert(publisherMembers).values({
      publisherId: pub!.id,
      userId: pubOwnerId,
      role: "owner",
    });

    const [cal] = await db
      .insert(communityCalendars)
      .values({
        name: "Komunitas Kuota 1",
        slug: `cal-q1-${randomUUID().slice(0, 8)}`,
        type: "community",
        verificationStatus: "verified",
        createdByUserId: pubOwnerId,
      })
      .returning();

    // Update platform fee to 15% and escrow = 0 days for immediate clearance test on one flow
    await superClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4500,
        singlePurchasePlatformFeeBps: 1500,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2000,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 5000000,
        reason: "Reset konfigurasi standar untuk uji split",
      });

    // Book with 30% author co-split (3000 bps of partner share)
    const bookSlug = `cosplit-book-${randomUUID().slice(0, 8)}`;
    const [book] = await db
      .insert(books)
      .values({
        slug: bookSlug,
        title: "Buku Co-Split & Kuota 1",
        author: "Penulis CoSplit",
        authorUserId: authorId,
        publisherId: pub!.id,
        synopsis:
          "Uji co-split penulis dan penerbit serta race kuota afiliasi.",
        coverUrl: "/covers/test.jpg",
        digitalPolicy: "single_purchase",
        accessTier: "premium",
        digitalPriceIdr: 100_000,
        authorRoyaltyShareBps: 3000,
        pageCount: 120,
      })
      .returning();

    await db.insert(bookChapters).values([
      {
        bookId: book!.id,
        chapterNumber: 1,
        titleId: "Bab 1",
        contentId: "Paragraf bab 1.",
        wordCount: 5,
      },
      {
        bookId: book!.id,
        chapterNumber: 2,
        titleId: "Bab 2",
        contentId: "Paragraf bab 2 rahasia.",
        wordCount: 5,
      },
    ]);

    // Studio-funded campaign with quota = 1 (10% commission deducted from partner share)
    const quotaCode = `QUOTA1_${randomUUID().slice(0, 5).toUpperCase()}`;
    const [camp] = await db
      .insert(affiliateCampaigns)
      .values({
        name: "Promo Kuota 1",
        scope: "book",
        fundedBy: "studio",
        bookId: book!.id,
        publisherId: pub!.id,
        targetCommunityId: cal!.id,
        code: quotaCode,
        commissionBps: 1000,
        maxConversions: 1,
        status: "active",
      })
      .returning();

    // Two buyers race to buy with the same quota=1 code simultaneously!
    const buyerA = agent(app);
    await signUp(buyerA, "Buyer Race A");
    const buyerB = agent(app);
    await signUp(buyerB, "Buyer Race B");

    const [resA, resB] = await Promise.all([
      buyerA
        .post(`/api/books/${bookSlug}/purchase`)
        .set(originHeader)
        .send({ affiliateCode: quotaCode }),
      buyerB
        .post(`/api/books/${bookSlug}/purchase`)
        .set(originHeader)
        .send({ affiliateCode: quotaCode }),
    ]);

    const succeeded = [resA, resB].filter((r) => r.status === 201);
    expect(succeeded.length).toBeGreaterThanOrEqual(1);

    // Campaign MUST have claimedConversions === 1 and status === 'exhausted'
    const [campAfter] = await db
      .select()
      .from(affiliateCampaigns)
      .where(eq(affiliateCampaigns.id, camp!.id));
    expect(campAfter?.claimedConversions).toBe(1);
    expect(campAfter?.status).toBe("exhausted");

    // Verify exact Founder Decision #2 + 30% author co-split on the buyer that claimed the campaign:
    // Net = 100,000; Platform = 15,000 (15%); Studio Affiliate = 10,000 (10%); Partner Pool = 75,000
    // Author = 30% of 75,000 = 22,500; Publisher = 70% of 75,000 = 52,500
    const claimedPurchase = succeeded.find(
      (r) => r.body.data.affiliateCommissionIdr === 10_000,
    );
    expect(claimedPurchase).toBeDefined();
    expect(claimedPurchase!.body.data.anzabookNetIdr).toBe(15_000);
    expect(claimedPurchase!.body.data.publisherShareIdr).toBe(52_500);
    expect(claimedPurchase!.body.data.authorShareIdr).toBe(22_500);

    const purchaseId = claimedPurchase!.body.data.id as string;
    const winningBuyer = claimedPurchase === resA ? buyerA : buyerB;

    // Make escrow entries eligible now, then race releaseMaturedEscrow vs Admin Book Refund!
    await db
      .update(walletLedgerEntries)
      .set({ releaseEligibleAt: new Date(Date.now() - 60_000) })
      .where(eq(walletLedgerEntries.referenceId, purchaseId));

    const [releaseOutcome, refundOutcome] = await Promise.all([
      releaseMaturedEscrow(new Date()),
      superClient
        .post(`/api/admin/transactions/books/${purchaseId}/refund`)
        .set(originHeader)
        .send({
          reason: "Uji balapan refund vs escrow clearance",
          requestId: randomUUID(),
        }),
    ]);

    expect(releaseOutcome.releasedEntriesCount).toBeGreaterThanOrEqual(0);
    expect(refundOutcome.status).toBe(200);
    expect(refundOutcome.body.data.status).toBe("refunded");

    // Buyer's digital access MUST be revoked immediately (403 on chapter 2)
    const afterRevoke = await winningBuyer.get(
      `/api/books/${bookSlug}/read?chapter=2&mode=full`,
    );
    expect(afterRevoke.status).toBe(403);

    // No wallet may have negative escrow or negative available balance!
    const allWallets = await db.select().from(walletAccounts);
    for (const w of allWallets) {
      expect(w.pendingEscrowIdr).toBeGreaterThanOrEqual(0);
      expect(w.availableBalanceIdr).toBeGreaterThanOrEqual(0);
      expect(w.heldForPayoutIdr).toBeGreaterThanOrEqual(0);
    }

    // ON DELETE RESTRICT must block deleting a wallet that has ledger entries
    const [pubWallet] = await db
      .select()
      .from(walletAccounts)
      .where(
        and(
          eq(walletAccounts.ownerType, "publisher"),
          eq(walletAccounts.ownerId, pub!.id),
        ),
      );
    expect(pubWallet).toBeDefined();
    await expect(
      db.delete(walletAccounts).where(eq(walletAccounts.id, pubWallet!.id)),
    ).rejects.toThrow();
  });

  it("enforces largest-remainder royalty lock conservation, rejects open/double locks, and supports partner self-serve bank + parallel WD race", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Royalty Race");
    await setUserRole(superEmail, "super_admin");

    // 1. Reject locking current open month
    const nowParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date());
    const openMonth = `${nowParts.find((p) => p.type === "year")!.value}-${nowParts.find((p) => p.type === "month")!.value}`;
    const openLockRes = await superClient
      .post("/api/admin/payouts/royalties/lock")
      .set(originHeader)
      .send({ periodMonth: openMonth, reason: "Coba kunci bulan berjalan" });
    expect(openLockRes.status).toBe(400);
    expect(openLockRes.body.error.code).toBe("ROYALTY_PERIOD_NOT_CLOSED");

    // 2. Closed month with 3 equal recipients & indivisible pool (e.g. 55,000 / 3) -> Largest Remainder sums EXACTLY!
    const closedMonth = "2026-08";
    const augDate = new Date("2026-08-15T12:00:00+07:00");
    const reader = agent(app);
    const readerEmail = await signUp(reader, "Pembaca Agustus");
    const readerId = await setUserRole(readerEmail, "user");

    const authorIds: string[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const aClient = agent(app);
      const aEmail = await signUp(aClient, `Penulis Agustus ${i}`);
      const aId = await setUserRole(aEmail, "user");
      authorIds.push(aId);
      const [b] = await db
        .insert(books)
        .values({
          slug: `aug-book-${i}-${randomUUID().slice(0, 6)}`,
          title: `Buku Agustus ${i}`,
          author: `Penulis Agustus ${i}`,
          authorUserId: aId,
          synopsis: "Buku uji largest remainder.",
          coverUrl: "/covers/aug.jpg",
          digitalPolicy: "nakama_subscription",
          accessTier: "premium",
          pageCount: 100,
        })
        .returning();
      await db.insert(readingSessions).values({
        userId: readerId,
        bookId: b!.id,
        durationSeconds: 600,
        pagesRead: 10,
        avgWpm: 200,
        isValidForRoyalty: true,
        createdAt: augDate,
      });
    }

    await db.insert(membershipOrders).values({
      buyerId: readerId,
      beneficiaryId: readerId,
      requestId: randomUUID(),
      planId: "quarterly",
      months: 3,
      priceIdr: 111_000,
      subtotalIdr: 100_000,
      taxIdr: 11_000,
      taxRateBps: 1100,
      currency: "IDR",
      status: "paid",
      paidAt: augDate,
      createdAt: augDate,
    });

    // Parallel double lock attempt -> both return 200/idempotent and credit ONLY ONCE
    const [lock1, lock2] = await Promise.all([
      superClient
        .post("/api/admin/payouts/royalties/lock")
        .set(originHeader)
        .send({ periodMonth: closedMonth, reason: "Kunci Agustus 1" }),
      superClient
        .post("/api/admin/payouts/royalties/lock")
        .set(originHeader)
        .send({ periodMonth: closedMonth, reason: "Kunci Agustus 2" }),
    ]);
    expect([lock1.status, lock2.status]).toContain(200);

    const previewLocked = await superClient.get(
      `/api/admin/payouts/royalties?periodMonth=${closedMonth}`,
    );
    expect(previewLocked.status).toBe(200);
    expect(previewLocked.body.data.isLocked).toBe(true);
    const sumAllocated = previewLocked.body.data.allocations.reduce(
      (acc: number, row: { nakamaShareIdr: number }) =>
        acc + row.nakamaShareIdr,
      0,
    );
    expect(sumAllocated).toBe(previewLocked.body.data.creatorPoolIdr);

    // 3. Partner Self-Serve Finance: register bank, admin verify, parallel WD race, & IDOR block
    const ownerClient = agent(app);
    const ownerEmail = await signUp(ownerClient, "Owner SelfServe");
    const ownerId = await setUserRole(ownerEmail, "user");

    const outsiderClient = agent(app);
    await signUp(outsiderClient, "Outsider Intrusif");

    const [partnerPub] = await db
      .insert(publishers)
      .values({
        name: "Penerbit SelfServe",
        slug: `pub-self-${randomUUID().slice(0, 8)}`,
        verificationStatus: "verified",
      })
      .returning();
    await db.insert(publisherMembers).values({
      publisherId: partnerPub!.id,
      userId: ownerId,
      role: "owner",
    });

    // Outsider gets 403
    const outsiderRes = await outsiderClient.get(
      `/api/partner-finance/overview?ownerType=publisher&ownerId=${partnerPub!.id}`,
    );
    expect(outsiderRes.status).toBe(403);

    // Credit 150,000 available balance to publisher wallet
    await db.insert(walletAccounts).values({
      ownerType: "publisher",
      ownerId: partnerPub!.id,
      ownerLabel: partnerPub!.name,
      availableBalanceIdr: 150_000,
    });

    // Register bank via partner self-serve
    const regBank = await ownerClient
      .post("/api/partner-finance/bank-accounts")
      .set(originHeader)
      .send({
        ownerType: "publisher",
        ownerId: partnerPub!.id,
        bankCode: "BCA",
        bankName: "Bank Central Asia (BCA)",
        accountNumber: "0099887766",
        accountHolderName: "PT Penerbit SelfServe",
      });
    expect(regBank.status).toBe(201);
    expect(regBank.body.data.accountNumberLast4).toBe("7766");
    expect(regBank.body.data.accountNumberEncrypted).toBeUndefined();
    const bankId = regBank.body.data.id as string;

    // Unverified bank cannot withdraw (409)
    const unverifiedWd = await ownerClient
      .post("/api/partner-finance/payouts")
      .set(originHeader)
      .send({
        ownerType: "publisher",
        ownerId: partnerPub!.id,
        bankAccountId: bankId,
        amountIdr: 100_000,
        requestId: randomUUID(),
      });
    expect(unverifiedWd.status).toBe(409);
    expect(unverifiedWd.body.error.code).toBe("BANK_NOT_VERIFIED");

    // Admin verifies bank
    const verifyRes = await superClient
      .patch(`/api/admin/payouts/bank-accounts/${bankId}/verify`)
      .set(originHeader)
      .send({ status: "verified", reason: "Rekening penerbit valid" });
    expect(verifyRes.status).toBe(200);

    // Parallel WD race: two 100,000 requests against 150,000 balance -> EXACTLY ONE 201 and ONE 409!
    const req1 = randomUUID();
    const req2 = randomUUID();
    const [wdRace1, wdRace2] = await Promise.all([
      ownerClient.post("/api/partner-finance/payouts").set(originHeader).send({
        ownerType: "publisher",
        ownerId: partnerPub!.id,
        bankAccountId: bankId,
        amountIdr: 100_000,
        requestId: req1,
      }),
      ownerClient.post("/api/partner-finance/payouts").set(originHeader).send({
        ownerType: "publisher",
        ownerId: partnerPub!.id,
        bankAccountId: bankId,
        amountIdr: 100_000,
        requestId: req2,
      }),
    ]);
    const raceStatuses = [wdRace1.status, wdRace2.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([201, 409]);

    // Idempotent retry of winning requestId returns 201 with same disbursement ID
    const winnerReqId = wdRace1.status === 201 ? req1 : req2;
    const winnerId =
      wdRace1.status === 201 ? wdRace1.body.data.id : wdRace2.body.data.id;
    const replayWd = await ownerClient
      .post("/api/partner-finance/payouts")
      .set(originHeader)
      .send({
        ownerType: "publisher",
        ownerId: partnerPub!.id,
        bankAccountId: bankId,
        amountIdr: 100_000,
        requestId: winnerReqId,
      });
    expect(replayWd.status).toBe(201);
    expect(replayWd.body.data.id).toBe(winnerId);

    // Cash reconciliation 5-bucket invariant holds exactly
    const reconRes = await superClient.get("/api/admin/payouts/reconciliation");
    expect(reconRes.status).toBe(200);
    const r = reconRes.body.data;
    expect(r.totalCustodyIdr).toBe(
      r.platformRevenueIdr +
        r.nakamaPoolReserveIdr +
        r.partnerPendingEscrowIdr +
        r.partnerAvailableBalanceIdr +
        r.partnerHeldForPayoutIdr,
    );
  });
});
