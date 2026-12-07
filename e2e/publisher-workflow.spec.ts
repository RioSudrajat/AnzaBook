import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { API_URL, fitsWidth, headers, setRole, signUp } from "./helpers";

const SCREENSHOT_DIR = process.env.CAPTURE_SCREENSHOT_DIR;

// Minimal valid 1x1 PNG binary for real `/api/media/upload-image` E2E upload.
const TEST_COVER_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function maybeCapture(
  page: Page,
  filename: string,
  options?: { fullPage?: boolean },
) {
  if (!SCREENSHOT_DIR) return;
  const skipSplash = page.getByRole("button", { name: /LEWATI/i });
  if (await skipSplash.isVisible().catch(() => false)) {
    await skipSplash.click().catch(() => {});
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(200);
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: options?.fullPage ?? false,
  });
}

test.describe("Publisher Studio, Dual Submission Flow, and Admin Cleanup (Issue #10)", () => {
  test("admin CMS removes manuscript curation tab while retaining claim batches", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const adminEmail = await signUp(page.request, "Admin Publisher Check");
    await setRole(adminEmail, "admin");

    await page.goto("/admin");
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("link", { name: /Mitra Ekosistem/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Kurasi Naskah/i }),
    ).toHaveCount(0);

    await page.goto("/admin?tab=claim-batches");
    await expect(
      page.getByText(
        /Pengaturan tarif kode cetak fisik \(Phygital\) saat ini ditangguhkan/i,
      ),
    ).toBeVisible();

    await page.goto("/admin?tab=manuscripts");
    await expect(
      page.getByRole("heading", { name: /Editor & Kurasi Naskah Masuk/i }),
    ).toHaveCount(0);
  });

  test("guards publisher studio from outsiders and supports Path 1 + Path 2 manuscript submission", async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const suffix = randomUUID().slice(0, 8);
    const publisherSlug = `penerbit-uji-${suffix}`;
    const publisherName = `Penerbit Uji ${suffix}`;

    // 1. Owner registers a publisher and Admin approves it via existing API endpoints
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    await ownerPage.setViewportSize({ width: 1280, height: 800 });
    await signUp(ownerPage.request, "Pemilik Penerbit");

    const applyRes = await ownerPage.request.post(
      `${API_URL}/api/publisher/apply`,
      {
        headers,
        data: {
          name: publisherName,
          slug: publisherSlug,
          city: "Yogyakarta",
          description: "Penerbit uji untuk alur kerja studio redaksi.",
          topics: ["Sastra & Fiksi", "Filsafat & Pemikiran"],
          isAcceptingSubmissions: true,
          submissionGuidelines:
            "Kirimkan sinopsis utuh minimal 10 karakter dan bab pembuka.",
        },
      },
    );
    expect(applyRes.status()).toBe(201);
    const applyJson = (await applyRes.json()) as { data: { id: string } };
    const publisherId = applyJson.data.id;

    const adminContext = await browser.newContext();
    const adminEmail = await signUp(adminContext.request, "Admin Verifikator");
    await setRole(adminEmail, "admin");
    const verifyRes = await adminContext.request.patch(
      `${API_URL}/api/admin/publishers/${encodeURIComponent(publisherId)}/verify`,
      {
        headers,
        data: { status: "verified" },
      },
    );
    expect(verifyRes.status()).toBe(200);
    await adminContext.close();

    // 2. Non-member author checks Studio access guard and Path 1 public CTA banner
    const authorContext = await browser.newContext();
    const authorPage = await authorContext.newPage();
    await authorPage.setViewportSize({ width: 1280, height: 800 });
    const authorEmail = await signUp(authorPage.request, "Penulis Uji");

    await authorPage.goto(`/p/${publisherSlug}/studio`);
    await expect(
      authorPage.getByRole("heading", {
        name: "Akses Studio Redaksi Dibatasi",
      }),
    ).toBeVisible();
    await expect(authorPage.getByRole("tab")).toHaveCount(0);

    await authorPage.goto(`/p/${publisherSlug}`);
    await expect(
      authorPage.getByRole("heading", {
        name: new RegExp(`Kirim Naskah ke Redaksi ${publisherName}`, "i"),
      }),
    ).toBeVisible();
    await expect(
      authorPage.getByRole("tab", { name: /Inbox Naskah/i }),
    ).toHaveCount(0);
    await expect(
      authorPage.getByRole("link", {
        name: /Daftar Penulis Resmi untuk Kirim Naskah/i,
      }),
    ).toBeVisible();
    await expect(
      authorPage.getByRole("button", { name: "Tulis Draf Baru" }),
    ).toHaveCount(0);

    // Verify official author status enables Path 1 ("Tulis Draf Baru") + Path 2 submission
    const pool = new Pool({
      connectionString: process.env.STARTER_TEST_DATABASE_URL,
      max: 1,
    });
    try {
      await pool.query(
        `UPDATE "user" SET author_status = 'verified' WHERE email = $1`,
        [authorEmail],
      );
    } finally {
      await pool.end();
    }
    await authorPage.reload();

    // 3. Author clicks "Tulis Draf Baru" (Path 1), fills Editor title/synopsis/body, and opens Path 2 searchable picker
    await authorPage.getByRole("button", { name: "Tulis Draf Baru" }).click();
    await expect(authorPage).toHaveURL(/\/read\/manuscript-/);
    await expect(
      authorPage.getByRole("button", { name: "Ajukan Naskah" }),
    ).toBeVisible();

    const e2eTitle = `Naskah E2E ${suffix}`;
    const e2eSynopsis =
      "Sinopsis lengkap naskah pengujian end-to-end untuk redaksi.";
    await authorPage.getByLabel("Judul buku atau naskah").fill(e2eTitle);
    await authorPage.getByLabel("Sinopsis buku").fill(e2eSynopsis);
    const authorCanvas = authorPage
      .locator(".tiptap-editorial-canvas .ProseMirror p")
      .first();
    await authorCanvas.click();
    await authorPage.keyboard.type(
      "Paragraf pembuka naskah pengujian end-to-end di kanvas editorial.",
    );

    await authorPage.getByRole("button", { name: "Ajukan Naskah" }).click();
    const configDialog = authorPage.locator("dialog[open]");
    await expect(configDialog).toBeVisible();
    await expect(configDialog.getByText(e2eTitle)).toBeVisible();
    await expect(
      configDialog.getByLabel("Judul Naskah", { exact: true }),
    ).toHaveCount(0);

    const searchInput = configDialog.locator("#publisher-target-search");
    await expect(searchInput).toBeVisible();
    // Clearing pre-targeted publisher opens recommendations cleanly; closing list shows unpicked state
    await configDialog
      .getByRole("button", { name: "Hapus pilihan penerbit", exact: true })
      .click();
    await expect(
      configDialog.getByText(/3 Rekomendasi Penerbit/i),
    ).toBeVisible();
    await configDialog
      .getByRole("button", { name: "Tutup daftar", exact: true })
      .click();
    await expect(
      configDialog.getByText(/Belum ada penerbit dipilih/i),
    ).toBeVisible();
    // Focusing search with empty query reopens the 3 recommendations
    await searchInput.click();
    await expect(
      configDialog.getByText(/3 Rekomendasi Penerbit/i),
    ).toBeVisible();

    // Typing @slug searches by username as well as name
    await searchInput.fill(`@${publisherSlug}`);
    const targetRadio = configDialog.getByRole("radio", {
      name: new RegExp(publisherName, "i"),
    });
    await expect(targetRadio).toBeVisible();
    await targetRadio.click();

    // Verify "Simpan Konfigurasi" persists config without submitting
    await configDialog
      .getByRole("button", { name: "Simpan Konfigurasi", exact: true })
      .click();
    await expect(
      configDialog.getByText(/Konfigurasi naskah berhasil disimpan ke draf/i),
    ).toBeVisible();
    await expect(authorPage).toHaveURL(/\/read\/manuscript-/);

    await configDialog
      .getByRole("button", { name: /Kirim Naskah ke Penerbit/i })
      .click();
    await expect(authorPage).toHaveURL(/\/app/);
    await authorContext.close();

    // 4. Publisher owner opens Dedicated Studio and verifies 3 tabs, Edit Profil modal, & incoming manuscript
    await ownerPage.goto(`/p/${publisherSlug}/studio`);
    await expect(
      ownerPage.getByRole("heading", { name: publisherName, exact: true }),
    ).toBeVisible();
    expect(await fitsWidth(ownerPage)).toBe(true);

    await expect(
      ownerPage.getByRole("button", { name: "Kembali" }),
    ).toBeVisible();

    const inboxTab = ownerPage.getByRole("tab", {
      name: /Kotak Masuk Naskah/i,
    });
    const catalogTab = ownerPage.getByRole("tab", { name: /Katalog Terbit/i });
    const teamTab = ownerPage.getByRole("tab", { name: /Tim & Penulis/i });

    await expect(inboxTab).toBeVisible();
    await expect(catalogTab).toBeVisible();
    await expect(teamTab).toBeVisible();
    await expect(
      ownerPage.getByRole("tab", { name: /Profil & Topik Kurasi/i }),
    ).toHaveCount(0);

    await expect(
      ownerPage.getByRole("button", { name: e2eTitle, exact: true }),
    ).toBeVisible();
    await expect(
      ownerPage.getByRole("button", {
        name: new RegExp(`Opsi naskah ${e2eTitle}`, "i"),
      }),
    ).toBeVisible();

    await expect(
      ownerPage.getByRole("dialog", { name: "Prapemuat Literasi AnzaBook" }),
    ).toHaveCount(0);

    await ownerPage.evaluate(() => window.scrollTo(0, 140));
    const scrollBeforeTabSwitch = await ownerPage.evaluate(
      () => window.scrollY,
    );
    expect(scrollBeforeTabSwitch).toBeGreaterThan(100);

    await catalogTab.click();
    await expect(catalogTab).toHaveAttribute("aria-selected", "true");
    expect(await ownerPage.evaluate(() => window.scrollY)).toBeGreaterThan(100);

    await teamTab.click();
    await expect(teamTab).toHaveAttribute("aria-selected", "true");

    const bgScrollBeforeModal = await ownerPage.evaluate(() => window.scrollY);
    await ownerPage.getByRole("button", { name: "Sunting Profil" }).click();
    const editPubDialog = ownerPage.locator("dialog[open]");
    await expect(editPubDialog).toBeVisible();
    await expect(
      editPubDialog.getByLabel(/Menerima Pengajuan Naskah Baru/i),
    ).toBeVisible();
    const modalScrollContainer = editPubDialog.locator(".overflow-y-auto");
    await modalScrollContainer.hover();
    await ownerPage.mouse.wheel(0, 240);
    await ownerPage.waitForTimeout(100);
    const modalScrollTop = await modalScrollContainer.evaluate(
      (el) => el.scrollTop,
    );
    expect(modalScrollTop).toBeGreaterThan(0);
    const bgScrollAfterWheel = await ownerPage.evaluate(() => window.scrollY);
    expect(bgScrollAfterWheel).toBe(bgScrollBeforeModal);
    await ownerPage.keyboard.press("Escape");
    await expect(editPubDialog).toHaveCount(0);

    await ownerContext.close();
  });

  test("Phase 1 workflow: approved writers priority submission, withdraw, image upload, publish metadata, store inventory, and role-gated queries", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const suffix = randomUUID().slice(0, 8);
    const publisherSlug = `penerbit-fase1-${suffix}`;
    const publisherName = `Penerbit Fase Satu ${suffix}`;

    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    await ownerPage.setViewportSize({ width: 1280, height: 800 });
    await ownerPage.emulateMedia({ reducedMotion: "reduce" });
    await signUp(ownerPage.request, "Pemilik Fase Satu");

    const applyRes = await ownerPage.request.post(
      `${API_URL}/api/publisher/apply`,
      {
        headers,
        data: {
          name: publisherName,
          slug: publisherSlug,
          city: "Bandung",
          description: "Penerbit sastra dan filsafat independen.",
          topics: ["Sastra & Fiksi", "Filsafat & Pemikiran"],
          isAcceptingSubmissions: false,
          submissionGuidelines:
            "Terbuka khusus penulis rekanan saat jeda kurasi publik.",
        },
      },
    );
    expect(applyRes.status()).toBe(201);
    const { id: publisherId } = (
      (await applyRes.json()) as {
        data: { id: string };
      }
    ).data;

    // Verify publisher via Admin
    const adminContext = await browser.newContext();
    const adminEmail = await signUp(adminContext.request, "Admin Verifikator");
    await setRole(adminEmail, "admin");
    const verifyRes = await adminContext.request.patch(
      `${API_URL}/api/admin/publishers/${encodeURIComponent(publisherId)}/verify`,
      {
        headers,
        data: { status: "verified" },
      },
    );
    expect(verifyRes.status()).toBe(200);
    await adminContext.close();

    // Create an Editor account and Approved Writer account
    const editorContext = await browser.newContext();
    const editorPage = await editorContext.newPage();
    await editorPage.setViewportSize({ width: 1280, height: 800 });
    await editorPage.emulateMedia({ reducedMotion: "reduce" });
    const editorEmail = await signUp(editorPage.request, "Editor Fase Satu");

    const writerContext = await browser.newContext();
    const writerPage = await writerContext.newPage();
    await writerPage.setViewportSize({ width: 1280, height: 800 });
    await writerPage.emulateMedia({ reducedMotion: "reduce" });
    const writerEmail = await signUp(writerPage.request, "Penulis Rekanan E2E");

    // Owner invites Editor via API then opens Studio Tab Tim & Penulis to add Approved Writer in UI
    const addEditorRes = await ownerPage.request.post(
      `${API_URL}/api/publisher/${publisherSlug}/members`,
      {
        headers,
        data: { email: editorEmail, role: "editor" },
      },
    );
    expect(addEditorRes.status()).toBe(201);

    await ownerPage.goto(`/p/${publisherSlug}/studio?tab=team`);
    await expect(
      ownerPage.getByRole("heading", { name: publisherName, exact: true }),
    ).toBeVisible();

    await ownerPage.locator("#approved-writer-identifier").fill(writerEmail);
    await ownerPage
      .getByRole("button", { name: "Tambah Penulis", exact: true })
      .click();
    await expect(
      ownerPage.getByText(/Penulis rekanan .* berhasil ditambahkan/i),
    ).toBeVisible();
    await expect(
      ownerPage.getByText("Penulis Rekanan E2E").first(),
    ).toBeVisible();
    await ownerPage.evaluate(() => window.scrollTo(0, 0));
    await maybeCapture(
      ownerPage,
      "01-studio-team-approved-writers-desktop.png",
    );

    // Verify Editor role triggers ZERO 403 background requests when opening Studio
    const editorForbiddenUrls: string[] = [];
    editorPage.on("response", (res) => {
      if (res.status() === 403) editorForbiddenUrls.push(res.url());
    });
    await editorPage.goto(`/p/${publisherSlug}/studio`);
    await editorPage.waitForLoadState("networkidle");
    expect(editorForbiddenUrls).toEqual([]);
    await editorContext.close();

    // Approved Writer visits public /p/$slug -> sees Jalur Prioritas CTA & Penulis Rekanan showcase
    await writerPage.goto(`/p/${publisherSlug}`);
    await expect(
      writerPage.getByText("Jalur Prioritas Penulis Rekanan"),
    ).toBeVisible();
    await maybeCapture(writerPage, "02-public-publisher-priority-desktop.png");

    await writerPage.getByRole("tab", { name: /Tentang & Ketentuan/i }).click();
    await expect(
      writerPage.getByRole("heading", { name: /Penulis Rekanan/i }),
    ).toBeVisible();
    await expect(
      writerPage
        .getByRole("tabpanel", { name: /Tentang & Ketentuan/i })
        .getByText("Penulis Rekanan E2E"),
    ).toBeVisible();

    // Submit manuscript via Path 1 + inline title/synopsis/body + read-only ManuscriptConfigDialog
    await writerPage.getByRole("button", { name: "Tulis Draf Baru" }).click();
    await expect(writerPage).toHaveURL(/\/read\/manuscript-/);
    await expect(writerPage.getByText(/\b\d+\s+chapters?\b/i)).toHaveCount(0);

    const bookTitle = `Naskah Dwibahasa ${suffix}`;
    await writerPage.getByLabel("Judul buku atau naskah").fill(bookTitle);

    const longSynopsis =
      "Sinopsis lengkap karya sastra dwibahasa untuk pengujian jalur prioritas.\n\nParagraf kedua mengenai sejarah panjang literasi Nusantara dari masa ke masa yang ditulis secara mendalam untuk menguji pemotongan pratinjau otomatis pada halaman baca.\n\nParagraf ketiga mengulas peran penting pembaca, penyunting, dan komunitas buku dalam merawat naskah berkualitas.";
    const inlineSynopsis = writerPage.getByLabel("Sinopsis buku");
    await expect(inlineSynopsis).toBeVisible();
    await inlineSynopsis.fill(longSynopsis);
    await expect(
      writerPage.getByText(/\d+\s*\/\s*5000 karakter/),
    ).toBeVisible();

    const writerCanvas = writerPage
      .locator(".tiptap-editorial-canvas .ProseMirror p")
      .first();
    await writerCanvas.click();
    await writerPage.keyboard.type(
      "Paragraf pembuka karya sastra dwibahasa yang membahas sejarah literasi Nusantara untuk menguji alur pratinjau terkunci.",
    );
    await maybeCapture(writerPage, "02b-editor-inline-synopsis-desktop.png");

    await writerPage.getByRole("button", { name: "Ajukan Naskah" }).click();

    const configDialog = writerPage.locator("dialog[open]");
    await expect(configDialog).toBeVisible();
    await expect(configDialog.getByText(bookTitle)).toBeVisible();
    await configDialog
      .getByRole("radio", { name: /Beli Satuan Digital/i })
      .click();
    await configDialog
      .getByLabel("Usulan Harga Beli Satuan Digital (IDR)")
      .fill("52000");

    await configDialog
      .locator("summary", { hasText: /Pengaturan Lanjutan/i })
      .click();
    await configDialog.getByLabel("Bahasa Utama Naskah").selectOption("en");
    await configDialog
      .getByLabel("Target Pembaca")
      .selectOption("mature_academic");
    await configDialog
      .getByLabel("ISBN (Opsional)")
      .fill(`978-602-${suffix.slice(0, 4)}`);
    await configDialog
      .getByLabel(/Catatan Pengantar untuk Redaksi/i)
      .fill("Siap didiskusikan bersama editor bahasa.");

    const targetSearch = configDialog.locator("#publisher-target-search");
    await targetSearch.fill(publisherName);
    const targetRadio = configDialog.getByRole("radio", {
      name: new RegExp(publisherName, "i"),
    });
    await expect(targetRadio).toBeVisible();
    await targetRadio.click();

    await configDialog
      .getByRole("button", { name: /Kirim Naskah ke Penerbit/i })
      .click();
    await expect(writerPage).toHaveURL(/\/app/);

    // Test ⋮ Action Drawer -> "Tarik Pengajuan" (withdraw) on Studio Penulis tab, then card click to reopen
    const studioPenulisBtn = writerPage
      .getByRole("tab", {
        name: /Studio Penulis/i,
      })
      .first();
    await expect(studioPenulisBtn).toBeVisible();
    await studioPenulisBtn.click();

    const authorActionTrigger = writerPage
      .getByRole("button", {
        name: new RegExp(`Tindakan untuk ${bookTitle}`, "i"),
      })
      .first();
    await expect(authorActionTrigger).toBeVisible();
    await authorActionTrigger.click();
    const withdrawBtn = writerPage.getByRole("menuitem", {
      name: /Tarik Pengajuan/i,
    });
    await expect(withdrawBtn).toBeVisible();
    await withdrawBtn.click();
    await expect(
      writerPage.getByText(/Naskah berhasil ditarik kembali ke draf/i),
    ).toBeVisible();

    await writerPage
      .getByRole("link", { name: new RegExp(`Buka naskah ${bookTitle}`, "i") })
      .first()
      .click();
    await expect(writerPage).toHaveURL(/\/read\/manuscript-/);
    await writerPage.getByRole("button", { name: "Ajukan Naskah" }).click();
    const resubmitDialog = writerPage.locator("dialog[open]");
    await expect(resubmitDialog).toBeVisible();
    await resubmitDialog
      .getByRole("button", { name: /Kirim Naskah ke Penerbit/i })
      .click();
    await expect(writerPage).toHaveURL(/\/app/);
    await writerContext.close();

    // Owner checks Studio Inbox -> sees Penulis Rekanan badge & author notes
    await ownerPage.goto(`/p/${publisherSlug}/studio?tab=inbox`);
    await expect(
      ownerPage.getByRole("button", { name: bookTitle, exact: true }),
    ).toBeVisible();
    await expect(
      ownerPage
        .getByRole("tabpanel", { name: /Kotak Masuk Naskah/i })
        .getByText("Penulis Rekanan", { exact: true }),
    ).toBeVisible();
    await expect(ownerPage.getByText(/Bahasa Inggris/i)).toBeVisible();
    await maybeCapture(
      ownerPage,
      "03-studio-inbox-approved-writer-desktop.png",
    );

    await ownerPage
      .getByRole("button", { name: bookTitle, exact: true })
      .first()
      .click();
    await expect(ownerPage).toHaveURL(/\/read\/manuscript-/);

    // Check Preview mode truncated synopsis, "Lihat selengkapnya", and Terbuka | Terkunci toggle
    const editUrl = new URL(ownerPage.url());
    await ownerPage.goto(
      `${editUrl.pathname}?editorial=preview&publisherSlug=${publisherSlug}`,
    );
    await ownerPage.waitForLoadState("networkidle");
    const expandSynopsisBtn = ownerPage.getByRole("button", {
      name: /Lihat selengkapnya/i,
    });
    await expect(expandSynopsisBtn).toBeVisible();
    await maybeCapture(ownerPage, "02c-preview-synopsis-toggle-desktop.png");
    await expandSynopsisBtn.click();
    await expect(
      ownerPage.getByRole("button", { name: /Ringkas/i }),
    ).toBeVisible();

    const lockedToggle = ownerPage.getByRole("button", {
      name: "Terkunci",
      exact: true,
    });
    await expect(lockedToggle).toBeVisible();
    await lockedToggle.click();
    await expect(
      ownerPage.getByText("Simulasi Pembaca Terkunci"),
    ).toBeVisible();

    await ownerPage.goto(editUrl.toString());
    await ownerPage.waitForLoadState("networkidle");

    // Upload real PNG cover directly inside Editor ReaderBookHeader -> hits /api/media/upload-image
    const fileInput = ownerPage.locator("#reader-cover-upload");
    const uploadPromise = ownerPage.waitForResponse(
      (res) =>
        res.url().includes("/api/media/upload-image") &&
        res.request().method() === "POST",
    );
    await fileInput.setInputFiles({
      name: "test-cover.png",
      mimeType: "image/png",
      buffer: TEST_COVER_PNG,
    });
    const uploadResp = await uploadPromise;
    expect(uploadResp.status()).toBe(201);
    await expect(
      ownerPage.locator('header img[src*="/api/media/images/"]').first(),
    ).toBeVisible();

    await ownerPage
      .getByRole("button", { name: "Konfig & Terbitkan", exact: true })
      .click();
    const publishDialog = ownerPage.locator("dialog[open]");
    await expect(publishDialog).toBeVisible();
    await expect(publishDialog.getByText(bookTitle)).toBeVisible();

    // Fill collapsible bibliography
    await publishDialog.getByText(/Metadata Bibliografi/i).click();
    await publishDialog
      .locator("#publish-collection")
      .fill("Seri Pustaka Baru");
    await maybeCapture(ownerPage, "04-publish-dialog-desktop.png");

    await publishDialog
      .getByRole("button", { name: "Terbitkan Sekarang" })
      .click();
    await expect(
      publishDialog.getByText("Buku Resmi Diterbitkan"),
    ).toBeVisible();

    // Navigate to Studio Catalog -> inspect Publish | Unpublish | Draft toggle & ⋮ drawer
    await publishDialog
      .getByRole("link", { name: "Lihat di Studio Penerbit" })
      .click();
    await expect(ownerPage).toHaveURL(new RegExp(`/p/${publisherSlug}/studio`));
    await expect(
      ownerPage.getByRole("button", { name: new RegExp(`^Publish`, "i") }),
    ).toBeVisible();
    const unpublishSubTab = ownerPage.getByRole("button", {
      name: new RegExp(`^Unpublish`, "i"),
    });
    await expect(unpublishSubTab).toBeVisible();
    await expect(
      ownerPage.getByRole("button", { name: new RegExp(`^Draft`, "i") }),
    ).toBeVisible();
    await expect(
      ownerPage.getByRole("button", { name: /Stok Toko/i }),
    ).toHaveCount(0);
    await expect(
      ownerPage.getByRole("link", { name: "Halaman Buku" }),
    ).toHaveCount(0);

    await expect(
      ownerPage.getByRole("button", { name: bookTitle, exact: true }),
    ).toBeVisible();
    await maybeCapture(ownerPage, "05-studio-catalog-desktop.png");

    const bookActionTrigger = ownerPage
      .getByRole("button", { name: new RegExp(`Opsi buku ${bookTitle}`, "i") })
      .first();
    await bookActionTrigger.click();
    await expect(
      ownerPage.getByRole("menuitem", { name: /Bagikan Tautan Buku/i }),
    ).toBeVisible();
    await expect(
      ownerPage.getByRole("menuitem", { name: /Edit Buku/i }),
    ).toBeVisible();
    const unpublishMenuBtn = ownerPage.getByRole("menuitem", {
      name: /Unpublish Buku/i,
    });
    await expect(unpublishMenuBtn).toBeVisible();
    await expect(
      ownerPage.getByRole("menuitem", { name: /Hapus Buku/i }),
    ).toBeVisible();

    // Test Unpublish -> switch to Unpublish subtab -> Publish Kembali
    await unpublishMenuBtn.click();
    await expect(
      ownerPage.getByText(/dipindahkan ke Unpublish/i),
    ).toBeVisible();
    await unpublishSubTab.click();
    await expect(
      ownerPage.getByRole("heading", { name: bookTitle }),
    ).toBeVisible();
    await ownerPage
      .getByRole("button", { name: "Publish Kembali", exact: true })
      .click();
    await expect(
      ownerPage.getByText(/berhasil dipublish kembali/i),
    ).toBeVisible();
    await ownerPage
      .getByRole("button", { name: new RegExp(`^Publish\\s+\\d+`, "i") })
      .click();

    // Clicking published book card title navigates directly to Book Detail page
    await ownerPage
      .getByRole("button", { name: bookTitle, exact: true })
      .first()
      .click();
    await expect(ownerPage).toHaveURL(/\/books\//);
    const bookDetailPath = new URL(ownerPage.url()).pathname;
    await expect(
      ownerPage.getByRole("heading", { name: bookTitle, level: 1 }),
    ).toBeVisible();
    await expect(
      ownerPage.locator('img[src*="/api/media/images/"]:visible').first(),
    ).toBeVisible();
    await expect(
      ownerPage
        .getByText("Premium", { exact: true })
        .locator(":visible")
        .first(),
    ).toBeVisible();
    await expect(
      ownerPage.getByText("Seri Pustaka Baru").first(),
    ).toBeVisible();
    await expect(
      ownerPage.getByRole("button", { name: /Beli Buku Digital/i }).first(),
    ).toBeVisible();
    await expect(
      ownerPage
        .getByRole("button", { name: /Klaim Akses Digital Buku Fisik/i })
        .first(),
    ).toBeVisible();
    await expect(
      ownerPage.getByRole("heading", {
        name: /Ketersediaan Fisik di Toko Rekanan/i,
      }),
    ).toHaveCount(0);

    const bodyText = await ownerPage.locator("body").innerText();
    expect(bodyText.toLowerCase()).not.toContain(["ala", "carte"].join(""));
    expect(bodyText.toLowerCase()).not.toContain(
      ["a", "la", "carte"].join(" "),
    );
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "07-book-detail-desktop.png");

    // Unified profile & explore checks (Desktop)
    await ownerPage.goto("/app?tab=profile");
    await ownerPage.waitForLoadState("networkidle");
    await expect(
      ownerPage.getByRole("button", { name: /Sunting Profil/i }),
    ).toBeVisible();
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "00-user-profile-desktop.png");

    await ownerPage.goto("/app?tab=explore");
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "00c-explore-desktop.png");

    // Seed and verify Community Profile + Edit Profil modal dialog
    const communitySlug = `komunitas-uji-${suffix}`;
    const calRes = await ownerPage.request.post(
      `${API_URL}/api/events/calendars`,
      {
        headers,
        data: {
          name: `Komunitas E2E ${suffix}`,
          slug: communitySlug,
          type: "community",
          description:
            "Komunitas pembaca untuk verifikasi profil terpadu AnzaBook.",
          city: "Yogyakarta",
        },
      },
    );
    expect(calRes.status()).toBe(201);

    await ownerPage.goto(`/c/${communitySlug}`);
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "00d-community-desktop.png");

    await expect(
      ownerPage.getByRole("tab", { name: /Pengaturan Profil/i }),
    ).toHaveCount(0);
    await ownerPage.getByRole("button", { name: "Sunting Profil" }).click();
    const editCommDialog = ownerPage.locator("dialog[open]");
    await expect(editCommDialog).toBeVisible();
    await expect(
      editCommDialog.getByRole("button", { name: "Simpan", exact: true }),
    ).toBeVisible();
    await ownerPage.keyboard.press("Escape");
    await expect(editCommDialog).toHaveCount(0);

    // Mobile responsive check (390x844) across unified profiles, book detail, & studio
    await ownerPage.setViewportSize({ width: 390, height: 844 });
    await ownerPage.waitForTimeout(150);
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "00e-community-mobile.png");

    await ownerPage.goto("/app?tab=profile");
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "00b-user-profile-mobile.png");

    await ownerPage.goto(`/p/${publisherSlug}/studio?tab=inbox`);
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "09-studio-inbox-mobile.png");

    await ownerPage.goto(`/p/${publisherSlug}`);
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "10-public-publisher-mobile.png");

    await ownerPage.goto(bookDetailPath);
    await ownerPage.waitForLoadState("networkidle");
    expect(await fitsWidth(ownerPage)).toBe(true);
    await maybeCapture(ownerPage, "08-book-detail-mobile.png");

    await ownerContext.close();
  });
});
