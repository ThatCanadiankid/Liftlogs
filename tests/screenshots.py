#!/usr/bin/env python3
"""Phone-size screenshots (390x844 @2x) of every screen in dark and light, saved to tests/shots/.
Look at them after any visual change. Also writes contact sheets (tests/shots/sheet-dark.png, sheet-light.png)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, SHOTS, begin, ex, history, open_settings, plan_with, seed, serve, today_dow

PLAN = plan_with([dict(ex(1, 'Bench Press', 'Chest', 4), aux=['Front Delt', 'Triceps']), ex(2, 'Overhead Press', 'Front Delt', 3),
                  dict(ex(3, 'Pull-Up', 'Lats', 4), aux=['Biceps', 'Rear Delt']),
                  ex(4, 'Barbell Curl', 'Biceps', 3), ex(5, 'Back Squat', 'Quads', 4), ex(6, 'Cable Crunch', 'Abs', 3)],
                 {2: [ex(7, 'Barbell Row', 'Upper Back', 4), ex(8, 'Face Pull', 'Rear Delt', 3), ex(9, 'Hammer Curl', 'Biceps', 3)],
                  4: [ex(10, 'Romanian Deadlift', 'Hamstrings', 3), ex(11, 'Hip Thrust', 'Glutes', 3), ex(12, 'Calf Raise', 'Calves', 4)],
                  5: [ex(13, 'Lateral Raise', 'Lateral Delt', 4), ex(14, 'Tricep Pushdown', 'Triceps', 3)]})


def shoot(url, scheme):
    names = []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE, color_scheme=scheme, is_mobile=True, has_touch=True).new_page()
        def sh(n):
            pg.wait_for_timeout(350); path = os.path.join(SHOTS, '%s-%s.png' % (scheme, n)); pg.screenshot(path=path); names.append(path)
        top = lambda: pg.evaluate('scrollTo(0,0)')
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1'); seed(pg, PLAN)
        sh('01-locked')
        pg.click('[data-a=begin]'); sh('02-begin-dialog'); pg.click('.dlg .btn:has-text("Begin")'); pg.wait_for_selector('[data-a=fin]')
        for i in (1, 3, 4): pg.click('.row:nth-child(%d) .chk' % i); pg.wait_for_timeout(250)
        top(); sh('03-live-half')
        for i in (2, 5, 6): pg.click('.row:nth-child(%d) .chk' % i); pg.wait_for_timeout(250)
        top(); sh('04-live-all')
        pg.click('[data-a=fin]'); sh('05-finish-dialog')
        pg.click('.dlg .btn:has-text("Save")'); pg.wait_for_timeout(2600); sh('06-saved')
        pg.click('nav [data-v=edit]'); sh('07-edit-plan')
        open_settings(pg); pg.evaluate('scrollTo(0,99999)'); pg.click('details.bk summary'); pg.evaluate('scrollTo(0,99999)'); sh('08-edit-backup')
        pg.click('#app .back'); top(); pg.click('[data-a=open][data-day="%d"]' % today_dow()); pg.click('.ex[data-id=e3]'); sh('09-day-editor')
        pg.click('.ex.sel .mainm'); pg.wait_for_timeout(450); sh('09b-main-muscle-sheet'); pg.mouse.click(195, 20)
        pg.click('[data-a=back]'); seed(pg, PLAN, logs=history()); pg.click('nav [data-v=stats]'); pg.wait_for_timeout(600); sh('10-stats')
        pg.evaluate('scrollTo(0,520)'); sh('11-stats-month')
        pg.click('.hm'); pg.wait_for_timeout(300); pg.evaluate('scrollTo(0,99999)'); sh('12-stats-year')
        pg.locator('.ring[data-m="Lats"]').scroll_into_view_if_needed(); bx = pg.locator('.ring[data-m="Lats"]').bounding_box()
        pg.mouse.move(bx['x'] + 39, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(600); pg.mouse.up(); sh('13-goal-dialog')
        seed(pg, {str(i): [] for i in range(7)}); pg.click('nav [data-v=home]'); sh('14-rest-day')
        pg.evaluate("localStorage.removeItem('liftlog.seen')"); pg.reload(); pg.wait_for_selector('.sheet.wn'); sh('15-whats-new')
        pg.click('.sheet.wn .ok'); seed(pg, PLAN, logs=history()); open_settings(pg); top(); sh('16-settings')
        pg.evaluate('scrollTo(0,99999)'); sh('16b-settings-bottom')
        pg.click('[data-a=logs]'); sh('17-saved-workouts')
        pg.click('.lgr >> nth=0'); pg.click('.ex >> nth=0'); sh('18-edit-saved-workout')
        b.close()
        # Google Drive sync screens, against the fake Google used by tests/test_drive.py
        from fake_google import FakeGoogle
        g = FakeGoogle(); b = p.chromium.launch()
        ctx = g.attach(b.new_context(**PHONE, color_scheme=scheme, is_mobile=True, has_touch=True)); pg = ctx.new_page()
        pg.goto(url + 'index.html'); pg.evaluate("s=>localStorage.setItem('liftlog.v1',JSON.stringify(s))", {'pm': 1, 'logs': history(), 'active': None, 'plan': PLAN})
        pg.evaluate("localStorage.setItem('liftlog.seen',String(UPDATES[0].id))"); pg.reload(); pg.wait_for_selector('.gate'); sh('19-sign-in')
        pg.click('.gbtn'); pg.wait_for_selector('.sheet.bodyq'); sh('19b-body-question')
        pg.click('.sheet.bodyq .bqt[data-b=female]'); pg.wait_for_function("LLStore.status==='synced'"); sh('20-synced')
        pg.evaluate("S.active={date:key(new Date()),t:1,items:S.plan[dow(new Date())].map((x,i)=>({...x,done:i<3}))}; save(); render()"); top(); sh('20b-female-live')
        pg.evaluate("S.active=null; save(); render()")
        open_settings(pg); sh('21-settings-signed-in'); pg.evaluate('scrollTo(0,99999)'); sh('21b-settings-bottom')
        pg.click('#app .back')
        pg.click('nav [data-v=home]'); ctx.set_offline(True); pg.evaluate("S.goals.Abs=3; save()"); pg.wait_for_timeout(400); sh('22-offline')
        ctx.set_offline(False); pg.evaluate("__gis.mode='fail-silent'; LLAuth.invalidate(); LLStore.syncNow()")
        pg.wait_for_function("LLStore.status==='reconnect'"); sh('23-reconnect')
        b.close()
    return names


def sheet(paths, out):
    try:
        from PIL import Image
    except ImportError:
        return
    ims = [Image.open(x) for x in paths]; w, h = ims[0].width // 3, ims[0].height // 3
    m = Image.new('RGB', (w * len(ims) + 8 * (len(ims) - 1), h), (90, 90, 90))
    for i, im in enumerate(ims): m.paste(im.resize((w, h)), (i * (w + 8), 0))
    m.save(out)


if __name__ == '__main__':
    os.makedirs(SHOTS, exist_ok=True)
    with serve(sys.argv[1] if len(sys.argv) > 1 else APP) as url:
        for scheme in ('dark', 'light'):
            sheet(shoot(url, scheme), os.path.join(SHOTS, 'sheet-%s.png' % scheme)); print('saved', scheme, 'screenshots to', SHOTS)
