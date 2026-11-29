import { expect, test } from "@playwright/test";

test.describe("Latency & Skeleton Loading System", () => {
  test("preloader is skipped on /app and explore renders accessible skeletons while loading", async ({
    page,
  }) => {
    const email = `skeleton-${crypto.randomUUID()}@example.test`;

    await page.goto("/sign-up");
    await page.getByLabel("Name", { exact: true }).fill("Uji Skeleton");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill("SandiKuat123!");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/app/);

    // Curtain preloader must not block non-landing routes
    await expect(page.locator("#anza-preloader")).toHaveCount(0);

    // Throttle explore endpoint to observe ExploreSkeleton during SPA tab switch
    let releaseExplore!: () => void;
    const exploreGate = new Promise<void>((resolve) => {
      releaseExplore = resolve;
    });

    await page.route("**/api/social/explore*", async (route) => {
      await exploreGate;
      await route.continue();
    });

    await page.getByRole("button", { name: "Explore" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Memuat halaman jelajah" }),
    ).toBeVisible();

    releaseExplore();

    await expect(page.getByRole("tab", { name: "Buku" })).toBeVisible();

    // Throttle books catalog endpoint when switching to "Buku" sub-tab
    let releaseCatalog!: () => void;
    const catalogGate = new Promise<void>((resolve) => {
      releaseCatalog = resolve;
    });

    await page.route("**/api/books?*", async (route) => {
      await catalogGate;
      await route.continue();
    });

    await page.getByRole("tab", { name: "Buku" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Memuat katalog buku" }),
    ).toBeVisible();

    releaseCatalog();

    await expect(
      page.getByRole("status").filter({ hasText: "Memuat katalog buku" }),
    ).toHaveCount(0);
  });
});
