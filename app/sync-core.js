/*
 * Sync core: pure functions, no Drive, no DOM. Loaded before app.js as the global LLSync.
 *
 * The app's state S is stored in Google Drive as four small JSON files, one per collection:
 *   plan.json    items: { "0".."6": [exercises] }      (Monday = 0)
 *   logs.json    items: { "YYYY-MM-DD": savedWorkout }
 *   goals.json   items: { muscle: weeklySetGoal }
 *   profile.json items: { name, color, theme, body }     (display name, avatar colour 0-3, theme, 'male'|'female')
 * The workout in progress (S.active) is not synced: it stays on the phone (store.js) and is expendable.
 * Every file is { app: 'liftlog', schemaVersion, items, stamps }. stamps holds, per key, the time (ms) that key was
 * last changed on whichever device changed it; the merge uses it to break ties.
 *
 * Merge: three-way and per key, against `base` (the last version this device synced). A key changed on one side only
 * takes that side. Changed on both sides to the same value: fine. Changed on both sides differently: an edit beats a
 * delete, otherwise the newer stamp wins (ties go to this device). Keys are whole plan days, whole saved workouts and
 * single goals, so two devices editing different days or dates never conflict.
 */
const LLSync = (() => {
  const SCHEMA = 1; // bump when a file's shape changes, and add a step to MIGRATIONS
  const COLLECTIONS = ['plan', 'logs', 'goals', 'profile'];
  const THEMES = ['system', 'light', 'dark'];

  // JSON with sorted object keys, so two devices that build the same data compare equal.
  const stable = v =>
    v === undefined
      ? 'undefined'
      : JSON.stringify(v, (k, x) =>
          x && typeof x === 'object' && !Array.isArray(x)
            ? Object.keys(x)
                .sort()
                .reduce((o, key) => ((o[key] = x[key]), o), {})
            : x
        );
  const same = (a, b) => stable(a) === stable(b);
  const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const empty = () => ({ items: {}, stamps: {} });

  /* S -> { plan, logs, goals, profile }, each a plain items object (S.active isn't synced). */
  function split(S) {
    const plan = {};
    for (let i = 0; i < 7; i++) plan[i] = clone((S.plan && S.plan[i]) || []);
    return {
      plan,
      logs: clone(S.logs || {}),
      goals: clone(S.goals || {}),
      profile: clone(S.profile || {})
    };
  }
  /* The reverse: collection items -> S (without active, which the caller adds). pm is the plan's last-edit time. */
  function join(c, pm) {
    const plan = {};
    for (let i = 0; i < 7; i++) plan[i] = clone((c.plan && c.plan[i]) || []);
    return {
      pm: pm || 0,
      plan,
      logs: clone(c.logs || {}),
      goals: clone(c.goals || {}),
      profile: clone(c.profile || {})
    };
  }

  /* New stamps for `items` given the previous items and stamps: changed or new keys get `now`. */
  function restamp(prevItems, prevStamps, items, now) {
    const s = {};
    for (const k in items)
      s[k] = same(items[k], prevItems && prevItems[k]) && prevStamps && prevStamps[k] ? prevStamps[k] : now;
    return s;
  }

  /* Three-way merge of { items, stamps } objects. base may be null (no common ancestor: first sync). */
  function merge(base, local, remote) {
    base = base || empty();
    const out = empty(),
      keys = new Set([...Object.keys(base.items), ...Object.keys(local.items), ...Object.keys(remote.items)]);
    for (const k of keys) {
      const b = base.items[k],
        l = local.items[k],
        r = remote.items[k],
        ls = (local.stamps && local.stamps[k]) || 0,
        rs = (remote.stamps && remote.stamps[k]) || 0;
      let v, s;
      if (same(l, b))
        [v, s] = [r, rs]; // only remote changed (or nothing did)
      else if (same(r, b))
        [v, s] = [l, ls]; // only local changed
      else if (same(l, r))
        [v, s] = [l, Math.max(ls, rs)]; // both made the same change
      else if (l === undefined)
        [v, s] = [r, rs]; // local deleted, remote edited: keep the edit
      else if (r === undefined)
        [v, s] = [l, ls]; // remote deleted, local edited: keep the edit
      else [v, s] = rs > ls ? [r, rs] : [l, ls]; // both edited: newest wins, ties to this device
      if (v !== undefined) {
        out.items[k] = clone(v);
        out.stamps[k] = s;
      }
    }
    return out;
  }

  /* Schema migrations, per step: MIGRATIONS[n] turns a version-n file into version n+1. */
  const MIGRATIONS = {
    // 0 -> 1: a file without schemaVersion. Nothing has written one, but treat it as bare items so the chain has a
    // defined start: { items, stamps } if present, otherwise the whole object is the items.
    0: (name, f) => ({
      schemaVersion: 1,
      items: f.items && typeof f.items === 'object' ? f.items : f,
      stamps: f.stamps && typeof f.stamps === 'object' ? f.stamps : {}
    })
  };
  class NewerSchemaError extends Error {
    constructor(name, v) {
      super(name + '.json was written by a newer version of Lift Log (schema ' + v + ')');
      this.newer = true;
    }
  }
  /* Bring a downloaded file up to SCHEMA and repair its items. Throws NewerSchemaError for files from a newer app,
     which must never be overwritten by this one. */
  function migrate(name, f) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) return empty();
    let v = Number.isInteger(f.schemaVersion) ? f.schemaVersion : 0;
    if (v > SCHEMA) throw new NewerSchemaError(name, v);
    f = clone(f);
    while (v < SCHEMA) {
      f = MIGRATIONS[v](name, f);
      v++;
    }
    return { items: repair(name, f.items || {}), stamps: f.stamps || {} };
  }
  /* Drop or fix anything malformed, the same way the app's fixState() treats local data. */
  function repair(name, items) {
    const out = {};
    for (const k in items) {
      const x = items[k];
      if (name === 'plan') {
        if (/^[0-6]$/.test(k)) out[k] = Array.isArray(x) ? x : [];
      } else if (name === 'logs') {
        if (/^\d{4}-\d\d-\d\d$/.test(k) && x && typeof x === 'object')
          out[k] = { ...x, exercises: Array.isArray(x.exercises) ? x.exercises : [] };
      } else if (name === 'goals') {
        if (Number(x) > 0) out[k] = Number(x);
      } else if (name === 'profile') {
        if (k === 'name' && typeof x === 'string') out[k] = x.slice(0, 40);
        if (k === 'color' && [0, 1, 2, 3].includes(x)) out[k] = x;
        if (k === 'theme' && THEMES.includes(x)) out[k] = x;
        if (k === 'body' && (x === 'male' || x === 'female')) out[k] = x;
      }
    }
    return out;
  }
  const file = c => ({ app: 'liftlog', schemaVersion: SCHEMA, items: c.items, stamps: c.stamps });

  /* Data saved by the app before Drive sync (localStorage liftlog.v1) as local collections. It has no per-key
     stamps, so it uses what it has: plan days get the plan's last-edit time, saved workouts their finish time. */
  function fromLegacy(S) {
    const c = split(S),
      out = {};
    const st = (items, f) => Object.fromEntries(Object.keys(items).map(k => [k, f(items[k]) || 1]));
    out.plan = { items: c.plan, stamps: st(c.plan, () => S.pm) };
    out.logs = { items: c.logs, stamps: st(c.logs, l => l.finishedAt || l.startedAt) };
    out.goals = { items: c.goals, stamps: st(c.goals, () => 1) };
    out.profile = { items: c.profile, stamps: st(c.profile, () => 1) };
    return out;
  }

  return {
    SCHEMA,
    COLLECTIONS,
    stable,
    same,
    split,
    join,
    restamp,
    merge,
    migrate,
    file,
    fromLegacy,
    NewerSchemaError
  };
})();
