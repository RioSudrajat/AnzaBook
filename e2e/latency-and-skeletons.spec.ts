import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test.describe("Latency & Skeleton Loading System", () => {
  test("preloader is skipped on /app and explore renders accessible skeletons while loading", async ({
    page,
  }) => {
    await signUp(page.request, "Uji Skeleton");

    await page.goto("/app");
    await expect(page).toHaveURL(/\/app/);

    // Curtain preloader must not block non-landing routes
    await expect(page.locator("#anza-preloader")).toHaveCount(0);

    // Throttle explore endpoint to observe ExploreSkeleton during SPA tab switch
    let releaseExplore!: () => void;
    const exploreGate = new Promise<void>((resolve) => {
      releaseExplore = resolve;
    });

    await page.route("**/api/social/explore**", async (route) => {
      await exploreGate;
      await route.continue();
    });

    await page.getByRole("button", { name: "Jelajahi" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Memuat halaman jelajah" }),
    ).toBeVisible();

    releaseExplore();

    const bukuButton = page
      .getByRole("navigation", { name: "Filter Hasil Pencarian" })
      .getByRole("button", { name: "Buku", exact: true });
    await expect(bukuButton).toBeVisible();

    // Throttle books catalog endpoint when switching to "Buku" sub-tab
    let releaseCatalog!: () => void;
    const catalogGate = new Promise<void>((resolve) => {
      releaseCatalog = resolve;
    });

    await page.route("**/api/books?*", async (route) => {
      await catalogGate;
      await route.continue();
    });

    await bukuButton.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Memuat katalog buku" }),
    ).toBeVisible();

    releaseCatalog();

    await expect(
      page.getByRole("status").filter({ hasText: "Memuat katalog buku" }),
    ).toHaveCount(0);
  });
});
