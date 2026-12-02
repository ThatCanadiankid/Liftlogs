"""A fake Google for the Drive-sync tests: Identity Services (GIS) in the page, and the Drive v3 / userinfo REST API
behind Playwright request routing. Nothing here talks to the network.

    g = FakeGoogle(); ctx = g.attach(browser.new_context(...))   # routes config.js, GIS and googleapis
    g.files                                                       # what's "in Drive": {id: {...}}
    g.content('logs.json')                                        # parsed file content
    g.edit('logs.json', fn)                                       # another device changes a file
    g.fail.append(('PATCH', 429, ''))                             # make the next matching request fail
"""
import json, os, re, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLIENT_ID = 'test-client.apps.googleusercontent.com'

# GIS stand-in. window.__gis (set by an init script) controls it: mode 'ok' | 'fail-silent' | 'deny'.
FAKE_GIS = r"""
(()=>{const g=window.__gis;
window.google={accounts:{oauth2:{
 initTokenClient(cfg){g.inits++;g.scope=cfg.scope;g.clientId=cfg.client_id;return{requestAccessToken(o){o=o||{};g.calls.push({prompt:o.prompt,hint:o.login_hint||''});
  setTimeout(()=>{ if(g.mode==='deny') return cfg.callback({error:'access_denied'});
   if(g.mode==='fail-silent'&&o.prompt==='none') return cfg.error_callback&&cfg.error_callback({type:'popup_failed_to_open'});
   g.n++; cfg.callback({access_token:'tok'+g.n,expires_in:g.expires,scope:cfg.scope,token_type:'Bearer'})},20)}}},
 hasGrantedAllScopes(r,s){return !!r.access_token&&(r.scope||'').includes(s)},
 revoke(t,done){g.revoked.push(t);done&&done({successful:true})}}}};})();
"""
# The mode survives reloads (sessionStorage), so "silent sign-in fails when the app reopens" can be tested.
INIT = ("window.__gis = window.__gis || {mode: sessionStorage.getItem('__gisMode') || 'ok', expires: %d, calls: [],"
        " revoked: [], n: 0, inits: 0};")


def config(**over):
    src = open(os.path.join(ROOT, 'app', 'config.js'), encoding='utf-8').read()
    src = re.sub(r"googleClientId:\s*'[^']*'", "googleClientId: '%s'" % CLIENT_ID, src)  # a test ID, never the real one
    vals = dict(saveDebounceMs=150, backoffBaseMs=40, backoffMaxMs=300, maxRetries=4, renewMarginMs=1000,
                requestTimeoutMs=1500, retryMs=800)
    vals.update(over)
    for k, v in vals.items():
        src = re.sub(r'(%s:\s*)[\d* ]*\d' % k, r'\g<1>%s' % v, src)  # the number only, not the comment
    return src


