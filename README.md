<p align="left">
  <img src="apps/web/public/logo.svg" alt="AnzaBook — Digital Publishing, Reading, and Communities" height="48" />
</p>

# AnzaBook

**Digital Publishing, Forensic Browser DRM, Social Reading Habits, and Grassroots Book-Club Operations.**

[![CI](https://github.com/RioSudrajat/AnzaBook/actions/workflows/ci.yml/badge.svg)](https://github.com/RioSudrajat/AnzaBook/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/Node.js-22.12%2B-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-1C1917)

> **STACK 2026 by GDGoC ITB — Team Starman** (`Case 2: Stronger Communities and Everyday Services`)  
> **Live App:** [https://anzabook.my.id](https://anzabook.my.id) · **Live API Health:** [https://api.anzabook.my.id/api/health/ready](https://api.anzabook.my.id/api/health/ready)  
> Built by four Informatics Engineering students from **UIN Sunan Gunung Djati Bandung**, inspired by reviving independent Indonesian publisher **Penerbit Anza**.

---

## Why AnzaBook?

Indonesia records **96.67% basic adult literacy** (BPS 2024), yet struggles with sustained reading habits and comprehension (PISA 2025 mean reading score **365** vs. **461** OECD average). Three linked bottlenecks hold the ecosystem back:

1. **Community Operations Friction:** Grassroots book clubs and Taman Bacaan Masyarakat (TBM) run on volunteer effort, juggling Instagram posts, Google Forms (prone to overbooking), WhatsApp chats, and manual attendance lists.
2. **Solitary Reading Drop-Off:** Readers lack a low-friction, privacy-safe social sharing loop to celebrate small reading sessions and invite friends into legal book samples.
3. **Publisher Piracy Fear:** ~75% of surveyed Indonesian publishers (IKAPI 2021) have found their books pirated online, deterring digital release without explicit written rights and traceable copy controls.

AnzaBook connects all three into one closed-loop web platform: **Controlled Publishing → Community Events & 167 Reading Spots → Protected Furrow Reader & 5-Layer DRM → 1080p "Flex Your Reading" Share Cards.**

---

## Implemented vs. Simulated & Planned Status

To maintain strict transparency for STACK 2026 evaluation, the table below separates verified working code from sandbox simulations and planned Final Day (19 Dec 2026) tasks:

| Area                                    | Status                      | Verified Implementation / Exact Scope                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-------------------------------------- | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Community Events & Atomic RSVP**      | **Completed**               | Verified community calendars, free agenda publishing, DB-locked RSVP quotas with cancellation, co-host & `checkin_staff` RBAC, host attendance check-in, event share studio, and **automatic Chapter 2 sample unlock** for active attendees.                                                                                                                                                                                                                                    |
| **Peta Sudut Baca Indonesia**           | **Completed**               | Zero-API-key interactive map (**MapLibre GL JS**) with **167 curated real Indonesian reading spots** across **32 cities & 22 provinces** (55 libraries, 43 book cafes, 26 TBMs, 23 reading lounges, 20 indie bookstores), reviews, bookmarks, community submissions, admin moderation, and GPS query redaction.                                                                                                                                                                 |
| **Furrow Reader & 5-Layer DRM**         | **Completed**               | Manila / Sepia / Warm Night themes, scroll & slide-page modes, highlights, paragraph marginalia, active reading timer & WPM anti-fraud guard (`80–600 WPM`, `120–3600s`), server chapter-window rate limiting (`6 ch/15s`, `12 ch/60s`), `Cache-Control: private, no-store`, opaque non-PII `ANZ-` session watermarks, **zero-width Unicode steganography** (`U+200B/200C/200D/2060` framed by `U+2063`), 7-strike suspension + appeal flow, and live Admin forensic extractor. |
| **Flex Your Reading & Public OG**       | **Completed**               | Unified post composer, client-side **1080p HTML5 Canvas** Strava-style PNG cards (zero email/account PII), public `/post/:type/:id` pages, and server-side PNG Open Graph previews (`@resvg/resvg-wasm`).                                                                                                                                                                                                                                                                       |
| **Publisher Studio & Admin CMS**        | **Completed**               | Dedicated Publisher Studio, dual manuscript submission, editorial auto-pagination, 3 B2B2C distribution schemes (`print_claim_only`, `single_purchase`, `nakama_subscription`), 16-char claim batches, team RBAC, and Admin verification/moderation CMS.                                                                                                                                                                                                                        |
| **Live HTTPS Deployment**               | **Completed (Live)**        | Deployed on **Vercel (`sin1` Singapore)** at [https://anzabook.my.id](https://anzabook.my.id) & [https://api.anzabook.my.id/api/health/ready](https://api.anzabook.my.id/api/health/ready) (`{"status":"ok","database":"ok"}`) with HSTS, CSP, `Permissions-Policy`, `Cache-Control: private, no-store`, and 167 live Reading Spots.                                                                                                                                            |
| **Catalog Seed & Nakama QRIS**          | **Seeded / Sandbox**        | **13 seeded demo/public-domain books** exercising all DRM schemes; **Midtrans Sandbox (QRIS)** checkout & webhook reconciliation for Nakama memberships.                                                                                                                                                                                                                                                                                                                        |
| **Single-Book Checkout & Paid Tickets** | **Simulated / Coming Soon** | Single-book digital purchase currently runs sandbox simulation (`POST /api/books/:slug/purchase`); paid event tickets are explicitly marked **Coming Soon** (all events are free).                                                                                                                                                                                                                                                                                              |
| **Final Day Tasks (19 Dec 2026)**       | **Planned**                 | (1) Live Midtrans Sandbox QRIS single-book checkout + immutable 75/10/15 multi-party split ledger (Issue #7); (2) 1-Click Follow-Up Event Cloner + pilot attendance CSV export (`COM-04`); (3) Self-service Publisher Leak-Report Intake Portal + mobile `DrmShield` a11y audit & production deployment checklist (`DRM-03/04`).                                                                                                                                                |

---

## System Architecture

```text
Browser ──(httpOnly cookie + Origin)──▶ Express 5 API (:4000) ──▶ Drizzle ORM ──▶ PostgreSQL 17 (45 tables)
   ▲                                         ▲                                        │
   │ HTML + hydrated Query cache             │ SSR forwards cookie & X-Request-Id     ▼
   └──────── TanStack Start Web (:3000) ─────┘                            Cloudflare R2 · Midtrans Sandbox
                                                                          MapLibre GL JS (Zero API Key)
```

| Package               | Stack & Responsibility                                                                                                                                                                                              |
| :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`apps/web`**        | TanStack Start (React 19, Vite, Nitro SSR), TanStack Router & Query, Tailwind CSS v4, shadcn/ui, MapLibre GL JS, Tiptap, HTML5 Canvas 1080p share engine, `@resvg/resvg-wasm`.                                      |
| **`apps/api`**        | Express 5, Better Auth (DB-backed session lookup on every request), Drizzle ORM, PostgreSQL 17 (**45 tables**, **21 SQL migrations**, **13 mounted routers / 160+ route handlers**), Helmet, Pino redacted logging. |
| **`packages/shared`** | Contract-first Zod validators (11 modules), RBAC permissions (`roleHasPermission`), API DTO types, word-weighted reading progress & pagination, and zero-width DRM steganography codec.                             |

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js** `>= 22.12.0` (matches `.nvmrc`)
- **pnpm** `10.x` (`corepack enable` if not installed)
- **Docker** (Docker Engine or Docker Desktop with Compose) for managed local PostgreSQL

### 1. Automated Setup & Run

```bash
git clone https://github.com/RioSudrajat/AnzaBook.git
cd AnzaBook
pnpm run setup
pnpm run doctor
pnpm dev
```

- **Web App:** [http://localhost:3000](http://localhost:3000)
- **API Health Check:** [http://localhost:4000/api/health](http://localhost:4000/api/health)

> [!NOTE]
> Always run `pnpm run setup` and `pnpm run doctor` with `run` included — bare `pnpm setup` and `pnpm doctor` invoke pnpm built-ins and skip this repository's scripts.

### 2. Full Containerized Local Stack (Docker Compose)

To verify the full production-like containerized build (PostgreSQL + Migrator + Express API + TanStack Start Web):

```bash
docker compose -f compose.local.yaml up --build
```

---

## Demo Access & Evaluation Walkthrough (Local Dev Only)

In local development/test environments, `seed-catalog.ts` provisions a seeded demo administrator account (disabled in production):

- **Local Dev Admin:** `admin@anzabook.id` / `AdminAnza123!` _(or create a fresh reader account at `/sign-up`)_
- **Suggested 3-Minute Judge Flow:**
  1. **Community Events (`/app?tab=events`):** Open an agenda, tap **RSVP** (atomic seat reservation), and verify automatic **Chapter 2 sample unlock** + host attendance list.
  2. **Protected Furrow Reader (`/read/revolusi-cetak-kedaulatan-membaca?chapter=1`):** Read in Manila / Sepia / Warm Night modes, observe the non-PII `ANZ-` session watermark, and test shortcut capture deterrence.
  3. **Flex Your Reading:** Open the Share dialog inside the reader to export a **1080p PNG card** (zero PII) linking to the public sample.
  4. **Reading Spots (`/spots`):** Browse **167 curated venues** across 32 cities with MapLibre GL JS and Google Maps deep links.
  5. **Forensic DRM Monitor (`/admin?tab=drm-security`):** Sign in as local dev admin to inspect security events, trace an `ANZ-` watermark session ID, or extract a zero-width steganographic fingerprint from pasted prose.

---

## Quality Gates, Testing & Commands

Every Pull Request into `main` runs parallel GitHub Actions jobs (`lint-typecheck-build`, `unit-test`, `security-scan` with **Gitleaks** + `pnpm audit`, and Playwright `e2e`).

| Command                                | Description                                                                                                                        |
| :------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run setup`                       | Prepares `.env.local`, starts local PostgreSQL Docker container, and applies all 21 Drizzle migrations                             |
| `pnpm dev`                             | Starts API (`:4000`) and Web (`:3000`) concurrently via Turborepo                                                                  |
| `pnpm check`                           | Runs ESLint, TypeScript typecheck, and **39 Vitest + Supertest unit/integration test files (~275 cases)** on disposable PostgreSQL |
| `pnpm test:e2e`                        | Builds production bundles and runs **15 Playwright E2E browser suites (~48 user flows)**                                           |
| `pnpm format:check`                    | Verifies Prettier formatting across the workspace                                                                                  |
| `pnpm build`                           | Compiles `@starter/shared`, `@starter/api`, and `@starter/web`                                                                     |
| `pnpm db:generate` / `pnpm db:migrate` | Generates or applies Drizzle SQL migrations                                                                                        |
| `pnpm role:set <email> <role>`         | Grants role access (e.g. `admin`) from the CLI                                                                                     |
| `pnpm run doctor`                      | Validates Node/pnpm versions, auth origins, cookie invariants, and DB connectivity                                                 |

---

## Known Limitations & Honest Security Boundaries

- **Web DRM Boundary (W3C Screen Capture):** No browser-based DRM can physically block external phone cameras or OS-level screen recorders. AnzaBook focuses on practical deterrence (server chapter-window throttling, `no-store` caching, shortcut blur curtains) paired with **forensic leak traceability** (visible non-PII `ANZ-` watermarks + invisible zero-width Unicode steganography).
- **Sandbox Payments & Seeded Content:** Midtrans QRIS runs in Sandbox mode, single-book digital checkout is currently simulated (targeted for Final Day Task 1), paid event tickets are marked Coming Soon, and the 13 seeded titles are demo/public-domain entries rather than commercially licensed publisher catalogs.
- **Validation Status:** Automated testing and early informal author consultation (with Oke Sudrajat, co-founder of Penerbit Anza) are complete; structured discovery interviews and the 4-week pilot with 3–5 Bandung book clubs are scheduled next.

---

## Third-Party Resources & Attribution

- **Starter Baseline:** Built on a general-purpose MIT Express + TanStack Start + PostgreSQL monorepo template (`starter.config.json`). All AnzaBook domain schemas (45 tables), 5-layer DRM & steganography, community events, 167-spot Reading Spots directory, Flex Share Studio, and Publisher Studio were built by Team Starman.
- **UI & Frontend:** React 19, TanStack Start/Router/Query, Vite, Tailwind CSS v4, [shadcn/ui](https://github.com/shadcn-ui/ui) & Radix UI (MIT — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)), Tiptap, GSAP, Lenis, Lucide, `@resvg/resvg-wasm`.
- **Backend & Mapping:** Express 5, Better Auth, Drizzle ORM, Zod, Helmet, Pino, PostgreSQL 17, MapLibre GL JS (BSD-3-Clause) with OpenStreetMap / OpenFreeMap open vector tiles (ODbL), and Midtrans Snap Sandbox API.

---

## Material AI Assistance Disclosure

In compliance with **STACK 2026** Technology and AI Usage rules, Team Starman discloses the sole AI tool used during development:

- **Tool:** **Google Antigravity**
- **Role:** Used as an engineering and documentation assistant for architectural brainstorming, contract-first TypeScript/React/Express scaffolding, UI styling refinement, Vitest unit & Playwright E2E test drafting, security hardening audits (CSP, RBAC, DRM edge cases), and English documentation/proposal formatting.
- **Human Ownership:** All product decisions, GitHub Issue specifications, pull request reviews, local/CI verification, security sign-offs, and factual audits were performed and owned by the four registered members of Team Starman.

---

## Team Starman (UIN Sunan Gunung Djati Bandung)

| Member                              | GitHub                                                           | Role & Area Ownership                                                                  |
| :---------------------------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| **Rio Ferdana Sudrajat** _(Leader)_ | [@RioSudrajat](https://github.com/RioSudrajat)                   | Product Manager & Fullstack Lead (`packages/shared`, DRM, Studio, GitHub Custodian)    |
| **Raka Alpiansyah**                 | [@rakaalpiansyah](https://github.com/rakaalpiansyah)             | Frontend / Fullstack Engineer (`apps/web`, Share Studio, Events UX, MapLibre Map, E2E) |
| **Salman Muhammad Ridwan**          | [@SalmanMuhammadRidwan](https://github.com/SalmanMuhammadRidwan) | Backend & Database Engineer (`apps/api`, Drizzle migrations, Telemetry, Spots API)     |
| **Rizkia Nuari Fujiana**            | [@luminariadev](https://github.com/luminariadev)                 | DevOps & Security Engineer (CI/CD, Gitleaks/SCA, Docker/Cloud, CSP/RBAC Auditing)      |

---

## Further Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) — Team workflow, Kanban flow, and PR standards
- [docs/architecture.md](docs/architecture.md) — Request flow, SSR cookie propagation, and security middleware
- [docs/backend.md](docs/backend.md) & [docs/frontend.md](docs/frontend.md) — API & TanStack Start conventions
- [docs/deployment.md](docs/deployment.md) — Zero-Cost Multi-Cloud staging/production topology & secrets manifest
- [docs/anzabook-membership.md](docs/anzabook-membership.md) — Midtrans Sandbox QRIS & membership guide
- [PRD_AnzaBook.md](PRD_AnzaBook.md) & [DESIGN.md](DESIGN.md) — Product baseline and Furrow editorial design system

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.
