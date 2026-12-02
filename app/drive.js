/*
 * Google sign-in and Google Drive access. Client-only: no backend, no client secret, no refresh tokens.
 *
 * LLAuth  Google Identity Services (GIS) token model. The access token is kept in memory only (never stored), is
 *         renewed shortly before it expires, and is revoked on sign-out. GIS renews tokens through a popup that
 *         closes by itself once consent was given; browsers may block it without a tap, in which case the app
 *         shows a "Reconnect" prompt (a tap) and keeps every unsynced change meanwhile.
 * LLDrive Drive REST v3 calls, restricted to the hidden appDataFolder (spaces=appDataFolder,
 *         parents: ['appDataFolder']). Retries 429 and 5xx with exponential backoff and jitter, renews the token once
 *         on a 401, and reports a full Drive as QuotaError. Nothing here logs or reports user content anywhere.
 */
const LLAuth = (() => {
  const SCOPES = 'https://www.googleapis.com/auth/drive.appdata openid profile email';
  let client = null,
    token = null,
    expires = 0,
    timer = null,
    pending = null,
    hint = '',
    onLost = () => {};

  class AuthNeeded extends Error {
    constructor(why) {
      super(why || 'Google sign-in needed');
      this.auth = true;
    }
  }
  // GIS can only be loaded from Google (it can't be bundled), so it's fetched when first needed.
  let gis = null;
  function loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    gis =
      gis ||
      new Promise((ok, no) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = () => ok();
        s.onerror = () => {
          gis = null;
          s.remove();
          no(new AuthNeeded('offline'));
        };
        document.head.appendChild(s);
      });
    return gis;
  }
  /* Ask GIS for a token. interactive: from a tap (sign-in or Reconnect). Otherwise silent: no account chooser or
     consent screen; it fails if Google needs the user (or the browser blocks the popup). */
  async function request(interactive) {
    await loadGis();
    if (!client)
      client = google.accounts.oauth2.initTokenClient({
        client_id: LL_CONFIG.googleClientId,
        scope: SCOPES,
        callback: r => pending && pending.done(r),
        error_callback: e => pending && pending.fail(new AuthNeeded((e && e.type) || 'popup'))
      });
    if (pending) pending.fail(new AuthNeeded('superseded'));
    const r = await new Promise((done, fail) => {
      const t = setTimeout(() => fail(new AuthNeeded('timeout')), interactive ? 300000 : 20000);
      pending = {
        done: v => (clearTimeout(t), (pending = null), done(v)),
        fail: e => (clearTimeout(t), (pending = null), fail(e))
      };
      client.requestAccessToken({ prompt: interactive ? '' : 'none', login_hint: hint || undefined });
    });
    if (!r || r.error || !r.access_token) throw new AuthNeeded((r && r.error) || 'no token');
    if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.appdata'))
      throw new AuthNeeded('drive permission not granted');
    token = r.access_token;
    expires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
    schedule();
    return token;
  }
  // Renew before expiry. If that fails, tell the app (it shows Reconnect); unsynced changes stay queued.
  function schedule() {
    clearTimeout(timer);
    const left = expires - Date.now(),
      margin = Math.min(LL_CONFIG.renewMarginMs, left / 2);
    timer = setTimeout(() => request(false).catch(e => onLost(e)), Math.max(0, left - margin));
  }
  return {
    AuthNeeded,
    SCOPES,
    setHint: h => (hint = h || ''),
    onLost: f => (onLost = f),
    signIn: () => request(true),
    renew: () => request(false),
    valid: () => !!token && Date.now() < expires - 30000,
    /* A usable token, renewing silently if it's missing or about to expire. Throws AuthNeeded. */
    async get() {
      if (token && Date.now() < expires - 30000) return token;
      return request(false);
    },
    invalidate() {
      token = null;
      expires = 0;
    },
    /* Revoke the token with Google and forget it. */
    async revoke() {
      clearTimeout(timer);
      const t = token;
      token = null;
      expires = 0;
      hint = '';
      if (t && window.google && google.accounts && google.accounts.oauth2)
        await new Promise(ok => {
          try {
            google.accounts.oauth2.revoke(t, () => ok());
          } catch (x) {
            ok();
          }
          setTimeout(ok, 5000);
        });
    }
  };
})();

