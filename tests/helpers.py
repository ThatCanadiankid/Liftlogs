"""Shared helpers for the Playwright tests. Serve a folder, seed app data, count lit body-map shapes."""
import contextlib, datetime, functools, http.server, os, re, socket, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'app')
SHOTS = os.path.join(ROOT, 'tests', 'shots')
PHONE = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2)

MUSCLES = ['Chest', 'Front Delt', 'Lateral Delt', 'Rear Delt', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Obliques',
           'Traps', 'Upper Back', 'Lats', 'Lower Back', 'Glutes', 'Quads', 'Adductors', 'Abductors', 'Hamstrings', 'Calves']


def local_only(text):
    """config.js (or a page with it inlined) with the Google client ID blanked, so the app runs local-only."""
    return re.sub(r"googleClientId:\s*'[^']*'", "googleClientId: ''", text)


@contextlib.contextmanager
def serve(root=APP, host='127.0.0.1'):
    """Serve `root` on a free port on `host` (127.0.0.2 runs the service worker; the app skips it on 127.0.0.1);
    yields the base URL. config.js is served with the client ID blanked:
    tests run the app local-only unless they route config.js themselves (test_drive.py, via fake_google.py)."""
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            if self.path.split('?')[0].endswith('/config.js') and os.path.exists(os.path.join(root, 'config.js')):
                body = local_only(open(os.path.join(root, 'config.js'), encoding='utf-8').read()).encode()
                self.send_response(200); self.send_header('Content-Type', 'application/javascript')
                self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
            else:
                super().do_GET()
    with socket.socket() as s:
        s.bind((host, 0)); port = s.getsockname()[1]
    httpd = http.server.ThreadingHTTPServer((host, port), functools.partial(Quiet, directory=root))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield 'http://%s:%d/' % (host, port)
    finally:
        httpd.shutdown()


def today_dow():
    """App day index for today: 0 = Monday ... 6 = Sunday."""
    return datetime.date.today().weekday()


def ex(i, name, muscle, sets):
    return {'id': 'e%d' % i, 'name': name, 'muscle': muscle, 'sets': sets}


def plan_with(today_items, others=None):
    """Plan with `today_items` on today's weekday; `others` maps day offsets from today (1..6) to item lists."""
    t = today_dow(); plan = {str(i): [] for i in range(7)}
    plan[str(t)] = today_items
    for off, items in (others or {}).items():
        plan[str((t + off) % 7)] = items
    return plan


def seed(page, plan, logs=None, active=None, profile=None):
    page.evaluate("s=>localStorage.setItem('liftlog.v1',JSON.stringify(s))",
                  {'pm': 1, 'logs': logs or {}, 'active': active, 'plan': plan, 'profile': profile or {}})
    page.reload(); page.wait_for_selector('h1'); page.wait_for_timeout(300)


def begin(page):
    page.click('[data-a=begin]'); page.click('.dlg .btn:has-text("Begin")'); page.wait_for_selector('[data-a=fin]')


# Lit = computed fill differs from the most common fill, ignoring the silhouette copies the library draws.
LIT_JS = """()=>{const all=[...document.querySelectorAll('#bm svg path')].filter(p=>!(p.getAttribute('style')||'').includes('bm-background-fill'));
 const f=p=>getComputedStyle(p).fill,cnt={};all.forEach(p=>cnt[f(p)]=(cnt[f(p)]||0)+1);
 const base=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0][0],lit=all.filter(p=>f(p)!==base);
 return {lit:lit.length,total:all.length,xs:lit.map(p=>Math.round(p.getBBox().x*10)/10).sort((a,b)=>a-b),
  clones:Object.fromEntries(['fd','kp','ts','ua','ma','ab'].map(c=>[c,document.querySelectorAll('#bm path.'+c).length]))}}"""


def lit(page, wait=450):
    page.wait_for_timeout(wait); return page.evaluate(LIT_JS)

DAYS_OFFSET_REST = 1   # test_flows keeps the day after today empty so it can drag onto it


def log(date, sets_by_muscle):
    """A saved workout for `date` (a datetime.date) with the given {muscle: sets}, shaped like app.js writes it."""
    mon = date - datetime.timedelta(days=date.weekday())
    return {'date': date.isoformat(), 'week': mon.isoformat(), 'weekday': date.weekday(), 'startedAt': 0,
            'finishedAt': 0, 'exercises': [{'name': m + ' ex', 'muscle': m, 'sets': s, 'done': True}
                                           for m, s in sets_by_muscle.items()], 'setsByMuscle': dict(sets_by_muscle)}


def history(seed=7):
    """A plausible year of saved workouts up to today, for screenshots. This week is just today, with a fixed mix."""
    import random
    rnd, today, logs = random.Random(seed), datetime.date.today(), {}
    monday = today - datetime.timedelta(days=today.weekday())
    d = datetime.date(today.year, 1, 1)
    while d < monday:
        if rnd.random() < 0.42:
            logs[d.isoformat()] = log(d, {m: rnd.choice([3, 4, 6, 8, 10]) for m in rnd.sample(MUSCLES, 4)})
        d += datetime.timedelta(days=1)
    logs[today.isoformat()] = log(today, {'Chest': 10, 'Front Delt': 6, 'Lateral Delt': 8, 'Triceps': 4, 'Lats': 12,
                                          'Upper Back': 6, 'Biceps': 9, 'Rear Delt': 3, 'Quads': 5, 'Abs': 2})
    return logs


def open_settings(page):
    """Open Settings (profile, theme, saved workouts, backup, What's new) with the profile button, top right."""
    if page.locator('.prof').count() == 0:
        page.click('#me'); page.wait_for_selector('.prof')
