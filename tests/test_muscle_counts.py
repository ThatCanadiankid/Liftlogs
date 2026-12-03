#!/usr/bin/env python3
"""Tick each muscle on its own and count the lit body-map shapes, on the male and the female figure. Guards the RG
mapping and the split clones (female.js only moves points, so both figures light the same shapes).

If you change a mapping on purpose, render it, check it visually, then update EXPECTED here."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, MUSCLES, PHONE, SHOTS, begin, ex, lit, plan_with, seed, serve

# Number of lit paths (left + right sides, front and back views) per muscle, verified visually 2026-11-30.
# Abductors (the upper outer thigh strip, split out of quads) was added from the user's screenshot on 2026-12-01.
# Abs and Obliques were remapped from the user's annotated screenshots (Abs = the centre column, Obliques = the sides).
EXPECTED = {'Chest': 4, 'Front Delt': 2, 'Lateral Delt': 2, 'Rear Delt': 4, 'Biceps': 2, 'Triceps': 8,
            'Forearms': 6, 'Abs': 6, 'Obliques': 6, 'Traps': 4, 'Upper Back': 4, 'Lats': 4, 'Lower Back': 5,
            'Glutes': 4, 'Quads': 6, 'Adductors': 2, 'Abductors': 2, 'Hamstrings': 4, 'Calves': 10}


def run(url, shots=False):
    ok, errs = True, []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        for body in ('male', 'female'):
            seed(pg, plan_with([ex(i, m + ' ex', m, 3) for i, m in enumerate(MUSCLES, 1)]), profile={'body': body}); begin(pg)
            good = pg.locator('#bm svg.female').count() == (body == 'female'); ok &= good
            print('  %-4s the map shows the %s figure' % ('ok' if good else 'FAIL', body))
            for i, m in enumerate(MUSCLES, 1):
                pg.click('.row:nth-child(%d) .chk' % i); n = lit(pg)['lit']
                good = n == EXPECTED[m]; ok &= good
                print('  %-4s %-6s %-12s lit %2d (expected %2d)' % ('ok' if good else 'FAIL', body, m, n, EXPECTED[m]))
                if shots: pg.locator('#bm').screenshot(path='%s/muscle-%s-%02d-%s.png' % (SHOTS, body, i, m.replace(' ', '_')))
                pg.click('.row:nth-child(%d) .chk' % i); pg.wait_for_timeout(200)
        b.close()
    if errs: print('  page errors:', errs)
    return ok and not errs


if __name__ == '__main__':
    os.makedirs(SHOTS, exist_ok=True)
    with serve(APP) as url: sys.exit(0 if run(url, shots='--shots' in sys.argv) else 1)
