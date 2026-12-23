# Vérification de nuit (livrable 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every night at 4:00, NeverMiss refreshes every followed series and anime. It compares each one with the previous night, records the events (sequel, new season, date set, J-7, jour J), and moves the lists on its own. The user sees the result when they open the app.

**Architecture:**
- `jobs/nightly.js` runs the night in order: backup, list of works, refresh without cache, detection, actions, promotions, then a log line.
- The detection logic is a pure function (`detectEvents`), tested without network or database.
- Each event has a unique key in an `Event` table. If the key exists, the event is ignored. That makes reruns harmless, and it is how the app remembers that a sequel was already added once.
- A `WorkSnapshot` table keeps, for each work, what was known the previous night: its seasons and the date of the next episode.

**Tech Stack:** Node 24, Prisma 7 + SQLite, Vitest, alwaysdata scheduled task.

**Spec:** `docs/superpowers/specs/2026-12-23-surveillance-design.md` (§5.2, §5.3). Previous plan: `docs/superpowers/plans/2026-12-23-mise-en-ligne.md`.

## Global Constraints

- AniList: **batches of 50 works** (`id_in`), **under 30 requests/min**. TVmaze: **~20 requests / 10 s**. TMDB: ~40 req/s.
- A work whose refresh fails **generates no event** that night, and its snapshot is not touched.
- Films are excluded. A work followed by several people is checked **only once**.
- **Rerunning the task must not double anything:** unique key = user + type + work + reference (date or season).
- **A sequel that was removed never comes back.**
- **First night:** known anime sequels are added. TMDB seasons only serve as the starting snapshot.
- A date marked « à confirmer » or « en désaccord » still triggers the event, and the confidence is stored with it.
- En cours is not touched by the automatic additions.
- No API or front change: `openapi.yaml` stays the same, and there are no front tests.
- Days (J-7, jour J) are counted in Paris time (`Europe/Paris`).
- Repo conventions: messages in French, minimal tests (logic that would break silently), commits on `main`. Run Vitest from `C:/…/backend` with an uppercase C.

## Review Focus

1. **A work that fails to refresh** (AniList 429, TMDB down) must produce no event and leave its snapshot as it was. Otherwise the next night would wrongly detect "new seasons". Test in Task 4.
2. **A sequel the user already had in their lists and then removed** must not be re-added either. The event is recorded (with `added: false`) even when nothing gets added. Test in Task 3.
3. **Jour J for an À suivre entry promoted to En cours the same night** must still fire. The À suivre entries are captured before the promotions. Test in Task 4.
4. **Two new TMDB seasons at once** (N and N+1) must give one move, to the end of N−1, with one event per season. **A previous season whose size is unknown** gives `progressSeason = N`, `progressEpisode = 0`. Test in Task 3.
5. **Running the night twice** must leave the same entries and the same events. Test in Task 3 (`applyEvents`) and Task 4.

---

### Task 1: `WorkSnapshot` and `Event` tables, database functions

**Files:**
- Modify: `backend/database/prisma/schema.prisma`, `backend/database/database.js`
- Create: migration `backend/database/prisma/migrations/<horodatage>_surveillance/`, with `npx prisma migrate dev --name surveillance` in `backend/database`
- Test: `backend/tests/surveillance-db.spec.js`

**Interfaces — Produces (in `database.js`):**
- Model `WorkSnapshot { source String, sourceId Int, seasons String /* JSON number[] */, nextAirsAt String?, takenAt DateTime @@id([source, sourceId]) }`.
- Model `Event { id Int @id, userId Int (relation User), type String, source String, sourceId Int, ref String @default(""), data String /* JSON */, createdAt DateTime @default(now()) @@unique([userId, type, source, sourceId, ref]) }`.
- `getFollowedWorks(): Promise<{source, sourceId, type}[]>`: distinct entries, `type` ≠ `'movie'`.
- `getAllEntries(): Promise<Entry[]>`: every entry of every user, films excluded.
- `getSnapshots(): Promise<Map<string, {seasons: number[], nextAirsAt: string|null}>>`, key `${source}:${sourceId}`.
- `saveSnapshot(source, sourceId, { seasons, nextAirsAt }): Promise<void>` (upsert, `takenAt` = now).
- `recordEvent({ userId, type, source, sourceId, ref, data }): Promise<boolean>`. Returns `true` if created and `false` if the key already exists (P2002 caught). `data` is serialized to JSON.
- `getUserIdsWithEntries(status): Promise<number[]>`.

