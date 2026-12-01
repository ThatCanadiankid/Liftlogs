#!/usr/bin/env python3
"""The library draws some regions as several shapes that belong to different muscles. app.js splits them by
cloning (see SPLITS and splitRegions in app.js). Check each half lights only with its own muscle."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, begin, ex, lit, plan_with, seed, serve

# Is every clone of a class painted in a non-resting colour?
CLONE_LIT = """c=>{const all=[...document.querySelectorAll('#bm svg path')].filter(p=>!(p.getAttribute('style')||'').includes('bm-background-fill'));
 const f=p=>getComputedStyle(p).fill,cnt={};all.forEach(p=>cnt[f(p)]=(cnt[f(p)]||0)+1);
 const base=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0][0],cl=[...document.querySelectorAll('#bm path.'+c)];
 return cl.length>0&&cl.every(p=>f(p)!==base)}"""


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        items = [ex(1, 'Overhead Press', 'Front Delt', 3), ex(2, 'Lateral Raise', 'Lateral Delt', 3),
                 ex(3, 'Squat', 'Quads', 3), ex(4, 'Calf Raise', 'Calves', 3),
                 ex(5, 'Curl', 'Biceps', 3), ex(6, 'Pushdown', 'Triceps', 3),
                 ex(7, 'Crunch', 'Abs', 3), ex(8, 'Side Bend', 'Obliques', 3), ex(9, 'Hip Abduction', 'Abductors', 3)]
        seed(pg, plan_with(items))
        chk('clones exist before the workout starts', lit(pg, 100)['clones'] == {'fd': 2, 'kp': 2, 'ts': 2, 'ua': 2, 'ma': 2, 'ab': 2})
        begin(pg)
        cl = lambda c: pg.evaluate(CLONE_LIT, c)
        tick = lambda i: (pg.click('.row:nth-child(%d) .chk' % i), pg.wait_for_timeout(450))
        # delts
        tick(1); r1 = lit(pg, 0); chk('Front Delt lights 2 shapes, the inner (.fd) ones', r1['lit'] == 2 and cl('fd'))
        tick(1); chk('unticking Front Delt clears it', lit(pg, 0)['lit'] == 0)
        tick(2); r2 = lit(pg, 0); chk('Lateral Delt lights 2 shapes, not .fd', r2['lit'] == 2 and not cl('fd'))
        chk('Front and Lateral Delt share no shape', not set(r1['xs']) & set(r2['xs']))
        tick(2)
        # knees
        tick(3); chk('Quads lights the kneecaps (.kp) but not the abductor strip (.ab)', cl('kp') and not cl('ab')); tick(3)
        tick(9); chk('Abductors lights only the abductor strip (2 shapes)', cl('ab') and lit(pg, 0)['lit'] == 2); tick(9)
        tick(4); chk('Calves does not light the kneecaps', not cl('kp')); tick(4)
        # arms
        tick(6); chk('Triceps lights the outer arm sliver (.ts)', cl('ts')); tick(6)
        tick(5); chk('Biceps does not light the sliver', not cl('ts')); tick(5)
        # torso: the ab blocks split out of serratus-anterior and obliques
        tick(7); chk('Abs lights the top and middle ab blocks (.ua, .ma)', cl('ua') and cl('ma')); tick(7)
        tick(8); chk('Obliques lights neither set of ab blocks', not cl('ua') and not cl('ma'))
        chk('Abs and Obliques share no shape', lit(pg, 0)['lit'] == 6); tick(8)
        tick(5)
        # re-render keeps the splits
        tick(1)
        pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Pause")'); pg.wait_for_timeout(300)
        pg.click('[data-a=resume]'); r = lit(pg)
        chk('after pause and resume the clones are rebuilt and lit (%s, lit %d)' % (r['clones'], r['lit']),
            r['clones'] == {'fd': 2, 'kp': 2, 'ts': 2, 'ua': 2, 'ma': 2, 'ab': 2} and cl('fd'))
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
