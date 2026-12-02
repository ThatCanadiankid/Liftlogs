/*
 * LLStore: the app's storage interface. app.js only calls start(), save(), signIn(), reconnect(), signOut() and
 * reads status/account; it never talks to Drive. Two modes:
 *
 * 'drive'  (a Google client ID is set in config.js and the page is served over http/https)
 *          Google Drive's appDataFolder is the source of truth, one JSON file per collection (see sync-core.js).
 *          The app works on S in memory; save() restamps what changed and writes it back after a short pause.
 *          Before each write the file's revision is checked; if another device changed it, the two are merged
 *          (LLSync.merge) and the result written. A copy of everything is cached in localStorage ('liftlog.cache')
 *          purely for speed and offline use. It's disposable: if it's wiped, signing in loads everything from Drive
 *          again (only changes not yet synced would be lost). Data saved before sync ('liftlog.v1') is merged into
 *          Drive on first sign-in and removed from the device only after it has been written.
 *          The workout in progress (S.active) is never synced: it's kept on this device only ('liftlog.active'),
 *          is expendable, and is cleared on sign-out.
 * 'local'  (no client ID, or a file:// page) Exactly the old behaviour: S in localStorage 'liftlog.v1', no sign-in.
 *
 * Status (onStatus): 'local' | 'syncing' | 'synced' | 'offline' | 'reconnect' | 'error' (with a message).
 */