- [ ] **Step 1: Write the tests.** Each test starts from an empty `event`, `workSnapshot`, `entry` and `user`.
  - `recordEvent : une deuxième fois la même clé est ignorée` → the first call returns `true`, the second (same `userId,type,source,sourceId,ref`) returns `false`, and `testDatabase.event.count()` is `1`.
  - `getFollowedWorks : sans doublon ni film` → two users follow the same anime 195516 plus a movie 27205: the result is `[{source:'anilist', sourceId:195516, type:'anime'}]`.
  - `saveSnapshot puis getSnapshots` → `saveSnapshot('tmdb', 136315, {seasons:[1,2], nextAirsAt:null})` then `getSnapshots().get('tmdb:136315')` equals `{seasons:[1,2], nextAirsAt:null}`.
- [ ] **Step 2: Run them.** `npx vitest run tests/surveillance-db.spec.js`. Expected: FAIL (the functions do not exist).
- [ ] **Step 3: Schema, migration and functions** as described in the Interfaces block. Add `events Event[]` to `User`. The test `global-setup` runs `db push`: delete `tests/nevermiss-test.db` if Prisma asks for confirmation.
- [ ] **Step 4: Run the whole suite.** `npx vitest run`. Expected: all pass. Also run, in `backend/database`, `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` (the CI check). Expected: exit 0.
- [ ] **Step 5: Commit.** `FEAT(nuit): tables photo des œuvres et événements`.

### Task 2: Refresh without cache, AniList in batches

**Files:**
- Modify: `backend/src/services/anilist.service.js`, `backend/src/services/works.service.js`
- Test: `backend/tests/refresh.spec.js` (reuse the `stubApis` style from `tests/works.spec.js`)

**Interfaces — Produces:**
- `getAnimeBatch(ids: number[]): Promise<Map<number, {success, show?, reason?, msg?}>>` (`anilist.service.js`):
  - one request `Page(perPage: 50) { media(id_in: $ids, type: ANIME) { … } }` with the same fields as `QUERY`. Factor them out into a shared constant `MEDIA_FIELDS`, so the single query and the batch query cannot drift apart;
  - each requested id gets an answer: an id missing from the response gives `{success:false, reason:'not_found'}`; an HTTP error gives `{success:false, reason:'upstream'}` for every id. More than 50 ids is a caller error (`throw`).
- `refreshWork(source, id, { anilistRef } = {}): Promise<{success: true, work} | {success: false, reason, msg}>` (`works.service.js`):
  - it ignores the cache. On success, it saves the work to the cache (`saveCachedWork`), exactly like `getWork`. It **never throws**: a network error gives `{success:false, reason:'upstream'}`;
  - for an anime, `anilistRef` (the result taken from the batch) replaces the call to `getAnime`. `buildAnime(id, ref)` accepts an optional ref.

- [ ] **Step 1: Write the tests.**
  - `getAnimeBatch : un seul appel pour plusieurs ids, ids absents en not_found` → AniList stub returning `data.Page.media = [KUSURIYA]` for `[195516, 999]`. `fetch` is called once. `get(195516).success` is `true`, `get(195516).show.title` is defined, and `get(999)` equals `{success:false, reason:'not_found', …}`. The request `body` contains `"ids":[195516,999]`.
  - `refreshWork ignore le cache encore frais` → `saveCachedWork('anilist', 195516, {title:'ancienne'})` and then `refreshWork('anilist', 195516)` calls `fetch` and returns the new work. A later `getWork` gets the new title back from the cache.
  - `refreshWork ne lève jamais` → `fetch` rejects (`new Error('réseau')`). The result equals `{success:false, reason:'upstream', msg: expect.any(String)}`.
