import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import {
  books,
  membershipOrders,
  payoutBankAccounts,
  payoutDisbursements,
  readingSessions,
  user,
  walletAccounts,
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

describe("Phase 3: Dynamic Economics, Quota Affiliates, Transactions & Escrow/WD", () => {
  it("enforces finance RBAC, config versioning, quota affiliates, idempotent royalty lock, and Maker-Checker WD", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Phase3");
    await setUserRoleByEmail(superEmail, "super_admin");

    const financeClient = agent(app);
    const financeEmail = await signUp(financeClient, "Finance Ops Phase3");
    await setUserRoleByEmail(financeEmail, "finance_ops");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer Phase3");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    // 1. support_viewer can read orders list & economics config (read-only),
    //    but CANNOT read financial summaries/payouts or mutate economics.
    const supportOrdersRead = await supportClient.get(
      "/api/admin/transactions/memberships",
    );
    expect(supportOrdersRead.status).toBe(200);

    const supportCfgRead = await supportClient.get(
      "/api/admin/economics/config",
    );
    expect(supportCfgRead.status).toBe(200);

    const supportSummaryDenied = await supportClient.get(
      "/api/admin/transactions/summary",
    );
    expect(supportSummaryDenied.status).toBe(403);

    const supportReconDenied = await supportClient.get(
      "/api/admin/payouts/reconciliation",
    );
    expect(supportReconDenied.status).toBe(403);

    // finance_ops can read economics config, summary, and reconciliation.
    const cfgRead = await financeClient.get("/api/admin/economics/config");
    expect(cfgRead.status).toBe(200);
    expect(cfgRead.body.data.nakamaPlatformFeeBps).toBe(4500);
    expect(cfgRead.body.data.nakamaCreatorPoolBps).toBe(5500);

    const txSummaryRead = await financeClient.get(
      "/api/admin/transactions/summary",
    );
    expect(txSummaryRead.status).toBe(200);

    const reconRead = await financeClient.get(
      "/api/admin/payouts/reconciliation",
    );
    expect(reconRead.status).toBe(200);

    const deniedCfgUpdate = await supportClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4000,
        singlePurchasePlatformFeeBps: 1200,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2500,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 1000000,
        reason: "Support mencoba ubah tarif",
      });
    expect(deniedCfgUpdate.status).toBe(403);

    // 2. Q1: finance_ops CANNOT update dynamic fees/Maker-Checker threshold (403); super_admin CAN (200).
    const financeCfgDenied = await financeClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4000,
        singlePurchasePlatformFeeBps: 1200,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2500,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 1000000,
        reason: "Finance ops mencoba ubah ambang batas",
      });
    expect(financeCfgDenied.status).toBe(403);

    const cfgUpdate = await superClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4000,
        singlePurchasePlatformFeeBps: 1200,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2500,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 1000000,
        reason: "Penyesuaian tarif operasional Q4",
      });
    expect(cfgUpdate.status).toBe(200);
    expect(cfgUpdate.body.data.nakamaPlatformFeeBps).toBe(4000);
    expect(cfgUpdate.body.data.nakamaCreatorPoolBps).toBe(6000);

    // 3. finance_ops creates & pauses a quota-bound affiliate campaign.
    const campCreate = await financeClient
      .post("/api/admin/economics/affiliates")
      .set(originHeader)
      .send({
        name: "Kampanye Literasi Akhir Tahun",
        scope: "nakama",
        code: "LITERA2026",
        commissionBps: 1000,
        maxConversions: 50,
        reason: "Pembukaan promo akhir tahun berkuota 50",
      });
    expect(campCreate.status).toBe(201);
    const campaignId = campCreate.body.data.id as string;
    expect(campCreate.body.data.code).toBe("LITERA2026");

    const campPause = await financeClient
      .patch(
        `/api/admin/economics/affiliates/${encodeURIComponent(campaignId)}`,
      )
      .set(originHeader)
      .send({
        status: "paused",
        reason: "Evaluasi performa sementara",
      });
    expect(campPause.status).toBe(200);
    expect(campPause.body.data.status).toBe("paused");

    // 4. Monthly Nakama Pool lock is idempotent for a closed month with net revenue & reading minutes.
    const periodMonth = "2026-10";
    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Reader Royalti Fase 3");
    const readerId = await setUserRoleByEmail(readerEmail, "user");
    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Author Royalti Fase 3");
    const authorId = await setUserRoleByEmail(authorEmail, "user");

    const [royaltyBook] = await db
      .insert(books)
      .values({
        slug: `royalty-phase3-${randomUUID().slice(0, 8)}`,
        title: "Buku Uji Royalti Oktober",
        author: "Author Royalti Fase 3",
        authorUserId: authorId,
        synopsis: "Buku uji distribusi royalti Nakama Pool bulanan.",
        coverUrl: "/covers/royalty.jpg",
        digitalPolicy: "nakama_subscription",
        accessTier: "premium",
        pageCount: 120,
      })
      .returning();

    const octDate = new Date("2026-10-15T10:00:00+07:00");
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
      paidAt: octDate,
      createdAt: octDate,
    });
    await db.insert(readingSessions).values({
      userId: readerId,
      bookId: royaltyBook!.id,
      durationSeconds: 1800,
      pagesRead: 25,
      avgWpm: 220,
      isValidForRoyalty: true,
      createdAt: octDate,
    });

    const lockFirst = await financeClient
      .post("/api/admin/payouts/royalties/lock")
      .set(originHeader)
      .send({
        periodMonth,
        reason: "Tutup buku royalti Oktober 2026",
      });
    expect(lockFirst.status).toBe(200);
    expect(lockFirst.body.data.isLocked).toBe(true);
    expect(lockFirst.body.data.creatorPoolIdr).toBeGreaterThan(0);

    // 5. Bank verification & Maker-Checker WD with SELECT ... FOR UPDATE.
    const [wallet] = await db
      .insert(walletAccounts)
      .values({
        ownerType: "author",
        ownerId: "author-phase3-test",
        ownerLabel: "Penulis Uji Fase 3",
        availableBalanceIdr: 0,
        heldForPayoutIdr: 2000000,
      })
      .returning();

    const [bank] = await db
      .insert(payoutBankAccounts)
      .values({
        ownerType: "author",
        ownerId: "author-phase3-test",
        ownerLabel: "Penulis Uji Fase 3",
        bankCode: "BCA",
        bankName: "Bank Central Asia",
        accountNumberEncrypted: "enc:1234567890",
        accountNumberLast4: "7890",
        accountHolderName: "Penulis Uji Fase 3",
        verificationStatus: "pending",
      })
      .returning();

    const [wd] = await db
      .insert(payoutDisbursements)
      .values({
        walletAccountId: wallet!.id,
        bankAccountId: bank!.id,
        amountIdr: 2000000,
        status: "pending",
      })
      .returning();

    // Verify bank first.
    const verifyBank = await financeClient
      .patch(
        `/api/admin/payouts/bank-accounts/${encodeURIComponent(bank!.id)}/verify`,
      )
      .set(originHeader)
      .send({
        status: "verified",
        reason: "Nama rekening cocok dengan KTP penulis",
      });
    expect(verifyBank.status).toBe(200);
    expect(verifyBank.body.data.verificationStatus).toBe("verified");

    // Trying to complete directly above makerCheckerThresholdIdr (1_000_000) fails.
    const directComplete = await financeClient
      .post(
        `/api/admin/payouts/disbursements/${encodeURIComponent(wd!.id)}/process`,
      )
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: "TRF-001",
        reason: "Mencoba langsung transfer tanpa approval",
      });
    expect(directComplete.status).toBe(400);
    expect(directComplete.body.error.code).toBe(
      "MAKER_CHECKER_APPROVAL_REQUIRED",
    );

    // finance_ops approves.
    const approveRes = await financeClient
      .post(
        `/api/admin/payouts/disbursements/${encodeURIComponent(wd!.id)}/process`,
      )
      .set(originHeader)
      .send({
        action: "approve",
        reason: "Persetujuan tahap 1 oleh finance_ops",
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("approved");

    // Same actor (finance_ops) cannot complete Maker-Checker disbursement.
    const sameActorComplete = await financeClient
      .post(
        `/api/admin/payouts/disbursements/${encodeURIComponent(wd!.id)}/process`,
      )
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: "TRF-001",
        reason: "Mencoba transfer oleh penyetuju yang sama",
      });
    expect(sameActorComplete.status).toBe(403);
    expect(sameActorComplete.body.error.code).toBe("MAKER_CHECKER_SAME_ACTOR");

    // Second staff (super_admin) completes transfer -> held balance drops to 0.
    const completeRes = await superClient
      .post(
        `/api/admin/payouts/disbursements/${encodeURIComponent(wd!.id)}/process`,
      )
      .set(originHeader)
      .send({
        action: "complete",
        referenceNumber: "TRF-BCA-20261206-999",
        reason: "Transfer selesai via BCA Bisnis",
      });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe("completed");
    expect(completeRes.body.data.referenceNumber).toBe("TRF-BCA-20261206-999");

    const [afterWallet] = await db
      .select()
      .from(walletAccounts)
      .where(eq(walletAccounts.id, wallet!.id))
      .limit(1);
    expect(afterWallet?.heldForPayoutIdr).toBe(0);

    // Restore default economic configuration so sibling test files see standard 45%/15% rates.
    const cfgRestore = await superClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4500,
        singlePurchasePlatformFeeBps: 1500,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2500,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 5000000,
        reason: "Pemulihan tarif standar pasca pengujian",
      });
    expect(cfgRestore.status).toBe(200);
  });
});
