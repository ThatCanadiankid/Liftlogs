#!/usr/bin/env python3
"""Sync core (app/sync-core.js, global LLSync): the three-way per-key merge, schema migrations, the S <-> collections
split, restamping, and the migration of data saved before Drive sync. Pure logic, run in the browser page."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from helpers import APP, PHONE, serve

# Each case: base, local, remote ({items, stamps}) -> expected merged items (and stamps where it matters).
MERGES = [
    ('nothing changed', {'a': 1}, {'a': 1}, {'a': 1}, {'a': 1}),
    ('only local changed', {'a': 1}, {'a': 2}, {'a': 1}, {'a': 2}),
    ('only remote changed', {'a': 1}, {'a': 1}, {'a': 3}, {'a': 3}),
    ('different keys changed on each side', {'a': 1, 'b': 1}, {'a': 2, 'b': 1}, {'a': 1, 'b': 3}, {'a': 2, 'b': 3}),
    ('local added a key, remote added another', {}, {'x': 1}, {'y': 2}, {'x': 1, 'y': 2}),
    ('local deleted, remote untouched: deleted', {'a': 1, 'b': 1}, {'b': 1}, {'a': 1, 'b': 1}, {'b': 1}),
    ('remote deleted, local untouched: deleted', {'a': 1, 'b': 1}, {'a': 1, 'b': 1}, {'b': 1}, {'b': 1}),
    ('local deleted, remote edited: the edit wins', {'a': 1}, {}, {'a': 5}, {'a': 5}),
    ('remote deleted, local edited: the edit wins', {'a': 1}, {'a': 6}, {}, {'a': 6}),
    ('both deleted', {'a': 1}, {}, {}, {}),
    ('both made the same change', {'a': 1}, {'a': 9}, {'a': 9}, {'a': 9}),
]


def run(url):
    res, errs = [], []
    def chk(name, cond): res.append(bool(cond)); print('  %-4s %s' % ('ok' if cond else 'FAIL', name))
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_context(**PHONE).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(url + 'index.html'); pg.wait_for_selector('h1')
        ev = lambda js, *a: pg.evaluate(js, *a)
        st = lambda items, s=1: {'items': items, 'stamps': {k: s for k in items}}

        for name, base, local, remote, want in MERGES:
            got = ev('([b,l,r])=>LLSync.merge(b,l,r)', [st(base), st(local, 2), st(remote, 3)])
            chk('merge: ' + name, got['items'] == want)

        # both edited the same key differently: newest stamp wins, ties go to this device
        m = lambda ls, rs: ev('([b,l,r])=>LLSync.merge(b,l,r)', [st({'d': 1}), {'items': {'d': 'L'}, 'stamps': {'d': ls}},
                                                                    {'items': {'d': 'R'}, 'stamps': {'d': rs}}])
        chk('conflict: the newer remote edit wins', m(10, 20)['items'] == {'d': 'R'} and m(10, 20)['stamps'] == {'d': 20})
        chk('conflict: the newer local edit wins', m(30, 20)['items'] == {'d': 'L'} and m(30, 20)['stamps'] == {'d': 30})
        chk('conflict: a tie goes to this device', m(20, 20)['items'] == {'d': 'L'})
        got = ev('([l,r])=>LLSync.merge(null,l,r)', [{'items': {'k': 'L', 'only': 1}, 'stamps': {'k': 5, 'only': 5}},
                                                     {'items': {'k': 'R'}, 'stamps': {'k': 9}}])
        chk('first sync (no base): union, newest wins per key', got['items'] == {'k': 'R', 'only': 1})
        chk('merge compares by value, not key order', ev("""()=>LLSync.merge({items:{a:{x:1,y:2}},stamps:{a:1}},
            {items:{a:{y:2,x:1}},stamps:{a:1}},{items:{a:{x:1,y:3}},stamps:{a:2}}).items.a.y""") == 3)
        chk('a realistic case: two phones log different days, one edits the plan',
            ev("""()=>{const b={items:{'2026-11-30':{n:1}},stamps:{'2026-11-30':1}};
              const l={items:{'2026-11-30':{n:1},'2026-12-01':{n:2}},stamps:{'2026-11-30':1,'2026-12-01':5}};
              const r={items:{'2026-11-30':{n:1},'2026-12-02':{n:3}},stamps:{'2026-11-30':1,'2026-12-02':6}};
              return Object.keys(LLSync.merge(b,l,r).items).sort().join()}""") == '2026-11-30,2026-12-01,2026-12-02')

        # restamp: only changed or new keys get the new time
        rs = ev("()=>LLSync.restamp({a:1,b:[1]},{a:5,b:5},{a:1,b:[2],c:3},99)")
        chk('restamp keeps unchanged stamps and stamps changes', rs == {'a': 5, 'b': 99, 'c': 99})

        # migrations
        cur = ev('LLSync.SCHEMA')
        f = ev("()=>LLSync.migrate('goals',{app:'liftlog',schemaVersion:1,items:{Chest:12,Lats:0,Abs:'8'},stamps:{Chest:3}})")
        chk('a current file loads, with bad values repaired', f['items'] == {'Chest': 12, 'Abs': 8} and f['stamps'] == {'Chest': 3})
        f = ev("()=>LLSync.migrate('goals',{Chest:12})")
        chk('a file without schemaVersion is migrated as bare items', f['items'] == {'Chest': 12} and f['stamps'] == {})
        f = ev("()=>LLSync.migrate('plan',{schemaVersion:1,items:{'0':[{n:1}],'7':[],'3':'x'}})")
        chk('plan repair keeps days 0-6 and fixes non-arrays', f['items'] == {'0': [{'n': 1}], '3': []})
        f = ev("()=>LLSync.migrate('logs',{schemaVersion:1,items:{'2026-12-01':{date:'2026-12-01'},'bad':{}}})")
        chk('logs repair adds a missing exercises list and drops bad keys', f['items'] == {'2026-12-01': {'date': '2026-12-01', 'exercises': []}})
        chk('an unreadable file loads as empty', ev("()=>LLSync.migrate('logs',null)") == {'items': {}, 'stamps': {}}
            and ev("()=>LLSync.migrate('logs',[1,2])") == {'items': {}, 'stamps': {}})
        newer = ev("()=>{try{LLSync.migrate('plan',{schemaVersion:%d,items:{}});return 'loaded'}catch(e){return e.newer?'newer':'other'}}" % (cur + 1))
        chk('a file from a newer app version is refused (never overwritten)', newer == 'newer')
        chk('written files carry app and schemaVersion', ev("()=>LLSync.file({items:{a:1},stamps:{a:2}})") ==
            {'app': 'liftlog', 'schemaVersion': cur, 'items': {'a': 1}, 'stamps': {'a': 2}})

        # S <-> collections round trip
        S = {'pm': 7, 'plan': {'0': [{'id': 'e1', 'name': 'Bench', 'muscle': 'Chest', 'sets': 4}], '1': []},
             'logs': {'2026-12-01': {'date': '2026-12-01', 'exercises': []}}, 'goals': {'Chest': 12},
             'active': {'date': '2026-12-02', 't': 5, 'items': []}, 'profile': {'name': 'Bo', 'color': 2, 'theme': 'dark'}}
        c = ev('S=>LLSync.split(S)', S)
        chk('split gives all seven plan days and one key per collection item', sorted(c['plan']) == [str(i) for i in range(7)]
            and c['profile'] == S['profile'] and c['goals'] == {'Chest': 12} and 'active' not in c)
        back = ev('([c,pm])=>LLSync.join(c,pm)', [c, 7])
        chk('join gives the same S back', back['plan']['0'] == S['plan']['0'] and back['logs'] == S['logs']
            and back['goals'] == S['goals'] and back['profile'] == S['profile'] and back['pm'] == 7 and 'active' not in back)
        chk('the workout in progress is not a synced collection', ev("LLSync.COLLECTIONS") == ['plan', 'logs', 'goals', 'profile'])
        f = ev("()=>LLSync.migrate('profile',{schemaVersion:1,items:{name:'x'.repeat(60),color:2,theme:'neon',extra:1}})")
        chk('profile repair: name trimmed to 40, colour kept, unknown theme and keys dropped', f['items'] == {'name': 'x' * 40, 'color': 2})

        # data saved before Drive sync
        lg = ev('S=>LLSync.fromLegacy(S)', dict(S, logs={'2026-12-01': {'date': '2026-12-01', 'finishedAt': 1234, 'exercises': []}}))
        chk('legacy data becomes collections, stamped with what it has', lg['plan']['stamps']['0'] == 7
            and lg['logs']['stamps'] == {'2026-12-01': 1234} and 'active' not in lg and lg['profile']['items'] == S['profile']
            and lg['goals']['stamps'] == {'Chest': 1})
        b.close()
    if errs: print('  page errors:', errs)
    return all(res) and not errs


if __name__ == '__main__':
    with serve(APP) as url: sys.exit(0 if run(url) else 1)