- [ ] **Step 2: Run them.** `npx vitest run tests/refresh.spec.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `MEDIA_FIELDS`, `getAnimeBatch` and `refreshWork`. `getWork` keeps the same behavior (`tests/works.spec.js` stays green).
- [ ] **Step 4: Run the whole suite.** `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit.** `FEAT(nuit): rafraîchissement sans cache, AniList par paquets de 50`.

### Task 3: Event detection and actions

**Files:**
- Create: `backend/src/services/surveillance.service.js`
- Test: `backend/tests/surveillance.spec.js`

**Interfaces:**
- Consumes: Task 1 (`recordEvent`, `createEntry`, `updateEntry`).
- Produces:
  - `snapshotOf(work): {seasons: number[], nextAirsAt: string|null}`. `seasons` = `work.seasons?.map(s => s.number) ?? []`, and `nextAirsAt` = `work.nextEpisode?.value?.airsAt ?? null`.
  - `parisDay(date: Date|string): string`, `'AAAA-MM-JJ'` in `Europe/Paris` (`Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Paris'})`).
  - `detectEvents({ entries, works, snapshots, now }): PlannedEvent[]`, **pure**:
    - `entries`: the entries captured at the start of the night (statuses as they were then);
    - `works`: `Map<'source:id', work>`, **successful works only**;
    - `snapshots`: `Map` from Task 1.
    - `PlannedEvent = { userId, type, source, sourceId, ref, data, action }`, where `action` is `{kind:'add', entry}` (fields for `createEntry`), `{kind:'update', entryId, changes}` (for `updateEntry`), or `null`.
  - `applyEvents(planned): Promise<number>`: for each event, in order, `recordEvent`. If it returns `true`, run the action. Returns the number of events created. An action that hits P2002 (entry already created) is ignored.

**Detection rules** (each one only for works present in `works`):

| `type` | Condition | `source/sourceId` of the event | `ref` | `data` | `action` |
|---|---|---|---|---|---|
| `sequel` | `watched` anime entry, `work.sequels` contains S | `'anilist'`, `S.id` | `''` | `{title: S.title, fromId: entry.sourceId, added}` | if the user has no entry `(anilist, anime, S.id)`: `add {source:'anilist', sourceId:S.id, type:'anime', title:S.title, poster:null, status:'waiting', progressEpisode:0}`, `added:true`; otherwise `null`, `added:false` |
| `season` | `watched` tv entry, snapshot **exists**, `snapshot.seasons` lacks N (one event per missing N) | the entry's work | `String(N)` | `{title, season: N}` | only on the smallest new N: `update {status:'waiting', progressSeason: N-1, progressEpisode: size of N-1}`. If the size of N-1 is unknown or N = 1: `{status:'waiting', progressSeason: N, progressEpisode: 0}`. Rating and comment are not touched |
| `date_set` | `waiting` entry, snapshot exists with `nextAirsAt: null`, `snapshotOf(work).nextAirsAt` not null | the work | `parisDay(airsAt)` | `{title, airsAt, confidence: work.nextEpisode.confidence}` | `null` |
| `soon` | `waiting` entry, days between `parisDay(now)` and `parisDay(airsAt)` from 1 to 7 | the work | `parisDay(airsAt)` | same | `null` |
| `today` | `waiting` entry, same Paris day | the work | `parisDay(airsAt)` | same | `null` |

