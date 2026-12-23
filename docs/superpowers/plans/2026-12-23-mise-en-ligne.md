# Mise en ligne (livrable 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** NeverMiss runs on `https://nevermiss.emaigne.fr`. A single alwaysdata Node site serves both the API and the front, and the base is backed up every night.

**Architecture:**
- `app.js` does not change. A new `site.js` wraps it in a production app: the API is mounted under `/api`, and the rest is `frontend/dist`, with a fallback to `index.html`. `server.js` launches that app when `NODE_ENV=production`.
- The SQLite base lives at `~/data/nevermiss.db`, outside the repo. A backup job (`VACUUM INTO`) keeps 7 copies.
- `deploy.sh`, launched from the PC, updates the server over SSH and restarts the site through the alwaysdata API.

**Tech Stack:** Node 24 (server: v24.24.0), Express 4, Prisma 7 + SQLite, Vitest + Supertest, bash, alwaysdata API v1.

**Spec:** `docs/superpowers/specs/2026-12-23-surveillance-design.md` (§5.1)

## Global Constraints

- alwaysdata account `artisan-tech`, SSH `artisan-tech@ssh-artisan-tech.alwaysdata.net`, site `nevermiss.emaigne.fr`. On the server, the repo lives at `/home/artisan-tech/nevermiss`.
- Site command: `node /home/artisan-tech/nevermiss/backend/src/server.js`. The server listens on the `HOST`/`PORT` that alwaysdata provides.
- Base: `DATABASE_URL="file:/home/artisan-tech/data/nevermiss.db"`, in `backend/database/.env` on the server. Backups go in `/home/artisan-tech/data/backups/`, and **7 copies** are kept.
- Secrets exist only in the server's `.env` files and are never committed. No secret value appears in a command's output or in the conversation.
- No demo account in production: never run `seed` or `db:reset` on the server.
- `deploy.sh` stops at the first error (`set -euo pipefail`).
- Repo conventions: error messages in French, `{ "error": "..." }`. Tests only where logic breaks silently, no front tests. Run Vitest from a cwd with an uppercase `C:/`.

## Review Focus

1. **An unknown address under `/api`** (`GET /api/nope`) must return the API's JSON 404, never `index.html`. Otherwise the front would get HTML where it expects JSON. Covered by a test in Task 1.
2. **A direct Vue address** (`/a-suivre`, opened by hand or refreshed) must serve `index.html`. Covered by a test in Task 1.
3. **Two backups on the same day** (manual deploy and night run): `VACUUM INTO` refuses an existing file, so the job must replace it instead of crashing. Covered by a test in Task 2.
4. **Rotation must only delete backups.** A file in the folder that does not follow the backup naming pattern is never touched. Covered by a test in Task 2.
5. **Deploying unpushed code:** the server pulls `origin/main`. If the local `main` is ahead of it, `deploy.sh` stops and explains why, instead of deploying an older version without saying so. Covered by `deploy.sh` in Task 3, checked by hand.

---

### Task 1: Production site (API under `/api` + front + fallback)

**Files:**
- Create: `backend/src/site.js`
- Modify: `backend/src/server.js`, `backend/src/config.js`
- Test: `backend/tests/site.spec.js`

**Interfaces:**
- Consumes: `app` exported by `backend/src/app.js` (unchanged).
- Produces:
  - `buildSite(api: express.Express, distDir: string): express.Express`;
  - `DIST_DIR` (absolute path of `frontend/dist`) and `HOST` (`process.env.HOST`, may be `undefined`), exported by `config.js`.

- [ ] **Step 1: Write `backend/tests/site.spec.js`.** In `beforeAll`, create a temporary `dist` folder (`fs.mkdtempSync(os.tmpdir())`) with `index.html` = `<p>NEVERMISS-FRONT</p>` and `assets/app.js` = `console.log(1)`. Then build `site = buildSite(app, dist)`. Tests:
  - `sert le front pour une adresse Vue` → `GET /a-suivre` returns 200, and `text` contains `NEVERMISS-FRONT`;
  - `sert les fichiers construits` → `GET /assets/app.js` returns 200, and `text` is `console.log(1)`;
  - `monte l'API sous /api` → `GET /api/me/watching` without a token returns 401, and `body.error` is defined;
  - `une adresse inconnue sous /api reste une 404 JSON` → `GET /api/nope` returns 404, `body.error` is defined, and `text` does not contain `NEVERMISS-FRONT`.
- [ ] **Step 2: Check that the test fails.** Run from `C:/Users/edoua/Documents/GitHub/NeverMiss/backend`: `npx vitest run tests/site.spec.js`. Expected: FAIL, because `site.js` cannot be found.
- [ ] **Step 3: Implement `buildSite`.** Create a new Express app with three pieces, in this order:
  1. `use('/api', api)`;
  2. `express.static(distDir)`;
  3. `get('*')` → `sendFile(path.join(distDir, 'index.html'))`.

  The API's `notFound` handles every `/api/*` address before the fallback. Include a comment explaining why the order matters.
