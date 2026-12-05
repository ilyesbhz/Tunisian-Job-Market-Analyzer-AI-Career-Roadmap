# Tunisian Job Market Analyzer & AI Career Roadmap

A web platform for students, recent graduates and professionals to explore the job market in Tunisia
and abroad (France, United Kingdom): job offers, salaries, market trends, and an AI-generated career
roadmap based on real offers.

## Features

- **Job offers**: filter by country, city, sector, skill and level (internship, entry level, experienced);
  posting date and application deadline; link to the original offer.
- **Salaries**: everything converted to TND per month with daily exchange rates; comparison with Tunisia
  in purchasing power (World Bank PPP); model-estimated salary brackets for offers that state none.
- **Dashboard & trends**: market overview, most requested skills and tools, sectors, salary by level,
  new offers per day.
- **Saved offers & searches**, with notifications for new matching offers and approaching deadlines.
- **AI career roadmap**: a step-by-step plan built from the skills real offers ask for; profile can be
  filled in by importing a CV (PDF, Word or text).
- **Administration**: user management and data import from the ML pipeline, with an import history.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend + backend | Next.js (App Router, Server Components, Server Actions), TypeScript |
| UI | Tailwind CSS, shadcn/ui, Recharts |
| Database | PostgreSQL with Prisma (Neon in production) |
| Auth | Email + password (bcrypt), session in an httpOnly cookie (JWT, jose) |
| AI | Local Ollama in development; any OpenAI-compatible API (e.g. OpenRouter) in production |
| Data | A separate Python ML pipeline (scraping, cleaning, skill extraction) exports `data/jobs.json` and `data/analytics/` |
| Hosting | Vercel (app) + Neon (database) |

## Run locally

Requirements: Node.js 20+, PostgreSQL, and optionally [Ollama](https://ollama.com) for the AI features.

```bash
npm install
cp .env.example .env          # then fill in the values (see the comments in the file)
npx prisma migrate deploy     # create the tables
npm run import:jobs           # load data/jobs.json
npm run dev                   # http://localhost:3000
```

Then create an account on the site and make it an administrator:

```bash
npm run make:admin -- you@example.com
```

## Importing data from the ML pipeline

The ML pipeline and this app use **separate databases**: never point this app's `DATABASE_URL` at the
ML database (the schemas are different).

1. In the ML project, run the export (`python -m src.export.export_jobs`). With `APP_DATA_DIR` set to this
   project's `data` folder, it writes `jobs.json` and the analytics files there directly.
2. Import the file: `npm run import:jobs` (or **Administration → Data import** on the site).

The importer validates every record, adds or updates offers (by source + external id), marks offers no
longer in the file as inactive (they are kept, so saved offers still work), and logs each run.

```bash
npm run import:jobs -- path/to/other/jobs.json   # import another file
npm run import:jobs -- --force                   # an earlier import crashed and still shows as running
```

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build (run before pushing) |
| `npm run lint` | Lint |
| `npm run import:jobs` | Import `data/jobs.json` |
| `npm run make:admin -- <email>` | Give an existing account the admin role |
| `npm run test:ai -- <model> [...]` | Compare hosted AI models on the CV import and roadmap tasks |

## Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)**: GitHub + Neon (PostgreSQL) + Vercel, environment variables,
AI provider, custom domain and troubleshooting.