- [ ] **Step 1: Write the tests for `detectEvents`** (pure, with small hand-made works, `now = new Date('2026-12-23T03:00:00Z')`):
  - `suite d'un anime Déjà vu : ajoutée à À suivre` → watched entry 1 + work with `sequels:[{id:2, title:'S2'}]` gives one event `{type:'sequel', sourceId:2, data.added:true, action.kind:'add'}`, with `action.entry.status:'waiting'`, `progressEpisode:0`;
  - `suite déjà dans les listes : notée sans ajout` → the same user also has entry `(anilist, anime, 2)` with status `watching`: `data.added:false`, `action:null`;
  - `pas de suite pour un anime En cours ou À suivre` → the same work, entry `watching`: `[]`;
  - `première nuit : saisons TMDB sans photo → rien` → watched tv entry, no snapshot: `[]`;
  - `nouvelle saison : retour en À suivre à la fin de la saison d'avant` → snapshot `{seasons:[1,2]}`, work `seasons:[{number:1,episodes:8},{number:2,episodes:10},{number:3,episodes:0}]`. Expected: one event `{type:'season', ref:'3'}` with `action {kind:'update', changes:{status:'waiting', progressSeason:2, progressEpisode:10}}`;
  - `deux nouvelles saisons : un seul déplacement, un événement par saison` → snapshot `{seasons:[1]}`, work `seasons:[{number:1,episodes:8},{number:2,episodes:8},{number:3,episodes:0}]`: two events with refs `'2'` and `'3'`, only the `'2'` one has an action, and that action is `changes {status:'waiting', progressSeason:1, progressEpisode:8}`;
  - `taille de la saison d'avant inconnue` → snapshot `[1]`, work `seasons:[{number:2, episodes:6}]` (season 1 missing): `changes {status:'waiting', progressSeason:2, progressEpisode:0}`;
  - `date fixée, J-7 et jour J` → three waiting entries, three works:
    - snapshot `nextAirsAt:null`, now `airsAt '2026-12-30T15:00:00Z'` → `date_set` + `soon`, ref `'2026-12-30'`;
    - `airsAt '2026-12-23T15:00:00Z'` with an identical snapshot → `today` only;
    - `airsAt '2027-02-01…'` → nothing.
    - `data.confidence` is copied over (`'unconfirmed'` in one case).
  - `œuvre absente de works (en panne) : aucun événement` → watched entry + snapshot, `works` empty: `[]`.
- [ ] **Step 2: Write the tests for `applyEvents`** (test database):
  - `idempotent : deux passages, une seule entrée et un seul événement` → user + watched anime entry. Run `applyEvents(detectEvents(...))` twice. After that, there is exactly 1 waiting entry `sourceId 2`, 1 event, and the second call returned `0`;
  - `une suite retirée ne revient pas` → after the first pass, delete the added entry. A new `detectEvents` + `applyEvents` creates nothing (0, entry still missing).
- [ ] **Step 3: Run them.** `npx vitest run tests/surveillance.spec.js`. Expected: FAIL (the module does not exist).
- [ ] **Step 4: Implement** `snapshotOf`, `parisDay`, `detectEvents` and `applyEvents` per the table. Day difference: subtract the two `parisDay` values read as UTC dates (`Date.parse(day)`), divided by 86 400 000.
- [ ] **Step 5: Run the whole suite.** `npx vitest run`. Expected: all pass.
- [ ] **Step 6: Commit.** `FEAT(nuit): détection des événements et actions sur les listes`.

### Task 4: The night task (`jobs/nightly.js`)

