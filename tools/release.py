#!/usr/bin/env python3
"""Prepare a release of Lift Log.

  python3 tools/release.py            bump the service-worker version, then build dist/
  python3 tools/release.py --no-bump  build dist/ only

dist/lift-log-app.zip          contents of app/ (what goes on the Caddy server)
dist/lift-log-standalone.html  everything inlined into one file (works opened straight from a phone's Files app)
"""
import base64, os, re, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP, DIST = os.path.join(ROOT, 'app'), os.path.join(ROOT, 'dist')
read = lambda p, m='r': open(os.path.join(APP, p), m, **({} if 'b' in m else {'encoding': 'utf-8'})).read()


def bump():
    p = os.path.join(APP, 'sw.js'); s = open(p, encoding='utf-8').read()
    m = re.search(r"const VERSION = 'liftlog-v(\d+)';", s)
    if not m: sys.exit('sw.js: VERSION line not found')
    new = "const VERSION = 'liftlog-v%d';" % (int(m.group(1)) + 1)
    open(p, 'w', encoding='utf-8').write(s.replace(m.group(0), new))
    return new.split("'")[1]


def one(s, old, new):
    if s.count(old) != 1: sys.exit('index.html: expected exactly one %r' % old)
    return s.replace(old, new)


def standalone():
    h = read('index.html')
    font = base64.b64encode(read('fonts/archivo-variable.woff2', 'rb')).decode()
    css = read('styles.css').replace('url(fonts/archivo-variable.woff2)', 'url(data:font/woff2;base64,%s)' % font)
    lib, js, up = read('vendor/body-muscles.umd.min.js'), read('app.js'), read('updates.js')
    for name, text in (('vendor lib', lib), ('app.js', js), ('updates.js', up)):
        if '</script' in text.lower(): sys.exit(name + ' contains </script and cannot be inlined')
    h = re.sub(r'\s*<link rel="preload"[^>]*>', '', h)
    h = one(h, '<link rel="stylesheet" href="styles.css" />', '<style>\n' + css + '</style>')
    h = one(h, '<script src="vendor/body-muscles.umd.min.js"></script>', '<script>' + lib.strip() + '</script>')
    h = one(h, '<script src="updates.js"></script>', '<script>\n' + up + '</script>')
    h = one(h, '<script src="app.js"></script>', '<script>\n' + js + '</script>')
    return h


if __name__ == '__main__':
    os.makedirs(DIST, exist_ok=True)
    if '--no-bump' not in sys.argv:
        print('service worker version ->', bump())
    out = os.path.join(DIST, 'lift-log-standalone.html')
    open(out, 'w', encoding='utf-8').write(standalone()); print('wrote', out, os.path.getsize(out), 'bytes')
    z = os.path.join(DIST, 'lift-log-app.zip')
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
        for d, _, fs in os.walk(APP):
            for f in sorted(fs):
                full = os.path.join(d, f); zf.write(full, os.path.relpath(full, APP))
    print('wrote', z, os.path.getsize(z), 'bytes')
