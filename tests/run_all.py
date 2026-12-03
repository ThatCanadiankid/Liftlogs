#!/usr/bin/env python3
"""Run every test against app/ and against the single-file standalone build. Exit code 0 = all passed.

  python3 tests/run_all.py
"""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
from helpers import APP, local_only, serve
import release, test_aux, test_female, test_flows, test_muscle_counts, test_splits, test_editlog, test_drive, test_stats, test_sync_core, test_update, test_updates

TESTS = [('muscle counts', test_muscle_counts.run), ('region splits', test_splits.run), ('female body', test_female.run), ('flows', test_flows.run),
         ('stats', test_stats.run), ('auxiliary muscles', test_aux.run),
         ('what\'s new', test_updates.run),
         ('saved-workout editing', test_editlog.run),
         ('sync core', test_sync_core.run)]


# Google Drive sync runs against app/ only: the single-file build has no separate config.js to point at the fake
# Google, and always runs local-only anyway (sign-in can't work from a file:// page).
APP_ONLY = [('google drive sync', test_drive.run), ('app updates', test_update.run)]


def suite(label, root, extra=()):
    ok = True
    with serve(root) as url:
        for name, fn in TESTS + list(extra):
            print('[%s] %s' % (label, name)); r = fn(url); ok &= r; print('  ->', 'PASS' if r else 'FAIL')
    return ok


if __name__ == '__main__':
    ok = suite('app/', APP, APP_ONLY)
    d = tempfile.mkdtemp()
    # the standalone build inlines config.js; the shared suites run it local-only (as a file:// page would)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(local_only(release.standalone()))
    ok &= suite('standalone', d)
    print('\nALL PASSED' if ok else '\nSOME TESTS FAILED'); sys.exit(0 if ok else 1)
