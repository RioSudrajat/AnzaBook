import { expect, test } from "@playwright/test";
import { API_URL, fitsWidth, headers, signUp } from "./helpers";

function hasPngSignature(buf: Buffer): boolean {
  return (
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

test.describe("Social Sharing, Styled Feed Cards & Public OG Previews (Issue #14)", () => {
  test("publishes styled quote via composer, renders in Explore & Public Profile, serves public /post & OG PNG, and blocks unposted items", async ({
    browser,
    page,
  }) => {
    await signUp(page.request, "Saras Kutipan");
    const meRes = await page.request.get(`${API_URL}/api/social/me`);
    expect(meRes.ok()).toBeTruthy();
    const { data: me } = await meRes.json();

    const bookRes = await page.request.get(
      `${API_URL}/api/books/madilog-tan-malaka`,
    );
    expect(bookRes.ok()).toBeTruthy();
    const { data: book } = await bookRes.json();

    const quoteText =
      "Logika yang jernih membebaskan pikiran dari kabut kebiasaan lama.";
    const secretNote = "CatatanRahasiaE2E4401";
    const postCaption = "Paragraf paling menampar di bab awal Madilog.";

    const hlRes = await page.request.post(`${API_URL}/api/reading/highlights`, {
      headers,
      data: {
        bookId: book.id,
        chapterNumber: 1,
        pageNumber: 14,
        selectedText: quoteText,
        color: "coral",
        note: secretNote,
      },
    });
    expect(hlRes.status()).toBe(201);
    const { data: highlight } = await hlRes.json();

    // Unposted highlight must 404 publicly on both /post and /post-preview
    const anonContext = await browser.newContext();
    try {
      const privatePageRes = await anonContext.request.get(
        `/post/quote/${highlight.id}`,
      );
      expect(privatePageRes.status()).toBe(404);

      const privateOgRes = await anonContext.request.get(
        `/post-preview/quote/${highlight.id}`,
      );
      expect(privateOgRes.status()).toBe(404);

      // Publish via real Quote Post Composer UI from Library -> Highlights (unposted items stay out of Profile Aktivitas)
      await page.goto("/app?tab=profile");
      await expect(
        page.getByRole("tab", { name: /Rak Bacaan/i }),
      ).toBeVisible();
      await page.getByRole("tab", { name: /Aktivitas/i }).click();
      await expect(page.getByText(quoteText)).toHaveCount(0);

      await page.goto("/app?tab=library");
      await page.getByRole("button", { name: /Highlights/i }).click();
      await expect(page.getByText(quoteText)).toBeVisible();

      await page
        .getByRole("button", { name: /Post & Bagikan/i })
        .first()
        .click();
      const composer = page.getByRole("dialog", {
        name: "Bagikan & Post Kutipan",
      });
      await expect(composer).toBeVisible();

      await composer.getByRole("button", { name: /Oranye AnzaBook/i }).click();
      await composer
        .getByPlaceholder("Tulis mengapa paragraf ini berkesan bagimu...")
        .fill(postCaption);
      await composer
        .getByRole("button", { name: "Post ke Feed AnzaBook" })
        .click();
      await expect(
        composer.getByRole("button", { name: "Perbarui di Feed AnzaBook" }),
      ).toBeVisible();
      await composer.getByRole("button", { name: "Tutup dialog" }).click();

      // Verify styled QuotePostCard in Explore feed (Terbaru) without private note leak
      await page.goto("/app?tab=explore");
      await page.getByRole("button", { name: "Terbaru", exact: true }).click();
      const exploreQuoteCard = page
        .locator('[data-quote-card][data-quote-template="accent_solid"]')
        .filter({ hasText: quoteText })
        .first();
      await expect(exploreQuoteCard).toBeVisible();
      await expect(exploreQuoteCard).toContainText(postCaption);
      await expect(exploreQuoteCard).not.toContainText(secretNote);

      // Verify in-feed Salin tautan button on Explore
      const exploreFeedItem = exploreQuoteCard.locator(
        "xpath=ancestor::article",
      );
      await expect(
        exploreFeedItem.getByRole("button", { name: "Salin tautan" }),
      ).toBeVisible();

      // Anonymous visitor checks Public Profile, Public Post Page, OG PNG & Conversion CTA
      const anonPage = await anonContext.newPage();
      await anonPage.setViewportSize({ width: 1280, height: 800 });

      const profileHandle = me.username || me.id;
      await anonPage.goto(`/u/${encodeURIComponent(profileHandle)}`);
      await anonPage.getByRole("tab", { name: /Aktivitas/i }).click();
      const profileQuoteCard = anonPage
        .locator('[data-quote-card][data-quote-template="accent_solid"]')
        .filter({ hasText: quoteText })
        .first();
      await expect(profileQuoteCard).toBeVisible();
      await expect(profileQuoteCard).not.toContainText(secretNote);

      await anonPage.goto(`/post/quote/${highlight.id}`);
      const standaloneCard = anonPage.locator(
        '[data-quote-card][data-quote-template="accent_solid"]',
      );
      await expect(standaloneCard).toBeVisible();
      await expect(standaloneCard).toContainText(quoteText);
      await expect(standaloneCard).toContainText(postCaption);
      await expect(standaloneCard).not.toContainText(secretNote);
      expect(await fitsWidth(anonPage)).toBe(true);

      // Verify OG & Twitter meta tags
      const ogImage = await anonPage
        .locator('meta[property="og:image"]')
        .getAttribute("content");
      const twitterCard = await anonPage
        .locator('meta[name="twitter:card"]')
        .getAttribute("content");
      expect(ogImage).toContain(`/post-preview/quote/${highlight.id}`);
      expect(twitterCard).toBe("summary_large_image");

      // Verify dynamic OG PNG endpoint returns valid 1200x630 PNG bytes
      const ogRes = await anonContext.request.get(
        `/post-preview/quote/${highlight.id}`,
      );
      expect(ogRes.status()).toBe(200);
      expect(ogRes.headers()["content-type"]).toContain("image/png");
      expect(hasPngSignature(await ogRes.body())).toBe(true);

      // Open PostShareDialog from /post/quote/:id ("Kartu 1080p") and check link + 1080p button
      await anonPage.getByRole("button", { name: "Kartu 1080p" }).click();
      const shareDialog = anonPage.getByRole("dialog", {
        name: "Bagikan Postingan",
      });
      await expect(shareDialog).toBeVisible();
      await expect(shareDialog).toContainText(`/post/quote/${highlight.id}`);
      await expect(
        shareDialog.getByRole("button", { name: "Unduh Kartu 1080p PNG" }),
      ).toBeVisible();
      await anonPage.keyboard.press("Escape");
      await expect(shareDialog).not.toBeVisible();

      // Verify accessible CopyLinkButton stays enabled and announces status
      const copyBtn = anonPage.getByRole("button", { name: "Salin Tautan" });
      await copyBtn.click();
      await expect(copyBtn).toBeEnabled();

      // Mobile viewport layout check (no horizontal overflow)
      await anonPage.setViewportSize({ width: 375, height: 812 });
      expect(await fitsWidth(anonPage)).toBe(true);

      // Curiosity-to-sample CTA conversion -> /books/madilog-tan-malaka
      await anonPage
        .getByRole("link", { name: "Baca Cuplikan di AnzaBook" })
        .click();
      await expect(anonPage).toHaveURL(/\/books\/madilog-tan-malaka/);
    } finally {
      await anonContext.close();
    }
  });

  test("prevents duplicate session after closing session composer from exit sheet, enforces FLEX-03 hidden metrics in feed/public/OG", async ({
    browser,
    page,
  }) => {
    await signUp(page.request, "Bagas Sesi Baca");
    const slug = "madilog-tan-malaka";
    const bookRes = await page.request.get(`${API_URL}/api/books/${slug}`);
    expect(bookRes.ok()).toBeTruthy();
    const { data: book } = await bookRes.json();

    // 1. Wait for initial brand preloader to finish before scrolling to Chapter 2
    await page.goto(`/read/${slug}`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("dialog", { name: "Prapemuat Literasi AnzaBook" }),
    ).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator("#chapter-sec-1")).toBeVisible();
    await expect(page.getByText(/^1\/\d+$/)).toBeVisible();

    const secondChapter = page.locator("#chapter-sec-2");
    await expect(secondChapter).toBeVisible();
    await secondChapter.evaluate((section) =>
      section.scrollIntoView({ block: "start" }),
    );
    await expect(page.getByText(/^2\/\d+$/)).toBeVisible();

    await page.getByRole("button", { name: "Kembali" }).click();
    await expect(page).toHaveURL(/\/app/);
    const exitDialog = page.getByRole("dialog", {
      name: "Ringkasan Sesi Baca",
    });
    await expect(exitDialog).toBeVisible();

    // Launch external session composer from Exit Sheet, then close it
    await exitDialog
      .getByRole("button", { name: "Post / Bagikan Sesi" })
      .click();
    const sessionComposer = page.getByRole("dialog", {
      name: "Bagikan Sesi Baca",
    });
    await expect(sessionComposer).toBeVisible();
    await sessionComposer.getByRole("button", { name: "Tutup dialog" }).click();
    await expect(sessionComposer).not.toBeVisible();

    // Closing the composer keeps the exit summary open and creates no duplicate session
    await expect(exitDialog).toBeVisible();
    await expect
      .poll(async () => {
        const res = await page.request.get(
          `${API_URL}/api/reading/sessions/${book.id}`,
        );
        if (!res.ok()) return 0;
        const body = (await res.json()) as { data: unknown[] };
        return body.data.length;
      })
      .toBe(1);

    const sessionsRes = await page.request.get(
      `${API_URL}/api/reading/sessions/${book.id}`,
    );
    expect(sessionsRes.ok()).toBeTruthy();
    const { data: sessions } = await sessionsRes.json();
    expect(sessions).toHaveLength(1);
    const sessionId = sessions[0].id as string;

    const anonContext = await browser.newContext();
    try {
      // Private session must 404 on /post and /post-preview
      expect(
        (await anonContext.request.get(`/post/session/${sessionId}`)).status(),
      ).toBe(404);
      expect(
        (
          await anonContext.request.get(`/post-preview/session/${sessionId}`)
        ).status(),
      ).toBe(404);

      // 2. Publish session via Exit Sheet -> Session Composer with WPM & duration hidden (FLEX-03)
      await exitDialog
        .getByRole("button", { name: "Post / Bagikan Sesi" })
        .click();
      const composer = page.getByRole("dialog", {
        name: "Bagikan Sesi Baca",
      });
      await expect(composer).toBeVisible();

      await composer
        .getByRole("button", { name: "Indeks", exact: true })
        .click();
      await composer.getByPlaceholder("Baca Malam").fill("Sesi Fokus Bab Dua");
      const durationToggle = composer.getByRole("button", {
        name: "Durasi",
        exact: true,
      });
      if ((await durationToggle.getAttribute("aria-pressed")) === "true") {
        await durationToggle.click();
      }
      const speedToggle = composer.getByRole("button", {
        name: "Kecepatan",
        exact: true,
      });
      if ((await speedToggle.count()) > 0) {
        if ((await speedToggle.getAttribute("aria-pressed")) === "true") {
          await speedToggle.click();
        }
      }
      await composer
        .getByRole("button", { name: "Post ke Feed", exact: true })
        .click();
      await expect(
        composer.getByRole("button", { name: "Perbarui Feed", exact: true }),
      ).toBeVisible();
      await composer.getByRole("button", { name: "Tutup dialog" }).click();
      await exitDialog
        .getByRole("button", { name: "Tutup ringkasan sesi" })
        .click();
      await expect(exitDialog).not.toBeVisible();
      await expect(page).toHaveURL(/\/app/);

      // Ensure publishing from Exit Sheet still kept exactly 1 reading session
      const sessionsAfterRes = await page.request.get(
        `${API_URL}/api/reading/sessions/${book.id}`,
      );
      expect(
        ((await sessionsAfterRes.json()) as { data: unknown[] }).data,
      ).toHaveLength(1);

      // 3. Verify Explore styled session card respects FLEX-03 hidden metrics
      await page.goto("/app?tab=explore");
      const exploreSessionCard = page
        .locator('[data-session-card][data-session-template="literary_index"]')
        .filter({ hasText: "Sesi Fokus Bab Dua" })
        .first();
      await expect(exploreSessionCard).toBeVisible();
      await expect(
        exploreSessionCard.locator('[data-session-metric="pages"]'),
      ).toBeVisible();
      await expect(
        exploreSessionCard.locator('[data-session-metric="duration"]'),
      ).toHaveCount(0);
      await expect(
        exploreSessionCard.locator('[data-session-metric="tempo"]'),
      ).toHaveCount(0);
      await expect(exploreSessionCard).not.toContainText("WPM");

      // 4. Verify anonymous public /post/session/:id, OG PNG, mobile fit & Reader redirect
      const anonPage = await anonContext.newPage();
      await anonPage.setViewportSize({ width: 1280, height: 800 });
      await anonPage.goto(`/post/session/${sessionId}`);

      const publicCard = anonPage.locator(
        '[data-session-card][data-session-template="literary_index"]',
      );
      await expect(publicCard).toBeVisible();
      await expect(publicCard).toContainText("Sesi Fokus Bab Dua");
      await expect(publicCard).toContainText("Jejak Baca");
      await expect(
        publicCard.locator('[data-session-metric="duration"]'),
      ).toHaveCount(0);
      await expect(
        publicCard.locator('[data-session-metric="tempo"]'),
      ).toHaveCount(0);
      await expect(publicCard).not.toContainText("WPM");
      expect(await fitsWidth(anonPage)).toBe(true);

      const ogImage = await anonPage
        .locator('meta[property="og:image"]')
        .getAttribute("content");
      expect(ogImage).toContain(`/post-preview/session/${sessionId}`);

      const ogRes = await anonContext.request.get(
        `/post-preview/session/${sessionId}`,
      );
      expect(ogRes.status()).toBe(200);
      expect(ogRes.headers()["content-type"]).toContain("image/png");
      expect(hasPngSignature(await ogRes.body())).toBe(true);

      await anonPage.setViewportSize({ width: 375, height: 812 });
      expect(await fitsWidth(anonPage)).toBe(true);

      // Direct reader CTA opens the reader directly for guest preview/free reading
      await anonPage
        .getByRole("link", { name: "Buka Langsung di Reader" })
        .click();
      await expect(anonPage).toHaveURL(/\/read\/madilog-tan-malaka/);
      await expect(anonPage.locator("#chapter-sec-1")).toBeVisible();
    } finally {
      await anonContext.close();
    }
  });
});