const LLDrive = (() => {
  const API = 'https://www.googleapis.com/drive/v3',
    UP = 'https://www.googleapis.com/upload/drive/v3',
    FIELDS = 'id,name,headRevisionId,modifiedTime,createdTime';
  class OfflineError extends Error {
    constructor() {
      super('offline');
      this.offline = true;
    }
  }
  class QuotaError extends Error {
    constructor() {
      super('Google Drive is full');
      this.quota = true;
    }
  }
  class HttpError extends Error {
    constructor(status, reason) {
      super('Drive error ' + status + (reason ? ' (' + reason + ')' : ''));
      this.status = status;
      this.reason = reason;
    }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const backoff = n =>
    Math.min(LL_CONFIG.backoffMaxMs, LL_CONFIG.backoffBaseMs * 2 ** n) * (0.5 + Math.random() / 2);

  /* One Drive request with the retry policy. Returns parsed JSON (or null for an empty body). */
  async function call(method, url, body, type) {
    let renewed = false;
    for (let n = 0; ; n++) {
      const token = await LLAuth.get();
      let res;
      const abort = new AbortController(),
        t = setTimeout(() => abort.abort(), LL_CONFIG.requestTimeoutMs);
      try {
        res = await fetch(url, {
          method,
          headers: { Authorization: 'Bearer ' + token, ...(type ? { 'Content-Type': type } : {}) },
          body,
          signal: abort.signal
        });
      } catch (x) {
        throw new OfflineError(); // no connection, a stalled one (timed out), or blocked before reaching Google
      } finally {
        clearTimeout(t);
      }
      if (res.ok) {
        const t = await res.text();
        return t ? JSON.parse(t) : null;
      }
      let reason = '';
      try {
        const j = await res.json();
        reason =
          (j.error &&
            ((j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || j.error.status)) ||
          '';
      } catch (x) {}
      const s = res.status,
        rate = s === 429 || /rateLimitExceeded|userRateLimitExceeded/.test(reason);
      if (s === 401 && !renewed) {
        // the token was rejected: get a fresh one once, then retry
        LLAuth.invalidate();
        renewed = true;
        continue;
      }
      if (s === 401) throw new LLAuth.AuthNeeded('token rejected');
      if (s === 403 && /storageQuotaExceeded|quotaExceeded/.test(reason) && !rate) throw new QuotaError();
      if (s === 403 && !rate) throw new LLAuth.AuthNeeded(reason || 'forbidden'); // e.g. Drive access not granted
      if ((rate || s >= 500) && n < LL_CONFIG.maxRetries) {
        await sleep(backoff(n));
        continue;
      }
      throw new HttpError(s, reason);
    }
  }
  const q = s => encodeURIComponent(s);
  return {
    OfflineError,
    QuotaError,
    HttpError,
    /* The file called `name` in the appDataFolder, or null. If two exist (two devices created it at once), the
       oldest wins. */
    async find(name) {
      const r = await call(
        'GET',
        `${API}/files?spaces=appDataFolder&q=${q(`name='${name}' and trashed=false`)}&orderBy=createdTime&fields=files(${FIELDS})&pageSize=10`
      );
      return (r && r.files && r.files[0]) || null;
    },
    meta: id => call('GET', `${API}/files/${id}?fields=${FIELDS}`),
    read: id => call('GET', `${API}/files/${id}?alt=media`),
    async create(name, obj) {
      const b = 'liftlog' + Math.random().toString(36).slice(2),
        body =
          `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
          JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' }) +
          `\r\n--${b}\r\nContent-Type: application/json\r\n\r\n` +
          JSON.stringify(obj) +
          `\r\n--${b}--`;
      return call(
        'POST',
        `${UP}/files?uploadType=multipart&fields=${FIELDS}`,
        body,
        'multipart/related; boundary=' + b
      );
    },
    update: (id, obj) =>
      call(
        'PATCH',
        `${UP}/files/${id}?uploadType=media&fields=${FIELDS}`,
        JSON.stringify(obj),
        'application/json'
      ),
    /* The signed-in person's id, name and email, from the openid/profile/email scopes. */
    userinfo: () => call('GET', 'https://www.googleapis.com/oauth2/v3/userinfo')
  };
})();
