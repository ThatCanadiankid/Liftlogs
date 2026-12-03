#!/usr/bin/env python3
"""Settings (profile, theme, saved workouts, backup, What's new), and editing a saved workout: an old-format log
(no auxiliary muscles, no ids) gets auxiliary muscles, new set counts, done toggles, a new main muscle, an added
and a deleted exercise, with setsByMuscle recomputed each time and the plan left alone."""
import datetime, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, ex, log, open_settings, plan_with, seed, serve


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    today = datetime.date.today(); yd = today - datetime.timedelta(days=1); old = today - datetime.timedelta(days=9)
    k = yd.isoformat()
    ylog = log(yd, {'Chest': 4}); ylog['exercises'] = [{'name': 'Bench Press', 'muscle': 'Chest', 'sets': 4, 'done': True},
                                                       {'name': 'Curl', 'muscle': 'Biceps', 'sets': 3, 'done': False}]
    plan = plan_with([ex(1, 'Squat', 'Quads', 4)])
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme='dark').new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        seed(pg, plan, logs={k: ylog, old.isoformat(): log(old, {'Lats': 3})})
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('liftlog.v1'))")
        by = lambda: S()['logs'][k]['setsByMuscle']
        plan0 = json.dumps(S()['plan'])

        pg.click('nav [data-v=edit]'); pg.wait_for_timeout(200)
        chk('Edit plan no longer has theme or backup', pg.locator('.thm, details.bk, details.adv').count() == 0)
        chk('a profile button sits at the top right of every screen', pg.is_visible('#me'))
        open_settings(pg)
        order = pg.evaluate("[...document.querySelectorAll('#app .prof, #app .thm, #app [data-a=logs], #app details.bk, #app [data-a=wn]')].map(x=>x.className.split(' ')[0]||x.dataset.a).join()")
        chk('Settings: profile, theme, body map, saved workouts, backup, What\'s new, in that order (%s)' % order, order == 'prof,thm,thm,lgb,bk,lgb')
        chk('local only: the profile says it\'s on this phone, and there\'s no Sign out', 'Saved on this phone' in pg.inner_text('.prof')
            and pg.locator('[data-a=signout]').count() == 0 and not pg.is_visible('#me'))
        pg.fill('[data-f=pname]', 'Bo'); pg.click('[data-a=pcolor][data-c="2"]'); pg.wait_for_timeout(150)
        chk('the display name and colour are saved in the profile and shown on the avatar', S()['profile'] == {'name': 'Bo', 'color': 2}
            and pg.inner_text('.prof .av') == 'B' and 'c2' in pg.get_attribute('.prof .av', 'style'))
        chk('the name on the profile card updates as you type', pg.inner_text('.prof b') == 'Bo')
        off = pg.evaluate("""()=>{const a=document.querySelector('.prof .av'),r=document.createRange();r.selectNodeContents(a);
            const t=r.getBoundingClientRect(),b=a.getBoundingClientRect();return [t.x+t.width/2-(b.x+b.width/2), t.y+t.height/2-(b.y+b.height/2)]}""")
        chk('the initial is centred in the big avatar (offset %s px)' % [round(v, 1) for v in off], all(abs(v) <= 1.5 for v in off))
        pg.click('[data-a=logs]'); pg.wait_for_timeout(200)
        chk('the list shows every saved workout, newest first', pg.locator('.lgr').count() == 2
            and pg.get_attribute('.lgr >> nth=0', 'data-k') == k and 'Bench Press' in pg.inner_text('.lgr >> nth=0')
            and '4 sets' in pg.inner_text('.lgr >> nth=0'))
        pg.click('.lgr[data-k="%s"]' % k); pg.wait_for_timeout(200)
        chk('the workout opens like a plan day: weekday heading, numbered rows', pg.inner_text('h1') == yd.strftime('%A')
            and pg.locator('.ex').count() == 2 and 'Saved workout' in pg.inner_text('.hd .sub'))
        chk('the exercise that wasn\'t done is shown faded and marked', 'off' in pg.get_attribute('.ex >> nth=1', 'class')
            and 'not done' in pg.inner_text('.ex >> nth=1'))

        pg.click('.ex >> nth=0'); pg.wait_for_timeout(200)
        chk('the open exercise has the main-muscle button, chips, Sets and a Done toggle', pg.locator('.ex.sel .mainm').count() == 1
            and pg.locator('.ex.sel .chip').count() == 18 and pg.locator('.ex.sel .donet.on').count() == 1
            and 'Sets' in pg.inner_text('.ex.sel') and 'Default sets' not in pg.inner_text('.ex.sel'))
        pg.click('.ex.sel .chip[data-m="Triceps"]'); pg.click('.ex.sel .chip[data-m="Front Delt"]'); pg.wait_for_timeout(100)
        chk('adding auxiliary muscles recomputes the stats at half sets (%s)' % by(), by() == {'Chest': 4, 'Front Delt': 2, 'Triceps': 2})
        pg.fill('.ex.sel [data-f=sets]', '5'); pg.wait_for_timeout(100)
        chk('changing the sets recomputes them (%s)' % by(), by() == {'Chest': 5, 'Front Delt': 2.5, 'Triceps': 2.5})

        pg.click('.ex >> nth=1'); pg.wait_for_timeout(200); pg.click('.ex.sel .donet'); pg.wait_for_timeout(150)
        chk('marking an exercise done adds it to the stats', by().get('Biceps') == 3 and pg.locator('.ex.sel .donet.on').count() == 1)
        pg.click('.ex.sel .mainm'); pg.wait_for_timeout(350); pg.click('.sheet .tile[data-m="Forearms"]'); pg.wait_for_timeout(200)
        chk('the main-muscle picker works here too', by().get('Forearms') == 3 and 'Biceps' not in by())
        pg.click('.ex.sel .donet'); pg.wait_for_timeout(150)
        chk('marking it not done takes it out again', 'Forearms' not in by())

        pg.click('[data-a=addex]'); pg.wait_for_timeout(200); pg.keyboard.type('Dips'); pg.wait_for_timeout(100)
        chk('an added exercise counts as done', S()['logs'][k]['exercises'][2]['done'] is True and by().get('Chest') == 8)
        pg.click('[data-a=addex]'); pg.wait_for_timeout(200)
        pg.click('.ex >> nth=1'); pg.wait_for_timeout(150); pg.click('.ex.sel [data-a=del]'); pg.wait_for_timeout(150)
        chk('deleting an exercise removes it', [x['name'] for x in S()['logs'][k]['exercises']] == ['Bench Press', 'Dips', ''])
        pg.click('[data-a=back]'); pg.wait_for_timeout(200)
        chk('going back drops unnamed exercises and returns to the list', pg.inner_text('h1') == 'Saved workouts'
            and [x['name'] for x in S()['logs'][k]['exercises']] == ['Bench Press', 'Dips'])
        chk('the list shows the new total (5 + 3 = 8 sets)', '8 sets' in pg.inner_text('.lgr >> nth=0'))
        pg.click('[data-a=back]'); pg.wait_for_timeout(200)
        chk('back again returns to Settings', pg.inner_text('h1') == 'Settings')
        pg.click('#app .back'); pg.wait_for_timeout(200)
        chk('Settings\' back link returns to where you came from', pg.inner_text('h1') == 'Edit plan' and pg.inner_text('#me .av') == 'B')
        chk('the weekly plan was never touched', json.dumps(S()['plan']) == plan0)

        pg.click('nav [data-v=stats]'); pg.wait_for_timeout(300)
        if yd >= today - datetime.timedelta(days=today.weekday()):
            chk('Stats picks up the edited workout (Triceps 2.5/10)', pg.evaluate("document.querySelector('.ring[data-m=\"Triceps\"] .rv').textContent") == '2.5/10')
        open_settings(pg); pg.click('[data-a=logs]'); pg.click('nav [data-v=home]'); pg.wait_for_timeout(200)
        chk('leaving through the dock resets the editor', pg.locator('.lgr').count() == 0 and pg.locator('h1').count() == 1)
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