- [ ] **Step 4: Update `config.js`.**
  - Add `export const HOST = process.env.HOST;`.
  - Add `export const DIST_DIR = path.join(import.meta.dirname, '..', '..', 'frontend', 'dist');`.
- [ ] **Step 5: Update `server.js`.**
  - Set `const site = process.env.NODE_ENV === 'production' ? buildSite(app, DIST_DIR) : app;`.
  - Use `site.listen(PORT, HOST, ...)`.
  - Update the header comment: replace the mention of PM2 with alwaysdata.
- [ ] **Step 6: Run the whole suite.** Run from `C:/…/backend`: `npx vitest run`. Expected: all tests pass, 79 or more.
- [ ] **Step 7: Run the site locally in production mode.**
  1. Build the front: `cd frontend && npm run build`.
  2. Start the server: `NODE_ENV=production PORT=3100 node backend/src/server.js`.
  3. Check with `curl`: `/` contains `<div id="app">`; `/a-suivre` returns 200 HTML; `/api/me/watching` returns 401 JSON.
  4. Stop the server.
- [ ] **Step 8: Commit.** `FEAT(prod): un seul site sert l'API sous /api et le front`.

### Task 2: Nightly base backup (7 copies)

**Files:**
- Modify: `backend/database/database.js` (add `backupTo`), `.env.example` (add `BACKUP_DIR`)
- Create: `backend/src/jobs/backup.js`
- Test: `backend/tests/backup.spec.js`

**Interfaces:**
- Produces:
  - `backupTo(file: string): Promise<void>` in `database.js`. It runs `VACUUM INTO` with a bound parameter (``prisma.$executeRaw`VACUUM INTO ${file}` ``). That gives a consistent copy, even while the base is in use.
  - In `backend/src/jobs/backup.js`:
    - `backupsToDelete(fileNames: string[], keep = 7): string[]`. Only names matching `/^nevermiss-\d{4}-\d{2}-\d{2}\.db$/` count, and the oldest ones beyond `keep` are returned, by name order.
    - `runBackup(dir = BACKUP_DIR, now = new Date()): Promise<string>`. It creates `dir` if it is missing and removes any file with the same name already there. It writes `nevermiss-YYYY-MM-DD.db` (UTC date from `now.toISOString()`), deletes what `backupsToDelete` returns, and returns the path written.
    - `BACKUP_DIR = process.env.BACKUP_DIR ?? path.join(os.homedir(), 'data', 'backups')`.
    - When run directly (`if (import.meta.main)`), it logs `Sauvegarde : <chemin>`. It exits with 0 on success and 1 with the error on failure (`process.exit`, so the Prisma connection does not keep the process alive).

- [ ] **Step 1: Write `backend/tests/backup.spec.js`.** Tests:
  - `garde les 7 plus récentes` → given 9 names from `nevermiss-2026-12-01.db` to `nevermiss-2026-12-09.db`, in random order, the function returns exactly `['nevermiss-2026-12-01.db','nevermiss-2026-12-02.db']`;
  - `ne touche pas aux autres fichiers` → given `['notes.txt', 'nevermiss.db', 'nevermiss-2026-12-01.db']`, the function returns `[]`;
  - `écrit une copie lisible de la base` → `runBackup(tmpDir, new Date('2026-12-23T03:50:00Z'))` returns `<tmpDir>/nevermiss-2026-12-23.db`, and that file is larger than 0;
  - `deux sauvegardes le même jour ne plantent pas` → a second call with the same date resolves, and the folder contains only one file.
- [ ] **Step 2: Check that the test fails.** Run from `C:/…/backend`: `npx vitest run tests/backup.spec.js`. Expected: FAIL, because `jobs/backup.js` cannot be found.
- [ ] **Step 3: Implement `backupTo` and `jobs/backup.js`** as described in the Interfaces block. Add to the root `.env.example`: `# Production : dossier des sauvegardes (défaut ~/data/backups)` followed by `BACKUP_DIR=`.
- [ ] **Step 4: Run the whole suite.** Run from `C:/…/backend`: `npx vitest run`. Expected: all tests pass.
- [ ] **Step 5: Commit.** `FEAT(prod): sauvegarde de la base, 7 copies gardées`.

### Task 3: `deploy.sh` and the "Mise en ligne" documentation

**Files:**
- Create: `deploy.sh` (repo root)
- Modify: `README.md` (new section "Mise en ligne (alwaysdata)"), `backend/src/app.js` (the `/docs` comment that mentions nginx)

**Interfaces:**
- Consumes:
  - `backend/src/jobs/backup.js` (Task 2), run before the migrations;
  - on the server, `~/.nevermiss-deploy`, with `ALWAYSDATA_API_KEY=...` and `ALWAYSDATA_SITE_ID=...`. Edouard writes this file himself, and it is never in the repo.
- Produces: `bash deploy.sh` (Git Bash), which updates and restarts production.

