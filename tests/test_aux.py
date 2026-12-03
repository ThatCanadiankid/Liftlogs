#!/usr/bin/env python3
"""Auxiliary muscles: an exercise has one main muscle plus optional `aux` muscles. Picking them in the day
editor, showing them on Today, lighting them on the map, and saving them at half the sets for stats."""
import datetime, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, begin, ex, lit, plan_with, seed, serve, today_dow

RING = "m=>document.querySelector('.ring[data-m=\"'+m+'\"] .rv').textContent"
# Fill and glow of a split clone (.fd = Front Delt, .ts = Triceps sliver), and what a CSS colour computes to.
CLONE = "c=>{const p=document.querySelector('#bm path.'+c),s=getComputedStyle(p);return [s.fill,s.filter!=='none']}"
PROBE = """x=>{const svg=document.querySelector('#bm svg'),p=document.createElementNS('http://www.w3.org/2000/svg','path');
 p.style.fill=x;svg.appendChild(p);const f=getComputedStyle(p).fill;p.remove();return f}"""
MUTED, LIGHT, STRONG = ('color-mix(in srgb,var(--c%d) 32%%,var(--mus))', 'color-mix(in srgb,var(--c%d) 62%%,var(--mus))', 'var(--c%d)')


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    t = today_dow(); today = datetime.date.today().isoformat()
    cgbp = dict(ex(1, 'Close-Grip Bench', 'Chest', 3), aux=['Front Delt', 'Triceps'])
    plan = plan_with([cgbp, ex(2, 'Pushdown', 'Triceps', 3), ex(3, 'Curl', 'Biceps', 3),
                      dict(ex(4, 'Row', 'Upper Back', 3), aux=['Traps']), ex(5, 'Shrug', 'Traps', 2)])
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1'); seed(pg, plan)
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1'))")

        # Today
        chk('the row shows the auxiliary muscles', pg.inner_text('.row:nth-child(1) .nm .aux') == '+ Front Delt, Triceps')
        chk('a row without auxiliary muscles shows just the main one', pg.inner_text('.row:nth-child(3) .nm small') == 'Biceps')
        begin(pg)
        chk('the workout copies the auxiliary muscles', S()['active']['items'][0]['aux'] == ['Front Delt', 'Triceps'])
        pg.click('.row:nth-child(1) .chk'); r = lit(pg)
        chk('ticking lights Chest, Front Delt and Triceps (4 + 2 + 8 shapes, got %d)' % r['lit'], r['lit'] == 14)
        clone, probe = (lambda c: pg.evaluate(CLONE, c)), (lambda x: pg.evaluate(PROBE, x))
        chk('auxiliary muscles are muted, with no lit outline (Front Delt %s)' % clone('fd'), clone('fd') == [probe(MUTED % 0), False]
            and clone('ts') == [probe(MUTED % 0), False])
        chk('muted is different from the main muscle\'s light shade', probe(MUTED % 0) != probe(LIGHT % 0))
        pg.click('.row:nth-child(2) .chk'); pg.wait_for_timeout(450)
        chk('ticking Pushdown makes Triceps main: full colour and outline (3 + 1.5 sets = strong)', clone('ts') == [probe(STRONG % 0), True])
        chk('Front Delt stays muted meanwhile', clone('fd') == [probe(MUTED % 0), False])
        pg.click('.row:nth-child(2) .chk'); pg.wait_for_timeout(450)
        chk('unticking Pushdown makes Triceps muted again', clone('ts') == [probe(MUTED % 0), False])
        # the Traps case: muted from the row, then the main muscle of the shrug
        fills = lambda: pg.evaluate("""()=>{const f=[...document.querySelectorAll('#bm svg path')].filter(p=>!(p.getAttribute('style')||'').includes('bm-background-fill')).map(p=>getComputedStyle(p).fill);
            const c={};f.forEach(x=>c[x]=(c[x]||0)+1);return c}""")
        pg.click('.row:nth-child(4) .chk'); pg.wait_for_timeout(450); f1 = fills()
        chk('Row: Traps lights muted blue (4 shapes)', f1.get(probe(MUTED % 1)) == 4 and f1.get(probe(LIGHT % 1)) == 4)
        pg.click('.row:nth-child(5) .chk'); pg.wait_for_timeout(450); f2 = fills()
        chk('Shrug: Traps becomes main, light blue with the row (2 + 1.5 sets is under 4): %s' % {k: v for k, v in f2.items() if v < 50},
            f2.get(probe(MUTED % 1)) is None and f2.get(probe(LIGHT % 1)) == 8)
        pg.click('.row:nth-child(5) .chk'); pg.wait_for_timeout(450)
        chk('unticking Shrug: Traps goes back to muted', fills().get(probe(MUTED % 1)) == 4)
        pg.click('.row:nth-child(4) .chk'); pg.wait_for_timeout(300)
        chk('the Push strip counts real sets, main muscle only', pg.inner_text('.lc[data-g="0"] b').replace('\n', '') == '3/6')
        pg.click('.row:nth-child(2) .chk'); pg.wait_for_timeout(200)
        pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(400)
        lg = S()['logs'][today]
        chk('saved: main muscle full sets, auxiliary half (%s)' % lg['setsByMuscle'],
            lg['setsByMuscle'] == {'Chest': 3, 'Front Delt': 1.5, 'Triceps': 4.5})
        chk('the log keeps each exercise\'s auxiliary muscles', lg['exercises'][0]['aux'] == ['Front Delt', 'Triceps'] and lg['exercises'][2]['aux'] == [])
        chk('the saved banner counts real sets (6, not 9)', 'Saved for today: 6 sets logged' in pg.inner_text('.ban'))

        # Stats
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(400)
        chk('Stats rings show half sets: Front Delt 1.5, Triceps 4.5, Chest 3',
            [pg.evaluate(RING, m) for m in ('Front Delt', 'Triceps', 'Chest', 'Biceps')] == ['1.5/10', '4.5/10', '3/10', '0/10'])
        chk('the weekly summary counts real sets', pg.inner_text('.stage .pr') == '6 sets in 1 workout')
        chk('the heatmap shades by real sets (6 = level 1)', 'l1' in pg.locator('.fold.vm .c.now').get_attribute('class'))
        chk('the Stats map lights all three muscles', lit(pg)['lit'] == 14)

        # day editor
        pg.click('nav [data-v=edit]'); pg.click('[data-a=open][data-day="%d"]' % t); pg.wait_for_timeout(200)
        chk('the collapsed row lists them', pg.inner_text('.ex[data-id=e1] small') == 'Chest + Front Delt, Triceps, 3 sets')
        pg.click('.ex[data-id=e1]'); pg.wait_for_timeout(200)
        chk('18 chips: every muscle except the main one', pg.locator('.ex.sel .chip').count() == 18 and pg.locator('.ex.sel .chip[data-m="Chest"]').count() == 0)
        chk('the current auxiliary muscles are on', pg.evaluate("[...document.querySelectorAll('.ex.sel .chip.on')].map(c=>c.dataset.m).join()") == 'Front Delt,Triceps')
        pg.click('.ex.sel .chip[data-m="Lats"]'); pg.click('.ex.sel .chip[data-m="Front Delt"]'); pg.wait_for_timeout(100)
        chk('tapping chips adds and removes, kept in Push/Pull/Legs/Core order', S()['plan'][str(t)][0]['aux'] == ['Triceps', 'Lats'])
        pg.click('.ex.sel .mainm'); pg.wait_for_timeout(350); pg.click('.sheet .tile[data-m="Triceps"]'); pg.wait_for_timeout(200)
        chk('choosing an auxiliary muscle as the main one drops it from auxiliary',
            S()['plan'][str(t)][0]['aux'] == ['Lats'] and pg.locator('.ex.sel .chip[data-m="Triceps"]').count() == 0
            and pg.locator('.ex.sel .chip[data-m="Chest"]').count() == 1)
        pg.click('.ex.sel .chip[data-m="Lats"]'); pg.wait_for_timeout(100)
        chk('turning the last one off leaves a plain exercise', 'aux' not in S()['plan'][str(t)][0])
        pg.click('.ex.sel .top'); pg.wait_for_timeout(150)
        chk('collapsing shows the plain exercise', pg.inner_text('.ex[data-id=e1] small') == 'Triceps, 3 sets')

        # more shades than the library's 10 codes: 4 groups x strong + light + muted would be 11 here
        big = [dict(ex(10 + i, m, m, n), done=True, aux=a) for i, (m, n, a) in enumerate([
            ('Chest', 4, ['Front Delt']), ('Triceps', 2, []), ('Lats', 4, ['Traps']), ('Biceps', 2, []),
            ('Quads', 4, ['Glutes']), ('Calves', 2, []), ('Abs', 4, ['Obliques'])])]
        seed(pg, plan, active={'date': today, 't': 1, 'items': big}); pg.wait_for_timeout(500)
        f = pg.evaluate("""()=>{const f=[...document.querySelectorAll('#bm svg path')].filter(p=>!(p.getAttribute('style')||'').includes('bm-background-fill')).map(p=>getComputedStyle(p).fill);
            return new Set(f).size}""")
        chk('over 10 shades: still renders, muted falls back to light (%d distinct fills incl. resting)' % f,
            f == 9 and pg.evaluate(CLONE, 'fd') == [pg.evaluate(PROBE, LIGHT % 0), False])
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
