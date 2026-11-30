# Lift Log: context for Claude Code

Lift Log is a mobile-first workout checklist built as a Progressive Web App. One person uses it: the owner of this repo. It is hosted on GitHub Pages at https://thatcanadiankid.github.io/Liftlogs/ (published from `app/` by a workflow), and they run it installed on an Android phone in dark mode. It used to be self-hosted with Caddy; see "Release and deploy". It is plain HTML, CSS and JavaScript with no framework, no bundler and no backend. All data lives in the phone's browser storage.

The app was built in a long chat session before this repo existed. This file captures everything from that session that matters. Read it fully before changing anything.

## Ground rules

1. **Don't break existing behaviour.** Everything under "Behaviour" below was asked for explicitly and tested. When a change touches it, run `python3 tests/run_all.py`. All tests must pass before you call the work done.
2. **Body-map changes must be checked visually.** The muscle library's region names don't match the anatomy it draws (details below). Never change a mapping based on region names alone. Render it, look at it, and update the expected counts in `tests/test_muscle_counts.py` on purpose.
3. **Keep user data compatible.** The localStorage key `liftlog.v1`, the shape of `S`, and the backup JSON format (`{app:'liftlog', v:1, exportedAt, data:S}`) must keep loading. If you must change the shape, write a migration that runs on load, and keep import working for old backups.
4. **Every release needs a new service-worker version.** The service worker is cache-first, so without a new `VERSION` installed phones keep serving the old files forever. The Pages workflow guarantees this by appending the commit hash to `VERSION` in the published copy; `tools/release.py` bumps the number itself in the repo. Keep the stamp step in the workflow working.
5. **No frameworks, build tools, or CDN dependencies in `app/`.** The app must work offline once installed. Third-party code goes in `app/vendor/` with its licence, and gets added to the `FILES` list in `app/sw.js`.
6. **Look at it on a phone screen.** Check changes at 390x844 in both dark and light themes. `python3 tests/screenshots.py` writes every screen to `tests/shots/`; open the images and look before saying something looks right.
7. **Be plain and honest with the user.** Say what changed, mention any change in behaviour they didn't ask for, and say what you couldn't verify, such as anything that needs a real phone. Don't claim something works without having run it.
8. **The user gives feedback with annotated phone screenshots.** They circle things on the body map and describe them loosely, and their messages often have typos. Ask when an annotation is ambiguous. A body-map fix always applies to both left and right sides unless they say otherwise.

## Repo layout

