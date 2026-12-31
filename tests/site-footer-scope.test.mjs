import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const webSrc = resolve(root, "apps/web/src");

const ALLOWED_SITE_FOOTER_FILES = new Set([
  "routes/index.tsx",
  "routes/partner-program.tsx",
  "routes/about.tsx",
  "routes/privacy.tsx",
  "routes/terms.tsx",
  "routes/membership.tsx",
  "routes/__root.tsx",
]);

const FORBIDDEN_IN_APP_FILES = [
  "features/dashboard/components/app-shell.tsx",
  "features/dashboard/components/page-frame.tsx",
  "routes/books.$slug.tsx",
  "routes/events.$slug.tsx",
  "routes/_protected.tsx",
];

function collectSourceFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function referencesSiteFooter(content) {
  return /\bSiteFooter\b|@\/components\/site-footer/.test(content);
}

test("only allowlisted public routes import or render SiteFooter", () => {
  const unexpected = [];
  for (const file of collectSourceFiles(webSrc)) {
    const rel = relative(webSrc, file).replaceAll("\\", "/");
    if (rel === "components/site-footer.tsx") continue;
    const content = readFileSync(file, "utf8");
    if (referencesSiteFooter(content) && !ALLOWED_SITE_FOOTER_FILES.has(rel)) {
      unexpected.push(rel);
    }
  }
  assert.deepEqual(
    unexpected.sort(),
    [],
    `Unexpected SiteFooter references outside public pages: ${unexpected.join(", ")}`,
  );
});

test("in-app shells and app routes omit SiteFooter", () => {
  const offending = [];
  for (const rel of FORBIDDEN_IN_APP_FILES) {
    const content = readFileSync(resolve(webSrc, rel), "utf8");
    if (referencesSiteFooter(content)) {
      offending.push(rel);
    }
  }
  assert.deepEqual(
    offending,
    [],
    `In-app files must not import or render SiteFooter: ${offending.join(", ")}`,
  );
});

test("public routes outside the app keep SiteFooter", () => {
  const missing = [];
  for (const rel of ALLOWED_SITE_FOOTER_FILES) {
    const content = readFileSync(resolve(webSrc, rel), "utf8");
    if (!/<SiteFooter\b/.test(content)) {
      missing.push(rel);
    }
  }
  assert.deepEqual(
    missing,
    [],
    `Public routes missing SiteFooter: ${missing.join(", ")}`,
  );
});
