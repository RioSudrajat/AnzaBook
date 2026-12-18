import { expect, test } from "@playwright/test";

test.describe("Forgot & Reset Password Flow", () => {
  test("navigates from sign-in to forgot-password, handles request, and validates reset-password token state", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("anzabook-preloader-v1", "1");
    });

    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Masuk dengan kata sandi" }).click();
    const forgotLink = page.getByRole("link", { name: "Lupa kata sandi?" });
    await expect(forgotLink).toBeVisible();
    await forgotLink.click();

    await expect(page).toHaveURL(/\/forgot-password/);
    await expect(
      page.getByRole("heading", { name: "Lupa kata sandi" }),
    ).toBeVisible();

    await page
      .getByLabel("Email", { exact: true })
      .fill(`reset-${crypto.randomUUID()}@example.test`);
    await page.getByRole("button", { name: "Kirim tautan reset" }).click();

    await expect(
      page
        .getByText("Permintaan pemulihan dikirim")
        .or(
          page.getByText(
            "Layanan email pemulihan kata sandi belum diaktifkan di server",
          ),
        ),
    ).toBeVisible();

    await page.goto("/reset-password?error=INVALID_TOKEN");
    await expect(
      page.getByText("Tautan reset tidak valid atau kedaluwarsa"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Minta tautan baru" }),
    ).toBeVisible();

    await page.goto("/reset-password?token=dummy-token-value");
    await page
      .getByLabel("Kata sandi baru", { exact: true })
      .fill("SandiBaru123!");
    await page
      .getByLabel("Konfirmasi kata sandi", { exact: true })
      .fill("BedaSandi123!");
    await page.getByRole("button", { name: "Simpan kata sandi baru" }).click();
    await expect(
      page.getByText("Konfirmasi kata sandi tidak cocok."),
    ).toBeVisible();
  });
});
