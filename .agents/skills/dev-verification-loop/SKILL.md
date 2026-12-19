---
name: dev-verification-loop
description: Fast 3-tier verification workflow for AnzaBook: choose between targeted unit tests, live interactive browser QA (agent-browser/dev server), targeted Playwright runs (--last-failed/--skip-build), and the mandatory PR CI watch loop (gh pr checks --watch). Use before running tests, after implementing changes, or when opening a Pull Request.
---

# AnzaBook Verification & PR Watch Loop

Keep development iterations fast and token-efficient while ensuring every Pull Request reaches `main` with 100% green CI.

## 1. Distinguish Live Browser QA vs Automated E2E

| User Intent / Phrase                                                                | Correct Tool                                                                                             | Do NOT Do                                                |
| :---------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- | :------------------------------------------------------- |
| "Cek langsung di browser", "tes UI/UX", "cek latensi", "verifikasi flow hasil plan" | **Live Browser QA** against running `pnpm dev` using `agent-browser` (Brave) or `chrome-devtools` MCP    | Do **NOT** run full `pnpm test:e2e`                      |
| "Cek regresi fitur X" or fixing a broken spec                                       | **Targeted Playwright**: `pnpm test:e2e e2e/<spec>.spec.ts` or `pnpm test:e2e --last-failed`             | Do **NOT** restart all E2E specs from #1                 |
| "Siap open PR" / "Push dan buat PR"                                                 | Local `pnpm check && pnpm format:check && pnpm build` → `gh pr create` → **`gh pr checks <pr> --watch`** | Do **NOT** stop and tell the user "wait for CI yourself" |

## 2. Three-Tier Verification Workflow

### Tier 1 — Inner Loop (While Editing / Iterating, ~5–15s)

- Run only what verifies the touched code:
  - `pnpm typecheck`
  - Targeted API/unit test: `pnpm test src/test/<file>.test.ts` (or `node --test tests/<file>.test.mjs`)
- Hold off on `pnpm build`, `pnpm format:check`, and `pnpm test:e2e` while the user is still iterating on the feature.

### Tier 2 — Feature Verification (Ready for User Crosscheck, ~30–60s)

- Verify UI/UX, console errors, network requests, and real responsiveness via **Live Browser QA** (`agent-browser` / Brave) against `pnpm dev`.
- If touching a flow with an existing Playwright spec and early regression confidence is needed, run **only that single spec**:
  ```bash
  pnpm test:e2e e2e/<target>.spec.ts
  ```
- When iterating on a test file without changing app source code, reuse the existing build:
  ```bash
  pnpm test:e2e --skip-build --last-failed
  ```

### Tier 3 — Pre-PR Gate & Mandatory CI Watch Loop (Once, When Opening PR)

1. Run local fast gate:
   ```bash
   pnpm check && pnpm format:check && pnpm build
   ```
   When modifying `wrangler.jsonc`, `worker.ts`, logger, auth, mailer, or Workers-specific runtime code, also run `pnpm --filter @starter/api run build:cf` and/or `pnpm --filter @starter/web run build:cf`.
2. Push branch and create PR (`gh pr create`).
3. **Mandatory CI Watch:** Immediately watch PR checks in the background:
   ```bash
   gh pr checks <pr-number> --watch --interval 15
   ```
   - Do **not** poll in a loop; wait reactively for completion.
   - If all checks (including sharded `e2e`) pass → report the PR is 100% green and ready to merge.
   - For PRs merged into `production`: after merge, watch both `AnzaBook CI` on the merge commit and the triggered `Deploy Production (Cloudflare Workers)` workflow until green, then check `https://api.avens.my.id/api/health/ready` and `https://avens.my.id`.
   - If any check fails → inspect `gh run view <run-id> --log-failed`, fix the root cause locally, verify **only the failing spec/test** (`pnpm test:e2e e2e/<failing>.spec.ts` or `--last-failed`), push, and resume `gh pr checks <pr-number> --watch` until green.
   - Only skip watching CI if the user explicitly asks not to wait.

## 3. Testing Pyramid Rules (Prevent E2E Bloat)

- **Vitest (`apps/api/src/test/`)**: Default home for business logic, Zod validation, RBAC/permissions, DRM/watermark rules, pagination math, and bugfix regressions.
- **Playwright (`e2e/`)**: Reserved strictly for critical end-to-end user journeys (auth, membership/payment, reader, publisher studio, spots, social sharing). Never add brittle CSS/cosmetic micro-assertions to `e2e/`.
