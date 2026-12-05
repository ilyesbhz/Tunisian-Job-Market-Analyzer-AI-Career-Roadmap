# Deploying Job Analyzer (GitHub + Neon + Vercel + OpenRouter)

```
Browser ─► Vercel, London (Next.js: pages, server actions, /api/health) ─► Neon, London (PostgreSQL)
                                    └─────────────────────────────────────► AI API (OpenRouter)
Your PC: ML pipeline ─► data/jobs.json + data/analytics ─► git push ─► Vercel rebuild ─► import
```

The app uses **Prisma** for the database: it connects to Neon with a normal PostgreSQL connection
string, and its migrations create every table (no SQL to write by hand).

---

## 0. Already set up in the code

| What | Why |
|---|---|
| `"postinstall": "prisma generate"` (`package.json`) | Vercel caches `node_modules`: the Prisma client is regenerated on every build |
| `outputFileTracingIncludes` (`next.config.ts`) | The trends page, login snapshot, CV reader and admin import read files in `data/` at run time |
| `vercel.json` → `"regions": ["lhr1"]` | Runs the app in London, next to the Neon database (Vercel's default is Washington) |
| `maxDuration`: roadmap 120 s, admin import 300 s | AI calls and the import take longer than the default limit |
| `GET /api/health` | Checks the deployed app reaches the database (counts only, nothing private) |
| `.env.example` | Every variable, with placeholder values |

Before every push: `npm run build` must succeed locally.

---

## 1. Windows terminal: what to know first

All commands below are for **PowerShell** (the prompt starts with `PS`). In VS Code: Terminal panel →
**⌄** next to **+** → **PowerShell**.

- **"running scripts is disabled on this system"**: use `npm.cmd` and `npx.cmd` instead of `npm` and `npx`
  (or once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`).
- **`$env:NAME = 'value'`** sets a variable **for this terminal window only**. Prisma and the scripts use it
  instead of `.env`. Your `.env` file is never changed; close the window and you are back on your local
  database. Use **single quotes** around connection strings.
- In Command Prompt (`C:\...>` without `PS`) `$env:` does nothing: switch to PowerShell.

---

## 2. Create the database on Neon

1. neon.com → **Create project**, region **London** (`eu-west-2`) or Frankfurt.
2. **Connect** → copy two connection strings (both end with `sslmode=require`):
   - **pooled** (host contains `-pooler`): for the app, in Vercel;
   - **direct** (no `-pooler`): for migrations, imports and scripts run from your PC.
3. Keep them private: they contain the database password.

---

## 3. Create the tables and load the data (from your PC)

In PowerShell, in the project folder:

```powershell
$env:DATABASE_URL = '<Neon DIRECT connection string>&connect_timeout=30'
([uri]$env:DATABASE_URL).Host        # must print the Neon host, without "-pooler"
npx.cmd prisma migrate deploy        # creates every table
npm.cmd run import:jobs              # loads data/jobs.json (a few minutes over the internet)
```

- Check the migrate output says `at "ep-....neon.tech"`, **not** `localhost:5432`.
- `connect_timeout=30` gives a sleeping free Neon database time to wake up.
- The import retries automatically when the connection drops. If it stops with "Another import is
  already running" after a crash: `npm.cmd run import:jobs -- --force`.
- Accounts are not copied: you register again on the live site (step 6).

---

## 4. AI provider (OpenRouter)

1. openrouter.ai → **Keys** → create a key (`sk-or-v1-…`). Set a **spending limit** on it.
2. **Models** → filter **Supported parameters: structured_outputs**; free models end with `:free`.
   For free models, allow free providers in **Settings → Privacy**.
3. Compare candidate models on the app's real tasks (fictional French CV + roadmap, score out of 5):
   ```powershell
   $env:AI_BASE_URL = 'https://openrouter.ai/api/v1'
   $env:AI_API_KEY = 'sk-or-v1-...'
   npm.cmd run test:ai -- vendor/model-a:free vendor/model-b:free
   ```
   Pick the highest score, then the fastest. Close the terminal afterwards (it holds the key).

---

## 5. Deploy on Vercel

1. vercel.com (sign in with GitHub) → **Add New… → Project** → **Import** the repository.
   Framework, root directory and commands: leave the defaults.
2. **Environment Variables**, before deploying (Production; Preview too if you use it):

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string |
| `SESSION_SECRET` | a new secret: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `AI_PROVIDER` | `openai-compatible` |
| `AI_BASE_URL` | `https://openrouter.ai/api/v1` |
| `AI_API_KEY` | your OpenRouter key |
| `AI_MODEL` | the model ID, exactly as on OpenRouter |
| `AI_REASONING_EFFORT` | only for "thinking" models: `none` |

   Never use the `NEXT_PUBLIC_` prefix for these. Without the `AI_` variables the site works, and only
   the roadmap and CV import say "not configured".
3. **Deploy** → wait for **Ready**. Your project's **Deployments** list shows every build.
4. After changing a variable: **Deployments → ⋯ (top deployment) → Redeploy**.

---

## 6. Check the deployment

1. `https://<your-domain>/api/health` → `"status":"ok"`, `"database":"reachable"`, your number of offers.
2. `/login` shows the market snapshot (wide window).
3. **Register**, then open **Job offers** and **Trends**.
4. Make yourself admin, in PowerShell with the Neon **direct** URL (step 3):
   `npm.cmd run make:admin -- you@example.com` → reload: **Administration** appears.
5. **Administration → Data import** shows the import from step 3.
6. **AI career roadmap**: import a CV, generate a roadmap.
7. Close the terminal pointed at Neon, or `Remove-Item Env:DATABASE_URL`.

---

## 7. Custom domain

**Free and instant: a cleaner `.vercel.app` name.**
Vercel → project → **Settings → Domains** → edit the `.vercel.app` domain (or rename the project in
**Settings → General**) → e.g. `tunisia-jobs.vercel.app`, if that name is free.

**Your own domain (e.g. `tunisiajobs.me`):**
1. Get a domain: a registrar (a few dollars a year for many extensions), or free for students through
   the **GitHub Student Developer Pack** (it has included free domains for a year from partner
   registrars; check the current offers). A free subdomain like `yourname.is-a.dev` is possible through
   the is-a.dev project on GitHub (for developer projects; follow their rules).
2. Vercel → project → **Settings → Domains** → **Add** → type the domain.
3. Vercel shows the DNS records to create (usually an **A** record for the bare domain and a **CNAME**
   for `www`). Add exactly those at your registrar, in its **DNS** settings.
4. Wait for Vercel to show **Valid Configuration** (minutes, sometimes a few hours). HTTPS is automatic.

Nothing changes in the code or the variables: sessions and links work on any domain.

---

## 8. Updating

- **Code:** `git add .` → `git commit -m "…"` → `git push` → Vercel rebuilds automatically.
- **Job data:** run the pipeline export → commit and push `data/` → wait for **Ready** →
  **Administration → Data import → Import now** (or `npm.cmd run import:jobs` with the Neon direct URL).
- **Database schema:** after a new migration, run `npx.cmd prisma migrate deploy` with the Neon direct URL
  **before** pushing the code that needs it.

---

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| Build: "Prisma Client did not initialize" | `postinstall` must be in `package.json` |
| Build: `SESSION_SECRET is not set` | Add it in Vercel, then redeploy |
| `/api/health` → 503 | `DATABASE_URL` in Vercel (pooled URL, `sslmode=require`); see **Logs** |
| "prepared statement … already exists" | Add `&pgbouncer=true` to the pooled `DATABASE_URL` |
| Migrate shows `localhost:5432` | `$env:DATABASE_URL` is not set in this terminal (wrong window, or cmd instead of PowerShell) |
| Import: "Server has closed the connection" / "Can't reach database server" | Temporary drop: run it again (it retries itself); add `connect_timeout=30` |
| Trends page or login snapshot empty | `data/analytics` committed; `outputFileTracingIncludes` in `next.config.ts` |
| "The AI service is not configured on this server yet." | The four `AI_` variables in Vercel, then redeploy |
| "The AI service is busy right now." | Free-model rate limit: wait a minute, or choose another model |
| "…rejected this server's API key." / "…model … was not found." | Re-copy `AI_API_KEY` / `AI_MODEL` exactly; free-model privacy setting on OpenRouter |
| "The AI answer was cut off…" | Thinking model: `AI_REASONING_EFFORT` = `none` |
| A variable change has no effect | Redeploy |

Details of any server error: Vercel → project → **Logs**, lines starting with `[ai]`, `[resume]` or `[health]`.
