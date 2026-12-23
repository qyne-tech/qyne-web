# qyne-web

The QYNE marketing and product website — a Vite + React single-page app that
explains the platform to athletes and academies, and hosts the public-facing
pages (pricing-free product tour, legal, support).

> See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and
> [SECURITY.md](SECURITY.md) for data-handling rules.
>
> **Before wiring any chart to real data**, read
> [docs/WEARABLE-DATA-FLOW.md](docs/WEARABLE-DATA-FLOW.md) — it states which
> numbers on the site are illustrative today and which endpoints the athlete
> dashboard will consume.

---

## Stack

| Concern | Choice |
|---|---|
| Build | Vite + TypeScript |
| UI | React 19, `react-router-dom` |
| Styling | Tailwind CSS v4 (CSS-first config — see `src/styles/theme.css`) |
| Motion | `framer-motion`, `lenis` (smooth scroll) |
| Icons | `lucide-react` |
| Fonts | Inter + JetBrains Mono (`@fontsource`) |
| Variants | `class-variance-authority`, `clsx`, `tailwind-merge` |

> **Node 20.19+ or 22.12+ is required** — Vite 7 depends on APIs (`styleText`)
> that older 20.x builds don't have. CI pins Node 22.

---

## Getting started

```bash
npm install     # installs deps AND wires the git hooks (prepare script)
npm run dev     # Vite dev server
npm run build   # tsc -b && vite build (type-checks, then bundles)
npm run preview # serve the production build locally
npm run lint    # eslint
npm test        # vitest (unit tests, colocated *.spec.ts)
```

### Environment

Copy `.env.example` → `.env`. Every variable is optional; each defaults from
the host.

| Variable | Purpose |
|---|---|
| `VITE_APP_URL` | The QYNE app that "Log in" / "Sign up" hand off to (`appUrl()`) |
| `VITE_API_URL` | qyne-service, read only for the public article catalogue (`apiUrl()`) |
| `CMS_API_TARGET` | Dev only: the local qyne-service the article CMS talks to (default `http://localhost:3000`) |
| `VITE_ENABLE_CMS` | `true` builds the article CMS into a deployed site. Staging only: the deploy workflow forces it off on `main` |

The articles (`/articles`, `/articles/:slug`) are the site's one backend read:
`GET /articles?metric=…` from qyne-service, unauthenticated. In `npm run dev`
the calls go to `/api`, which Vite proxies to the staging API, so no CORS setup
is needed locally. A deployed build calls the API directly, so its origin must
be in the service's `CORS_ORIGINS`. An article's `body` is HTML the service has
already sanitised, rendered by `RichText` and styled by
[`src/styles/article-body.css`](src/styles/article-body.css).

### Article CMS (`/cms`, dev and staging)

`/cms` is where articles are added, edited, published, reordered and deleted,
by metric. It is served by `npm run dev`, and built into staging when the
`VITE_ENABLE_CMS` Actions variable is `true`. It is **never in production
builds**: the deploy workflow forces the flag off on `main`, and any build
without it contains none of the CMS's code. Until the admin guard lands
(CMS-S1) the service's article write routes are open, so anyone who finds
`staging.qyne.one/cms` can change staging's articles.

`/cms` has three sections, switched in the page (no extra routes): **Articles**,
above; **Periodization**, the exercise library the plan engine picks from; and
**Telemetry**, how athletes use the app.

