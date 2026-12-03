# Lift Log: context for Claude Code

Lift Log is a mobile-first workout checklist built as a Progressive Web App. One person uses it: the owner of this repo. It is hosted on GitHub Pages, served straight from the `main` branch, so the app is at https://thatcanadiankid.github.io/Liftlogs/app/, and they run it installed on an Android phone in dark mode. It used to be self-hosted with Caddy; see "Release and deploy". It is plain HTML, CSS and JavaScript with no framework, no bundler and no backend. Users sign in with Google, and each user's data lives in their own Google Drive's appDataFolder (see "Storage and sync"). The OAuth client ID was set on 2026-12-02 (`app/config.js`); the standalone build still runs local-only, with data in the phone's browser storage.

The app was built in a long chat session before this repo existed. This file captures everything from that session that matters. Read it fully before changing anything.

## Ground rules

1. **Don't break existing behaviour.** Everything under "Behaviour" below was asked for explicitly and tested. When a change touches it, run `python3 tests/run_all.py`. All tests must pass before you call the work done.
2. **Body-map changes must be checked visually.** The muscle library's region names don't match the anatomy it draws (details below). Never change a mapping based on region names alone. Render it, look at it, and update the expected counts in `tests/test_muscle_counts.py` on purpose.
3. **Keep user data compatible.** The shape of `S`, the Drive files (`schemaVersion` 1), the local-only key `liftlog.v1` and the backup JSON format (`{app:'liftlog', v:1, exportedAt, data:S}`) must keep loading. If a Drive file's shape changes, bump `SCHEMA` in `sync-core.js` and add a step to `MIGRATIONS`; files from a newer schema are never overwritten. Keep import working for old backups.
3a. **Storage goes through `LLStore` only, and user content goes nowhere else.** app.js reads `S`, changes it, and calls `save()`; it never touches Drive, tokens or the cache directly. Never add analytics, error reporting, logging or any other network call that could carry user content; the only hosts the app may contact are its own origin, `accounts.google.com` (the GIS script) and `www.googleapis.com` (Drive and userinfo). `test_drive.py` checks this.
3b. **Never change `googleClientId` in `app/config.js` once it's set.** User data in the appDataFolder belongs to that client ID; a different one orphans everyone's data.
4. **Bump the service-worker version with every change to `app/`.** Run `python3 tools/release.py` and commit the new `VERSION` in `app/sw.js` with the change. Pages serves the repo as-is and the service worker is cache-first, so without a new `VERSION` installed phones keep serving the old files forever.
5. **No frameworks, build tools, or CDN dependencies in `app/`.** The app must work offline once installed. Third-party code goes in `app/vendor/` with its licence, and gets added to the `FILES` list in `app/sw.js`.
6. **Look at it on a phone screen.** Check changes at 390x844 in both dark and light themes. `python3 tests/screenshots.py` writes every screen to `tests/shots/`; open the images and look before saying something looks right.
7. **Be plain and honest with the user.** Say what changed, mention any change in behaviour they didn't ask for, and say what you couldn't verify, such as anything that needs a real phone. Don't claim something works without having run it.
8. **Keep the update summary current.** Work happens on the `dev` branch, and the user releases by merging `dev` into `main` with a pull request. Every change the user will notice gets a line in the top entry of `app/updates.js` (a short title and one plain sentence, in the user's terms) in the same commit. Before adding to it, check whether that entry's `id` is already on `main` (`git show origin/main:app/updates.js`). If it is, that update has been released, so start a new entry above it with the next `id`. Never edit an entry that's on `main`. The app shows the top entry once, in a "What's new" sheet, after it updates.
9. **The user gives feedback with annotated phone screenshots.** They circle things on the body map and describe them loosely, and their messages often have typos. Ask when an annotation is ambiguous. A body-map fix always applies to both left and right sides unless they say otherwise.

## Repo layout

```
app/                      Everything the website serves. Published to GitHub Pages as-is
  index.html              Markup shell: head metas, <main id="app">, #toast, bottom <nav>, script/style tags
  styles.css              All styles. Light tokens in :root, dark tokens in :root[data-theme='dark']
  app.js                  The whole app (about 1500 lines, 10 numbered sections, see its header comment)
  updates.js              UPDATES: the "What's new" summaries, newest first (see ground rule 8)
  config.js               LL_CONFIG: googleClientId (empty = local-only; NEVER change once set) and sync timings
  sync-core.js            LLSync: pure sync logic (collections, per-key stamps, three-way merge, schema migrations)
  drive.js                LLAuth (Google Identity Services token model) and LLDrive (Drive REST v3, appDataFolder)
  store.js                LLStore: the storage interface app.js uses (Drive mode or local mode)
  vendor/body-muscles.umd.min.js   @emmorts/body-muscles 2.1.1 (Apache-2.0). Never edit
  female.js               LLFemale: reshapes the library's drawn map into the female figure (see "The body map")
  fonts/archivo-variable.woff2     Archivo variable subset, axes wght 100-900 and wdth 62-125 (OFL)
  sw.js                   Cache-first service worker. VERSION and FILES list
  manifest.webmanifest, icon-192.png, icon-512.png, apple-touch-icon.png
docs/                     README screenshots (screens-dark.png, screens-light.png, built from tests/shots/)
tools/release.py          Bumps sw.js VERSION, writes dist/lift-log-app.zip and dist/lift-log-standalone.html
tools/make_icons.py       Regenerates the three PNG icons (Pillow)
tests/                    Playwright (Python) tests and the screenshot tool. See "Testing"
reference/claude-artifact-version.html   Older variant published as a claude.ai artifact. Not maintained, see below
SETUP.md                  The user's manual Google Cloud steps (project, Drive API, consent screen, Web client, origins)
dist/                     Build output (git-ignored)
.prettierrc.json          Formatting used for app/ (npx prettier --write app/). .prettierignore keeps vendor/ out
```

## Running locally

```
python3 -m http.server 8000 --directory app     # then open http://localhost:8000
```

The service worker is skipped on `localhost` and `127.0.0.1`, so edits show up on reload. To check the service worker and offline behaviour locally, serve on `127.0.0.2` instead: browsers treat any 127.x.x.x address as secure, and the app only skips the service worker on `localhost` and `127.0.0.1`. Or check it on the live site.

Test setup, done once: `pip install -r requirements-dev.txt` then `python3 -m playwright install chromium`.

## How app.js works

- **Rendering:** each view is an HTML string built by `home()`, `planView()`, `dayView()` or `stats()`, then put into `<main id="app">` by `render()`. `render()` destroys and recreates the body-map chart each time. During a live workout, `paint()` updates the map, the Push/Pull/Legs/Core strip and the progress text in place without a full re-render.
- **Events:** one delegated `click` listener routes on `data-a` attributes (`nav, begin, resume, delsave, fin, tog, add, open, back, sel, up, down, del, addex, exp, imp, gstep, year, theme, aux, pickm, wn, logs, openlog, done, settings, pcolor, signin, signout, sync`). One `input` listener handles `data-f` fields (`s` = sets in a live workout; `name`, `sets` in the day editor; `pname` = display name in Settings). Dragging uses pointer events on `[data-drag]` handles.
- **Dialogs:** `ask(title, msg, buttons, extra)`. A button with `c:` needs a second tap and shows that text on the first tap; Discard uses this. `extra` is optional HTML above the buttons (the goal stepper), and `ask` returns the overlay so a button's `f` can read inputs from it.
- **Long press:** holding a `.ring` for 450 ms opens `goalDialog()`; moving more than 10px cancels (so the row still scrolls). The click that can follow the release is swallowed once (within 300 ms) so it can't hit the new dialog.
- **Globals:** `S` (state), `view` (`home|edit|stats`), `editDay` (0-6 or null), `editLog` (null, `'pick'` for the saved-workouts list, or the date key of the saved workout being edited; both live under `view = 'settings'`), `prevView` (where Settings' back link goes), `cur` (expanded exercise id), `dr` (drag state), `lp` (long-press state), `yearOpen` (heatmap shows the year), `chart`, `tone` (the map's colour function), `theme` (`system|light|dark`) and `VR` (paint values for the split regions, keyed by clone class).
- **Saving:** `save()` hands `S` to `LLStore.save()`. `savePlan()` also stamps `S.pm`; call it after any plan edit. Merged changes from another device arrive through `LLStore`'s `onChange`, which replaces `S` and calls `refresh()` (re-renders, but defers while an input is focused, a drag is on or a dialog is open). Script order in `index.html`: vendor library, `female.js`, `sync-core.js`, `config.js`, `drive.js`, `store.js`, `updates.js`, `app.js`.
- **Days:** day indexes are Monday = 0 to Sunday = 6 (`dow()`). Dates are local `YYYY-MM-DD` strings (`key()`).

## Storage and sync

`LLStore` (store.js) has two modes, picked at load:
- **local**: `LL_CONFIG.googleClientId` is empty, or the page is `file://` (the standalone build). `S` lives in localStorage `liftlog.v1`, no sign-in. This is how the app worked before Drive sync. The tests run in this mode: `tests/helpers.py`'s `serve()` hands out `config.js` with the client ID blanked (`local_only()`), and `run_all.py` blanks it in the standalone build it tests.
- **drive**: a client ID is set and the page is http(s). Google Drive's appDataFolder is the source of truth.

Drive mode in detail:
- **Files:** `plan.json`, `logs.json`, `goals.json`, `profile.json`, each `{app:'liftlog', schemaVersion:1, items, stamps}` in the appDataFolder (`spaces=appDataFolder`, `parents:['appDataFolder']`). `items` keys: plan days `"0".."6"`, log dates, muscle names, and the profile's `name`, `color` (0-3), `theme` and `body` (`male`/`female`). The workout in progress (`S.active`) is **not** synced: it's kept on the device only in localStorage `liftlog.active` (expendable, survives reopening, cleared on sign-out), and a save that changes nothing synced doesn't start a sync. `stamps[key]` is the time that key last changed (set by `LLSync.restamp` when `save()` sees it changed). File ids are cached after the first lookup; if two files share a name, the oldest wins; a 404 on a cached id re-creates the file.
- **Sync:** `save()` restamps and marks changed collections dirty, writes the cache, and syncs after `saveDebounceMs`. Each pass checks every collection: if Drive's `headRevisionId` differs from the cached base (or there's no base), it downloads, migrates, merges `LLSync.merge(base, local, remote)`, applies the result to `S`, and writes the merged file only if it differs from Drive; otherwise it writes local changes if dirty. Also synced on the `online` event, on returning to the app (`visibilitychange`), and every `retryMs` while offline or after a temporary error.
- **Merge strategy:** three-way per key against the last-synced copy: a one-sided change wins; both sides changed to the same value is fine; an edit beats a delete; otherwise the newer stamp wins, ties to this device. Drive has no conditional write, so a write by another device landing between the revision check and our write is still overwritten for the keys we changed (a window of one request).
- **Cache:** localStorage `liftlog.cache` holds the account (sub, email, name), local and base copies, revisions, file ids, dirty collections and the legacy flag. It's disposable: if it's gone, the app asks for sign-in and reloads from Drive. Sign-out revokes the token and deletes it; `liftlog.theme` and `liftlog.seen` (device preferences, not user content) stay.
- **Legacy migration:** at sign-in, data in `liftlog.v1` becomes the local copy (`LLSync.fromLegacy`: plan days stamped with `pm`, logs with `finishedAt`), all collections dirty, and is merged with whatever is already in Drive. `liftlog.v1` is deleted only after a sync pass ends with nothing dirty. A brand-new user (nothing in Drive, nothing on the phone) gets `sample()` uploaded.
- **Auth:** `LLAuth` uses GIS `initTokenClient` with scopes `drive.appdata openid profile email`; no client secret, no refresh token, the access token in memory only. Interactive requests use `prompt: ''`; silent renewal uses `prompt: 'none'` with `login_hint`, scheduled `renewMarginMs` before expiry and tried on app open. Browsers may block the GIS popup without a tap, so silent renewal can fail: the status becomes `reconnect` and tapping the "Sign in again" chip calls `LLStore.reconnect()`. Unsynced changes stay dirty in the cache. The GIS script is loaded from Google on demand (it can't be bundled), which is the one exception to ground rule 5.
- **Errors (`LLDrive.call`):** a 401 invalidates the token and retries once with a fresh one, then asks to reconnect; 403 `storageQuotaExceeded` is a `QuotaError` ("Drive is full", no automatic retry until the next change or a tap); other 403s (not rate limits) ask to reconnect; 429, 5xx and rate-limit 403s retry with exponential backoff and jitter up to `maxRetries`; a network failure or `requestTimeoutMs` timeout is `offline`.
- **Newer schema:** a file with `schemaVersion` above `SCHEMA` makes that collection read-only (never written) and the status an error asking to update the app.
- **Status:** `LLStore.status` is `local | syncing | synced | offline | reconnect | error`, with `LLStore.message`; `paintMe()` draws the profile button's status dot and, for `offline`/`reconnect`/`error`, the chip beside it.

## Data model (`S`, in memory; stored as described above)

```
S = {
  pm: number,                      // plan-modified timestamp (was used for cloud-sync conflict resolution)
  plan: { "0".."6": [ {id, name, muscle, aux?, sets} ] },    // 0 = Monday. Empty array = rest day
  active: null | { date:"YYYY-MM-DD", t:startMs, paused?:true,
                   items:[ {id, name, muscle, aux, sets, done} ] }, // the workout in progress
  logs: { "YYYY-MM-DD": { date, week:"YYYY-MM-DD" (that week's Monday), weekday:0-6,
                          startedAt, finishedAt, exercises:[{name,muscle,aux,sets,done}],
                          setsByMuscle:{ Chest:8, Triceps:1.5, ... } } },  // only finished (saved) workouts
  goals: { Chest: 12, ... },       // weekly set goal per muscle; missing = GOAL (10). Added with Stats
  profile: { name?, color?, theme?, body? } // display name (max 40), avatar colour 0-3 (default 1, blue),
                                   // 'system'|'light'|'dark', body map 'male'|'female' (default male)
}
```

- A fresh install seeds a sample plan (Mon/Wed/Fri). `fixState()` runs on load and after import: it makes sure plan keys 0-6 exist and that `goals` and `profile` are objects, so saves and backups from before Stats still load. `goal(m)` reads a goal with the default.
- If `active.date` isn't today when the app loads, the workout is finished quietly: it's saved if anything was ticked, otherwise dropped.
- **Auxiliary muscles** (requested 2026-11-30): `muscle` is the exercise's main muscle, and the optional `aux` array lists auxiliary muscles (never the main one; `auxOf(x)` reads it safely, so older data without `aux` works). `muscleSets(items)` gives the main muscle the full sets and each auxiliary muscle `AUX` (0.5) of them: the user's example is 3 sets of close-grip bench = 3 Chest, 1.5 Front Delt, 1.5 Triceps. `setsByMuscle` is saved that way, so it can hold halves. Counts of sets *done* (the "Saved for today" banner, the Stats summary line, the heatmap shading) use `logSets()`, which sums real sets from `exercises`, not `setsByMuscle`. The Push/Pull/Legs/Core strip and the plan mix bar count the main muscle only. The Today map shows auxiliary muscles in a muted shade (details under "Today's colours").
- `muscle` is one of the 19 names in `M`: Chest, Front Delt, Lateral Delt, Rear Delt, Biceps, Triceps, Forearms, Abs, Obliques, Traps, Upper Back, Lats, Lower Back, Glutes, Quads, Adductors, Abductors, Hamstrings, Calves. Abductors was added on 2026-12-01; adding a muscle needs no migration (its goal defaults to 10).
- Stats reads `logs` by date key (`thisWeek()` compares `monday()` of each date), not the stored `week` field.

## Behaviour (all requested by the user; keep it)

**Navigation:** a floating pill dock at the bottom with Edit (pencil, left), Today (barbell, centre) and Stats (bars, right). The active tab gets a chalk-coloured capsule.

**Today screen**
- The heading is the weekday name with the date below. Then come the body map (front and back), the Push/Pull/Legs/Core progress strip (done sets out of planned, per group; only groups present that day appear), and the checklist. Each row has a sets number in a coloured ring on the left (editable during the workout), the name and main muscle with a group-colour dot (plus "+ auxiliary muscles" if any), and a round check button on the right that stamps in when ticked.
- **Before starting:** the content is greyed out and locked, with a big "Begin workout" button. Tapping it opens a confirm dialog with Cancel and Begin.
- **During a workout:** ticking exercises colours their main muscles on the map in their group colour, and 4 or more sets gives the stronger shade. Auxiliary muscles light up in a muted shade of their group colour (see "Today's colours" under the body map). The button becomes "Finish workout", which opens a dialog: Save, Pause, Discard (second tap: "Tap again to discard"), Cancel.
- **Save:** writes `logs[today]` and shows the toast "Workout saved". The banner "Saved for today: N sets logged" appears with a Delete button. A saved workout can't be resumed. Delete (with confirm) removes today's log so a new workout can begin.
- **Pause:** keeps the ticks, shows the banner "Workout paused. Your progress is kept." and a "Resume workout" button.
- **Discard:** drops the workout and also deletes any saved log for today, so the Saved banner goes away.
- **Rest day** (empty plan for today): a sleepy blue plate illustration with floating Zs, plus one of five rotating light-hearted messages. There is no button.

**Google sign-in and sync** (requested 2026-12-02; Drive mode only, see "Storage and sync"):
- **Sign-in screen** (`gate()`, the first-run screen) whenever nobody is signed in on this device, existing users included: only the plate-coloured barbell, "Lift Log" and a "Continue with Google" button (Google's G). The user asked for it minimal, with no privacy copy ("I don't care to advertise") and no notice about moving data; present it as signing in, not as linking Google Drive. The dock and profile button are hidden. A cancelled or failed sign-in shows a red line under the button.
- **Profile button** (`#me`) at the top right of every screen except Settings (it scrolls with the page so it never covers content): the avatar, i.e. the display name's initial (or a person icon) on the chosen plate colour. Tapping it opens Settings. In Drive mode a small dot shows the state: green saved, blue blinking saving, grey offline, red error, yellow sign in again. Only problems get a chip to its left (`#sync`): Offline, "Sign in again" (tap: `LLStore.reconnect()`) or "Not saved" (tap: shows the detail and retries). Wording always talks about the account, never Drive.
- **Sign out** is at the bottom of Settings. Signing out with unsynced changes says so and needs a second tap.
- **Body map question** (requested 2026-12-03): after signing in, if the profile has no `body` yet (on any device), a bottom sheet asks "Which body should the map show?" with two tiles (a small front view of each, Male / Female) and "You can change it any time in Settings." It can't be dismissed without picking. The user first asked for the female body to be picked from the Google account's gender; that needs the sensitive People API scope `user.gender.read`, so they chose this question instead. Local-only mode never asks (default male, Settings switch).
- After signing in (and the body question, if any), an existing user (data on the phone) sees the "What's new" sheet as usual; a brand-new user doesn't.

**What's new** (requested 2026-12-01): when the app runs with a top `UPDATES` entry it hasn't shown on this device, it slides up a bottom sheet titled "What's new" with that entry's items (coloured dot, bold title, one-line description) and a "Got it" button. "Got it" or tapping outside closes it and stores the entry's `id` in localStorage `liftlog.seen` (per device, outside `S` and backups). A fresh install (nothing saved under `liftlog.v1`) doesn't get the sheet; it just records the id. The "What's new" row in Settings (under About) reopens it.

**Toasts:** centred on screen, with a pop-in animation, gone after about 2.2 seconds.

**Edit plan**
- Seven day cards; today's card has a "Today" tag.
- Filled days have a dotted drag handle, the exercise names, a Push/Pull/Legs/Core mix bar, and an Edit button.
- Rest days are dashed and striped, with an "Add workout" button.
- **Drag a filled day onto a rest day to move it, or onto another filled day to swap the two** (swap requested 2026-12-01; dropping on a filled day used to do nothing). The animation was specifically requested as a pick-up and put-down:
  - On pick-up, the card lifts and scales up with a deeper shadow, and its slot becomes a dashed empty placeholder.
  - While dragging, the card tilts with horizontal movement, rest days pulse softly, and the hovered day (rest or filled) gets a solid outline and a glow. On Android, it vibrates on pick-up, on hover and on drop.
  - On drop, the card slides into its new slot and settles flat, the target day plays a bounce with a ring flash, and the toast "Moved to Tuesday" (or whichever day) appears. On a swap, the other workout's card slides into the dragged card's old slot at the same time (`.swapping`), both days bounce, and the toast reads "Swapped Monday and Wednesday". Dropping on nothing glides the card back.
- **Day editor:** opened with Edit or Add workout. There's a back link to all days, and the exercises are listed with numbered discs in their group colour; collapsed rows read "Chest + Front Delt, Triceps, 4 sets". Tapping one expands it to the main muscle, Name, Auxiliary muscles (toggle chips for the other 18 muscles in group order, "count as half a set"), Default sets, and Up / Down / Delete. Picking an auxiliary muscle as the main one removes it from the auxiliary list. **The main muscle is "front and center"** (requested 2026-11-30, and the user asked that it not look like the auxiliary chips): a large button at the top of the open exercise, tinted in the group colour, with a weight-plate disc (`PLATE`), "Main muscle", the name in wide heavy type, a group pill and a chevron. It opens `pickMain()`, a bottom sheet titled "Main muscle" with 19 large tiles (plate disc + name) in two columns under Push/Pull/Legs/Core headings; the current one is filled with its group colour and ticked. Tapping a tile saves and closes; tapping outside closes. "Add exercise" adds a new one and focuses its name. Exercises with an empty name are removed when you leave the day.
- **Settings** (requested 2026-12-02, replacing the Advanced settings section that sat at the bottom of Edit plan): `view = 'settings'`, opened by the profile button, with a "Back" link to the previous view (`prevView`); no dock tab is highlighted. Top to bottom: the profile card (large avatar, display name or "You", the Google email or "Saved on this phone", and in Drive mode the save state `#syncmsg`); **Display name** (text field, placeholder the Google name, max 40); **Colour** (four plate swatches, the chosen one ticked); **Appearance** (the theme picker, then **Body map**: Male / Female); **Workouts** ("Edit a saved workout" row, then Backup & restore); **About** ("What's new" row); Sign out (Drive mode). The display name, colour, theme and body map are the **profile**, in `S.profile` and synced with the account.
- **Edit a saved workout** (requested 2026-12-01; the user's workout from before auxiliary muscles existed needed them added): "Edit a saved workout" (in Settings) opens `logsView()` (back link "Settings"), every saved workout newest first (day-of-month disc, date, the done exercises, real set total). Tapping one opens the same day editor as a plan day (`dayView()` with `editLog` set to the date key): heading is the weekday with "Saved workout, <date>" below, back link "Saved workouts", and each open exercise also has a Done toggle ("Done: counts in your stats" / "Not done: left out of your stats"); "Sets" replaces "Default sets"; exercises that weren't done are faded and say "not done". Added exercises count as done. Every edit recomputes that log's `setsByMuscle` (`saveCur()`), so Stats follows. The plan is never touched. `curList()`/`setList()`/`saveCur()` make the editor work on either a plan day or a log.
- **Backup & restore:** a collapsible row in Settings, under Workouts (it was at the bottom of Edit plan, then briefly in an Advanced settings section, until Settings existed). Export uses the Web Share sheet if available, otherwise downloads `lift-log-backup-YYYY-MM-DD.json`. Import asks for confirmation, then replaces all data. The user once asked for this to be "more discreet". The redesign then made it so faint they thought it was gone, so it's now a clear but quiet full-width row. Keep it findable.

**Stats** (requested 2026-11-30): this week means Monday to Sunday of the current week, and only saved logs count (an active or paused workout doesn't).
- **Body map** at the top, all in one colour (chalk: `--ink`), brightness by sets relative to each muscle's goal: `statsState()` gives intensity `ceil(10 * sets / goal)` (1-10), and `glow(i)` mixes `--ink` into `--mus` from 14% to 90%. Fully lit = goal met. The line under it gives the week's sets and workouts.
- **Sets per muscle:** a horizontally scrolling row of rings, one per muscle, in `M` order grouped Push/Pull/Legs/Core and in group colours. Each shows `sets/goal`, its edge fills towards the goal (SVG circle, `pathLength=100`, fills in on open), and gets a tick badge once the goal is met. **Hold a ring to edit its goal** (dialog with − / number / +, 1 to 50; default 10). A short tap shows the toast "Hold a muscle to change its goal".
- **Heatmap:** this month's calendar (Monday first), each day shaded in four chalk steps by that day's sets (under 10, 10-19, 20-29, 30+), today outlined, future days faded. Tapping it reveals the year as one GitHub-style grid (`yearGrid()`): a column per week (Monday on top, M/W/F labels, a month label above the week holding each month's 1st), cut into two bands of consecutive weeks so it fits 390px. The user asked for it not to be split per month. Tapping again goes back. The user's words: "a heatmap that shows the days you've logged this month. When clicked, it reveals the year."
- The user chose: brightness relative to the goal (not a fixed count), default goal 10 sets.

**Theme:** a System / Light / Dark picker in Settings, under Appearance (requested 2026-11-30; System is the default and follows the phone). The choice is part of the profile (`S.profile.theme`), so it syncs with the account, and it's mirrored in localStorage key `liftlog.theme` so a small script in `index.html`'s head can set `data-theme="dark|light"` on `<html>` before the first paint. `setTheme()`/`applyTheme()` in `app.js` apply it, follow OS changes while on System, and set both `theme-color` metas to the background in use. A theme chosen on another device arrives through `onChange`. In `styles.css`, light tokens are on `:root` and dark tokens on `:root[data-theme='dark']`. The status bar matches the backgrounds (#161a23 dark, #eceef3 light); the user specifically complained about "jarring blue" status bars in an earlier version, so keep them matched. The manifest's single splash colour is the dark one.

## Design system ("plate rack")

The concept: Olympic weight-plate colours code the muscle groups, and that coding runs through the whole UI.

- **Group colours** (`--c0` to `--c3`, each with an `--on0` to `--on3` text colour):
  - Push red: #f2575d dark, #dd3342 light
  - Pull blue: #5b8dff dark, #2c5fee light
  - Legs yellow: #f5b83d dark, #d89200 light
  - Core green: #3cc68a dark, #119c68 light
- **Neutrals:** `--bg --s1 --s2` (surfaces), `--ink --mut` (text), `--line`, `--body --mus` (body-map silhouette and resting muscle).
  - Dark values: #161a23, #1f2431, #2a3142, #eef0f6, #8f98ad, #2c3446, #262d3d, #343d53.
  - The CTA and the active dock capsule are chalk white in dark mode and near-black in light mode (`--cta`, `--on-cta`).
- **Groups:** `GN = ['Push','Pull','Legs','Core']` and the `GRP` map from muscle to group.
  - Push: Chest, Front Delt, Lateral Delt, Triceps.
  - Pull: Rear Delt, Biceps, Forearms, Traps, Upper Back, Lats, Lower Back. The user moved Lower Back to Pull.
  - Legs: Glutes, Quads, Adductors, Abductors, Hamstrings, Calves.
  - Core: Abs, Obliques.
- **Group-colour helpers:** `gi(m)` returns a muscle's group, `gs(m)` gives the inline style (`--g`, `--on`) for an element. `MG` is the 19 muscles in Push/Pull/Legs/Core order.
- **Type:** Archivo variable for everything. Headings and numerals use `font-stretch:125%` and weight 800 (wide and heavy), and body text uses normal width. Use sentence case, no all-caps labels, and no emoji in the interface (the original emoji were replaced with SVG illustrations).
- **Shapes:** large radii (cards 22-26px, stage 32px, pills), no stacks of identical shadowed cards, and SVG icons drawn inline in `app.js` (the `I`, `CK`, `GRIP`, `SLEEP`, `BARS` constants).
- **Motion:** only in response to the user's actions (stamp on tick, dialog pop, drag, toast), apart from the rest-day Zs. `prefers-reduced-motion` turns all of it off. `:focus-visible` outlines are kept.
- **Avoid:** neon accents, cream backgrounds with serif fonts, all-caps micro-labels, and generic card-kit look.

## The body map (the fiddly part)

The map uses `BodyChart` from `@emmorts/body-muscles` 2.1.1, created in `mount()` with `view: ViewSide.BOTH`, `interactive: false`, `intensityColor: tone` (`heat` on Today, `glow` on Stats), and front/back labels. The state is `{ '<region>-left': {intensity, selected:true}, ... }`; intensities must be whole numbers 0-10 (the library throws otherwise). `selected:true` gives the lit glow.

- **Today's colours:** each lit muscle gets its group colour in one of three `SHADE`s: strong (`var(--cN)`, a main muscle with 4+ sets, counting its own sets plus half of any sets where it's auxiliary), light (62% mixed into `--mus`, a main muscle under 4) or muted (32%, a muscle that's only auxiliary so far; drawn without the lit outline/glow, `selected:false`). A muscle that's main in any ticked exercise shows as main, even if another exercise lists it as auxiliary (the user's example: Traps muted from rows, then full colour once shrugs are ticked, and muted again if the shrugs are unticked). In a region shared by two muscles, main beats auxiliary, then most sets win (`regionState`'s `rank`). The library takes intensities 1-10 only and 4 groups x 3 shades is 12, so `bodyState()` hands out codes per render to the (group, shade) pairs on screen (`PAL`), and `heat(i)` looks them up; the library recolours every region on each update, so this is safe. If more than 10 pairs are needed at once, muted falls back to light.
- **Two maps, one builder:** `regionState(totals, code)` turns `{muscle: sets}` into library state (adding `-left`/`-right`) and fills `VR`. Today uses `bodyState()` (ticked items, `PAL`/`heat`), Stats uses `statsState()` (this week, `glow`). `mount()` picks by `view` and sets `tone`, which `paintSplits()` also uses.
- **`RG`** maps each app muscle to library region base names, and `regionState()` adds `-left`/`-right`. `CENTRAL = ['spine','nape']` have no sides. Names starting with `@` are virtual regions made by splitting (below).
- **Region names don't match the anatomy drawn.** Every entry in `RG` was settled by rendering regions one at a time and by the user's annotated screenshots. The surprising ones, which are correct:
  - Rear Delt = `deltoid-rear` + `lats-upper` (the visible rear-delt "wing" is drawn as lats-upper).
  - Traps = `traps-upper` + `shoulder-front` (`shoulder-front` is the front view of the upper trap).
  - Upper Back = `traps-mid` + `traps-lower`.
  - Lats = `lats-mid` + `lats-lower`.
  - Quads = `quads` (minus the abductor strip) + `adductors` (the inner quad strips) + `@kp` (kneecaps).
  - Abductors = `@ab`: the upper outer strip at the top of each thigh in the front view, split out of `quads` (the user circled it on 2026-12-01).
  - Adductors = `hip-flexor` (the inner-thigh triangles).
  - Calves = the gastrocnemius regions + `calves-soleus` + `tibialis-anterior` + `knee` (the two thin slivers beside each kneecap).
  - Triceps = `triceps-long` + `triceps-lateral` + `@ts` (the thin outer arm sliver in the front view) + `elbow`.
  - Lower Back = `lower-back-erectors` + `lower-back-ql` + `spine`.
  - Abs = `abs-lower` (the lower strips) + `@ua` + `@ma` (the top and middle rows of ab blocks, split out of other regions; see below).
  - Obliques = `abs-upper` (really the big lower side piece) + the side pieces left in `serratus-anterior` and `obliques` after the split. Settled from the user's annotated screenshots on 2026-11-30: Abs is the whole centre column, Obliques the strip down each side from under the chest to the waist. Before that, Obliques lit the upper ab blocks and Abs lit the lower abs plus the lower side pieces.
  - Not used anywhere: `nape`, `head`, hands, feet and similar.
- **Split regions:** some library regions are one SVG path made of several shapes that belong to different muscles. The `SPLITS` table lists them, and `splitRegions()` (called from `mount()`) splits each `<region>-left/-right` path at runtime: it splits the library's path on `/(?=M\s)/`, finds the rendered path whose `d` equals it (skipping silhouette copies), keeps the other shapes on it, and inserts a clone after it holding the shapes numbered in `take` with class `cls`:
  - `shoulder-side` (2 shapes): the outer one stays Lateral Delt; the inner clone `.fd` becomes Front Delt (`@fd`).
  - `knee` (3 shapes): the kneecap triangle clone `.kp` becomes part of Quads (`@kp`); the two side slivers stay `knee`, which counts as Calves.
  - `biceps` (3 shapes): the thin outer sliver clone `.ts` becomes part of Triceps (`@ts`); the other two stay Biceps.
  - `serratus-anterior` (4 shapes): shape 0, the top pair of ab blocks, clone `.ua` becomes part of Abs (`@ua`); shapes 1-3, the upper side pieces, stay and count as Obliques.
  - `quads` (3 shapes): shape 1, the upper outer strip at the hip, clone `.ab` becomes Abductors (`@ab`); shapes 0 and 2 stay Quads.
  - `obliques` (3 shapes): shapes 0 and 1, the middle two rows of ab blocks, clone `.ma` becomes part of Abs (`@ma`); shape 2, a side piece, stays and counts as Obliques.
  - `bodyState()` totals the `@` regions like any other region and stores their colour codes in `VR`. `paintSplits()` paints the clones from `VR`. It has to set the "selected" stroke and filter itself, because the library doesn't manage the clones.
  - **Recipe for a new split:** render the region's shapes one at a time to see which is which, add a row to `SPLITS`, put `'@<cls>'` in the right `RG` entry, then update `test_splits.py` and `EXPECTED` in `test_muscle_counts.py`.
- **Female figure** (added 2026-12-03, `app/female.js`, from a Muscle Map page another Claude instance made for the user; an earlier hand-drawn map of our own, male and female, was tried the same day and undone because the user didn't like it): when `S.profile.body` is `'female'`, `mount()` calls `LLFemale.reshape(svg)` after `splitRegions()`. It only rewrites path coordinates: each shape (one `M ...` piece of a library region) is looked up in `MUSCLE_DEFS` and moved (torso narrowed or widened by height, a rounded chest and glutes, arms thinner and swung out from the shoulder), the front `head` and `face` are replaced (rounded hairline, pointed chin), a hair bun is added to each view (`path.hair`, styled like the head) and the viewBox grows upward to fit it. Classes, styles and the split clones are untouched, so `RG`, `SPLITS`, the colours and `EXPECTED` are the same for both bodies. The library never rewrites `d` after building the map, which is what makes this safe; re-check that if the library is ever upgraded. `figure()` draws the question's small front-view tiles.
- **Library quirks:**
  - In non-interactive mode, region paths have no ids or data attributes, only `d`, `style`, `class` and `fill`.
  - Every region path also exists as a silhouette copy (its style includes `bm-background-fill`). Always filter those out.
  - The library caches the styles it writes, so a manual style edit on a library-controlled path sticks until the library's value for that region changes.
  - SVG viewBox units are small (the figure is about 30 units wide), so pixel values in strokes and drop-shadows are magnified about 12 times; that's why the CSS uses values like `.2px`.
  - The "Front"/"Back" label divs have inline monospace, uppercase and blur styles, which `styles.css` overrides with `!important` (`.bm div[style*="uppercase"]`).
- **Debugging a region:** in the browser console, `BodyMuscles.MUSCLE_DEFS` lists every region with its `view` and `path`. Rendering each candidate in a loud colour and looking is the reliable way to find what is where.

## Testing

```
python3 tests/run_all.py                 # every test, against app/ and against the single-file standalone build
python3 tests/test_muscle_counts.py      # lit shapes per muscle, male and female (--shots saves each map to tests/shots/)
python3 tests/test_splits.py             # Front/Lateral Delt, kneecap, triceps-sliver, ab-block and abductor splits
python3 tests/test_female.py             # female figure: reshaped in place, splits kept, lights the same, Settings switch
python3 tests/test_flows.py              # begin/pause/resume/discard/save/delete-save, legend, stale workout,
                                         # drag, day editor, backup export/import, stats, rest day
python3 tests/test_stats.py              # this week's totals, goal rings, hold to edit a goal, heatmap and year,
                                         # goals in backups and in data saved before goals existed
python3 tests/test_aux.py                # auxiliary muscles: editor chips, Today row and map, half sets in logs and Stats
python3 tests/test_editlog.py            # Settings (order, profile name and colour), editing a saved workout (aux, sets, done, add/delete, stats recomputed)
python3 tests/test_sync_core.py          # merge cases, conflicts, restamp, schema migrations, legacy conversion (pure logic)
python3 tests/test_drive.py              # Drive sync end to end against tests/fake_google.py: sign-in, legacy migration,
                                         # debounce, cached ids, multi-device merge, token renewal/Reconnect, 401/429/5xx,
                                         # full Drive, offline, newer schema, cache wiped, new user, sign-out, hosts contacted
python3 tests/test_updates.py            # "What's new": shown once per summary, not on a fresh install, reopen link
python3 tests/test_update.py             # service worker updates: found on return to the app, reload now or when backgrounded
python3 tests/screenshots.py             # dark+light phone screenshots of every screen + contact sheets
```

- Tests never use the real client ID: `serve()` blanks it (local mode), and `test_drive.py` routes `config.js` (to a test client ID and short timings), the GIS script and `www.googleapis.com` to `tests/fake_google.py`, so it never touches the network. It runs against `app/` only.
- Each test serves the folder itself on a free port and drives headless Chromium at 390x844. Plans are seeded relative to today's weekday, so the tests pass on any day.
- **How "lit" is measured:** a shape counts as lit when its computed fill differs from the most common fill among non-silhouette paths.
- `EXPECTED` in `test_muscle_counts.py` is the baseline that was checked by eye. Change it only on purpose, together with a mapping change you have looked at.

## Release and deploy

The app is hosted on GitHub Pages from the `main` branch (Settings → Pages → Source: Deploy from a branch, `main`, `/ (root)`). The repo `ThatCanadiankid/Liftlogs` is public. The app is at https://thatcanadiankid.github.io/Liftlogs/app/; the repo root shows the README. The user chose this over a GitHub Actions deploy, and the Actions workflow was removed.

1. Run `python3 tests/run_all.py` (all must pass) and `python3 tests/screenshots.py` (look at the images).
2. Run `python3 tools/release.py`. It bumps `VERSION` in `app/sw.js` (for example `liftlog-v13` to `liftlog-v14`), then writes `dist/lift-log-app.zip` (the contents of `app/`) and `dist/lift-log-standalone.html` (everything inlined into one file). Commit the bumped `sw.js` with the change. `--no-bump` builds `dist/` only.
3. The user opens a pull request from `dev` into `main` and merges it when they're happy with it; that's the release. Pages publishes it within about a minute ("pages build and deployment" on the Actions tab).
4. Installed phones pick it up by themselves (see "Updates on the phone" below); there's no need to open the app twice any more. A new icon may need the app to be removed and reinstalled. Data is never affected, as long as the origin and path stay the same.
5. If you add a file to `app/`, add it to `FILES` in `sw.js`. If any listed file is missing, the service worker install fails and phones silently keep the old version.

**Updates on the phone** (requested 2026-12-03: installed phones "often won't catch" an update): an installed PWA is usually resumed from the background, not loaded, and the browser only checks `sw.js` on a page load; even then the new worker only served the *next* open. `keepUpdated()` (end of `app.js`) registers `sw.js` with `updateViaCache: 'none'`, calls `reg.update()` on every return to the app (`visibilitychange`) and on `online`, and when the new worker takes over (`controllerchange`; `sw.js` skips waiting and claims) reloads the page once: at once if nothing is in progress (no dialog or sheet `.ov`, no drag, no focused input), otherwise as soon as the app goes to the background. It never reloads on the very first install. Checking GitHub itself was considered and rejected: `sw.js` on the site already *is* what's on `main` once Pages has published (the repo can be a minute ahead of the site), and the app may only contact its own origin and Google (ground rule 3a). `tests/test_update.py` serves a copy of `app/` on 127.0.0.2 so the worker runs, publishes fake releases into it and checks all of this.

**Pages specifics:**
- Pages sends `Cache-Control: max-age=600`, so `sw.js` installs with `cache: 'reload'` requests to skip the browser's HTTP cache. Without that, a phone that updated within 10 minutes of a deploy could store the old `app.js` under the new version and stay stuck until the next deploy (this was reproduced, then fixed).
- All paths in `app/` must stay relative (`styles.css`, not `/styles.css`), because the site lives under `/Liftlogs/app/`.
- Every Pages site under `thatcanadiankid.github.io` shares one origin, so they share localStorage. Lift Log only uses `liftlog.*` keys.

**History of hosting:** before this repo, the app was self-hosted with Caddy as a single inlined `index.html` (like today's `dist/lift-log-standalone.html`), with service-worker versions up to `liftlog-v12`. This repo's first version is `liftlog-v13`. Moving to GitHub Pages changed the origin, so data didn't carry over by itself (export a backup from the old address, import it on Pages).

The standalone single file is the fallback for running without a website: it can be opened straight from Android's Files app in Chrome. Storage there is less reliable, so the user should export backups often.

## reference/claude-artifact-version.html

This is an earlier variant of the same app, published as a claude.ai artifact. It loads the library from jsDelivr and Archivo from Google Fonts, and has no PWA tags and no backup UI. It syncs data to the artifact's `db`/`user` capabilities: collection `data/users/<id>`, with docs `plan` and `log-<date>`, and the newest `pm` wins for the plan. It can only be published from claude.ai, not from here. It's kept only as a reference snapshot (it matches this repo's behaviour as of 2026-11-30). Don't update it unless the user asks.

## Change history (why things are the way they are)

1. **First build:** the checklist, nav, Begin, body diagram, rest-day message, plan editor with drag between days, empty Stats, and logs for future stats. The first hand-drawn body diagram looked "uncanny", so it was replaced with `@emmorts/body-muscles`.
2. **Bug fixes:** dragging showed a "moved" toast but didn't move anything, because objects loaded from the database weren't editable (fixed with a deep clone). Discard left the "Saved for today" banner up (fixed: discard deletes today's log).
3. **Popups and banners:** popups were added to Begin and Finish (Save / Pause / Discard / Cancel). A saved workout can't be resumed. Toasts moved to the centre of the screen with an animation. A Delete-today's-save button was added.
4. **Standalone offline PWA:** the app became a standalone offline PWA with discreet backup and restore and persistent-storage requests, self-hosted through Caddy. Status-bar colours were matched to the backgrounds.
5. **Muscle list:** Adductors, Upper Back and Obliques were added to the muscle list. Several rounds of body-map fixes followed, driven by the user's annotated screenshots: Adductors were lighting the quads, Traps were lighting the ears and neck, the rear-delt wing was missing, Upper Back and Lats were wrongly lighting the rear delt, and the inner quads were missing. Then the Front/Lateral delt split.
6. **Visual redesign ("plate rack"):** Push/Pull/Legs/Core colours, Archivo, the floating dock, the stage panel, the legend strip, the new icon, and SVG illustrations in place of emoji. A regression made the backup control nearly invisible; it was restored as a clear row. The drag animation was rebuilt as a pick-up and put-down.
7. **Further muscle changes:** Lower Back moved to Pull. Kneecaps were tied to Quads and the knee slivers to Calves. The elbow and the thin outer arm sliver were tied to Triceps.
8. **Repo restructure:** the code was split into readable files (`index.html`, `styles.css`, `app.js`, `vendor/`, `fonts/`) with a release script and a test suite, ready for Claude Code.
9. **GitHub Pages:** hosting moved from Caddy to GitHub Pages (first through an Actions workflow, then, by the user's choice, straight from the `main` branch with the app under `/app/`). A cleanup pass merged the three split functions into the `SPLITS` table, removed the artifact variant's cloud-sync leftovers and tidied the CSS with no visual change. `sw.js` now skips the HTTP cache when installing.
10. **Stats page:** the body map of this week's sets in one colour, the goal rings with hold-to-edit goals (new `goals` field), and the month heatmap that expands to the year. `regionState()` now builds the map state for both Today and Stats.
11. **Theme picker:** System / Light / Dark on Edit plan; the app previously only followed the phone.
12. **Auxiliary muscles:** an exercise can list auxiliary muscles besides its main one; they count as half its sets in stats.
13. **Muted auxiliary muscles and the main-muscle picker:** on Today, auxiliary muscles light in a muted shade and switch to full colour if they're also a ticked main muscle. The main-muscle dropdown became a large button that opens a sheet of tiles. (A version where auxiliary muscles didn't light at all was tried and undone at the user's request.)
14. **Abs and Obliques remapped** from the user's annotated screenshots: the ab blocks are split out of `serratus-anterior` and `obliques` (`SPLITS` now takes several shapes per region).
15. **Swap days by dragging:** dropping a workout on another workout day swaps them.
16. **Abductors** added as a 19th muscle (Legs), mapped to the upper outer thigh strip split out of `quads`.
17. **"What's new" sheet and the `dev` branch:** `app/updates.js` holds update summaries; the app shows the newest once after updating. Development moved to the `dev` branch.
18. **Advanced settings and saved-workout editing:** theme and backup moved into an Advanced settings section on Edit plan, which also let you edit a saved workout with the same editor as a plan day.
19. **Google Drive storage:** sign in with Google; data lives in the user's Drive appDataFolder as JSON files with schemaVersion, merged per key across devices, with a disposable local cache, sign-out, and a one-time move of data saved on the phone. Local-only mode remains when no client ID is set.
20. **Settings and the profile:** a Settings page (from a profile button, top right) replaced Advanced settings; display name, colour and theme form a profile synced with the account; the workout in progress stays on the phone; the sign-in screen became minimal, and all wording talks about the account, not Drive.

21. **Female body map:** `female.js` reshapes the library's figure into a female one; the profile's `body` picks it, asked once after first sign-in and switchable in Settings. (A fully hand-drawn map tried just before was undone.)
22. **Updates without opening twice:** the app checks for a new version whenever it comes back to the screen and reloads into it (`keepUpdated()`).

## Ideas the user may ask for next (not built)

- **More stats:** past weeks (swipe back a week), trends over time, streaks, per-group totals.
- **Per-set logging:** weight and reps per set, which would need a data-model migration.
- Exercise history and personal records.
- Rest timer.
- Exercise library or autocomplete.
