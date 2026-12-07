import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { API_URL, headers, setRole, signUp } from "./helpers";

test("admin endpoints answer 401 without a session and 403 for the default role", async ({
  request,
  browser,
}) => {
  for (const [method, url] of [
    ["GET", "/api/admin/overview"],
    ["PATCH", `/api/admin/publishers/${randomUUID()}/verify`],
  ]) {
    const response = await request.fetch(`${API_URL}${url}`, {
      method,
      headers,
    });
    expect(response.status()).toBe(401);
  }
  const context = await browser.newContext();
  await signUp(context.request, "Default Role");
  const response = await context.request.get(`${API_URL}/api/admin/overview`, {
    headers,
  });
  expect(response.status()).toBe(403);
  expect((await response.json()).error.code).toBe("FORBIDDEN");
  await context.close();
});

test("the admin CMS renders only for a permitted role and revokes immediately", async ({
  page,
}) => {
  const email = await signUp(page.request, "Page Viewer");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("link", { name: "Panel Admin" })).toHaveCount(0);

  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true, level: 1 }),
  ).toHaveCount(0);

  await setRole(email, "admin");
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true, level: 1 }),
  ).toBeVisible();
  await page.goto("/app");
  await expect(page.getByRole("link", { name: "Panel Admin" })).toBeVisible();

  // Revoking the role takes effect on the next request.
  await setRole(email, null);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true, level: 1 }),
  ).toHaveCount(0);
});