- [ ] **Step 1: Write the local part of `deploy.sh`.** It starts with `set -euo pipefail`, runs `git fetch origin`, then compares `git rev-parse HEAD` with `git rev-parse origin/main`. If they differ, it stops with `main local et origin/main diffèrent : pousse (git push) avant de déployer.`. Then it runs `ssh artisan-tech@ssh-artisan-tech.alwaysdata.net 'bash -s' <<'EOF' … EOF`.
- [ ] **Step 2: Write the remote part, in this order.** It runs with `set -euo pipefail` and `cd ~/nevermiss`, and each step prints an `==>` line:
  1. `git pull --ff-only`
  2. `(cd backend && npm ci --omit=dev)`. The backend does not need its test tools on the server.
  3. `(cd backend/database && npm ci --include=dev && npx --no-install prisma generate)`. `--include=dev` is needed because Prisma CLI is a devDependency, and the same goes for Vite on the front.
  4. `node backend/src/jobs/backup.js`, the backup before migrating.
  5. `(cd backend/database && npx --no-install prisma migrate deploy)`
  6. `(cd frontend && npm ci --include=dev && npm run build)`
  7. Restart: `source ~/.nevermiss-deploy`, then `curl -fsS -X POST --basic --user "$ALWAYSDATA_API_KEY account=artisan-tech:" https://api.alwaysdata.com/v1/site/$ALWAYSDATA_SITE_ID/restart/`
  8. `==> Déployé`.
- [ ] **Step 3: Check the syntax.** Run `bash -n deploy.sh`. Expected: no output, exit code 0.
- [ ] **Step 4: Write the README section.** It covers:
  - the server layout (repo, `~/data`, both `.env` files, `~/.nevermiss-deploy`);
  - the site command;
  - the backup scheduled task;
  - `bash deploy.sh`;
  - a reminder: never run `seed` in production.

  Also replace the nginx mention in the `/docs` comment of `app.js` with "derrière le préfixe /api".
- [ ] **Step 5: Commit.** `FEAT(prod): deploy.sh et doc de mise en ligne`.

### Task 4: First deployment (with Edouard)

Operational steps, no code. Each "Edouard" step is done by Edouard in the alwaysdata admin or over his own SSH, because it involves a secret.

- [ ] **Step 1 (Edouard): DNS.** Check that `nslookup nevermiss.emaigne.fr` resolves to `artisan-tech.alwaysdata.net`.
- [ ] ~~**Step 2 (Edouard): API token.**~~ Replaced: the 2FA needed for the token does not work, so the restart goes through the watched file `~/nevermiss/.restart` (`backend/src/restart.js`). Create one in **Profil > Gestion des tokens**. Then, over SSH, write `~/.nevermiss-deploy` (`ALWAYSDATA_API_KEY=…`, `ALWAYSDATA_SITE_ID=…`) and run `chmod 600 ~/.nevermiss-deploy`. The site id appears in the site's URL in the admin (`/site/<id>/`).
- [ ] **Step 3: Server preparation, over SSH.**
  - Run `git clone https://github.com/Yfghj1999/NeverMiss.git ~/nevermiss` and `mkdir -p ~/data/backups`.
  - Write `~/nevermiss/backend/database/.env` = `DATABASE_URL="file:/home/artisan-tech/data/nevermiss.db"`.
  - Write `~/nevermiss/.env`: `JWT_SECRET` and `JWT_REFRESH_SECRET` generated on the server (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, written straight into the file, never shown), plus `BACKUP_DIR=/home/artisan-tech/data/backups`. No `PORT`: alwaysdata provides it.
  - Add the TMDB key without printing it: `grep '^API_READ_ACCESS_TOKEN=' .env | ssh … 'cat >> ~/nevermiss/.env'`. Ask Edouard first.
  - Run `chmod 600` on both `.env` files.
- [ ] **Step 4: First deployment.** Run `bash deploy.sh`. Expected: every `==>` line passes, the backup prints `Sauvegarde : …` (an empty base on the first run), the migrations are applied, then `Déployé`.
- [ ] **Step 5: Smoke checks.**
  - `curl -s https://nevermiss.emaigne.fr/` contains `<div id="app">`.
  - `curl -s https://nevermiss.emaigne.fr/a-suivre` returns 200.
  - `curl -s https://nevermiss.emaigne.fr/api/me/watching` returns 401 JSON.
  - Then Edouard creates his account in the browser, searches for a work and adds it.
- [ ] **Step 6 (Edouard): alwaysdata settings.**
  - Under **Tâches planifiées**, add the command `node /home/artisan-tech/nevermiss/backend/src/jobs/backup.js`, every day at **03:50**.
  - In the site settings, tick **Forcer HTTPS**.
- [ ] **Step 7: Record the state.** In `docs/specs/nevermiss-suivi-sorties.md` §3 bis, write "livrable 1 en ligne" with the date. Commit: `DOC(spec): NeverMiss en ligne sur nevermiss.emaigne.fr`.