**Files:**
- Create: `backend/src/jobs/nightly.js`, `backend/src/services/refreshAll.js` (or `refreshAll` inside `surveillance.service.js`, implementer's choice)
- Modify: `README.md` (section « Mise en ligne »: the 4:00 task replaces the 3:50 one), `docs/specs/nevermiss-suivi-sorties.md` (§3 bis)
- Test: `backend/tests/nightly.spec.js`

**Interfaces:**
- Consumes:
  - Tasks 1 to 3;
  - `getWaiting(userId)` (`watching.service.js`, unchanged), which handles the À suivre → En cours promotions;
  - `runBackup()` (`jobs/backup.js`).
- Produces:
  - `refreshAll(works, { wait }): Promise<{ works: Map<string, work>, failed: number }>`:
    - anime: in batches of 50 through `getAnimeBatch`, then `refreshWork('anilist', id, {anilistRef})` for each id that succeeded, with `await wait(2500)` between two batches (≤ 24 AniList req/min);
    - series: `refreshWork('tmdb', id)` one after the other, with `await wait(1100)` between two series (TVmaze: 2 calls per series → ≤ 20 / 11 s).

    A failure is counted in `failed` and is absent from `works`.
  - `runNightly({ now = new Date(), wait = sleep, backup = runBackup, refresh = refreshAll } = {}): Promise<{works, failed, events, promoted}>`, in this order:
    1. `await backup()`;
    2. `entries = await getAllEntries()`, the capture before the promotions;
    3. `refresh(await getFollowedWorks(), {wait})`;
    4. `snapshots = await getSnapshots()`;
    5. `events = await applyEvents(detectEvents({entries, works, snapshots, now}))`;
    6. `saveSnapshot` for each work in `works` only;
    7. promotions: for each `getUserIdsWithEntries('waiting')`, `getWaiting(userId)`. `promoted` = number of waiting entries before minus after;
    8. return the summary.

    When run directly (`import.meta.main`):
    - logs `Nuit du <parisDay> : début`, then `Nuit : <works> œuvres, <failed> en panne, <events> événements, <promoted> passages en En cours (<durée> s)`;
    - `process.exit(0)` on success, and `1` with the error otherwise.

- [ ] **Step 1: Write `tests/nightly.spec.js`.** Test database, `backup: async () => {}`, `wait: async () => {}`, and a fake `refresh` that returns a hand-made `works` map and saves each work with `saveCachedWork`, so `getWaiting` finds it without any network:
  - `jour J pour une entrée À suivre promue la même nuit` → waiting anime entry. Its work has `lastEpisode` 1 (it has started) and `nextEpisode.airsAt` on the Paris day of `now`. After `runNightly`: one `today` event exists, the entry is `watching`, and `promoted` is `1`;
  - `œuvre en panne : ni événement ni photo modifiée` → watched tv entry with snapshot `{seasons:[1]}`. The fake `refresh` returns `{works: new Map(), failed: 1}`. After the run: 0 events, the snapshot still equals `[1]`, and `failed` is `1`;
  - `relancer la nuit ne double rien` → watched anime with a sequel. `runNightly` twice: the second run returns `events: 0`, and there is exactly 1 waiting entry for the sequel.
- [ ] **Step 2: Run them.** `npx vitest run tests/nightly.spec.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `refreshAll` and `runNightly` as described in the Interfaces block.
- [ ] **Step 4: Run the whole suite.** `npx vitest run`. Expected: all pass. Then a real local run against the dev database: `node backend/src/jobs/nightly.js` with `BACKUP_DIR` pointing at the scratchpad. Expected: both log lines, exit 0, `0 événements` (demo account: the films are ignored, Breaking Bad is in Déjà vu but this is its first night and only sets the starting snapshot, Kusuriya is En cours). A second run gives `0 événements` too.
- [ ] **Step 5: Documentation.**
  - README « Mise en ligne »: the task `node /home/artisan-tech/nevermiss/backend/src/jobs/nightly.js` every day at **04:00** replaces the 3:50 backup task, because the night already includes the backup. Also note the logs in the alwaysdata tasks.
  - Spec §3 bis: livrable 2 done.
- [ ] **Step 6: Commit.** `FEAT(nuit): tâche de nuit (rafraîchissement, événements, passages)`.

### Task 5: In production (with Edouard)

- [ ] **Step 1 (Edouard):** push `main`.
- [ ] **Step 2:** `bash deploy.sh`. Expected: the `surveillance` migration is applied, then `Déployé`.
- [ ] **Step 3:** first manual night over SSH: `cd ~/nevermiss && node backend/src/jobs/nightly.js`. Expected: both log lines, exit 0. Read the numbers: works, failures, events.
- [ ] **Step 4 (Edouard):** in **Tâches planifiées**, change the 3:50 task to `node /home/artisan-tech/nevermiss/backend/src/jobs/nightly.js`, every day at **04:00**.
- [ ] **Step 5:** the next day, check the task log (works, events) and the new backup in `~/data/backups`.
