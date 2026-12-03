#!/usr/bin/env python3
"""Lift Log's own body map (app/bodymap.js, LLBody): both bodies cover every muscle in both directions (no muscle
missing, no stray names), left and right mirror each other, structural parts never light, the female body is a
different drawing, the map follows the profile's body choice, and Settings switches it."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, MUSCLES, PHONE, begin, ex, lit, open_settings, plan_with, seed, serve


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')

        for body in ('male', 'female'):
            sh = pg.evaluate('b=>LLBody.shapes(b)', body)
            names = {s['muscle'] for s in sh}
            chk('%s: every one of the 19 muscles is drawn, and nothing else' % body, names == set(MUSCLES))
            sides = {}
            for s in sh: sides.setdefault((s['muscle'], s['view']), []).append(s['side'])
            chk('%s: every muscle shape comes as a mirrored left/right pair' % body,
                all(v.count('l') == v.count('r') and 'c' not in v for v in sides.values()))
        chk('the female body is a different drawing (other outlines, with hair)',
            pg.evaluate("LLBody.svg('male')") != pg.evaluate("LLBody.svg('female')") and 'hair' in pg.evaluate("LLBody.svg('female')")
            and 'hair' not in pg.evaluate("LLBody.svg('male')"))
        chk('structural parts (head, hands, knees, feet) carry no muscle', pg.evaluate(
            "()=>{const d=document.createElement('div');d.innerHTML=LLBody.svg('male');return [...d.querySelectorAll('.st')].every(e=>!e.dataset.m)&&d.querySelectorAll('.st').length>=10}"))
        chk('the map uses no library (BodyMuscles is gone)', pg.evaluate("typeof BodyMuscles") == 'undefined')

        # the app's map: male unless the profile says female; painting is per muscle
        seed(pg, plan_with([ex(1, 'Bench', 'Chest', 4), ex(2, 'Squat', 'Quads', 4)]))
        chk('the Today map shows the male body by default', pg.locator('#bm svg.male').count() == 1)
        begin(pg); pg.click('.row:nth-child(1) .chk'); r = lit(pg)
        chk('ticking Bench lights exactly Chest (%s)' % r['muscles'], r['muscles'] == ['Chest'])
        pg.click('.row:nth-child(1) .chk'); pg.wait_for_timeout(200)
        chk('unticking clears it', lit(pg)['lit'] == 0)
        open_settings(pg)
        chk('Settings has a Male / Female body map choice, Male selected', pg.locator('[data-a=pbody]').count() == 2
            and pg.get_attribute('[data-a=pbody].on', 'data-b') == 'male')
        pg.click('[data-a=pbody][data-b=female]'); pg.wait_for_timeout(150)
        chk('choosing Female saves it in the profile', pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1')).profile.body") == 'female')
        pg.click('#app .back'); pg.click('.row:nth-child(2) .chk'); r = lit(pg)
        chk('the Today map is now the female body, and still lights the right muscle (%s)' % r['muscles'],
            pg.locator('#bm svg.female').count() == 1 and r['muscles'] == ['Quads'])
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        chk('Stats uses the female body too', pg.locator('#bm svg.female').count() == 1)
        chk('local only (no sign-in): no body-type question pops up', pg.locator('.sheet.bodyq').count() == 0)
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