```
app/                      Everything the website serves. Published to GitHub Pages as-is
  index.html              Markup shell: head metas, <main id="app">, #toast, bottom <nav>, script/style tags
  styles.css              All styles. Light tokens in :root, dark tokens in a prefers-color-scheme block
  app.js                  The whole app (about 900 lines, 10 numbered sections, see its header comment)
  vendor/body-muscles.umd.min.js   @emmorts/body-muscles 2.1.1 (Apache-2.0). Never edit
  fonts/archivo-variable.woff2     Archivo variable subset, axes wght 100-900 and wdth 62-125 (OFL)
  sw.js                   Cache-first service worker. VERSION and FILES list
  manifest.webmanifest, icon-192.png, icon-512.png, apple-touch-icon.png
docs/                     README screenshots (screens-dark.png, screens-light.png, built from tests/shots/)
tools/release.py          Bumps sw.js VERSION, writes dist/lift-log-app.zip and dist/lift-log-standalone.html
tools/make_icons.py       Regenerates the three PNG icons (Pillow)
tests/                    Playwright (Python) tests and the screenshot tool. See "Testing"
reference/claude-artifact-version.html   Older variant published as a claude.ai artifact. Not maintained, see below
dist/                     Build output (git-ignored)
.github/workflows/pages.yml  Publishes app/ to GitHub Pages (see "Release and deploy")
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
- **Events:** one delegated `click` listener routes on `data-a` attributes (`nav, begin, resume, delsave, fin, tog, add, open, back, sel, up, down, del, addex, exp, imp`). One `input` listener handles `data-f` fields (`s` = sets in a live workout; `name`, `muscle`, `sets` in the day editor). Dragging uses pointer events on `[data-drag]` handles.
- **Dialogs:** `ask(title, msg, buttons)`. A button with `c:` needs a second tap and shows that text on the first tap; Discard uses this.
- **Globals:** `S` (state), `view` (`home|edit|stats`), `editDay` (0-6 or null), `cur` (expanded exercise id), `dr` (drag state), `chart`, and `VR` (paint values for the split regions, keyed by clone class).
- **Saving:** `save()` writes `S` to localStorage. `savePlan()` also stamps `S.pm`; call it after any plan edit. (The artifact variant's cloud-sync code, `col` and `sync()`, was removed from this app.)
- **Days:** day indexes are Monday = 0 to Sunday = 6 (`dow()`). Dates are local `YYYY-MM-DD` strings (`key()`).

## Data model (localStorage `liftlog.v1`)

```
S = {
  pm: number,                      // plan-modified timestamp (was used for cloud-sync conflict resolution)
  plan: { "0".."6": [ {id, name, muscle, sets} ] },          // 0 = Monday. Empty array = rest day
  active: null | { date:"YYYY-MM-DD", t:startMs, paused?:true,
                   items:[ {id, name, muscle, sets, done} ] }, // the workout in progress
  logs: { "YYYY-MM-DD": { date, week:"YYYY-MM-DD" (that week's Monday), weekday:0-6,
                          startedAt, finishedAt, exercises:[{name,muscle,sets,done}],
                          setsByMuscle:{ Chest:8, ... } } }   // only finished (saved) workouts
}
```

- A fresh install seeds a sample plan (Mon/Wed/Fri). `fixPlan()` makes sure keys 0-6 exist.
- If `active.date` isn't today when the app loads, the workout is finished quietly: it's saved if anything was ticked, otherwise dropped.
- `muscle` is one of the 18 names in `M`: Chest, Front Delt, Lateral Delt, Rear Delt, Biceps, Triceps, Forearms, Abs, Obliques, Traps, Upper Back, Lats, Lower Back, Glutes, Quads, Adductors, Hamstrings, Calves.
- `logs` exist to feed a future Stats page, mainly sets per muscle group per week.

## Behaviour (all requested by the user; keep it)

**Navigation:** a floating pill dock at the bottom with Edit (pencil, left), Today (barbell, centre) and Stats (bars, right). The active tab gets a chalk-coloured capsule.

**Today screen**
- The heading is the weekday name with the date below. Then come the body map (front and back), the Push/Pull/Legs/Core progress strip (done sets out of planned, per group; only groups present that day appear), and the checklist. Each row has a sets number in a coloured ring on the left (editable during the workout), the name and muscle with a group-colour dot, and a round check button on the right that stamps in when ticked.
- **Before starting:** the content is greyed out and locked, with a big "Begin workout" button. Tapping it opens a confirm dialog with Cancel and Begin.
- **During a workout:** ticking exercises colours their muscles on the map in their group colour, and 4 or more sets in a region gives the stronger shade. The button becomes "Finish workout", which opens a dialog: Save, Pause, Discard (second tap: "Tap again to discard"), Cancel.
- **Save:** writes `logs[today]` and shows the toast "Workout saved". The banner "Saved for today: N sets logged" appears with a Delete button. A saved workout can't be resumed. Delete (with confirm) removes today's log so a new workout can begin.
- **Pause:** keeps the ticks, shows the banner "Workout paused. Your progress is kept." and a "Resume workout" button.
- **Discard:** drops the workout and also deletes any saved log for today, so the Saved banner goes away.
- **Rest day** (empty plan for today): a sleepy blue plate illustration with floating Zs, plus one of five rotating light-hearted messages. There is no button.

**Toasts:** centred on screen, with a pop-in animation, gone after about 2.2 seconds.

**Edit plan**
- Seven day cards; today's card has a "Today" tag.
- Filled days have a dotted drag handle, the exercise names, a Push/Pull/Legs/Core mix bar, and an Edit button.
- Rest days are dashed and striped, with an "Add workout" button.
- **Drag a filled day onto a rest day to move it.** The animation was specifically requested as a pick-up and put-down:
  - On pick-up, the card lifts and scales up with a deeper shadow, and its slot becomes a dashed empty placeholder.
  - While dragging, the card tilts with horizontal movement, rest days pulse softly, and the hovered rest day gets a solid outline and a glow. On Android, it vibrates on pick-up, on hover and on drop.
  - On drop, the card slides into its new slot and settles flat, the target day plays a bounce with a ring flash, and the toast "Moved to Tuesday" (or whichever day) appears. Dropping on nothing glides the card back.
- **Day editor:** opened with Edit or Add workout. There's a back link to all days, and the exercises are listed with numbered discs in their group colour. Tapping one expands it to Name, Muscle group (a select grouped into Push, Pull, Legs and Core), Default sets, and Up / Down / Delete. "Add exercise" adds a new one and focuses its name. Exercises with an empty name are removed when you leave the day.
- **Backup & restore:** a collapsible row at the bottom of Edit plan. Export uses the Web Share sheet if available, otherwise downloads `lift-log-backup-YYYY-MM-DD.json`. Import asks for confirmation, then replaces all data. The user once asked for this to be "more discreet". The redesign then made it so faint they thought it was gone, so it's now a clear but quiet full-width row. Keep it findable.

**Stats:** for now this is only an empty state ("Charts are on the way") and a count of saved sessions. The data is already collected.

**Theme:** follows the operating system's light or dark setting. The `theme-color` meta tags and the manifest colours match the backgrounds (#161a23 dark, #eceef3 light). The user specifically complained about "jarring blue" status bars in an earlier version, so keep them matched.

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
  - Legs: Glutes, Quads, Adductors, Hamstrings, Calves.
  - Core: Abs, Obliques.
- **Group-colour helpers:** `gi(m)` returns a muscle's group, `gs(m)` gives the inline style for a row, and `tint(el,m)` re-colours an element live.
- **Type:** Archivo variable for everything. Headings and numerals use `font-stretch:125%` and weight 800 (wide and heavy), and body text uses normal width. Use sentence case, no all-caps labels, and no emoji in the interface (the original emoji were replaced with SVG illustrations).
- **Shapes:** large radii (cards 22-26px, stage 32px, pills), no stacks of identical shadowed cards, and SVG icons drawn inline in `app.js` (the `I`, `CK`, `GRIP`, `SLEEP`, `BARS` constants).
- **Motion:** only in response to the user's actions (stamp on tick, dialog pop, drag, toast), apart from the rest-day Zs. `prefers-reduced-motion` turns all of it off. `:focus-visible` outlines are kept.
- **Avoid:** neon accents, cream backgrounds with serif fonts, all-caps micro-labels, and generic card-kit look.

## The body map (the fiddly part)

The map uses `BodyChart` from `@emmorts/body-muscles` 2.1.1, created in `mount()` with `view: ViewSide.BOTH`, `interactive: false`, `intensityColor: heat`, and front/back labels. `bodyState()` builds `{ '<region>-left': {intensity, selected:true}, ... }` from the ticked items. `selected:true` gives the lit glow.

- **Colour encoding:** `enc(g, sets) = 1 + g*2 + (sets>=4 ? 1 : 0)` puts the group and a shade into the library's single intensity number, and `heat(i)` decodes it to a CSS colour (`color-mix` with `--mus` for the light shade). When two muscles share a region, the one with the most sets decides its colour.
- **`RG`** maps each app muscle to library region base names, and `bodyState()` adds `-left`/`-right`. `CENTRAL = ['spine','nape']` have no sides. Names starting with `@` are virtual regions made by splitting (below).
- **Region names don't match the anatomy drawn.** Every entry in `RG` was settled by rendering regions one at a time and by the user's annotated screenshots. The surprising ones, which are correct:
  - Rear Delt = `deltoid-rear` + `lats-upper` (the visible rear-delt "wing" is drawn as lats-upper).
  - Traps = `traps-upper` + `shoulder-front` (`shoulder-front` is the front view of the upper trap).
  - Upper Back = `traps-mid` + `traps-lower`.
  - Lats = `lats-mid` + `lats-lower`.
  - Quads = `quads` + `adductors` (the inner quad strips) + `@kp` (kneecaps).
  - Adductors = `hip-flexor` (the inner-thigh triangles).
  - Calves = the gastrocnemius regions + `calves-soleus` + `tibialis-anterior` + `knee` (the two thin slivers beside each kneecap).
  - Triceps = `triceps-long` + `triceps-lateral` + `@ts` (the thin outer arm sliver in the front view) + `elbow`.
  - Lower Back = `lower-back-erectors` + `lower-back-ql` + `spine`.
  - Obliques = `obliques` + `serratus-anterior`.
  - Not used anywhere: `nape`, `head`, hands, feet and similar.
- **Split regions:** some library regions are one SVG path made of several shapes that belong to different muscles. The `SPLITS` table lists them, and `splitRegions()` (called from `mount()`) splits each `<region>-left/-right` path at runtime: it splits the library's path on `/(?=M\s)/`, finds the rendered path whose `d` equals it (skipping silhouette copies), keeps the other shapes on it, and inserts a clone after it holding shape number `take` with class `cls`:
  - `shoulder-side` (2 shapes): the outer one stays Lateral Delt; the inner clone `.fd` becomes Front Delt (`@fd`).
  - `knee` (3 shapes): the kneecap triangle clone `.kp` becomes part of Quads (`@kp`); the two side slivers stay `knee`, which counts as Calves.
  - `biceps` (3 shapes): the thin outer sliver clone `.ts` becomes part of Triceps (`@ts`); the other two stay Biceps.
  - `bodyState()` totals the `@` regions like any other region and stores their colour codes in `VR`. `paintSplits()` paints the clones from `VR`. It has to set the "selected" stroke and filter itself, because the library doesn't manage the clones.
  - **Recipe for a new split:** render the region's shapes one at a time to see which is which, add a row to `SPLITS`, put `'@<cls>'` in the right `RG` entry, then update `test_splits.py` and `EXPECTED` in `test_muscle_counts.py`.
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
python3 tests/test_muscle_counts.py      # lit shapes per muscle (add --shots to save each map to tests/shots/)
python3 tests/test_splits.py             # Front/Lateral Delt, kneecap and triceps-sliver splits
python3 tests/test_flows.py              # begin/pause/resume/discard/save/delete-save, legend, stale workout,
                                         # drag, day editor, backup export/import, stats, rest day
python3 tests/screenshots.py             # dark+light phone screenshots of every screen + contact sheets
```

- Each test serves the folder itself on a free port and drives headless Chromium at 390x844. Plans are seeded relative to today's weekday, so the tests pass on any day.
- **How "lit" is measured:** a shape counts as lit when its computed fill differs from the most common fill among non-silhouette paths.
- `EXPECTED` in `test_muscle_counts.py` is the baseline that was checked by eye. Change it only on purpose, together with a mapping change you have looked at.

## Release and deploy

The app is hosted on GitHub Pages: https://thatcanadiankid.github.io/Liftlogs/ (repo `ThatCanadiankid/Liftlogs`, which is public).

1. Run `python3 tests/run_all.py` (all must pass) and `python3 tests/screenshots.py` (look at the images).
2. Merge into `main`. `.github/workflows/pages.yml` runs on every push to `main` that touches `app/**` or the workflow (or by hand from the Actions tab). It copies `app/` to `_site/`, appends the short commit hash to `VERSION` in the published `sw.js` only (for example `liftlog-v13-1e7e93e`), and deploys with `actions/deploy-pages`. The repo's `sw.js` is not changed. The repo's Pages source must be set to "GitHub Actions"; with "Deploy from a branch", Pages shows the README instead.
3. The user then opens the app on the phone twice: the first open installs the new service worker, the second loads it. A new icon may need the app to be removed and reinstalled. Data is never affected, as long as the origin and path stay the same.
4. If you add a file to `app/`, add it to `FILES` in `sw.js`. If any listed file is missing, the service worker install fails and phones silently keep the old version.
5. `python3 tools/release.py` is optional for Pages. It bumps the readable `VERSION` number in `app/sw.js` (for example `liftlog-v13` to `liftlog-v14`) and writes `dist/lift-log-app.zip` (the contents of `app/`) and `dist/lift-log-standalone.html` (everything inlined into one file). `--no-bump` builds `dist/` only.

**Pages specifics:**
- Pages sends `Cache-Control: max-age=600`, so `sw.js` installs with `cache: 'reload'` requests to skip the browser's HTTP cache. Without that, a phone that updated within 10 minutes of a deploy could store the old `app.js` under the new version and stay stuck until the next deploy (this was reproduced, then fixed).
- All paths in `app/` must stay relative (`styles.css`, not `/styles.css`), because the site lives under `/Liftlogs/`.
- Every Pages site under `thatcanadiankid.github.io` shares one origin, so they share localStorage. Lift Log only uses `liftlog.v1`.

**History of hosting:** before this repo, the app was self-hosted with Caddy as a single inlined `index.html` (like today's `dist/lift-log-standalone.html`), with service-worker versions up to `liftlog-v12`. This repo's first version is `liftlog-v13`. Moving to GitHub Pages changed the origin, so data does not carry over by itself: the user exports a backup from the old Caddy address and imports it on Pages (the README explains this).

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
9. **GitHub Pages:** hosting moved from Caddy to GitHub Pages, published by a workflow. A cleanup pass merged the three split functions into the `SPLITS` table, removed the artifact variant's cloud-sync leftovers and tidied the CSS with no visual change. `sw.js` now skips the HTTP cache when installing.

## Ideas the user may ask for next (not built)

- **Stats page:** sets per muscle group per week from `logs` (the `week` and `setsByMuscle` fields are there for this), trends, and streaks. Use the group colours.
- **Per-set logging:** weight and reps per set, which would need a data-model migration.
- Exercise history and personal records.
- Rest timer.
- Editing a saved workout after the fact.
- Exercise library or autocomplete.
