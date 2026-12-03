#!/usr/bin/env python3
"""The female body map (app/female.js): it reshapes the library's figure in place, so every shape keeps its
muscle and the split clones still work; it's chosen from the profile (Settings: Body map), and Stats uses it too.
Lit counts per muscle on both figures are checked in test_muscle_counts.py."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, begin, ex, lit, open_settings, plan_with, seed, serve

SHAPE = """()=>{const p=[...document.querySelectorAll('#bm svg path')];
  return {n:p.length, d:p.map(x=>x.getAttribute('d')).join('|'), vb:document.querySelector('#bm svg').getAttribute('viewBox'),
  hair:document.querySelectorAll('#bm svg path.hair').length, splits:document.querySelectorAll('#bm svg path.fd,#bm svg path.ab,#bm svg path.ua').length}}"""


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        plan = plan_with([ex(1, 'Bench', 'Chest', 4), ex(2, 'Squat', 'Quads', 4)])
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1'))")

        seed(pg, plan); male = pg.evaluate(SHAPE)
        chk('male by default: the library figure, untouched', pg.locator('#bm svg.female').count() == 0 and male['hair'] == 0)
        seed(pg, plan, profile={'body': 'female'}); fem = pg.evaluate(SHAPE)
        chk('female: the same shapes plus four hair-bun paths, with new outlines (%d vs %d paths)' % (fem['n'], male['n']),
            pg.locator('#bm svg.female').count() == 1 and fem['n'] == male['n'] + 4 and fem['hair'] == 4 and fem['d'] != male['d'])
        chk('the split shapes (front delt, abductors, top abs) are still there', fem['splits'] == male['splits'] > 0)
        chk('the view box grows upward to fit the bun (%s)' % fem['vb'], fem['vb'].split()[1] == '-3.2')
        chk('nothing female.js draws is left at the old coordinates (every shape was reshaped)', pg.evaluate(
            """()=>{const D=BodyMuscles.MUSCLE_DEFS,old=new Set(Object.values(D).flatMap(d=>d.path.split(/(?=M\\s)/).map(s=>s.trim())));
               return [...document.querySelectorAll('#bm svg path')].every(p=>!(p.getAttribute('d')||'').split(/(?=M\\s)/).some(s=>old.has(s.trim())))}"""))

        begin(pg); pg.click('.row:nth-child(1) .chk'); r = lit(pg)
        chk('ticking Bench lights Chest\'s 4 shapes on the female figure (%d)' % r['lit'], r['lit'] == 4)
        pg.click('.row:nth-child(2) .chk'); r = lit(pg)
        chk('and Squat adds Quads\' 6 (%d)' % r['lit'], r['lit'] == 10)
        pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(300)
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        chk('Stats uses the female figure and lights the week\'s muscles', pg.locator('#bm svg.female').count() == 1
            and lit(pg)['lit'] == 10)

        open_settings(pg)
        chk('Settings has a Male / Female body map choice, Female selected', pg.locator('[data-a=pbody]').count() == 2
            and pg.get_attribute('[data-a=pbody].on', 'data-b') == 'female')
        pg.click('[data-a=pbody][data-b=male]'); pg.wait_for_timeout(150)
        chk('choosing Male saves it in the profile', S()['profile']['body'] == 'male')
        pg.click('#app .back'); pg.wait_for_timeout(200)
        chk('and the map goes back to the male figure', pg.locator('#bm svg').count() == 1 and pg.locator('#bm svg.female').count() == 0)
        chk('local only (no sign-in): the body question never pops up', pg.locator('.sheet.bodyq').count() == 0)
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