const LLStore = (() => {
  const LEGACY = 'liftlog.v1',
    CACHE = 'liftlog.cache',
    ACTIVE = 'liftlog.active', // the workout in progress: this device only, never synced
    C = LLSync.COLLECTIONS,
    FILE = c => c + '.json';
  const mode = LL_CONFIG.googleClientId && /^https?:$/.test(location.protocol) ? 'drive' : 'local';
  let hooks = {},
    status = mode === 'local' ? 'local' : 'syncing',
    message = '',
    account = null,
    S = null,
    pm = 0,
    local = {}, // per collection: { items, stamps } as on this device now
    base = {}, // per collection: the last version this device read from or wrote to Drive (merge ancestor)
    rev = {}, // per collection: Drive's headRevisionId (or modifiedTime) of `base`
    ids = {}, // per collection: Drive file id, cached after the first lookup
    dirty = new Set(), // collections with local changes not yet in Drive
    ver = {}, // per collection: bumped on every local change, so a sync knows if more changes arrived meanwhile
    readOnly = new Set(), // collections whose Drive file came from a newer app: never written
    timer = null,
    running = null,
    again = false,
    legacyPending = false;

  const read = k => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (x) {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (x) {}
  };
  const drop = k => {
    try {
      localStorage.removeItem(k);
    } catch (x) {}
  };
  let retry = null;
  function setStatus(s, msg) {
    status = s;
    message = msg || '';
    hooks.onStatus && hooks.onStatus(status, message);
    // Offline or a temporary failure: try again later even if no 'online' event comes (it isn't always fired).
    clearTimeout(retry);
    if (account && (s === 'offline' || (s === 'error' && !/full|newer/.test(message))))
      retry = setTimeout(sync, LL_CONFIG.retryMs);
  }
  const persist = () =>
    write(CACHE, { v: 1, account, pm, local, base, rev, ids, dirty: [...dirty], legacyPending });
  let active = null,
    activeJson = 'null'; // what's in localStorage, to spot in-place edits of the same object
  const toS = () => ({ ...LLSync.join(Object.fromEntries(C.map(c => [c, local[c].items])), pm), active });
  const keepActive = a => {
    active = a || null;
    activeJson = JSON.stringify(active);
    if (active) write(ACTIVE, active);
    else drop(ACTIVE);
  };
  const blank = () => Object.fromEntries(C.map(c => [c, { items: {}, stamps: {} }]));

  /* Record S's current contents: restamp changed keys and mark their collections for syncing. Returns whether
     anything synced changed. */
  function absorb(next, now) {
    const parts = LLSync.split(next);
    let changed = false;
    for (const c of C) {
      const prev = local[c] || { items: {}, stamps: {} };
      if (LLSync.same(prev.items, parts[c])) continue;
      local[c] = { items: parts[c], stamps: LLSync.restamp(prev.items, prev.stamps, parts[c], now) };
      dirty.add(c);
      ver[c] = (ver[c] || 0) + 1;
      changed = true;
    }
    return changed;
  }

  /* Sync one collection: pull and merge if Drive changed since our base, then push if anything differs. */
  async function syncOne(c) {
    if (readOnly.has(c)) return;
    const v = ver[c] || 0;
    if (!ids[c]) {
      const f = await LLDrive.find(FILE(c));
      if (f) ids[c] = f.id;
    }
    if (!ids[c]) {
      // first device to sync this collection: create the file from what we have
      const f = await LLDrive.create(FILE(c), LLSync.file(local[c]));
      ids[c] = f.id;
      rev[c] = f.headRevisionId || f.modifiedTime;
      base[c] = JSON.parse(JSON.stringify(local[c]));
    } else {
      let m;
      try {
        m = await LLDrive.meta(ids[c]);
      } catch (e) {
        if (e.status === 404) {
          delete ids[c]; // the file was removed (e.g. the user cleared app data in Drive): start it again
          return syncOne(c);
        }
        throw e;
      }
      const r = m.headRevisionId || m.modifiedTime;
      if (r !== rev[c] || !base[c]) {
        let remote;
        try {
          remote = LLSync.migrate(c, await LLDrive.read(ids[c]));
        } catch (e) {
          if (e.newer) {
            readOnly.add(c);
            throw e;
          }
          throw e;
        }
        const merged = LLSync.merge(base[c], local[c], remote);
        const changed = !LLSync.same(merged.items, local[c].items);
        local[c] = merged;
        if (changed) apply();
        if (LLSync.same(merged, remote)) {
          base[c] = remote;
          rev[c] = r;
        } else {
          const f = await LLDrive.update(ids[c], LLSync.file(merged));
          base[c] = JSON.parse(JSON.stringify(merged));
          rev[c] = f.headRevisionId || f.modifiedTime;
        }
      } else if (dirty.has(c)) {
        const sent = JSON.parse(JSON.stringify(local[c]));
        const f = await LLDrive.update(ids[c], LLSync.file(sent));
        base[c] = sent;
        rev[c] = f.headRevisionId || f.modifiedTime;
      }
    }
    if ((ver[c] || 0) === v || LLSync.same(base[c], local[c])) dirty.delete(c);
    else dirty.add(c);
    persist();
  }
  // Hand merged data to the app.
  function apply() {
    pm = Math.max(pm, ...Object.values(local.plan.stamps).map(Number).filter(Number.isFinite));
    S = toS();
    hooks.onChange && hooks.onChange(S);
  }

  /* Run a sync pass (all collections; only changed ones are written). Calls made while one runs queue one more. */
  function sync() {
    if (mode !== 'drive' || !account) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      // Yield first: a pass that finishes without awaiting anything (e.g. offline) would otherwise clear `running`
      // before it's even assigned, leaving it stuck on a finished promise and every later sync a no-op.
      await null;
      do {
        again = false;
        if (navigator.onLine === false) {
          setStatus('offline');
          break;
        }
        setStatus('syncing');
        try {
          for (const c of C) await syncOne(c);
          if (legacyPending && !dirty.size) {
            drop(LEGACY); // everything from before sync is now in Drive
            legacyPending = false;
            persist();
          }
          setStatus(
            readOnly.size ? 'error' : 'synced',
            readOnly.size
              ? 'Your account was used with a newer version of Lift Log. Reopen the app to update it.'
              : ''
          );
        } catch (e) {
          persist();
          if (e.offline) setStatus('offline');
          else if (e.auth)
            setStatus('reconnect', 'You were signed out. Tap to sign in again; nothing you’ve done is lost.');
          else if (e.quota)
            setStatus(
              'error',
              'Your Google storage is full, so changes can’t be saved to your account. They’re kept on this phone until there’s room.'
            );
          else if (e.newer)
            setStatus(
              'error',
              'Your account was used with a newer version of Lift Log. Reopen the app to update it.'
            );
          else
            setStatus(
              'error',
              'Couldn’t save to your account. It will try again; your changes are kept on this phone.'
            );
          break;
        }
      } while (again);
      running = null;
      // A sync asked for while this pass was failing (e.g. the 'online' event arriving as an offline request gave up)
      // still has to happen.
      if (again) soon(0);
    })();
    return running;
  }
  function soon(ms) {
    clearTimeout(timer);
    timer = setTimeout(sync, ms == null ? LL_CONFIG.saveDebounceMs : ms);
  }

  /* After a token was obtained (sign-in or reconnect): who is this, and is the cache theirs? */
  async function connected() {
    const me = await LLDrive.userinfo();
    if (account && account.sub !== me.sub) {
      // a different Google account: nothing cached may leak across
      local = blank();
      base = {};
      rev = {};
      ids = {};
      dirty = new Set();
    }
    account = { sub: me.sub, email: me.email || '', name: me.name || '' };
    LLAuth.setHint(account.email);
    hooks.onAccount && hooks.onAccount(account);
    persist();
  }

  if (mode === 'drive') {
    LLAuth.onLost(() =>
      setStatus('reconnect', 'You were signed out. Tap to sign in again; nothing you’ve done is lost.')
    );
    addEventListener('online', () => soon(0));
    addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') soon(0); // pick up changes made on other devices
    });
  }

  return {
    mode,
    get status() {
      return status;
    },
    get message() {
      return message;
    },
    get account() {
      return account;
    },
    get pending() {
      return dirty.size > 0;
    },
    hasLegacy: () => !!read(LEGACY),
    firstRun: !read(LEGACY) && !read(CACHE), // nothing saved on this device yet (for the "What's new" sheet)
    /* Start up. Returns S to show right away, or null when sign-in is needed first (drive mode, nothing cached).
       sample() gives the starter plan for someone with no data anywhere. */
    start(h, sample) {
      hooks = h;
      hooks.sample = sample;
      if (mode === 'local') {
        S = read(LEGACY);
        return S || sample();
      }
      const cache = read(CACHE);
      if (!cache || !cache.account) return null;
      active = read(ACTIVE);
      activeJson = JSON.stringify(active);
      account = cache.account;
      pm = cache.pm || 0;
      local = { ...blank(), ...cache.local };
      base = cache.base || {};
      rev = cache.rev || {};
      ids = cache.ids || {};
      dirty = new Set(cache.dirty || []);
      legacyPending = !!cache.legacyPending;
      LLAuth.setHint(account.email);
      S = toS();
      // the cached copy shows at once; syncing starts once a token is available without a tap
      Promise.resolve().then(() => setStatus('syncing')); // after the app has finished loading
      LLAuth.renew()
        .then(() => sync())
        .catch(() =>
          setStatus(
            navigator.onLine === false ? 'offline' : 'reconnect',
            'You were signed out. Tap to sign in again; nothing you’ve done is lost.'
          )
        );
      return S;
    },
    /* Every change to S goes through here. */
    save(next) {
      S = next;
      if (mode === 'local') return write(LEGACY, next);
      if (JSON.stringify(next.active || null) !== activeJson) keepActive(next.active); // this device only, never synced
      if (!absorb(next, Date.now())) return; // nothing that syncs changed (e.g. only the workout in progress)
      persist();
      if (status === 'synced' || status === 'error') setStatus('syncing');
      soon();
    },
    /* Sign in from the sign-in screen (a tap). Resolves with S once Drive has been read; data saved on this device
       before sync is merged in. Rejects if sign-in fails or is cancelled. */
    async signIn() {
      await LLAuth.signIn();
      await connected();
      local = blank();
      const legacy = read(LEGACY);
      if (legacy && legacy.plan) {
        local = LLSync.fromLegacy(legacy);
        pm = legacy.pm || 0;
        keepActive(legacy.active);
        C.forEach(c => dirty.add(c));
        legacyPending = true;
      }
      persist();
      S = toS();
      await sync();
      // Nothing in Drive and nothing on this device: a new user gets the starter plan.
      if (status === 'synced' && !legacy && C.every(c => !Object.keys(local[c].items).length)) {
        absorb(hooks.sample(), Date.now());
        S = toS();
        persist();
        await sync();
      }
      return S; // even if this first sync failed: the status shows why, and it retries
    },
    /* From the Reconnect prompt (a tap). */
    async reconnect() {
      try {
        await LLAuth.signIn();
        await connected();
        await sync();
      } catch (e) {
        setStatus('reconnect', 'Couldn’t sign in. Tap to try again; nothing you’ve done is lost.');
      }
    },
    syncNow: () => sync(),
    /* Sign out: revoke the token and forget everything about this user on this device. */
    async signOut() {
      clearTimeout(timer);
      await LLAuth.revoke();
      drop(CACHE);
      keepActive(null);
      account = null;
      S = null;
      local = blank();
      base = {};
      rev = {};
      ids = {};
      dirty = new Set();
      readOnly = new Set();
      legacyPending = false;
      setStatus('syncing');
    }
  };
})();
