#!/usr/bin/env python3
"""The "What's new" sheet: shown once per update summary (app/updates.js) to people who already used the app,
never on a fresh install, dismissed with Got it or a tap outside, and reopened from Settings."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, ex, plan_with, seed, serve


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1'); pg.wait_for_timeout(300)
        top = pg.evaluate('UPDATES[0]'); seen = lambda: pg.evaluate("localStorage.getItem('liftlog.seen')")
        chk('updates.js loads, newest entry first with an id and items', isinstance(top['id'], int) and len(top['items']) > 0
            and all(len(i) == 2 for i in top['items']))
        chk('a fresh install shows no sheet but remembers the summary', pg.locator('.sheet.wn').count() == 0 and seen() == str(top['id']))

        # someone who used the app before this update: data saved, summary not seen
        seed(pg, plan_with([ex(1, 'Bench Press', 'Chest', 4)]))
        pg.evaluate("localStorage.removeItem('liftlog.seen')"); pg.reload(); pg.wait_for_selector('.sheet.wn')
        chk('an existing user sees the sheet with every item', pg.locator('.sheet.wn li').count() == len(top['items'])
            and pg.inner_text('.sheet.wn li b >> nth=0') == top['items'][0][0])
        pg.click('.sheet.wn .ok'); pg.wait_for_timeout(200)
        chk('Got it closes it and remembers it', pg.locator('.sheet.wn').count() == 0 and seen() == str(top['id']))
        pg.reload(); pg.wait_for_selector('h1'); pg.wait_for_timeout(300)
        chk('it does not come back on the next open', pg.locator('.sheet.wn').count() == 0)

        # a later update: the stored id is older, so the new summary shows; tapping outside also dismisses it
        pg.evaluate("localStorage.setItem('liftlog.seen', '0')"); pg.reload(); pg.wait_for_selector('.sheet.wn')
        pg.mouse.click(195, 30); pg.wait_for_timeout(200)
        chk('a newer summary shows, and tapping outside dismisses and remembers it', pg.locator('.sheet.wn').count() == 0 and seen() == str(top['id']))

        pg.click('#me'); pg.wait_for_selector('.prof'); pg.click('[data-a=wn]'); pg.wait_for_timeout(300)
        chk('Settings has a row that reopens it', pg.locator('.sheet.wn').count() == 1)
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
