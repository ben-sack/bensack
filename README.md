# bensack

Personal portfolio site built with Next.js. The coastal Graphite world is the homepage, alongside resume/work content and generative art under `craft/`. The original ASCII playground is preserved at `/archive/ascii`.

The homepage and `/world-preview` share one implementation. Coastal is the default, saved world choices remain valid, and optional behavior review tools stay on `/world-preview?behaviors=1`. The homepage has no pause button. See [homepage integration and archive notes](docs/world-preview/HOMEPAGE.md).

For all coding agents, start with [AGENTS.md](AGENTS.md). Current reference docs:
[architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md),
[project state](docs/PROJECT_STATE.md), and [development/OpenCode](docs/DEVELOPMENT.md).

Living Engine v2 runs on Home by default. Seeded review uses
`/world-preview?autonomy=1&seed=7`; internal inspectors remain development-only.

## Stack

- Next.js 13
- React 18
- TypeScript
- Stitches
- Framer Motion

## Local development

Requirements:

- Node.js 22
- npm

Setup:

```bash
nvm install
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Environment variables

Defined in [.env.example](.env.example):

- `NEXT_PUBLIC_SITE_URL`
  Use the canonical public site URL for SEO and OG tags.
- `NEXT_PUBLIC_IPINFO_TOKEN`
  Optional. Enables the "last visit from ..." lookup in the archived ASCII homepage.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run check
npm run test:browser # builds and manages server/Chrome automatically
npm run gen:attractor-scout -- --count 600 --shortlist 72
```

## Project structure

```text
components/   Shared UI, generative canvases, dock, SEO
docs/         Design notes, backlog, archived craft ideas
lib/          Content data and shared utilities
pages/        Next.js routes
public/       Static assets
scripts/      Local tooling, including attractor seed scouting
```

## Generative art workflow

The active pieces shown in `/craft` are driven from [lib/data.ts](lib/data.ts). Each genart tile maps to a `type` plus a deterministic `seed`.

To scout `strange-attractor` seeds in bulk:

```bash
npm run gen:attractor-scout -- --count 2000 --shortlist 80 --target-seed 056987
```

Outputs are written to `out/attractor-scout/`:

- `index.html` for visual review
- `report.json` for metrics
- `shortlist.txt` for top global picks
- `target-matches.txt` for seeds visually similar to a reference seed

## Deployment

This repo is set up for Netlify with [netlify.toml](netlify.toml).

Recommended environment variables in Netlify:

- `NEXT_PUBLIC_SITE_URL=https://sack.sh`
- `NEXT_PUBLIC_IPINFO_TOKEN=...` if you want visitor location enabled

Netlify should auto-detect the project, but the committed defaults are:

- build command: `npm ci && npm run build`
- publish directory: `.next`
- Node.js version: `22`

## CI

A simple GitHub Actions workflow is included at [.github/workflows/ci.yml](.github/workflows/ci.yml). It uses Node 22 and `npm ci`, runs `npm run check` (including artwork/vendor integrity), builds production, runs portable browser smoke tests, and uploads browser artifacts with read-only repository permissions. See [development instructions](docs/DEVELOPMENT.md) for `CHROME_PATH`, focused checks, reusable agent commands and provider switching.

## Notes

- Generated scout outputs are ignored via `.gitignore`.
- There is currently no open-source license file in this repo, so assume all rights reserved unless that changes.
