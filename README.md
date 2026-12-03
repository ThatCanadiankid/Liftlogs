# Lift Log

A workout checklist for your phone. Plan your week, tick off exercises as you go, and watch the muscles you've trained light up on a front-and-back body map, colour-coded Push / Pull / Legs / Core. It works offline, installs like an app, and keeps your data on your phone.

**Open it:** https://thatcanadiankid.github.io/Liftlogs/app/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens-dark.png" />
  <img src="docs/screens-light.png" alt="Lift Log screens: a workout in progress with the body map lit, the Stats page with this week's sets per muscle, the weekly plan, and a rest day" />
</picture>

## Contents

- [Install it on your phone](#install-it-on-your-phone)
- [How to use it](#how-to-use-it)
- [Where your data lives](#where-your-data-lives)
- [How syncing works](#how-syncing-works)
- [How the site is published](#how-the-site-is-published)
- [Getting an update onto your phone](#getting-an-update-onto-your-phone)
- [Troubleshooting](#troubleshooting)
- [Working on the code](#working-on-the-code)
- [Credits and licence](#credits-and-licence)

> **Google sign-in setup:** the OAuth client ID in `app/config.js` must **never change** once anyone has signed in. Each person's data is stored in their Google Drive's app data folder, which belongs to that client ID; a different ID can't see it, and everyone's workouts would be orphaned. The one-time setup is in [SETUP.md](SETUP.md).

## Install it on your phone

**Android (Chrome):** open https://thatcanadiankid.github.io/Liftlogs/app/, tap the **⋮** menu, then **Add to Home screen** (or **Install app**). It opens full-screen from its own icon, with no browser bars, and works with no signal once it has loaded once.

**iPhone (Safari):** open the same address, tap **Share**, then **Add to Home Screen**. (The app is built and tested for Android Chrome; iPhone should work but hasn't been checked on a real device.)

The app follows your phone's light or dark setting by default, and the status bar matches the app's background in both. To pick one yourself, see **Theme** under [Edit plan](#edit-plan).

## How to use it

The bottom dock has three tabs: **Edit** (left), **Today** (centre) and **Stats** (right).

### Today

- The page shows today's exercises from your weekly plan, a body map (front and back), and a strip with **Push / Pull / Legs / Core** progress (sets done out of sets planned).
- Everything is greyed out until you tap **Begin workout**, so you can't tick things by accident.
- During the workout, tap an exercise (or its round button) to tick it off. Its main muscle lights up in its group's colour and its auxiliary muscles in a muted shade; 4 or more sets on a muscle gives the stronger shade. The number in the ring on the left is the set count, and you can change it during the workout.
- **Finish workout** gives four choices:
  - **Save:** logs the workout. A "Saved for today" banner appears, with a **Delete** button in case you want to redo the day.
  - **Pause:** keeps your ticks so you can pick up later with **Resume workout**.
  - **Discard:** throws the workout away (tap twice to confirm). It also removes anything saved for today.
  - **Cancel:** goes back to the workout.
- If you leave a workout open overnight, it's saved automatically the next time you open the app (or dropped if nothing was ticked).
- Days with no exercises in the plan are rest days and show a sleepy illustration instead.

### Edit plan

- One card per weekday. Today's card has a **Today** tag.
- **Move a workout to another day:** hold the dotted handle on the left of a card and drag it onto a rest day. Drop it on another workout instead and the two swap days. The phone vibrates when you pick it up and when it lands.
- **Edit** opens a day. Tap an exercise to change its main muscle, name, auxiliary muscles or default number of sets, move it up or down, or delete it. The main muscle is the big coloured button at the top: tap it to pick from all 19 muscles.
- **Auxiliary muscles:** an exercise has one main muscle and can also work others. For close-grip bench press, pick Chest as the main muscle and tap the Front Delt and Triceps chips. Auxiliary muscles count as half the sets in Stats: 3 sets of close-grip bench logs 3 sets for Chest and 1.5 each for Front Delt and Triceps. On the body map during a workout they light up in a muted shade of their colour; if a muscle is also the main muscle of another ticked exercise, it shows in full colour. Totals of sets done (the "Saved for today" banner, the weekly summary, the calendar) count each set once. **Add exercise** adds a new one. Exercises with no name are removed when you leave the day.
- **Add workout** on a rest day starts a new workout for that day.

### Settings

Tap the round profile button at the top right of any screen (your initial, in your colour).

- **Profile:** your name and Google account. Change your **display name** and **colour** here; they follow you to every phone you sign in on.
- **Appearance:** **System** follows your phone's light or dark setting; **Light** and **Dark** stick to one. **Body map** picks a male or female body for the muscle map (you're asked once after you first sign in). Both are saved with your account.
- **Edit a saved workout:** pick a past day to fix what was logged, with the same editor as a plan day. Change muscles (including adding auxiliary muscles to workouts saved before they existed), sets, whether each exercise was done, or add and remove them. Stats update to match.
- **Backup & restore** (see [Where your data lives](#where-your-data-lives)).
- **What's new** shows the latest update summary again.
- **Sign out.**

### Stats

Stats covers **this week**, Monday to Sunday (the same weeks as the plan), and counts saved workouts only. A workout that's still in progress or paused shows up once you save it.

- **Body map:** every muscle you've trained this week lights up in one colour (white in dark mode, black in light mode). The closer a muscle is to its weekly goal, the brighter it gets; it's fully lit once the goal is met. The line under the map gives the week's total sets and workouts.
- **Sets per muscle:** a row of circles, one per muscle, grouped Push, Pull, Legs, Core in their colours. Swipe sideways to see them all. Each shows this week's sets out of the goal (for example `6/10`), and its edge fills as you get closer. When you reach the goal, the circle gets a tick badge.
- **Changing a goal:** hold a circle for about half a second (the phone gives a little buzz). Set the number with **−** and **+** or type it, then **Save**. Every muscle starts at 10 sets a week; goals go from 1 to 50. A short tap just reminds you to hold.
- **Calendar:** this month, with each day you saved a workout shaded by how many sets you did (darker or lighter steps for under 10, 10 to 19, 20 to 29, and 30 or more). Today has an outline. Tap the calendar to see the whole year, laid out like GitHub's contribution graph: one column per week, Monday at the top, with month names above. The year is split into two rows of weeks (January to June, then July to December) so it fits a phone screen. Tap again to go back.

Goals are saved with the rest of your data and are included in backups. Backups made before Stats existed still import fine; every goal just starts at 10.

### Muscle groups

| Group | Colour | Muscles |
| --- | --- | --- |
| Push | Red | Chest, Front Delt, Lateral Delt, Triceps |
| Pull | Blue | Rear Delt, Biceps, Forearms, Traps, Upper Back, Lats, Lower Back |
| Legs | Yellow | Glutes, Quads, Adductors, Abductors, Hamstrings, Calves |
| Core | Green | Abs, Obliques |

## Where your data lives

- **With your Google account** (once Google sign-in is set up; see [SETUP.md](SETUP.md)). You sign in with Google, and the plan, your saved workouts, your goals and your profile (name, colour, theme) are kept in your Google Drive's hidden app data folder, which only Lift Log can open. There's no server: the app talks to Google straight from your phone, and nothing (no analytics, no error reporting) is sent anywhere else.
- **The workout in progress stays on the phone.** It isn't saved to your account until you finish it with Save.
- **Several phones:** sign in with the same Google account and they share everything. Changes made offline or on two phones at once are merged (see [How syncing works](#how-syncing-works)).
- **On the phone:** a copy is cached for speed and for working offline. It's disposable: if it's cleared, sign in again and everything comes back from Drive (only changes that hadn't synced yet would be lost). Signing out removes it.
- **Before sign-in was set up** (and in the single-file standalone build), everything lived only in the phone's browser storage. The first time you sign in, those workouts are moved into your Drive, and removed from the phone only once Drive has them.
- **Updates don't touch your data.** New versions of the app keep everything, as long as the address stays the same.
- **Things that delete it:** deleting the app's data from your Google Drive (Drive → Settings → Manage apps → Lift Log → Delete hidden app data), or deleting your Google account. Clearing the phone's browser data only removes the cached copy.
- **Back up now and then:** **Settings → Backup & restore → Export** shares or downloads a JSON file with everything in it. **Import** restores a backup and replaces what's on the device. The same file moves your data to another phone.
- The site address is public: anyone with the link can open the app, but they'd only see their own empty copy.
- All GitHub Pages sites under `thatcanadiankid.github.io` share one browser storage area. Lift Log keeps everything under its own keys (`liftlog.*`), so this only matters if another of your Pages sites used the same keys.

### How syncing works

- The app works on your data in memory and saves to your account about a second and a half after you stop changing things. A small dot on the profile button shows it: green saved, blue saving. If something's wrong, a chip appears beside it: **Offline**, **Sign in again** (tap it) or **Not saved** (tap for details).
- Your data is four small files: the plan, saved workouts, goals and your profile. Before writing, the app checks whether another phone changed the file since it last looked. If so, it merges: each plan day, each saved workout and each goal is merged on its own, so changes to different days or dates never clash. If the same day was changed on two phones, the more recent change wins; if one phone deleted something the other changed, the change wins.
- **Offline:** keep using the app; changes wait on the phone and sync when you're back online.
- **Reconnect:** Google's sign-in for apps without a server hands out access for about an hour at a time. The app renews it in the background, but browsers sometimes block that (especially right after you open the app), and then the chip says **Sign in again**: tap it. Nothing is lost meanwhile.
- **Storage full:** if your Google storage is full, the chip says **Not saved**; your changes stay on the phone until there's room.

## How the site is published

GitHub Pages serves this repository straight from the `main` branch (**Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`). There's no build step:

- The app is the `app/` folder, so it lives at https://thatcanadiankid.github.io/Liftlogs/app/. The bare https://thatcanadiankid.github.io/Liftlogs/ shows this README.
- Anything merged into `main` is live about a minute later. Progress shows on the **Actions** tab as "pages build and deployment".
- **Phones only update when the version in `app/sw.js` changes.** The app keeps its own copy of its files for offline use and only downloads new ones when `VERSION` in `app/sw.js` is different. So every change to `app/` must come with a version bump: run `python3 tools/release.py` before merging (see [Making a change and publishing it](#making-a-change-and-publishing-it)).

## Getting an update onto your phone

The app is cache-first so it can work offline: it always opens the copy saved on the phone, and checks for a new version in the background. So after a deploy:

1. Open the app. It notices the new version and downloads it in the background.
2. Close it fully (swipe it away from recent apps) and open it again. You're now on the new version.

A new home-screen icon or app name may only show up after removing the app from the home screen and adding it again. Your data normally survives that, but export a backup first to be safe.

## Troubleshooting

**The site shows this README instead of the app.** The app is one folder down: https://thatcanadiankid.github.io/Liftlogs/app/.

**My phone still shows the old version.** Check that the change was merged into `main` and that the "pages build and deployment" run on the **Actions** tab has finished. Check that `VERSION` in `app/sw.js` changed in that merge; if it didn't, phones keep the old copy (run `python3 tools/release.py` and merge again). Then open the app, close it fully, and open it again.

**My workouts are missing.** Make sure you opened the app from the same address as before: data belongs to the address. If the site's data was cleared, import your most recent backup.

**Can I use it without internet?** Yes, once it has loaded once. For a copy that doesn't need the website at all, see the standalone file in [Building a release](#building-a-release).

## Working on the code

The app is plain HTML, CSS and JavaScript: no framework, no build step, no backend.

### Project layout

```
app/                      Everything the website serves (published as-is)
  index.html              Page shell: meta tags, the main area, toast, bottom dock
  styles.css              All styles; light colours in :root, dark colours in :root[data-theme='dark']
  app.js                  The whole app, in 10 numbered sections (see the comment at the top)
  config.js               Google OAuth client ID (NEVER change it once set; see SETUP.md) and sync timings
  store.js                Storage interface the app uses (Google Drive, or the phone only when sign-in isn't set up)
  drive.js                Google sign-in (Identity Services) and the Drive API calls
  sync-core.js            Pure sync logic: the four data files, merging, schema migrations
  updates.js              The "What's new" summaries
  sw.js                   Service worker: offline cache, VERSION and the FILES list
  manifest.webmanifest    Install name, icons and colours
  bodymap.js              The body map: our own drawing, front and back, male and female
  fonts/                  Archivo variable font
  icon-*.png, apple-touch-icon.png
tests/                    Playwright tests and the screenshot tool
tools/release.py          Bumps the service-worker version (needed for every release) and builds dist/
tools/make_icons.py       Redraws the app icons
docs/                     Images for this README
reference/                An older variant of the app, kept for reference only
SETUP.md                  One-time Google Cloud setup for sign-in and Drive sync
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

- `run_all.py` runs every test twice, against `app/` and against the standalone file. It covers the workout flow (begin, pause, resume, save, discard, delete), the progress strip, dragging days, the day editor, backup and restore, the theme picker, rest days, how many body-map shapes light up for each muscle, and the Stats page (this week's totals, goal rings and holding them to edit, the calendar and its year view, goals in backups).
- `screenshots.py` saves phone-sized screenshots of every screen, dark and light, to `tests/shots/` (plus contact sheets `sheet-dark.png` and `sheet-light.png`). Look through them after any visual change.
- The tests work on any day of the week; the test plan is placed relative to today.

### Formatting

```bash
npx prettier --write app/
```

Settings are in `.prettierrc.json`; `.prettierignore` keeps the minified library out.

### Update summaries ("What's new")

`app/updates.js` lists what changed in each update, newest first. After the app updates on your phone, it shows the newest summary once in a "What's new" sheet. A fresh install doesn't get one. You can reread it from **Settings → What's new**.

Development happens on the `dev` branch. Each change you'll notice adds a line to the top summary. When `dev` is ready, open a pull request into `main` and merge it: that publishes the update, and the summary is what you see when you next open the app. The next round of changes then starts a new summary.

### Making a change and publishing it

1. Make the change on the `dev` branch, add a line to the top entry of `app/updates.js`, and run `python3 tests/run_all.py` (everything must pass) and `python3 tests/screenshots.py` (look at the screenshots).
2. If you add a file to `app/`, also add it to the `FILES` list in `app/sw.js`. If a listed file is missing, phones silently keep the old version.
3. Run `python3 tools/release.py` to bump the version, and commit the changed `app/sw.js` with the rest.
4. Open a pull request from `dev` into `main` and merge it. Pages publishes it within a minute or so; then [get the update onto your phone](#getting-an-update-onto-your-phone).

### Building a release

```bash
python3 tools/release.py
```

This bumps the version in `app/sw.js` (for example `liftlog-v13` → `liftlog-v14`), which is what makes installed phones download the new files, and writes two files to `dist/`:

- `lift-log-standalone.html`: the whole app in one file. It can be opened straight from Android's Files app in Chrome, with no website at all. Storage there is less reliable, so export backups often if you use it.
- `lift-log-app.zip`: the contents of `app/`, for hosting it anywhere else.

Use `--no-bump` to build `dist/` without changing the version. `dist/` isn't committed.

### Working with Claude Code

Open this folder in Claude Code. It reads [`CLAUDE.md`](CLAUDE.md) automatically, which explains the data format, the design system, how the body map is mapped to muscles (and why some of it looks odd), and the rules for changing things safely.

## Credits and licence

- App: MIT licence, see [`LICENSE`](LICENSE).
- Body map: Lift Log's own drawing (`app/bodymap.js`).
- Font: [Archivo](https://fonts.google.com/specimen/Archivo), SIL Open Font License, see `app/fonts/OFL.txt`.
