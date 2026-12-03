#!/usr/bin/env python3
"""Google Drive sync, end to end, against a fake Google (tests/fake_google.py): sign-in screen, moving data saved
before sync into Drive, the four appDataFolder files with schemaVersion, debounced writes, cached file ids, merging
another device's changes, token renewal and Reconnect, 401 / 429 / 5xx / full Drive, offline, a newer schema,
wiping the cache, a new user, sign-out, and that nothing but Google's endpoints is ever contacted."""
import datetime, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, ex, log, open_settings, plan_with, serve
from fake_google import FakeGoogle

FILES = ['plan.json', 'logs.json', 'goals.json', 'profile.json']
chip = lambda pg: pg.inner_text('#sync') if pg.is_visible('#sync') else ''


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    today = datetime.date.today(); yd = today - datetime.timedelta(days=1)
    legacy = {'pm': 5, 'active': None, 'goals': {'Chest': 12},
              'plan': plan_with([ex(1, 'Bench Press', 'Chest', 4)], {2: [ex(2, 'Row', 'Upper Back', 3)]}),
              'logs': {yd.isoformat(): log(yd, {'Chest': 4})}}

    with sync_playwright() as p:
        b = p.chromium.launch()

        def page(g, offline=False):
            ctx = g.attach(b.new_context(**PHONE, color_scheme='dark'))
            pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
            return ctx, pg
        status = lambda pg: pg.evaluate("LLStore.status")
        S = lambda pg: pg.evaluate("S")
        def settle(pg, want='synced', ms=6000):
            try: pg.wait_for_function("s=>LLStore.status===s && !LLStore.pending", arg=want, timeout=ms); return True
            except Exception: return False

        # ---------- an existing user: data saved on the phone before sync ----------
        g = FakeGoogle(); ctx, pg = page(g)
        pg.goto(url + 'index.html'); pg.evaluate("s=>localStorage.setItem('liftlog.v1',JSON.stringify(s))", legacy)
        pg.evaluate("localStorage.setItem('liftlog.theme','dark')"); pg.reload(); pg.wait_for_selector('.gate')
        chk('signed out: the sign-in screen shows, with no dock and no app content', pg.locator('.gbtn').count() == 1
            and not pg.is_visible('nav') and pg.locator('.row').count() == 0)
        chk('existing users get the sign-in screen too, and it\'s minimal: the title and the button',
            pg.inner_text('.gate').split() == ['Lift', 'Log', 'Continue', 'with', 'Google'] and not pg.is_visible('#me'))
        chk('nothing was sent to Google before signing in', not g.log)
        pg.click('.gbtn'); pg.wait_for_selector('nav', state='visible')
        chk('sign-in uses the configured client and exactly the four scopes', pg.evaluate("__gis.clientId").startswith('test-client')
            and sorted(pg.evaluate("__gis.scope").split()) == sorted(['https://www.googleapis.com/auth/drive.appdata', 'openid', 'profile', 'email']))
        chk('first sync settles', settle(pg))
        chk('Drive holds the four files, each with schemaVersion', sorted(f['name'] for f in g.files.values()) == sorted(FILES)
            and all(json.loads(f['content'])['schemaVersion'] == 1 for f in g.files.values()))
        chk('only the appDataFolder is used', not g.violations and all(f['parents'] == ['appDataFolder'] for f in g.files.values()))
        chk('the phone\'s data is now in Drive', g.content('plan.json')['items'][str(today.weekday())][0]['name'] == 'Bench Press'
            and yd.isoformat() in g.content('logs.json')['items'] and g.content('goals.json')['items'] == {'Chest': 12})
        chk('the old local copy is removed only after the upload, the theme stays',
            pg.evaluate("localStorage.getItem('liftlog.v1')") is None and pg.evaluate("localStorage.getItem('liftlog.theme')") == 'dark')
        chk('the app shows the data; the profile button shows the saved dot and no problem chip', pg.locator('.row').count() == 1
            and 'synced' in pg.get_attribute('#me', 'class') and chip(pg) == '')
        chk('the avatar shows the Google name\'s initial', pg.inner_text('#me .av') == 'L')
        chk('right after the first sign-in, the app asks which body the map should show (before What\'s new)',
            pg.locator('.sheet.bodyq').count() == 1 and pg.locator('.sheet.bodyq .bqt').count() == 2 and pg.locator('.sheet.wn').count() == 0)
        pg.click('.sheet.bodyq .bqt[data-b=female]'); pg.wait_for_timeout(200)
        chk('choosing Female switches the map and saves it to the account', pg.locator('#bm svg.female').count() == 1
            and settle(pg) and g.content('profile.json')['items'].get('body') == 'female')
        chk('then an existing user sees the "What\'s new" sheet', pg.locator('.sheet.wn').count() == 1)
        pg.click('.sheet.wn .ok')

        # ---------- edits: debounced, file ids cached ----------
        lists = len(g.calls('GET', 'spaces=appDataFolder')); patches = len(g.calls('PATCH'))
        pg.click('nav [data-v=edit]'); pg.click('[data-a=open][data-day="%d"]' % today.weekday()); pg.click('.ex >> nth=0')
        for v in ('5', '6', '7'): pg.fill('.ex.sel [data-f=sets]', v); pg.wait_for_timeout(30)
        chk('editing shows Syncing, then Synced', status(pg) == 'syncing' and settle(pg))
        chk('three quick edits made one write', len(g.calls('PATCH')) - patches == 1
            and g.content('plan.json')['items'][str(today.weekday())][0]['sets'] == 7)
        chk('file ids are cached: no new lookups', len(g.calls('GET', 'spaces=appDataFolder')) == lists)
        pg.click('[data-a=back]'); pg.click('nav [data-v=home]')

        # ---------- the workout in progress stays on the phone ----------
        pg.click('nav [data-v=home]'); n0 = len(g.log)
        if pg.locator('[data-a=begin]').count():
            pg.click('[data-a=begin]'); pg.click('.dlg .btn:has-text("Begin")'); pg.click('.row:nth-child(1) .chk'); pg.wait_for_timeout(700)
            chk('beginning and ticking a workout sends nothing to Google', len(g.log) == n0 and 'active.json' not in [f['name'] for f in g.files.values()])
            chk('the workout in progress is kept on the phone', pg.evaluate("JSON.parse(localStorage.getItem('liftlog.active')).items[0].done") is True)
            pg.reload(); pg.wait_for_selector('nav', state='visible')
            chk('and survives reopening the app', pg.locator('.row.done').count() == 1 and pg.locator('[data-a=fin]').count() == 1)
            pg.click('[data-a=fin]'); pg.click('.dlg .btn:has-text("Discard")'); pg.click('.dlg .btn.dng'); pg.wait_for_timeout(300)
            settle(pg)

        # ---------- the profile is saved with the account ----------
        open_settings(pg); pg.fill('[data-f=pname]', 'Big Lifter'); pg.click('[data-a=pcolor][data-c="3"]'); pg.click('.seg [data-t=light]')
        chk('name, colour and theme are saved to the account', settle(pg)
            and g.content('profile.json')['items'] == {'name': 'Big Lifter', 'color': 3, 'theme': 'light', 'body': 'female'})
        g.edit('profile.json', lambda f: (f['items'].update({'theme': 'dark', 'color': 0}), f['stamps'].update({'theme': 9e12, 'color': 9e12})))
        pg.evaluate("LLStore.syncNow()"); settle(pg); pg.wait_for_timeout(200)
        chk('a theme and colour chosen on another phone arrive here', pg.evaluate("document.documentElement.dataset.theme") == 'dark'
            and S(pg)['profile']['color'] == 0 and 'c0' in pg.get_attribute('.prof .av', 'style'))
        pg.click('#app .back')

        # ---------- another device changed Drive ----------
        other = (today.weekday() + 3) % 7
        g.edit('logs.json', lambda f: (f['items'].update({'2026-01-05': log(datetime.date(2026, 1, 5), {'Lats': 3})}),
                                       f['stamps'].update({'2026-01-05': 9e12})))
        g.edit('plan.json', lambda f: (f['items'].update({str(other): [ex(9, 'Shrug', 'Traps', 3)]}), f['stamps'].update({str(other): 9e12})))
        pg.click('nav [data-v=edit]'); pg.click('[data-a=open][data-day="%d"]' % today.weekday()); pg.click('.ex >> nth=0')
        pg.fill('.ex.sel [data-f=sets]', '8'); pg.click('[data-a=back]')
        chk('a write after another device\'s change merges first', settle(pg))
        plan = g.content('plan.json')['items']
        chk('both devices\' changes survive: this phone\'s sets and the other\'s new day',
            plan[str(today.weekday())][0]['sets'] == 8 and plan[str(other)][0]['name'] == 'Shrug')
        chk('the other device\'s saved workout arrived here too', '2026-01-05' in S(pg)['logs'] and '2026-01-05' in g.content('logs.json')['items'])
        chk('the plan on screen shows the merged day', 'Shrug' in pg.inner_text('#app'))
        # same key edited on both: newest wins
        g.edit('goals.json', lambda f: (f['items'].update({'Chest': 15}), f['stamps'].update({'Chest': 9e12})))
        pg.evaluate("S.goals.Chest = 11; save()"); settle(pg)
        chk('the same goal changed on both: the newer change (the other device\'s) wins', g.content('goals.json')['items']['Chest'] == 15
            and S(pg)['goals']['Chest'] == 15)

        # ---------- 401, 429/5xx backoff, full Drive ----------
        tok = pg.evaluate("__gis.n"); g.bad_tokens.add('tok%d' % tok)
        pg.evaluate("S.goals.Lats = 9; save()")
        chk('a 401 renews the token once and the write goes through', settle(pg) and pg.evaluate("__gis.n") == tok + 1
            and g.content('goals.json')['items']['Lats'] == 9)
        g.fail += [('PATCH', 429, 'rateLimitExceeded'), ('PATCH', 503, ''), ('PATCH', 500, '')]
        n0 = len(g.calls('PATCH')); pg.evaluate("S.goals.Lats = 10; save()")
        ok = settle(pg); tries = g.calls('PATCH')[n0:]
        gaps = [round(tries[i + 1][2] - tries[i][2], 3) for i in range(len(tries) - 1)]
        chk('429 and 5xx are retried with growing delays, then succeed (gaps %s)' % gaps, ok and len(tries) == 4
            and g.content('goals.json')['items']['Lats'] == 10 and gaps[-1] > gaps[0] * 0.9)
        g.fail.append(('PATCH', 'stay', 'storageQuotaExceeded'))
        pg.evaluate("S.goals.Lats = 11; save()"); pg.wait_for_function("LLStore.status==='error'", timeout=5000)
        chk('a full Drive shows an error that says so, keeps the change, and doesn\'t retry forever',
            'storage is full' in pg.evaluate("LLStore.message") and pg.evaluate("LLStore.pending") and len(g.calls('PATCH')) - n0 <= 6
            and pg.evaluate("JSON.parse(localStorage.getItem('liftlog.cache')).local.goals.items.Lats") == 11)
        chk('a chip beside the profile button says it\'s not saved', chip(pg) == 'Not saved')
        g.fail.clear(); pg.click('#sync')
        chk('tapping the pill retries; once Drive has room it syncs', settle(pg) and g.content('goals.json')['items']['Lats'] == 11)

        # ---------- offline ----------
        ctx.set_offline(True); pg.wait_for_timeout(100)
        pg.evaluate("S.goals.Abs = 7; save()"); pg.wait_for_timeout(500)
        chk('offline: the chip says Offline and the change waits', status(pg) == 'offline' and chip(pg) == 'Offline'
            and 'Abs' not in g.content('goals.json')['items'])
        ctx.set_offline(False)
        chk('back online: it syncs by itself', settle(pg) and g.content('goals.json')['items'].get('Abs') == 7)

        # ---------- token renewal ----------
        ctx.close(); g2 = FakeGoogle(expires=3); g2.files, g2.next_id, g2.rev = g.files, g.next_id, g.rev
        ctx, pg = page(g2); pg.goto(url + 'index.html'); pg.wait_for_selector('.gate'); pg.click('.gbtn'); settle(pg)
        c0 = len(pg.evaluate("__gis.calls")); pg.wait_for_timeout(2800)
        calls = pg.evaluate("__gis.calls")[c0:]
        chk('the token is renewed silently before it expires (prompt none, with the account hint)', calls
            and calls[0]['prompt'] == 'none' and calls[0]['hint'] == 'lifter@example.com')
        pg.evaluate("__gis.mode='fail-silent'"); pg.wait_for_function("LLStore.status==='reconnect'", timeout=8000)
        chk('if silent renewal fails, the chip says Sign in again', chip(pg) == 'Sign in again')
        pg.evaluate("S.goals.Calves = 6; save()"); pg.wait_for_timeout(400)
        chk('changes made meanwhile are kept (cache) and not lost', pg.evaluate("LLStore.pending")
            and pg.evaluate("JSON.parse(localStorage.getItem('liftlog.cache')).local.goals.items.Calves") == 6)
        pg.evaluate("__gis.mode='ok'"); pg.click('#sync')
        chk('tapping Reconnect signs in again and syncs them', settle(pg) and g2.content('goals.json')['items'].get('Calves') == 6)

        # ---------- reopening the app: cached session ----------
        pg.reload(); pg.wait_for_selector('nav', state='visible')
        chk('reopening shows the app straight from the cache, then syncs', pg.locator('.gate').count() == 0 and settle(pg))
        pg.evaluate("sessionStorage.setItem('__gisMode','fail-silent')"); pg.reload(); pg.wait_for_selector('nav', state='visible')
        pg.wait_for_function("LLStore.status==='reconnect'", timeout=5000)
        chk('if the browser blocks silent sign-in on open, the app still works and offers Reconnect',
            pg.locator('.row, .restbox').count() > 0 and chip(pg) == 'Sign in again')
        pg.evaluate("__gis.mode='ok'; sessionStorage.removeItem('__gisMode')"); pg.click('#sync'); settle(pg)

        # ---------- cache wiped ----------
        pg.evaluate("localStorage.removeItem('liftlog.cache')"); pg.reload(); pg.wait_for_selector('.gate')
        chk('with the cache wiped, sign-in is asked for again', pg.locator('.gbtn').count() == 1)
        pg.click('.gbtn'); settle(pg)
        chk('signing in again on a wiped phone doesn\'t ask about the body map (it\'s in the account)',
            pg.locator('.sheet.bodyq').count() == 0 and pg.locator('#bm svg.female, .restbox').count() >= 1)
        chk('signing in reloads everything from Drive', S(pg)['goals'].get('Calves') == 6 and '2026-01-05' in S(pg)['logs']
            and S(pg)['plan'][str(other)][0]['name'] == 'Shrug')

        # ---------- sign out ----------
        tok = 'tok%d' % pg.evaluate("__gis.n")
        open_settings(pg)
        chk('Settings shows the profile: name, email and save state, with no mention of Drive', 'Lifter' in pg.inner_text('.prof')
            and 'lifter@example.com' in pg.inner_text('.prof') and 'saved to your account' in pg.inner_text('.prof')
            and 'Drive' not in pg.inner_text('#app'))
        pg.click('[data-a=signout]'); pg.click('.dlg .btn:has-text("Sign out")'); pg.wait_for_selector('.gate')
        keys = pg.evaluate("Object.keys(localStorage)")
        chk('sign-out revokes the token', tok in pg.evaluate("__gis.revoked"))
        chk('sign-out clears the cache, the local workout and the data in memory (theme and "seen" stay)', 'liftlog.cache' not in keys
            and 'liftlog.v1' not in keys and 'liftlog.active' not in keys and S(pg) is None and set(keys) <= {'liftlog.theme', 'liftlog.seen'})
        chk('the sign-in screen is back', pg.locator('.gbtn').count() == 1 and not pg.is_visible('nav'))
        ctx.close()

        # ---------- signing out with unsynced changes asks twice ----------
        g4 = FakeGoogle(); g4.files, g4.next_id, g4.rev = g.files, g.next_id, g.rev
        ctx, pg = page(g4); pg.goto(url + 'index.html'); pg.wait_for_selector('.gate'); pg.click('.gbtn'); settle(pg)
        ctx.set_offline(True); pg.evaluate("S.goals.Chest = 20; save()"); pg.wait_for_timeout(300)
        open_settings(pg); pg.click('[data-a=signout]')
        chk('signing out with unsynced changes warns first', 'haven’t been saved' in pg.inner_text('.dlg'))
        pg.click('.dlg .btn.dng'); pg.wait_for_timeout(100)
        chk('and needs a second tap', pg.locator('.dlg').count() == 1)
        pg.click('.dlg .btn:has-text("Cancel")'); ctx.close()

        # ---------- a new user ----------
        g3 = FakeGoogle(user={'sub': 'u2', 'email': 'new@example.com', 'name': 'New'})
        ctx, pg = page(g3); pg.goto(url + 'index.html'); pg.wait_for_selector('.gate')
        chk('a brand-new user sees the same sign-in screen', pg.locator('.gbtn').count() == 1)
        pg.click('.gbtn'); settle(pg)
        chk('and starts with the sample plan, saved to their Drive', len(g3.content('plan.json')['items']['0']) == 4)
        chk('a new user is asked about the body map too', pg.locator('.sheet.bodyq').count() == 1)
        ctx.close()

        # ---------- a file from a newer app version ----------
        g5 = FakeGoogle(); g5.put('goals.json', {'app': 'liftlog', 'schemaVersion': 99, 'items': {'Chest': 3}, 'stamps': {}})
        before = json.dumps(g5.content('goals.json'))
        ctx, pg = page(g5); pg.goto(url + 'index.html'); pg.wait_for_selector('.gate'); pg.click('.gbtn')
        pg.wait_for_function("LLStore.status==='error'", timeout=6000); pg.evaluate("S.goals.Lats = 4; save()"); pg.wait_for_timeout(600)
        chk('a file written by a newer app is never overwritten, and the app says to update',
            json.dumps(g5.content('goals.json')) == before and 'newer version' in pg.evaluate("LLStore.message"))
        chk('the other files still sync', g5.content('plan.json') is not None)
        ctx.close()

        # ---------- deny / cancel ----------
        g6 = FakeGoogle(); ctx, pg = page(g6); pg.goto(url + 'index.html'); pg.wait_for_selector('.gate')
        pg.evaluate("__gis.mode='deny'"); pg.click('.gbtn'); pg.wait_for_selector('.gerr')
        chk('a cancelled sign-in shows a message and stays on the sign-in screen', pg.locator('.gate').count() == 1)
        ctx.close()

        hosts = set().union(g.hosts, g2.hosts, g3.hosts, g4.hosts, g5.hosts, g6.hosts)
        chk('nothing but this site and Google\'s sign-in/Drive endpoints was contacted (%s)' % sorted(hosts),
            hosts <= {url.split('/')[2], 'accounts.google.com', 'www.googleapis.com'})
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
