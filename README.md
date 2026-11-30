# Lift Log

A workout checklist for your phone. Plan your week, tick off exercises as you go, and watch the muscles you've trained light up on a front-and-back body map, colour-coded Push / Pull / Legs / Core. It works offline, installs like an app, and keeps your data on your phone.

**Open it:** https://thatcanadiankid.github.io/Liftlogs/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens-dark.png" />
  <img src="docs/screens-light.png" alt="Lift Log screens: a workout in progress with the body map lit, the weekly plan, the day editor, and a rest day" />
</picture>

## Contents

- [Install it on your phone](#install-it-on-your-phone)
- [Moving over from the old server](#moving-over-from-the-old-server)
- [How to use it](#how-to-use-it)
- [Where your data lives](#where-your-data-lives)
- [How the site is published](#how-the-site-is-published)
- [Getting an update onto your phone](#getting-an-update-onto-your-phone)
- [Troubleshooting](#troubleshooting)
- [Working on the code](#working-on-the-code)
- [Credits and licence](#credits-and-licence)

## Install it on your phone

**Android (Chrome):** open https://thatcanadiankid.github.io/Liftlogs/, tap the **⋮** menu, then **Add to Home screen** (or **Install app**). It opens full-screen from its own icon, with no browser bars, and works with no signal once it has loaded once.

**iPhone (Safari):** open the same address, tap **Share**, then **Add to Home Screen**. (The app is built and tested for Android Chrome; iPhone should work but hasn't been checked on a real device.)

The app follows your phone's light or dark setting, and the status bar matches the app's background in both.

## Moving over from the old server

The app used to be self-hosted with Caddy. Browsers keep each website's data separate, so the GitHub Pages copy starts out empty, even on the same phone. To bring your plan and workout history across, do this once:

1. Open the **old** app (the Caddy address) and go to **Edit → Backup & restore → Export**. Save or share the `lift-log-backup-YYYY-MM-DD.json` file somewhere on the phone.
2. Open the **new** app (the GitHub Pages address) and go to **Edit → Backup & restore → Import**. Pick the file and confirm.
3. Check that your plan and history are there, then remove the old app's icon from the home screen so you don't log workouts in the wrong one.

Import replaces everything in the new app, so do it before you log anything there.

## How to use it

The bottom dock has three tabs: **Edit** (left), **Today** (centre) and **Stats** (right).

### Today

- The page shows today's exercises from your weekly plan, a body map (front and back), and a strip with **Push / Pull / Legs / Core** progress (sets done out of sets planned).
- Everything is greyed out until you tap **Begin workout**, so you can't tick things by accident.
- During the workout, tap an exercise (or its round button) to tick it off. Its muscles light up in the group's colour; 4 or more sets on a muscle gives the stronger shade. The number in the ring on the left is the set count, and you can change it during the workout.
- **Finish workout** gives four choices:
  - **Save:** logs the workout. A "Saved for today" banner appears, with a **Delete** button in case you want to redo the day.
  - **Pause:** keeps your ticks so you can pick up later with **Resume workout**.
  - **Discard:** throws the workout away (tap twice to confirm). It also removes anything saved for today.
  - **Cancel:** goes back to the workout.
- If you leave a workout open overnight, it's saved automatically the next time you open the app (or dropped if nothing was ticked).
- Days with no exercises in the plan are rest days and show a sleepy illustration instead.

### Edit plan

- One card per weekday. Today's card has a **Today** tag.
- **Move a workout to another day:** hold the dotted handle on the left of a card and drag it onto a rest day. The phone vibrates when you pick it up and when it lands.
- **Edit** opens a day. Tap an exercise to change its name, muscle group or default number of sets, move it up or down, or delete it. **Add exercise** adds a new one. Exercises with no name are removed when you leave the day.
- **Add workout** on a rest day starts a new workout for that day.
- **Backup & restore** is the row at the bottom of the page (see [Where your data lives](#where-your-data-lives)).

### Stats

For now this only shows how many workouts you've saved. Every saved workout already records its sets per muscle group, ready for weekly charts.

### Muscle groups

| Group | Colour | Muscles |
| --- | --- | --- |
| Push | Red | Chest, Front Delt, Lateral Delt, Triceps |
| Pull | Blue | Rear Delt, Biceps, Forearms, Traps, Upper Back, Lats, Lower Back |
| Legs | Yellow | Glutes, Quads, Adductors, Hamstrings, Calves |
| Core | Green | Abs, Obliques |

## Where your data lives

- **Only on your phone.** There's no account and no server-side database. The plan, the workout in progress and your saved workouts are kept in the browser storage that belongs to the app's web address. GitHub only hosts the app's files; it never sees your workouts.
- **Updates don't touch your data.** New versions of the app keep everything, as long as the address stays the same.
- **Things that do delete it:** clearing Chrome's site data or browsing data for the site, uninstalling Chrome, or resetting the phone. The app asks Chrome to keep its storage permanently, which protects against Chrome clearing it to save space, but not against you clearing it.
- **Back up now and then:** **Edit → Backup & restore → Export** shares or downloads a JSON file with everything in it. **Import** restores a backup and replaces what's on the device. The same file moves your data to another phone.
- The site address is public: anyone with the link can open the app, but they'd only see their own empty copy.
- All GitHub Pages sites under `thatcanadiankid.github.io` share one browser storage area. Lift Log keeps everything under its own key (`liftlog.v1`), so this only matters if another of your Pages sites used the same key.

## How the site is published

The site is published by a GitHub Actions workflow, [`.github/workflows/pages.yml`](.github/workflows/pages.yml):

- It runs whenever a change to anything in `app/` (or to the workflow itself) lands on the `main` branch. You can also run it by hand from the **Actions** tab → **Deploy app to GitHub Pages** → **Run workflow**.
- It copies `app/` as-is (there's no build step) and publishes it. A deploy takes about a minute; progress shows on the **Actions** tab.
- In the published copy, it adds the commit's short hash to the service-worker version (for example `liftlog-v13-1e7e93e`). That's what tells installed phones there's a new version, so every deploy reaches them. The `sw.js` in the repo isn't changed.
- Changes outside `app/` (like this README) don't redeploy the site.

**One-time setup** (already needed once for the site to appear): repo **Settings → Pages → Build and deployment → Source: GitHub Actions**. If Source is set to "Deploy from a branch" instead, GitHub shows this README at the site address instead of the app.

## Getting an update onto your phone

The app is cache-first so it can work offline: it always opens the copy saved on the phone, and checks for a new version in the background. So after a deploy:

1. Open the app. It notices the new version and downloads it in the background.
2. Close it fully (swipe it away from recent apps) and open it again. You're now on the new version.

A new home-screen icon or app name may only show up after removing the app from the home screen and adding it again. Your data normally survives that, but export a backup first to be safe.

## Troubleshooting

**The site shows this README instead of the app.** Pages is set to deploy from a branch. Change **Settings → Pages → Source** to **GitHub Actions**, then rerun the workflow from the Actions tab.

**The deploy failed.** Open the failed run on the **Actions** tab. A failure at the "Deploy" step usually means the Pages source isn't set to GitHub Actions (see above), or that the change was pushed to a branch other than `main`.

**My phone still shows the old version.** Check on the Actions tab that the deploy finished. Then open the app, close it fully, and open it again. If it's still old, open the site in a normal Chrome tab and pull down to refresh, then reopen the app.

**My workouts are missing.** First check you're in the GitHub Pages app and not the old Caddy one (see [Moving over](#moving-over-from-the-old-server)). If the site's data was cleared, import your most recent backup.

**Can I use it without internet?** Yes, once it has loaded once. For a copy that doesn't need the website at all, see the standalone file in [Building a release](#building-a-release).

## Working on the code

The app is plain HTML, CSS and JavaScript: no framework, no build step, no backend.

### Project layout

```
app/                      Everything the website serves (published as-is)
  index.html              Page shell: meta tags, the main area, toast, bottom dock
  styles.css              All styles; light colours in :root, dark colours in a prefers-color-scheme block
  app.js                  The whole app, in 10 numbered sections (see the comment at the top)
  sw.js                   Service worker: offline cache, VERSION and the FILES list
  manifest.webmanifest    Install name, icons and colours
  vendor/                 @emmorts/body-muscles (the body map library, minified; never edit)
  fonts/                  Archivo variable font
  icon-*.png, apple-touch-icon.png
.github/workflows/pages.yml   Publishes app/ to GitHub Pages
tests/                    Playwright tests and the screenshot tool
tools/release.py          Bumps the version label and builds dist/ (standalone file + zip)
tools/make_icons.py       Redraws the app icons
docs/                     Images for this README
reference/                An older variant of the app, kept for reference only
CLAUDE.md                 Full background for working on the app with Claude Code
```

### Run it on your computer

```bash
python3 -m http.server 8000 --directory app
```

Then open http://localhost:8000. Use the browser's device mode (390 × 844 matches the phone the app is designed on). The service worker is switched off on `localhost`, so your edits show up on a normal reload.

### Tests

Set up once:

```bash
pip install -r requirements-dev.txt
```

```bash
python3 -m playwright install chromium
```

Then:

```bash
python3 tests/run_all.py
```

```bash
python3 tests/screenshots.py
```

- `run_all.py` runs every test twice, against `app/` and against the standalone file. It covers the workout flow (begin, pause, resume, save, discard, delete), the progress strip, dragging days, the day editor, backup and restore, Stats, rest days, and how many body-map shapes light up for each muscle.
- `screenshots.py` saves phone-sized screenshots of every screen, dark and light, to `tests/shots/` (plus contact sheets `sheet-dark.png` and `sheet-light.png`). Look through them after any visual change.
- The tests work on any day of the week; the test plan is placed relative to today.

### Formatting

```bash
npx prettier --write app/
```

Settings are in `.prettierrc.json`; `.prettierignore` keeps the minified library out.

### Making a change and publishing it

1. Make the change on a branch and run `python3 tests/run_all.py` (everything must pass) and `python3 tests/screenshots.py` (look at the screenshots).
2. If you add a file to `app/`, also add it to the `FILES` list in `app/sw.js`. If a listed file is missing, phones silently keep the old version.
3. Merge into `main`. The workflow publishes the site; then [get the update onto your phone](#getting-an-update-onto-your-phone).

### Building a release

```bash
python3 tools/release.py
```

This bumps the version label in `app/sw.js` (for example `liftlog-v13` → `liftlog-v14`) and writes two files to `dist/`:

- `lift-log-standalone.html`: the whole app in one file. It can be opened straight from Android's Files app in Chrome, with no website at all. Storage there is less reliable, so export backups often if you use it.
- `lift-log-app.zip`: the contents of `app/`, for hosting it anywhere else.

GitHub Pages doesn't need this step, since every deploy is versioned automatically. Use `--no-bump` to build `dist/` without changing the version.

### Working with Claude Code

Open this folder in Claude Code. It reads [`CLAUDE.md`](CLAUDE.md) automatically, which explains the data format, the design system, how the body map is mapped to muscles (and why some of it looks odd), and the rules for changing things safely.

## Credits and licence

- App: MIT licence, see [`LICENSE`](LICENSE).
- Body map: [@emmorts/body-muscles](https://emmorts.github.io/body-muscles/) 2.1.1, Apache-2.0, see `app/vendor/`.
- Font: [Archivo](https://fonts.google.com/specimen/Archivo), SIL Open Font License, see `app/fonts/OFL.txt`.
