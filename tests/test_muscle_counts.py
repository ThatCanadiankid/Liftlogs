#!/usr/bin/env python3
"""Tick each muscle on its own: only that muscle lights, with the expected number of shapes (bodymap.js).

If you change a mapping on purpose, render it, check it visually, then update EXPECTED here."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, MUSCLES, PHONE, SHOTS, begin, ex, lit, plan_with, seed, serve

# Shapes per muscle in our own map (bodymap.js): both sides, front and back views. Checked by eye 2026-12-03.
EXPECTED = {'Chest': 2, 'Front Delt': 2, 'Lateral Delt': 2, 'Rear Delt': 2, 'Biceps': 2, 'Triceps': 4,
            'Forearms': 8, 'Abs': 8, 'Obliques': 8, 'Traps': 4, 'Upper Back': 2, 'Lats': 2, 'Lower Back': 2,
            'Glutes': 4, 'Quads': 6, 'Adductors': 4, 'Abductors': 2, 'Hamstrings': 4, 'Calves': 12}


def run(url, shots=False):
    ok, errs = True, []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        seed(pg, plan_with([ex(i, m + ' ex', m, 3) for i, m in enumerate(MUSCLES, 1)])); begin(pg)
        for i, m in enumerate(MUSCLES, 1):
            pg.click('.row:nth-child(%d) .chk' % i); r = lit(pg); n = r['lit'] if r['muscles'] == [m] else -1
            good = n == EXPECTED[m]; ok &= good
            print('  %-4s %-12s lit %2d (expected %2d)' % ('ok' if good else 'FAIL', m, n, EXPECTED[m]))
            if shots: pg.locator('#bm').screenshot(path='%s/muscle-%02d-%s.png' % (SHOTS, i, m.replace(' ', '_')))
            pg.click('.row:nth-child(%d) .chk' % i); pg.wait_for_timeout(200)
        b.close()
    if errs: print('  page errors:', errs)
    return ok and not errs


if __name__ == '__main__':
    os.makedirs(SHOTS, exist_ok=True)
    with serve(APP) as url: sys.exit(0 if run(url, shots='--shots' in sys.argv) else 1)
