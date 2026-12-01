#!/usr/bin/env python3
"""Stats page: this week's sets per muscle (Monday to Sunday, saved workouts only), the one-colour body map,
the goal rings and holding one to edit its goal, the month heatmap and its year view, and goals in backups."""
import datetime, json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, ex, lit, log, open_adv, plan_with, seed, serve

RING = "m=>{const r=document.querySelector('.ring[data-m=\"'+m+'\"]');return r&&{v:r.querySelector('.rv').textContent,hit:r.classList.contains('hit'),badge:!!r.querySelector('.badge')}}"


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    today = datetime.date.today(); monday = today - datetime.timedelta(days=today.weekday())
    last_sunday = monday - datetime.timedelta(days=1)
    logs = {today.isoformat(): log(today, {'Chest': 10, 'Lats': 4}),
            last_sunday.isoformat(): log(last_sunday, {'Quads': 12, 'Chest': 6})}
    if today != monday:  # another day earlier this week adds to the same week
        logs[monday.isoformat()] = log(monday, {'Lats': 3})
    lats = 7 if today != monday else 4
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(**PHONE, color_scheme='dark', accept_downloads=True)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1'))")
        ring = lambda m: pg.evaluate(RING, m)

        # an active (unsaved) workout must not count
        seed(pg, plan_with([ex(1, 'Squat', 'Quads', 5)]), logs=logs,
             active={'date': today.isoformat(), 't': 1, 'items': [dict(ex(1, 'Squat', 'Quads', 5), done=True)]})
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(500)

        # rings
        chk('19 muscle rings, grouped Push/Pull/Legs/Core', pg.locator('.ring').count() == 19
            and pg.evaluate("[...document.querySelectorAll('.ring')].map(r=>r.dataset.m).slice(0,4).join()") == 'Chest,Front Delt,Lateral Delt,Triceps')
        c = ring('Chest'); chk('Chest counts only this week: 10/10, with the goal badge (%s)' % c, c['v'] == '10/10' and c['hit'] and c['badge'])
        l = ring('Lats'); chk('Lats %d/10, no badge (%s)' % (lats, l), l['v'] == '%d/10' % lats and not l['hit'] and not l['badge'])
        q = ring('Quads'); chk('last week and the unsaved workout are not counted (Quads %s)' % q['v'], q['v'] == '0/10')
        chk('ring progress drawn only for muscles with sets', pg.locator('.ring[data-m="Quads"] .pg').count() == 0
            and pg.get_attribute('.ring[data-m="Chest"] .pg', 'stroke-dasharray') == '100.0 100')
        chk('summary under the map', pg.inner_text('.stage .pr') == '%d sets in %d workout%s' % (10 + lats, len(logs) - 1, 's' if len(logs) > 2 else ''))

        # body map: chest and lats lit (4 shapes each), chest at its goal is brighter than lats
        r = lit(pg); chk('body map lights Chest and Lats only (%d shapes)' % r['lit'], r['lit'] == 8)
        fills = pg.evaluate("""()=>{const f=[...document.querySelectorAll('#bm svg path')].filter(p=>!(p.getAttribute('style')||'').includes('bm-background-fill')).map(p=>getComputedStyle(p).fill);
            const c={};f.forEach(x=>c[x]=(c[x]||0)+1);return Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(1).map(e=>e[0])}""")
        chk('one colour family, two brightness levels (%s)' % fills, len(fills) == 2)

        # heatmap
        cell = lambda d: pg.locator('.fold.vm .c').nth(d.day - 1)
        chk('today is outlined and shaded for 14 sets (level 2)', 'now' in cell(today).get_attribute('class') and 'l2' in cell(today).get_attribute('class'))
        if last_sunday.month == today.month:
            chk('last Sunday is shaded for 18 sets', 'l2' in cell(last_sunday).get_attribute('class'))
        chk('month view first, year hidden', pg.locator('.hm.open').count() == 0 and pg.locator('.hm[aria-expanded=false]').count() == 1)
        pg.click('.hm'); pg.wait_for_timeout(450)
        ndays = (datetime.date(today.year, 12, 31) - datetime.date(today.year, 1, 1)).days + 1
        yr = pg.evaluate('''()=>[...document.querySelectorAll('.yr .yg')].map(g=>({w:+g.style.getPropertyValue('--w'),
            cells:g.querySelectorAll('.c').length,labels:[...g.querySelectorAll('.ml')].map(l=>l.textContent).filter(Boolean)}))''')
        chk('tapping reveals the year as week columns in two bands, every day once, 12 month labels (%s)'
            % [(b['w'], b['cells']) for b in yr], pg.locator('.hm.open').count() == 1 and len(yr) == 2
            and sum(b['cells'] for b in yr) == ndays and sum(len(b['labels']) for b in yr) == 12
            and abs(yr[0]['w'] - yr[1]['w']) <= 1 and pg.locator('.yr .c.now').count() == 1)
        jan1 = pg.evaluate("[...document.querySelectorAll('.yr .yg')[0].children].findIndex(c=>c.classList.contains('c'))")
        chk('Jan 1 sits in its weekday row (row %d of the first week)' % (jan1 - 8),
            jan1 - 8 == 1 + datetime.date(today.year, 1, 1).weekday())
        if last_sunday.year == today.year:
            idx = (last_sunday - datetime.date(today.year, 1, 1)).days
            chk('last Sunday is shaded in the year grid', 'l2' in pg.locator('.yr .c').nth(idx).get_attribute('class'))
        chk('year header counts this year\'s workouts', pg.inner_text('.hmh small') == '%d workouts this year' % sum(k.startswith(str(today.year)) for k in logs))
        pg.click('.hm'); pg.wait_for_timeout(450)
        chk('tapping again goes back to the month', pg.locator('.hm.open').count() == 0)

        # tap vs hold
        pg.click('.ring[data-m="Lats"]'); pg.wait_for_timeout(150)
        chk('a short tap shows a hint, not the dialog', pg.locator('.dlg').count() == 0 and 'Hold' in pg.inner_text('#toast'))
        pg.locator('.ring[data-m="Chest"]').scroll_into_view_if_needed()  # tapping Lats scrolled the row
        bx = pg.locator('.ring[data-m="Chest"]').bounding_box()
        pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(250)
        pg.mouse.move(bx['x'] + bx['width'] / 2 + 40, bx['y'] + 30); pg.wait_for_timeout(400); pg.mouse.up()
        chk('moving the finger cancels the hold', pg.locator('.dlg').count() == 0)
        pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(600)
        chk('holding a ring opens its goal dialog', pg.locator('.dlg').count() == 1 and 'Chest' in pg.inner_text('.dlg h2') and pg.input_value('#gv') == '10')
        pg.mouse.up(); pg.wait_for_timeout(200)
        chk('releasing the hold does not close the dialog', pg.locator('.dlg').count() == 1)
        pg.click('.dlg [data-d="1"]'); pg.click('.dlg [data-d="1"]')
        chk('+ steps the goal', pg.input_value('#gv') == '12')
        pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(300)
        c = ring('Chest'); chk('new goal saved and shown: 10/12, badge gone (%s)' % c, S()['goals'] == {'Chest': 12} and c['v'] == '10/12' and not c['hit'])
        pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(600); pg.mouse.up()
        pg.fill('#gv', '0'); pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(200)
        chk('a goal below 1 is stored as 1', S()['goals']['Chest'] == 1)
        pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(600); pg.mouse.up()
        pg.fill('#gv', '12'); pg.click('.dlg .btn:has-text("Cancel")'); pg.wait_for_timeout(200)
        chk('Cancel leaves the goal alone', S()['goals']['Chest'] == 1)

        # backups: goals go out and come back; an old backup without goals still imports
        pg.click('nav [data-v=edit]'); open_adv(pg); pg.click('details.bk summary')
        with pg.expect_download() as d: pg.click('[data-a=exp]')
        data = json.load(open(d.value.path()))
        chk('export includes goals', data['data'].get('goals') == {'Chest': 1})
        data['data']['goals'] = {'Lats': 7}
        f = os.path.join(tempfile.mkdtemp(), 'b.json'); json.dump(data, open(f, 'w'))
        pg.set_input_files('#imp', f); pg.click('.dlg .btn:has-text("Restore")'); pg.wait_for_timeout(300)
        chk('import restores goals', S()['goals'] == {'Lats': 7})
        del data['data']['goals']; json.dump(data, open(f, 'w'))
        pg.set_input_files('#imp', f); pg.click('.dlg .btn:has-text("Restore")'); pg.wait_for_timeout(300)
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        chk('a backup from before goals imports with every goal at 10', S()['goals'] == {} and ring('Lats')['v'] == '%d/10' % lats)

        # saved data from before this version (no goals key) loads
        st = S(); del st['goals']
        pg.evaluate("s=>localStorage.setItem('liftlog.v1',JSON.stringify(s))", st); pg.reload(); pg.wait_for_selector('h1')
        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        chk('data saved before goals existed still loads', ring('Chest')['v'] == '10/10')

        # an empty week
        seed(pg, plan_with([])); pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        chk('empty week: message, every ring at 0, nothing lit', pg.inner_text('.stage .pr') == 'No workouts saved this week yet'
            and pg.locator('.ring.hit').count() == 0 and lit(pg)['lit'] == 0)
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
