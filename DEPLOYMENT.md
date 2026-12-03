# Deploying Job Analyzer (GitHub + Neon + Vercel)

```
Browser ─► Vercel (Next.js: pages, server actions, /api/health) ─► Neon (PostgreSQL)
                                   └──────────────────────────────► AI model API (roadmap, CV import)
Your PC: tn-jobs pipeline ─► data/jobs.json + data/analytics ─► git push ─► Vercel rebuild ─► import
```

The app uses **Prisma** for the database (not `@neondatabase/serverless`): Prisma connects to Neon
with a normal PostgreSQL connection string, and its migrations create every table.

## 1. Before deploying (already done in the code)

| What | Why |
|---|---|
| `"postinstall": "prisma generate"` in `package.json` | Vercel caches `node_modules`; the Prisma client must be regenerated on each build |
| `outputFileTracingIncludes` in `next.config.ts` | The trends page, login preview, CV reader and admin import read files in `data/` at run time |
| `maxDuration` on the roadmap (120 s) and admin import (300 s) pages | AI calls and the import take longer than the default limit |
| `GET /api/health` | Quick check that the deployed app reaches the database |
| `.env.example` | Every variable, with placeholder values |

Check locally: `npm run build` must succeed.

## 2. Create the database on Neon

1. neon.com → **Create Project**, region close to Vercel's (e.g. Frankfurt, `eu-central-1`).
2. **Connect** → copy two connection strings (both with `sslmode=require`):
   - **pooled** (host contains `-pooler`): for the app (`DATABASE_URL` in Vercel);
   - **direct** (no `-pooler`): for migrations from your PC.

## 3. Create the tables and load the data (from your PC)

In a PowerShell terminal in `job-analyzer` (these variables only last for this terminal):

```powershell
$env:DATABASE_URL = "<Neon DIRECT connection string>"
npx prisma migrate deploy        # creates all tables
npm run import:jobs              # loads data/jobs.json (several minutes over the internet)
```

Use the **direct** URL here: migrations need a direct connection, not the pooler.
Local accounts are not copied: you sign up again on the live site (step 5).

## 4. Deploy on Vercel

1. vercel.com → sign in with GitHub → **Add New → Project** → import the repository.
   Framework: Next.js (detected). Build: `npm run build`. Install: `npm install`.
2. **Before deploying**, Settings → **Environment Variables** (Production, and Preview if used):

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string |
| `SESSION_SECRET` | a new secret: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `AI_PROVIDER` | `openai-compatible` |
| `AI_BASE_URL` | the AI provider's API address (e.g. `https://…/v1`) |
| `AI_API_KEY` | your API key from the provider |
| `AI_MODEL` | the model name as the provider lists it |
| `AI_REASONING_EFFORT` | `none` for "thinking" models (Qwen3, DeepSeek-R1…), else leave out |

   Never use the `NEXT_PUBLIC_` prefix for these: they are server secrets.
3. **Deploy**, wait for **Ready**.

## 5. Check the deployment

1. `https://<project>.vercel.app/api/health` → `{"status":"ok","database":"reachable","activeOffers":…}`
2. `/login` shows the market snapshot with real figures.
3. Sign up, open the dashboard and the job offers.
4. Make yourself admin (from your PC, same terminal setup as step 3):
   ```powershell
   $env:DATABASE_URL = "<Neon DIRECT connection string>"
   npm run make:admin -- <your email>
   ```
5. **Administration → Data import**: the history shows the step 3 import.
6. AI career roadmap: generate one, and try **Import my CV**.

## 6. Updating

- **Code:** `git add` / `commit` / `push` → Vercel rebuilds automatically.
- **Job data:** run the pipeline export, commit and push `data/`, wait for the rebuild, then
  **Administration → Data import → Import now** (or `npm run import:jobs` with the Neon URL).
- **Database schema:** after a new migration, run `npx prisma migrate deploy` with the Neon
  direct URL **before** pushing the code that needs it.

## Troubleshooting

| Symptom | Check |
|---|---|
| Build fails: "Prisma Client did not initialize" / "Prisma has detected that this project was built on Vercel" | The `postinstall` script is in `package.json` |
| Build fails: `SESSION_SECRET is not set` | Add it in Vercel **before** deploying, then redeploy |
| `/api/health` returns 503 | `DATABASE_URL` in Vercel (pooled URL, `sslmode=require`); Vercel > Logs shows the error |
| Error "prepared statement … already exists" | Add `&pgbouncer=true` to the pooled `DATABASE_URL` |
| Trends page or login snapshot empty | `data/analytics` is committed; `outputFileTracingIncludes` in `next.config.ts` |
| "The AI service is not configured on this server yet." | `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` in Vercel |
| An environment variable change has no effect | Redeploy: variables are read at build/start |