class FakeGoogle:
    def __init__(self, user=None, expires=3600, **cfg):
        self.user = user or {'sub': 'u1', 'email': 'lifter@example.com', 'name': 'Lifter'}
        self.expires, self.cfg = expires, cfg
        self.files, self.next_id, self.rev = {}, 1, 1
        self.fail, self.bad_tokens, self.log, self.hosts = [], set(), [], set()
        self.violations = []

    # ----- Drive contents -----
    def _new(self, name, content, parents):
        fid = 'f%d' % self.next_id; self.next_id += 1; self.rev += 1
        self.files[fid] = {'id': fid, 'name': name, 'content': content, 'rev': self.rev, 'created': time.time(),
                           'modified': time.time(), 'parents': parents}
        return self.files[fid]

    def by_name(self, name):
        return next((f for f in sorted(self.files.values(), key=lambda f: f['created']) if f['name'] == name), None)

    def content(self, name):
        f = self.by_name(name); return json.loads(f['content']) if f else None

    def put(self, name, obj):
        """Create or overwrite a file as another device would."""
        f = self.by_name(name)
        if not f: return self._new(name, json.dumps(obj), ['appDataFolder'])
        self.rev += 1; f.update(content=json.dumps(obj), rev=self.rev, modified=time.time()); return f

    def edit(self, name, fn):
        obj = self.content(name); fn(obj); self.put(name, obj)

    def calls(self, method=None, part=''):
        return [c for c in self.log if (method is None or c[0] == method) and part in c[1]]

    def meta(self, f):
        iso = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(f['modified'])) + '.%03dZ' % (f['rev'] % 1000)
        return {'id': f['id'], 'name': f['name'], 'headRevisionId': 'r%d' % f['rev'], 'modifiedTime': iso,
                'createdTime': iso}

    # ----- routing -----
    def attach(self, ctx):
        ctx.add_init_script(INIT % self.expires)
        ctx.route('**/config.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=config(**self.cfg)))
        ctx.route('https://accounts.google.com/gsi/client',
                  lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE_GIS))
        ctx.route('https://www.googleapis.com/**', self._handle)
        ctx.on('request', lambda req: self.hosts.add(urllib.parse.urlparse(req.url).netloc))
        return ctx

    def _err(self, route, status, reason=''):
        body = {'error': {'code': status, 'message': reason or 'error', 'errors': [{'reason': reason}] if reason else []}}
        route.fulfill(status=status, content_type='application/json', body=json.dumps(body))

    def _handle(self, route):
        req = route.request; u = urllib.parse.urlparse(req.url); qs = urllib.parse.parse_qs(u.query)
        self.log.append((req.method, u.path + ('?' + u.query if u.query else ''), time.time()))
        for i, (m, st, reason) in enumerate(self.fail):
            if m in (req.method, '*') and 'userinfo' not in u.path:
                if st != 'stay': self.fail.pop(i)
                return self._err(route, st if isinstance(st, int) else 403, reason)
        tok = (req.headers.get('authorization') or '').replace('Bearer ', '')
        if not tok.startswith('tok') or tok in self.bad_tokens:
            return self._err(route, 401, 'authError')
        ok = lambda obj: route.fulfill(status=200, content_type='application/json', body=json.dumps(obj))
        if u.path == '/oauth2/v3/userinfo':
            return ok(self.user)
        m = re.fullmatch(r'/drive/v3/files(?:/([^/]+))?', u.path)
        if m and req.method == 'GET' and not m.group(1):
            if qs.get('spaces') != ['appDataFolder']: self.violations.append('list without spaces=appDataFolder')
            name = re.search(r"name='([^']+)'", qs.get('q', [''])[0]).group(1)
            fs = sorted((f for f in self.files.values() if f['name'] == name), key=lambda f: f['created'])
            return ok({'files': [self.meta(f) for f in fs]})
        if m and req.method == 'GET':
            f = self.files.get(m.group(1))
            if not f: return self._err(route, 404, 'notFound')
            if qs.get('alt') == ['media']:
                return route.fulfill(status=200, content_type='application/json', body=f['content'])
            return ok(self.meta(f))
        if u.path == '/upload/drive/v3/files' and req.method == 'POST':
            body = req.post_data; parts = [p for p in re.split(r'--\S+', body) if p.strip() and p.strip() != '--']
            meta = json.loads(parts[0].split('\r\n\r\n', 1)[1]); content = parts[1].split('\r\n\r\n', 1)[1].rstrip('\r\n')
            if meta.get('parents') != ['appDataFolder']: self.violations.append('create outside appDataFolder')
            return ok(self.meta(self._new(meta['name'], content, meta.get('parents'))))
        m = re.fullmatch(r'/upload/drive/v3/files/([^/]+)', u.path)
        if m and req.method == 'PATCH':
            f = self.files.get(m.group(1))
            if not f: return self._err(route, 404, 'notFound')
            self.rev += 1; f.update(content=req.post_data, rev=self.rev, modified=time.time())
            return ok(self.meta(f))
        return self._err(route, 400, 'badRequest')
