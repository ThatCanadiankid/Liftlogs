#!/usr/bin/env python3
"""End-to-end behaviour: workout lifecycle, legend, rest day, stale workouts, plan drag, day editor,
backup export/import, stats (details in test_stats.py), theme picker. Works on any weekday (the plan is seeded relative to today)."""
import datetime, json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, DAYS_OFFSET_REST, open_settings, PHONE, begin, ex, plan_with, seed, serve, today_dow


DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    t = today_dow(); rest_day = (t + DAYS_OFFSET_REST) % 7
    plan = plan_with([ex(1, 'Bench Press', 'Chest', 4), ex(2, 'Pull-Up', 'Lats', 4),
                      ex(3, 'Back Squat', 'Quads', 4), ex(4, 'Cable Crunch', 'Abs', 3)],
                     {2: [ex(7, 'Barbell Row', 'Upper Back', 4)]})
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(**PHONE, color_scheme='dark', accept_downloads=True)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1'); seed(pg, plan)
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1'))")
        legend = lambda g: pg.inner_text('.lc[data-g="%d"] b' % g).replace('\n', '')

        # locked until begin
        chk('Today is locked with a Begin button before starting', pg.locator('.lock').count() == 1 and pg.locator('[data-a=begin]').count() == 1)
        pg.click('[data-a=begin]'); pg.click('.dlg .btn:has-text("Cancel")')
        chk('cancelling the Begin dialog keeps it locked', S()['active'] is None)
        begin(pg)
        pg.click('.row:nth-child(1) .chk'); pg.click('.row:nth-child(2) .chk')
        chk('legend: Push 4/4 after bench', legend(0) == '4/4')
        chk('legend: Pull 4/4 after pull-up', legend(1) == '4/4')
        chk('legend: full group gets the .full class', pg.evaluate("document.querySelector('.lc[data-g=\"0\"]').classList.contains('full')"))
        chk('progress text under the map', pg.inner_text('#prog') == '2 of 4 done, 8 sets')
        pg.fill('.row:nth-child(3) .sets', '6'); pg.wait_for_timeout(100)
        chk('editing sets updates the legend total', legend(2) == '0/6')
        pg.click('.row:nth-child(3) .chk'); chk('ticking updates the legend', legend(2) == '6/6'); pg.click('.row:nth-child(3) .chk')

        # pause / resume
        pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Pause")'); pg.wait_for_timeout(300)
        chk('pause shows the paused banner, Resume and a locked list', pg.locator('.ban.paused').count() == 1 and pg.locator('[data-a=resume]').count() == 1 and pg.locator('.lock').count() == 1)
        pg.click('[data-a=resume]'); pg.wait_for_timeout(300)
        chk('resume keeps the ticks', pg.locator('.row.done').count() == 2 and pg.locator('[data-a=fin]').count() == 1)

        # discard (needs a second tap)
        pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Discard")')
        chk('discard asks for a second tap', pg.locator('.dlg').count() == 1)
        pg.locator('.dlg .btn.dng').click(); pg.wait_for_timeout(400)
        chk('discard returns to Begin with no saved banner or log', pg.locator('[data-a=begin]').count() == 1 and pg.locator('.ban').count() == 0 and not S()['logs'])

        # save, then delete the save
        begin(pg); pg.click('.row:nth-child(1) .chk'); pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(400)
        logs = S()['logs']; lg = list(logs.values())[0] if logs else {}
        chk('save writes one log with setsByMuscle and hides the CTA', len(logs) == 1 and lg.get('setsByMuscle') == {'Chest': 4} and pg.locator('.ban.bs').count() == 1 and pg.locator('.cta').count() == 0)
        pg.click('[data-a=delsave]'); pg.click('.dlg .btn:has-text("Delete")'); pg.wait_for_timeout(400)
        chk('deleting the save allows a new workout', pg.locator('[data-a=begin]').count() == 1 and not S()['logs'])

        # a workout left open from an earlier day is saved quietly on load
        y = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
        seed(pg, plan, active={'date': y, 't': 1, 'items': [dict(ex(1, 'Bench Press', 'Chest', 4), done=True)]})
        chk('yesterday\'s open workout is saved to logs and closed', y in S()['logs'] and S()['active'] is None)
        seed(pg, plan)

        # drag today's workout onto the next (rest) day
        pg.click('nav [data-v=edit]'); pg.wait_for_timeout(300)
        g = pg.locator('[data-drag="%d"]' % t).bounding_box(); tgt = pg.locator('.day.rest[data-day="%d"]' % rest_day).bounding_box()
        pg.mouse.move(g['x'] + g['width'] / 2, g['y'] + g['height'] / 2); pg.mouse.down()
        chk('picking up adds the ghost card and dims the slot', pg.locator('.ghost').count() == 1 and pg.locator('.day.lift').count() == 1)
        pg.mouse.move(tgt['x'] + 80, tgt['y'] + tgt['height'] / 2, steps=8)
        chk('hovering a rest day highlights it', pg.locator('.day.hot').count() == 1)
        pg.mouse.up(); pg.wait_for_timeout(500)
        pl = S()['plan']
        chk('drop moves the workout and cleans up', len(pl[str(rest_day)]) == 4 and len(pl[str(t)]) == 0 and pg.locator('.ghost').count() == 0
            and not pg.evaluate("document.body.classList.contains('dragging')"))
        g = pg.locator('[data-drag="%d"]' % rest_day).bounding_box()
        pg.mouse.move(g['x'] + 8, g['y'] + 30); pg.mouse.down(); pg.mouse.move(g['x'] + 60, g['y'] + 5, steps=4); pg.mouse.up(); pg.wait_for_timeout(500)
        chk('dropping on nothing leaves the plan alone', len(S()['plan'][str(rest_day)]) == 4 and pg.locator('.ghost').count() == 0)

        # drag onto another workout day: the two swap (and swapping back restores them)
        other = (t + 2) % 7
        def drag(src, dst):
            g = pg.locator('[data-drag="%d"]' % src).bounding_box(); tg = pg.locator('.day[data-day="%d"]' % dst).bounding_box()
            pg.mouse.move(g['x'] + g['width'] / 2, g['y'] + g['height'] / 2); pg.mouse.down()
            pg.mouse.move(tg['x'] + 80, tg['y'] + tg['height'] / 2, steps=8)
            hot = pg.locator('.day.full.hot[data-day="%d"]' % dst).count() == 1
            pg.mouse.up(); pg.wait_for_timeout(150); slid = pg.locator('.day.swapping').count() == 1
            pg.wait_for_timeout(400); return hot, slid
        hot, slid = drag(rest_day, other); pl = S()['plan']
        chk('hovering a workout day highlights it as a target', hot)
        chk('dropping on a workout day swaps the two (%s / %s)' % ([x['name'] for x in pl[str(rest_day)]], len(pl[str(other)])),
            [x['name'] for x in pl[str(rest_day)]] == ['Barbell Row'] and len(pl[str(other)]) == 4)
        chk('the other workout slides over, then both cards land', slid and pg.locator('.day.land').count() == 2 and pg.locator('.ghost').count() == 0)
        chk('the toast names both days', pg.inner_text('#toast') == 'Swapped %s and %s' % (DAYS[rest_day], DAYS[other]))
        drag(other, rest_day); pl = S()['plan']
        chk('swapping back restores the plan', len(pl[str(rest_day)]) == 4 and [x['name'] for x in pl[str(other)]] == ['Barbell Row'])

        # day editor
        pg.click('[data-a=open][data-day="%d"]' % rest_day); pg.wait_for_timeout(200)
        pg.click('.ex[data-id=e4]'); pg.wait_for_timeout(200)
        g0 = pg.evaluate("document.querySelector('.ex.sel').style.getPropertyValue('--g')")
        pg.click('.ex.sel .mainm'); pg.wait_for_timeout(350)
        chk('the main-muscle sheet has 19 tiles in Push/Pull/Legs/Core, current one marked',
            pg.locator('.sheet .tile').count() == 19
            and pg.evaluate("[...document.querySelectorAll('.sheet .tg')].map(t=>t.textContent).join()") == 'Push,Pull,Legs,Core'
            and pg.get_attribute('.sheet .tile.on', 'data-m') == 'Abs')
        pg.click('.sheet .tile[data-m="Chest"]'); pg.wait_for_timeout(200)
        g1 = pg.evaluate("document.querySelector('.ex.sel').style.getPropertyValue('--g')")
        chk('changing the muscle re-tints the card (%s -> %s)' % (g0, g1), g0 != g1 and g1 == 'var(--c0)')
        chk('picking a tile closes the sheet and saves the main muscle', pg.locator('.sheet').count() == 0
            and S()['plan'][str(rest_day)][3]['muscle'] == 'Chest' and pg.inner_text('.ex.sel .mainm b') == 'Chest')
        pg.click('.ex.sel .mainm'); pg.wait_for_timeout(350); pg.mouse.click(195, 20); pg.wait_for_timeout(150)
        chk('tapping outside the sheet closes it without a change', pg.locator('.sheet').count() == 0
            and S()['plan'][str(rest_day)][3]['muscle'] == 'Chest')
        pg.click('.ex.sel [data-a=up]'); pg.wait_for_timeout(150)
        chk('Up moves the exercise', S()['plan'][str(rest_day)][2]['id'] == 'e4')
        pg.click('[data-a=addex]'); pg.wait_for_timeout(200); pg.keyboard.type('Dips'); pg.wait_for_timeout(100)
        pg.click('[data-a=back]'); pg.wait_for_timeout(300)
        chk('a new exercise is saved', any(x['name'] == 'Dips' for x in S()['plan'][str(rest_day)]))

        # backup round trip
        open_settings(pg); pg.click('details.bk summary'); pg.wait_for_timeout(200)
        with pg.expect_download() as d: pg.click('[data-a=exp]')
        data = json.load(open(d.value.path()))
        chk('export downloads a liftlog JSON', data.get('app') == 'liftlog' and set(data['data']) == {'pm', 'logs', 'active', 'plan', 'goals', 'profile'})
        data['data']['plan'][str(t)] = [ex(99, 'Restored Row', 'Lats', 5)]
        f = os.path.join(tempfile.mkdtemp(), 'backup.json'); json.dump(data, open(f, 'w'))
        pg.set_input_files('#imp', f); pg.wait_for_timeout(300); pg.click('.dlg .btn:has-text("Restore")'); pg.wait_for_timeout(400)
        chk('import restores the backup', S()['plan'][str(t)][0]['name'] == 'Restored Row')

        # stats and rest day
        pg.click('nav [data-v=stats]'); chk('Stats shows the map, 19 goal rings and the heatmap', pg.locator('.stage #bm svg').count() > 0 and pg.locator('.ring').count() == 19 and pg.locator('.hm').count() == 1)
        seed(pg, {str(i): [] for i in range(7)}); pg.click('nav [data-v=home]'); pg.wait_for_timeout(300)
        chk('a rest day shows the rest screen and no button', pg.locator('.restbox').count() == 1 and pg.locator('.cta').count() == 0)

        # theme picker (the context emulates a dark phone)
        th = lambda: pg.evaluate("[document.documentElement.dataset.theme,getComputedStyle(document.body).backgroundColor,"
                                 "[...document.querySelectorAll('meta[name=theme-color]')].map(m=>m.content).join()]")
        pg.click('nav [data-v=edit]'); pg.wait_for_timeout(200)
        open_settings(pg)
        chk('theme picker in Settings, System selected by default', pg.locator('[data-a=theme].on').inner_text() == 'System' and th()[0] == 'dark')
        pg.click('.seg [data-t=light]'); pg.wait_for_timeout(300)
        chk('Light overrides a dark phone, status bar included (%s)' % th(), th() == ['light', 'rgb(236, 238, 243)', '#eceef3,#eceef3'])
        pg.reload(); pg.wait_for_selector('h1')
        chk('the choice survives a reload, and is saved in the profile', th()[0] == 'light' and S()['profile']['theme'] == 'light')
        open_settings(pg); pg.click('.seg [data-t=system]'); pg.wait_for_timeout(300)
        chk('System goes back to the phone setting', th() == ['dark', 'rgb(22, 26, 35)', '#161a23,#161a23'])
        pg.emulate_media(color_scheme='light'); pg.wait_for_timeout(200)
        chk('System follows the phone when it changes', th()[0] == 'light')
        pg.click('.seg [data-t=dark]'); pg.wait_for_timeout(300)
        chk('Dark overrides a light phone', th() == ['dark', 'rgb(22, 26, 35)', '#161a23,#161a23'] and pg.locator('[data-a=theme].on').inner_text() == 'Dark')
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
