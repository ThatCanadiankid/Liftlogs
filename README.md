# Lift Log

A workout checklist for your phone. Plan your week, tick off exercises as you go, and watch the muscles you've trained light up on a front-and-back body map, colour-coded Push / Pull / Legs / Core. It works offline, installs like an app, and keeps your data on your phone.

## Run it on your computer

```
python3 -m http.server 8000 --directory app
```

Open http://localhost:8000. Phone-sized windows look best (browser dev tools, device mode).

## Put it on your server (Caddy)

1. `python3 tools/release.py` (bumps the update version and builds `dist/`).
2. Copy the contents of `app/` (or unzip `dist/lift-log-app.zip`) into the folder Caddy serves, replacing what's there.
3. On the phone, open the app, close it, open it again. That's when the update kicks in.

Your workouts are stored in the phone's browser storage for that address, so updating the files never touches them. Export a backup now and then from **Edit → Backup & restore**.

## Work on it with Claude Code

Open this folder with Claude Code. It reads `CLAUDE.md` automatically, which has the full background. `KICKOFF_PROMPT.md` has a first message to paste.

## Tests

```
pip install -r requirements-dev.txt
python3 -m playwright install chromium
python3 tests/run_all.py        # behaviour + body-map checks
python3 tests/screenshots.py    # phone screenshots of every screen, light and dark, in tests/shots/
```

## Credits

Body map: [@emmorts/body-muscles](https://emmorts.github.io/body-muscles/) (Apache-2.0, see `app/vendor/`). Font: Archivo (SIL Open Font License, see `app/fonts/OFL.txt`).
