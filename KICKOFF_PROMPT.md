Paste this as your first message to Claude Code, from inside this folder:

---

This is Lift Log, my workout checklist PWA. I built it in a long chat with Claude and I'm moving development here. `CLAUDE.md` has the full context: what the app does, how I use it (self-hosted with Caddy, installed on my Android phone in dark mode), the data model, the design system, the body-map mapping quirks and why they're there, how to test, and how to release.

Before we change anything:

1. Read `CLAUDE.md` all the way through, then read `app/app.js`, `app/styles.css` and `app/index.html`. Don't read `app/vendor/` (it's a minified library).
2. Set up the test tools (`pip install -r requirements-dev.txt` and `python3 -m playwright install chromium`), run `python3 tests/run_all.py`, and tell me the result.
3. Run `python3 tests/screenshots.py` and look at `tests/shots/sheet-dark.png` and `sheet-light.png` so you know what the app looks like right now.
4. If this folder isn't a git repo yet, run `git init` and make a first commit of everything as it is, so we have a clean starting point.
5. Then give me a short summary of how the app is put together and anything that looks fragile or worth cleaning up. Don't change any code yet; wait for me to say what I want to work on.

How I like to work: I'll often send annotated phone screenshots with circles and quick notes, sometimes with typos. Ask if something I circled is ambiguous. Body-map fixes apply to both sides of the body unless I say otherwise. After each change, run the tests, look at the screenshots, and tell me plainly what changed and anything you couldn't check. When something's ready for my phone, run `python3 tools/release.py` and tell me which files to copy to the server.
