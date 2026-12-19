---
name: cloudflare-production
description: >-
  Runbook dan guardrail runtime Cloudflare Workers produksi AnzaBook (anzabook-api,
  anzabook-web, Hyperdrive, Neon PostgreSQL, R2, Gmail OTP, dan Wrangler CLI).
  Gunakan saat mengubah wrangler.jsonc, worker.ts, logger, Better Auth, mailer/OTP,
  migrate.ts, deploy.yml, atau saat mendiagnosis log dan deploy produksi di avens.my.id.
---

# AnzaBook Cloudflare Workers & Produksi

## Topologi Live (`production`)

- Branch produksi: `production` (deploy otomatis lewat `.github/workflows/deploy.yml` setelah `AnzaBook CI` hijau). `main` dijaga terpisah.
- Web Worker: `anzabook-web` (`https://avens.my.id`, `apps/web/wrangler.jsonc`), terhubung ke API melalui service binding `API_SERVICE`.
- API Worker: `anzabook-api` (`https://api.avens.my.id`, `apps/api/wrangler.jsonc`), placement `aws:ap-southeast-1` mengikuti Neon.
- Storage: R2 bucket `anzabook-media` (`https://assets.avens.my.id`).
- Database: Neon PostgreSQL `ap-southeast-1` melalui dua Hyperdrive binding di `apps/api/wrangler.jsonc` (`HYPERDRIVE_FRESH` tanpa cache, `HYPERDRIVE_CACHED` `max-age=60`, `swr=15`).
- Nama secret Worker `anzabook-api` (jangan pernah menulis nilai secret ke repo/chat): `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM`.
- Nama secret GitHub Actions: `BETTER_AUTH_SECRET`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`.

## Guardrail Runtime Workers (Jangan Regresi)

1. **`compatibility_date` dan `compatibility_flags`:** `compatibility_date` dievaluasi dalam UTC (saat ini `"2026-12-17"`). Di `apps/api/wrangler.jsonc`, `compatibility_flags` wajib memuat `"nodejs_compat"` dan `"fetch_redirect_error"`; tanpa `"fetch_redirect_error"`, `workerd` menolak `fetch(..., { redirect: "error" })` dan pengiriman email OTP gagal diam-diam.
2. **Logger `pino@10.4.0` pada bundle Workers:** Wrangler mem-bundle `pino` versi browser (`pino.symbols` tidak tersedia, `mixin()` diabaikan, `browser.serialize` default `false`). Pertahankan `apps/api/src/middleware/http-logger.ts` (jangan kembalikan `pino-http`) dan pertahankan `browser: { serialize: true }` di `apps/api/src/lib/logger.ts`.
3. **Better Auth background task & OTP:** `advanced.backgroundTasks.handler` di `apps/api/src/lib/auth.ts` wajib meneruskan promise ke `getWorkerContext()?.waitUntil?.(...)` agar isolate Workers tidak berhenti sebelum pengiriman email selesai. Pertahankan guard `emailOtpEnabled: !env.isProduction || isEmailDeliveryConfigured()` di `apps/api/src/routes/health.routes.ts`.
4. **Password auth di Workers Free:** `ENABLE_EMAIL_PASSWORD_AUTH` sengaja `"false"` di `apps/api/wrangler.jsonc` karena hashing scrypt melampaui batas CPU Workers Free.
5. **Cold-start migrasi Neon:** `apps/api/src/migrate.ts` memakai `connectionTimeoutMillis: 20000` agar Neon Free sempat bangun dari suspend, dan `apps/api/src/db/connection.ts` mencocokkan pesan `"connection timeout"` karena `pg` menolak tanpa kode POSIX/SQLSTATE.

## Cheatsheet Wrangler CLI

- `wrangler` (`4.176.0`) terpasang di workspace `apps/api` dan `apps/web`, bukan di root. Selalu jalankan dari direktori paketnya (misal `cd apps/api && pnpm exec wrangler ...`).
- Flag Hyperdrive stale-while-revalidate di Wrangler 4 adalah `--swr=15`, bukan `--stale-while-revalidate=15`.
- Pada shell non-interaktif, `wrangler r2 bucket cors set` otomatis dibatalkan tanpa flag `-y`.
- Cek dry-run bundle sebelum PR:
  ```bash
  pnpm --filter @starter/api run build:cf
  pnpm --filter @starter/web run build:cf
  ```

## Debugging & Verifikasi Produksi

- Jika `wrangler tail` gagal (misal WebSocket 403 di balik proxy), gunakan Cloudflare API Workers Observability: `POST /accounts/{account_id}/workers/observability/telemetry/query`.
- Saat membuat PR hotfix produksi, branch dari `origin/production` terbaru dan arahkan PR ke `production`.
- Setelah merge ke `production`, pantau `AnzaBook CI` dan `Deploy Production (Cloudflare Workers)` sampai selesai, lalu verifikasi:
  - `https://api.avens.my.id/api/health/ready` mengembalikan `{"status":"ok","database":"ok"}`
  - `https://avens.my.id` mengembalikan HTTP `200`
