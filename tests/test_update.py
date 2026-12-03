#!/usr/bin/env python3
"""Updating an installed app: with the service worker running (served on 127.0.0.2, which browsers treat as secure
and the app doesn't skip), a new release on the site is found when the app comes back to the screen, and the app
reloads into it: at once if nothing is in progress, otherwise when it goes to the background. The first install
doesn't reload, and the workout in progress survives the reload."""
import datetime, os, re, shutil, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, ex, plan_with, seed, serve

# Pretend the app went to the background or came back (Playwright can't switch apps).
SHOW = """v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v});
  document.dispatchEvent(new Event('visibilitychange'))}"""


def release(root, n):
    """Publish a new version into the served copy, the way a merge to main does: new sw.js VERSION, changed app.js."""
    p = os.path.join(root, 'sw.js'); s = open(p).read()
    open(p, 'w').write(re.sub(r"VERSION = '[^']*'", "VERSION = 'test-v%d'" % n, s))
    with open(os.path.join(root, 'app.js'), 'a') as f: f.write('\nwindow.__release = %d;\n' % n)


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    root = os.path.join(tempfile.mkdtemp(), 'app'); shutil.copytree(APP, root)
    today = datetime.date.today().isoformat()
    with serve(root, host='127.0.0.2') as url, sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE).new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        loads = []; pg.on('load', lambda: loads.append(1))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        pg.wait_for_function("navigator.serviceWorker.controller", timeout=10000); pg.wait_for_timeout(500)
        chk('the service worker installs and controls the page, without a reload on first install',
            pg.evaluate("!!navigator.serviceWorker.controller") and len(loads) == 1)
        seed(pg, plan_with([ex(1, 'Bench', 'Chest', 3)]), active={'date': today, 't': 1,
             'items': [dict(ex(1, 'Bench', 'Chest', 3), done=True)]})
        pg.evaluate(SHOW, 'visible'); pg.wait_for_timeout(1000); n = len(loads)
        chk('coming back with nothing new changes nothing', len(loads) == n and pg.evaluate("window.__release") is None)

        release(root, 1); pg.evaluate(SHOW, 'visible')
        try: pg.wait_for_function("window.__release === 1", timeout=10000)
        except Exception: pass
        chk('a new release is found when the app comes back, and it reloads into it',
            pg.evaluate("window.__release") == 1 and len(loads) == n + 1)
        chk('the workout in progress is still there after the reload', pg.locator('.row.done').count() == 1)

        # something in progress (a dialog open): wait for the background, then reload
        pg.click('[data-a=fin]'); n = len(loads)
        release(root, 2); pg.evaluate(SHOW, 'visible'); pg.wait_for_timeout(2500)
        chk('with a dialog open it doesn\'t reload under the user\'s finger',
            pg.locator('.dlg').count() == 1 and len(loads) == n and pg.evaluate("window.__release") == 1)
        pg.evaluate(SHOW, 'hidden')
        try: pg.wait_for_function("window.__release === 2", timeout=10000)
        except Exception: pass
        chk('it reloads into the new version once the app goes to the background', pg.evaluate("window.__release") == 2)
        chk('only the newest version\'s files are cached', pg.evaluate("caches.keys()") == ['test-v2'])
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    sys.exit(0 if run(None) else 1)