Periodization is a spreadsheet, laid out like the expert's workbook: an
`exercises` tab (one row per exercise, master values searched as you type) and
one tab per master list (all 26). A row saves when you leave it.
**Export to Excel** downloads the library as one `.xlsx` (README, `exercises`,
then a tab per master, with the database's column names and no ids);
**Import from Excel** reads one back and upserts it by code: nothing is
deleted, good rows save, and rows that cannot be saved open in their tab, red,
with their Excel row number. The workbook is read and written in the browser
([`src/lib/exercise-workbook.ts`](src/lib/exercise-workbook.ts); the
`read-excel-file` / `write-excel-file` libraries load only when used). The
service's `/exercise-library` routes are open until CMS-S1, like the article
routes.

Telemetry only reads, from the service's admin-only `/usage/summary`,
`/usage/users` and `/usage/events`: use per day and hour, the most and least
used features, the range tabs picked in each metric, load times, sign-ups and
device connections, and each athlete's clicks with their times. The service
keeps clicks for 180 days and records in its audit log every read that names an
athlete. A service without those routes answers 404, which the page explains.
What the page works out from the figures is in
[`src/lib/usage-report.ts`](src/lib/usage-report.ts).

In dev the CMS calls `/cms-api`, which Vite proxies to `CMS_API_TARGET` — a
qyne-service running on your machine. Make sure the local service's own
`DATABASE_URL` is a local database too: its writes land wherever that points.
On staging it calls the staging API directly (`apiUrl()`). Every CMS request goes through `cmsRequest` in
[`src/lib/cms-api.ts`](src/lib/cms-api.ts), the one place the admin's auth
header will be added.

Vite only exposes vars prefixed `VITE_` to the client. `.env` is gitignored;
`.env.example` is tracked. The rest of the marketing site is static.

---

## Project layout

```
src/
  components/
    layout/      Nav, footer, page shells, auth screen scaffolding
    sections/    composed page sections (Hero, HealthTrends, …)
    primitives/  Button, Card, Logo, Eyebrow, Tag
    animations/  ScrollReveal, Stagger, AnimatedCounter
    visuals/     product mockups (dashboard, phone, recovery ring)
    cms/         the CMS sections: articles, periodization (the sheets, import/export), and telemetry (app usage)
  pages/         one component per route
  hooks/         shared React hooks
  data/          static content (article categories, metric reference)
  lib/           site config/nav (`site.ts`), the articles and CMS API clients, the exercise
                 sheet, workbook and usage report models (pure, tested), sports data, `cn()` helper
  styles/        theme.css — the Tailwind v4 design tokens
```

### Routes

| Area | Pages |
|---|---|
| Product | `Home`, `HowItWorks`, `Performance`, `Periodization`, `Assessments`, `ExerciseLibrary`, `Wearable`, `CricketIntelligence` |
| Audience | `ForAthletes`, `ForAcademies` |
| Company | `About`, `Support` |
| Legal | `Privacy`, `Terms`, `Security` |
| Auth (Supabase OTP) | `Login`, `Signup` |
| Dev and staging | `Cms` (`/cms`: site header, no footer, no nav link — type the URL) |
| Fallback | `NotFound` |

### Styling

Tailwind v4 configures itself from CSS, so there is **no `tailwind.config.js`** —
the design tokens (colours, spacing, radii) live in
[`src/styles/theme.css`](src/styles/theme.css). Change tokens there rather than
hardcoding values in components, and keep them aligned with the shared Figma
design kit that also drives the mobile app's theme.

Shared styling helpers:
- `cn()` in `src/lib/utils.ts` merges class names (`clsx` + `tailwind-merge`).
- `buttonVariants` (`components/primitives/Button.tsx`) is the shared button
  styling, reused by link-buttons across the site.
- `EASE` (`components/animations/ScrollReveal.tsx`) is the shared motion curve —
  reveals stay under 600ms.

---

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with HMR |
| `npm run build` | Type-check + production bundle (the CI gate) |
| `npm run preview` | Serve the built output |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (`src/**/*.spec.ts`) |
| `npm run prepare` | Wires `core.hooksPath` (runs automatically on install) |

CI runs lint (currently non-blocking), tests and build on every PR into
`develop`/`main`.

## Workflow

`develop` is staging, `main` is production — **both are PR-only**. Work on
`feat/*`, `fix/*` or `chore/*` branches and open a PR into `develop`. A
client-side `pre-push` hook blocks direct pushes; see
[CONTRIBUTING.md](CONTRIBUTING.md).

**Keep this README current.** If a change adds a route, dependency, environment
variable or build step, update this file **in the same PR**.
