/*
 * Lift Log app script. Plain browser JS, no modules, no build step. Loaded after vendor/body-muscles.umd.min.js and female.js
 * (global `BodyMuscles`). Sections, top to bottom:
 *   1. Constants and muscle groups (DAYS, M, GN/GRP, helpers)
 *   2. State and persistence (S via LLStore in store.js, save, savePlan, toast, theme, sync status)
 *   3. Body map (RG mapping, SPLITS, regionState, bodyState, heat, mount, splitRegions, paintSplits, bodyType)
 *   4. Today screen (rest day, rows, Push/Pull/Legs/Core legend, home, paint)
 *   5. Workout actions (begin, tog, finish, delSave, pause, ask dialog, discard)
 *   6. Backup and restore (BK markup, exportData, importData)
 *   7. Edit plan and day editor (planView, dayView) and Stats (stats, goal rings, heatmap)
 *   8. Render and event handlers (render, click, input, change)
 *   9. Drag a workout day onto another day (move or swap); hold a goal ring to edit it
 *  10. Startup (stale workout clean-up, first render, "What's new" sheet, storage persistence, service worker)
 * Views are re-rendered as HTML strings into <main id="app">; clicks are routed by data-a attributes.
 */

/* ---------- 1. Constants and muscle groups ---------- */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const M = [
  'Chest',
  'Front Delt',
  'Lateral Delt',
  'Rear Delt',
  'Biceps',
  'Triceps',
  'Forearms',
  'Abs',
  'Obliques',
  'Traps',
  'Upper Back',
  'Lats',
  'Lower Back',
  'Glutes',
  'Quads',
  'Adductors',
  'Abductors',
  'Hamstrings',
  'Calves'
];
const GN = ['Push', 'Pull', 'Legs', 'Core'];
const GRP = {
  Chest: 0,
  'Front Delt': 0,
  'Lateral Delt': 0,
  Triceps: 0,
  'Rear Delt': 1,
  Biceps: 1,
  Forearms: 1,
  Traps: 1,
  'Upper Back': 1,
  Lats: 1,
  'Lower Back': 1,
  Glutes: 2,
  Quads: 2,
  Adductors: 2,
  Abductors: 2,
  Hamstrings: 2,
  Calves: 2,
  Abs: 3,
  Obliques: 3
};
const gi = m => (GRP[m] == null ? 0 : GRP[m]);
const MG = GN.flatMap((_, g) => M.filter(m => gi(m) === g)); // muscles in Push/Pull/Legs/Core order
/* An exercise has one main `muscle` and optional auxiliary muscles in `aux`. For stats and the body map, an
   auxiliary muscle gets AUX of the sets (3 sets of close-grip bench = 3 Chest, 1.5 Front Delt, 1.5 Triceps). */
const AUX = 0.5;
const auxOf = x => (Array.isArray(x.aux) ? x.aux.filter(m => m !== x.muscle && M.includes(m)) : []);
function muscleSets(items) {
  const t = {};
  items.forEach(x => {
    t[x.muscle] = (t[x.muscle] || 0) + x.sets;
    auxOf(x).forEach(m => (t[m] = (t[m] || 0) + x.sets * AUX));
  });
  return t;
}
const num = n => Math.round(n * 10) / 10; // 1.5 stays 1.5, 3 stays 3
const gs = m => `style="--g:var(--c${gi(m)});--on:var(--on${gi(m)})"`;

/* ---------- 2. State and persistence ---------- */
/* S lives in LLStore (store.js): Google Drive when sign-in is set up, otherwise localStorage 'liftlog.v1'. This file
   never touches Drive or the cache directly: it reads S, changes it, and calls save(). */
const app = document.getElementById('app');
const rid = () => Math.random().toString(36).slice(2, 9);
const e = s =>
  String(s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const key = d =>
  d.getFullYear() +
  '-' +
  String(d.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(d.getDate()).padStart(2, '0');
const dow = d => (d.getDay() + 6) % 7;
const monday = d => {
  const m = new Date(d);
  m.setDate(m.getDate() - dow(d));
  return m;
};
const sd = l => l.map(([name, muscle, sets]) => ({ id: rid(), name, muscle, sets }));
let S,
  view = 'home',
  editDay = null,
  editLog = null, // Settings: 'pick' lists saved workouts; a date key edits that saved workout
  prevView = 'home', // where Settings' back link goes
  cur = null,
  dr = null,
  tt;
const firstRun = LLStore.firstRun; // nothing saved on this device yet: no "What's new" sheet needed
// The starter plan for someone with no data anywhere (Mon/Wed/Fri).
const sample = () => ({
  pm: 0,
  logs: {},
  active: null,
  goals: {},
  plan: {
    0: sd([
      ['Bench Press', 'Chest', 4],
      ['Overhead Press', 'Front Delt', 3],
      ['Lateral Raise', 'Lateral Delt', 3],
      ['Tricep Pushdown', 'Triceps', 3]
    ]),
    2: sd([
      ['Pull-Up', 'Lats', 4],
      ['Barbell Row', 'Lats', 3],
      ['Face Pull', 'Rear Delt', 3],
      ['Barbell Curl', 'Biceps', 3]
    ]),
    4: sd([
      ['Squat', 'Quads', 4],
      ['Romanian Deadlift', 'Hamstrings', 3],
      ['Hip Thrust', 'Glutes', 3],
      ['Calf Raise', 'Calves', 4]
    ])
  }
});
// S to show now; null means sign-in comes first (Drive mode with nothing cached on this device).
S = LLStore.start(
  {
    onChange: s => {
      S = s; // another device's changes were merged in
      fixState();
      if (S.profile.theme && S.profile.theme !== theme) setTheme(S.profile.theme);
      refresh();
    },
    onStatus: paintMe,
    onAccount: () => refresh()
  },
  sample
);
/* Fill in anything an older save or backup lacks: all seven plan days, and the goals map (added with Stats). */
const fixState = () => {
  for (let i = 0; i < 7; i++) S.plan[i] = S.plan[i] || [];
  if (!S.goals || typeof S.goals !== 'object') S.goals = {};
  if (!S.profile || typeof S.profile !== 'object' || Array.isArray(S.profile)) S.profile = {};
};
if (S) fixState();
const GOAL = 10; // default weekly set goal per muscle
const goal = m => (S.goals[m] > 0 ? S.goals[m] : GOAL);
// A goal typed or stepped in the dialog: whole sets, 1 to 50; anything unreadable falls back to `def`.
const goalIn = (v, def) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(1, Math.min(50, n)) : def;
};
function save() {
  LLStore.save(S);
}
/* Re-render after merged changes arrived, but not while someone is typing, dragging or in a dialog. */
let stale = false;
function refresh() {
  if (!S || document.body.classList.contains('gated')) return;
  const f = document.activeElement;
  if (
    dr ||
    document.querySelector('.ov') ||
    (f && f.closest && f.closest('#app') && /INPUT|SELECT|TEXTAREA/.test(f.tagName))
  )
    stale = true;
  else render();
}
addEventListener('focusout', () =>
  setTimeout(() => stale && !document.querySelector('.ov') && ((stale = false), render()), 0)
);
/* Profile button, top right of every screen: the avatar (initial in the chosen plate colour) opens Settings. In
   Drive mode it carries a small status dot (saved, saving), and problems show as a chip beside it: Offline,
   Sign in again (tap to sign in) or Not saved (tap to retry). */
const CHIP = { offline: 'Offline', reconnect: 'Sign in again', error: 'Not saved' };
function me() {
  const a = LLStore.account || {},
    p = (S && S.profile) || {},
    name = (p.name || a.name || '').trim();
  return {
    name,
    email: a.email || '',
    color: [0, 1, 2, 3].includes(p.color) ? p.color : 1,
    initial: name.charAt(0).toUpperCase()
  };
}
const PERSON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>';
const avatar = (m, cls = '') =>
  `<span class="av ${cls}" style="--g:var(--c${m.color});--on:var(--on${m.color})">${m.initial ? e(m.initial) : PERSON}</span>`;
function paintMe() {
  let b = document.getElementById('me'),
    c = document.getElementById('sync');
  if (!b) {
    b = document.createElement('button');
    b.id = 'me';
    b.dataset.a = 'settings';
    c = document.createElement('button');
    c.id = 'sync';
    c.dataset.a = 'sync';
    document.body.append(c, b);
    document.body.classList.add('hasme');
  }
  const st = LLStore.status,
    m = me();
  b.className = 'me ' + st;
  b.hidden = view === 'settings';
  b.innerHTML = avatar(m) + (LLStore.mode === 'drive' ? '<i aria-hidden="true"></i>' : '');
  b.setAttribute('aria-label', 'Settings' + (m.name ? ', ' + m.name : ''));
  c.className = 'sync ' + st;
  c.hidden = view === 'settings' || !CHIP[st];
  c.innerHTML = '<i aria-hidden="true"></i>' + (CHIP[st] || '');
  c.setAttribute('aria-label', syncLine() || CHIP[st] || '');
  const l = document.getElementById('syncmsg');
  if (l) l.textContent = syncLine();
}
const syncLine = () =>
  LLStore.message ||
  {
    synced: 'All changes saved to your account.',
    syncing: 'Saving…',
    offline: 'Offline. Changes will be saved to your account when you’re back online.'
  }[LLStore.status] ||
  '';
function savePlan() {
  S.pm = Date.now();
  save();
}
function toast(m) {
  const t = document.getElementById('toast');
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('show'), 2200);
}
/* Theme: 'system' (follow the phone), 'light' or 'dark'. Saved in the profile (S.profile.theme, synced with the
   account) and mirrored in localStorage 'liftlog.theme' so index.html can apply it before the first paint. */
const TK = 'liftlog.theme',
  osDark = matchMedia('(prefers-color-scheme: dark)');
let theme = 'system';
try {
  theme = localStorage.getItem(TK) || 'system';
} catch (x) {}
function applyTheme() {
  const d = theme === 'dark' || (theme !== 'light' && osDark.matches);
  document.documentElement.dataset.theme = d ? 'dark' : 'light';
  // Status bar: both theme-color metas carry the colour in use, whatever their media query says.
  document
    .querySelectorAll('meta[name=theme-color]')
    .forEach(m => m.setAttribute('content', d ? '#161a23' : '#eceef3'));
}
function setTheme(t) {
  theme = t;
  try {
    localStorage.setItem(TK, t);
  } catch (x) {}
  applyTheme();
}
applyTheme();
if (S && S.profile.theme && S.profile.theme !== theme) setTheme(S.profile.theme);
osDark.addEventListener('change', applyTheme);

/* ---------- 3. Body map ---------- */
/* @emmorts/body-muscles. Each muscle maps to library regions (both sides unless central). Names starting
   with @ are virtual regions made by SPLITS below. */
const RG = {
  Chest: ['chest-upper', 'chest-lower'],
  'Front Delt': ['@fd'],
  'Lateral Delt': ['shoulder-side'],
  'Rear Delt': ['deltoid-rear', 'lats-upper'],
  Biceps: ['biceps'],
  Triceps: ['triceps-long', 'triceps-lateral', '@ts', 'elbow'],
  Forearms: ['forearm', 'forearm-flexors', 'forearm-extensors'],
  Abs: ['abs-lower', '@ua', '@ma'],
  Obliques: ['abs-upper', 'serratus-anterior', 'obliques'],
  Traps: ['traps-upper', 'shoulder-front'],
  'Upper Back': ['traps-mid', 'traps-lower'],
  Lats: ['lats-mid', 'lats-lower'],
  'Lower Back': ['lower-back-erectors', 'lower-back-ql', 'spine'],
  Glutes: ['gluteus-medius', 'gluteus-maximus'],
  Quads: ['quads', 'adductors', '@kp'],
  Adductors: ['hip-flexor'],
  Abductors: ['@ab'], // the outer strip at the top of each thigh, split out of quads (user's screenshot, 2026-12-01)
  Hamstrings: ['hamstrings-medial', 'hamstrings-lateral'],
  Calves: ['calves-gastroc-medial', 'calves-gastroc-lateral', 'calves-soleus', 'tibialis-anterior', 'knee']
};
const CENTRAL = ['spine', 'nape'];
/* Some library regions are one SVG path holding shapes that belong to different muscles. Each entry splits
   the '<region>-left' and '-right' paths into `n` shapes: the shapes numbered in `take` move to a clone with
   class `cls`, painted by paintSplits() as the virtual region '@<cls>'; the rest stay with the library. */
const SPLITS = [
  { region: 'shoulder-side', n: 2, take: [1], cls: 'fd' }, // inner cap = Front Delt; outer stays Lateral Delt
  { region: 'knee', n: 3, take: [0], cls: 'kp' }, // kneecap = Quads; the side slivers stay knee (Calves)
  { region: 'biceps', n: 3, take: [2], cls: 'ts' }, // thin outer sliver = Triceps; the rest stays Biceps
  // The library's torso names are mixed up. serratus-anterior is the top pair of ab blocks (shape 0) plus three
  // side pieces; obliques is the middle two rows of ab blocks (shapes 0, 1) plus one side piece. The ab blocks
  // become Abs; the side pieces stay and count as Obliques, with abs-upper (really the big lower side piece).
  { region: 'serratus-anterior', n: 4, take: [0], cls: 'ua' }, // top ab blocks = Abs
  { region: 'obliques', n: 3, take: [0, 1], cls: 'ma' }, // middle ab blocks = Abs
  { region: 'quads', n: 3, take: [1], cls: 'ab' } // upper outer thigh strip = Abductors; the rest stays Quads
];
let chart = null,
  VR = {}, // paint value per split class, e.g. { fd: { i: 2, on: true } }, set by regionState()
  tone = null; // colour function of the map on screen: heat (Today) or glow (Stats)
/* Turn per-muscle set totals into the library's state. code(muscle, sets) gives each region's intensity;
   when muscles share a region, the one with the most sets decides it. Also fills VR for the split clones. */
/* rank(muscle, sets) picks the muscle that decides a shared region (default: most sets); sel(muscle) says whether
   it gets the lit outline and glow (default: yes). */
function regionState(t, code, rank = (m, s) => s, sel = () => true) {
  const st = {},
    reg = {};
  VR = {};
  for (const m in t) {
    const s = t[m];
    for (const b of RG[m] || []) {
      for (const id of b[0] === '@' || CENTRAL.includes(b) ? [b] : [b + '-left', b + '-right']) {
        const r = reg[id] || (reg[id] = { s: 0, m, top: -1 }),
          k = rank(m, s);
        r.s += s;
        if (k > r.top) {
          r.top = k;
          r.m = m;
        }
      }
    }
  }
  for (const id in reg) {
    const i = code(reg[id].m, reg[id].s),
      on = sel(reg[id].m);
    if (id[0] === '@') VR[id.slice(1)] = { i, on };
    else st[id] = { intensity: i, selected: on };
  }
  return st;
}
/* Today. Main muscles of ticked exercises show in their group colour: light under 4 sets, strong from 4 (their
   own sets plus half of any sets where they're auxiliary). Muscles that are only auxiliary so far show a muted
   shade of their group colour, with no lit outline. A muscle that's auxiliary in one exercise and main in
   another shows as main, and goes back to muted if the main exercise is unticked.
   The library only takes intensities 1-10, and 4 groups x 3 shades is 12, so each render hands out codes to the
   shades actually on screen (PAL: [group, shade]) and heat() turns a code back into a colour. If more than 10 are
   needed at once, muted shades fall back to the light shade of the same colour. */
let PAL = [];
const SHADE = {
  s: g => `var(--c${g})`,
  l: g => `color-mix(in srgb,var(--c${g}) 62%,var(--mus))`,
  a: g => `color-mix(in srgb,var(--c${g}) 32%,var(--mus))`
};
function bodyState() {
  const main = {},
    aux = {},
    t = {};
  if (S.active)
    S.active.items.forEach(x => {
      if (!x.done) return;
      main[x.muscle] = (main[x.muscle] || 0) + x.sets;
      auxOf(x).forEach(m => (aux[m] = (aux[m] || 0) + x.sets * AUX));
    });
  const isMain = m => m in main;
  for (const m in main) t[m] = Math.max(1, main[m] + (aux[m] || 0));
  for (const m in aux) if (!isMain(m)) t[m] = aux[m];
  let shade = (m, s) => (isMain(m) ? (s >= 4 ? 's' : 'l') : 'a');
  const used = new Set(Object.keys(t).map(m => gi(m) + shade(m, t[m])));
  if (used.size > 10) {
    const full = shade;
    shade = (m, s) => (full(m, s) === 'a' ? 'l' : full(m, s));
  }
  PAL = [];
  const code = (m, s) => {
    const g = gi(m),
      sh = shade(m, s);
    let i = PAL.findIndex(p => p[0] === g && p[1] === sh);
    if (i < 0) i = PAL.push([g, sh]) - 1;
    return i + 1;
  };
  return regionState(t, code, (m, s) => (isMain(m) ? 1e6 : 0) + s, isMain);
}
/* Stats: this week's sets in one colour, brighter as each muscle nears its goal (LV steps, full at the goal). */
const LV = 10; // the library takes intensities 0-10
const statsState = wk => regionState(wk, (m, s) => Math.max(1, Math.min(LV, Math.ceil((LV * s) / goal(m)))));
const glow = i =>
  i > 0 ? `color-mix(in srgb,var(--ink) ${Math.round(14 + (76 * i) / LV)}%,var(--mus))` : 'var(--mus)';
const heat = i => (PAL[i - 1] ? SHADE[PAL[i - 1][1]](PAL[i - 1][0]) : 'var(--mus)');
function mount() {
  const el = document.getElementById('bm');
  if (!el || !window.BodyMuscles) return;
  const st = view === 'stats';
  tone = st ? glow : heat;
  try {
    const { BodyChart, ViewSide } = BodyMuscles;
    chart = new BodyChart(el, {
      view: ViewSide.BOTH,
      bodyState: st ? statsState(weekSets()) : bodyState(),
      interactive: false,
      intensityColor: tone,
      ariaLabel: st ? 'Muscle map, sets this week' : 'Muscle map, front and back',
      showViewLabel: true,
      labels: { viewLabel: v => (v === ViewSide.FRONT ? 'Front' : 'Back') }
    });
  } catch (x) {
    chart = null;
  }
  if (chart)
    try {
      splitRegions();
      paintSplits();
      if (bodyType() === 'female') LLFemale.reshape(el.querySelector('svg'));
    } catch (x) {}
}
/* The map's figure, from the profile (synced): the library's male figure, or female.js's reshaped version of it. */
const bodyType = () => (S && S.profile.body === 'female' ? 'female' : 'male');
/* A small front view of one body, for the question's tiles. */
function figure(el, b) {
  try {
    new BodyMuscles.BodyChart(el, {
      view: BodyMuscles.ViewSide.FRONT,
      bodyState: {},
      intensityColor: glow,
      interactive: false,
      ariaLabel: b === 'female' ? 'Female body' : 'Male body'
    });
    if (b === 'female') LLFemale.reshape(el.querySelector('svg'));
  } catch (x) {}
}
function splitRegions() {
  const el = document.getElementById('bm'),
    D = BodyMuscles.MUSCLE_DEFS;
  if (!el || !D) return;
  // Every region is also drawn as a silhouette copy; only split the real one.
  const paths = [...el.querySelectorAll('svg path')].filter(
    p => !(p.getAttribute('style') || '').includes('bm-background-fill')
  );
  SPLITS.forEach(({ region, n, take, cls }) =>
    ['left', 'right'].forEach(side => {
      const def = D[region + '-' + side];
      if (!def) return;
      const full = def.path.trim(),
        parts = full
          .split(/(?=M\s)/)
          .map(x => x.trim())
          .filter(Boolean);
      if (parts.length !== n) return;
      const o = paths.find(p => (p.getAttribute('d') || '').trim() === full);
      if (!o) return;
      const c = o.cloneNode(false);
      o.setAttribute('d', parts.filter((_, i) => !take.includes(i)).join(' '));
      c.setAttribute('d', take.map(i => parts[i]).join(' '));
      c.classList.add(cls);
      o.after(c);
    })
  );
}
/* The library doesn't know about the clones, so copy the original's style and paint them here. */
function paintSplits() {
  SPLITS.forEach(({ cls }) => {
    const v = VR[cls] || { i: 0, on: false };
    document.querySelectorAll('#bm svg path.' + cls).forEach(c => {
      const o = c.previousElementSibling;
      if (!o) return;
      c.style.cssText = o.style.cssText;
      c.style.fill = tone(v.i);
      if (v.i > 0 && v.on) {
        c.style.stroke = 'var(--bm-region-stroke-selected)';
        c.style.strokeWidth = 'var(--bm-region-stroke-width-selected)';
        c.style.filter = 'var(--bm-region-active-shadow)';
      } else c.style.filter = 'none';
    });
  });
}

/* ---------- 4. Today screen ---------- */
const RM = [
  ['Rest day, baby!', 'Your muscles are rebuilding right now. Lying down is technically training.'],
  ['Nothing on the menu today', 'Stretch a little, drink some water, and call the couch part of the plan.'],
  ['Gains happen on days like this', 'Eat something good. The barbell will still be there tomorrow.'],
  ['Recovery mode: engaged', 'Take a walk, take a nap, or do absolutely nothing. All three count.'],
  ['Sloth mode unlocked', 'Today’s only goal is to be as relaxed as a well-fed cat.']
];
const SLEEP = `<svg class="zz" viewBox="0 0 190 150" aria-hidden="true"><circle cx="82" cy="84" r="60" fill="var(--c1)"/><circle cx="82" cy="84" r="47" fill="none" stroke="var(--on1)" stroke-opacity=".28" stroke-width="3"/><path d="M52 70q8 8 16 0M96 70q8 8 16 0" fill="none" stroke="var(--on1)" stroke-width="4.5" stroke-linecap="round"/><circle cx="82" cy="98" r="11" fill="var(--bg)"/><text class="z" x="132" y="48" font-size="20">z</text><text class="z" x="148" y="30" font-size="26">z</text><text class="z" x="168" y="10" font-size="32">z</text></svg>`;
const rest = n => {
  const r = RM[Math.floor(n / 864e5) % RM.length];
  return `<div class="restbox">${SLEEP}<h2>${r[0]}</h2><p class="sub">${r[1]}</p></div>`;
};
const CK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const auxLine = x => {
  const a = auxOf(x);
  return a.length ? `<span class="aux">+ ${a.map(e).join(', ')}</span>` : '';
};
// Sets actually done in a saved workout (auxiliary muscles don't add to this).
const logSets = l =>
  l.exercises
    ? l.exercises.reduce((a, x) => a + (x.done ? +x.sets || 0 : 0), 0)
    : Object.values(l.setsByMuscle || {}).reduce((a, b) => a + (+b || 0), 0);
const row = x =>
  `<li class="row${x.done ? ' done' : ''}" data-id="${x.id || ''}" ${gs(x.muscle)}><input class="sets" type="number" inputmode="numeric" min="0" max="99" value="${x.sets}" data-f="s" aria-label="Sets for ${e(x.name)}"><div class="nm" data-a="tog"><b>${e(x.name)}</b><small>${e(x.muscle)}${auxLine(x)}</small></div><button class="chk" data-a="tog" aria-label="Mark done">${CK}</button></li>`;
function lgData(items) {
  const d = [0, 0, 0, 0],
    t = [0, 0, 0, 0];
  items.forEach(x => {
    const g = gi(x.muscle),
      s = +x.sets || 0;
    t[g] += s;
    if (x.done) d[g] += s;
  });
  return { d, t };
}
function legend(items) {
  const { d, t } = lgData(items),
    g4 = [0, 1, 2, 3].filter(g => t[g] > 0);
  return `<div id="lg" class="lg" style="--n:${g4.length || 1}">${g4.map(g => `<div class="lc${d[g] >= t[g] ? ' full' : ''}" data-g="${g}" style="--g:var(--c${g});--p:${Math.round((100 * d[g]) / t[g])}%"><span class="ln">${GN[g]}</span><b>${d[g]}<small>/${t[g]}</small></b><i></i></div>`).join('')}</div>`;
}
function lgPaint(items) {
  const lg = document.getElementById('lg');
  if (!lg) return;
  const { d, t } = lgData(items),
    g4 = [0, 1, 2, 3].filter(g => t[g] > 0);
  if (g4.join() !== [...lg.children].map(c => c.dataset.g).join()) {
    lg.outerHTML = legend(items);
    return;
  }
  g4.forEach(g => {
    const c = lg.querySelector(`[data-g="${g}"]`);
    c.querySelector('b').firstChild.nodeValue = d[g];
    c.querySelector('small').textContent = '/' + t[g];
    c.style.setProperty('--p', Math.round((100 * d[g]) / t[g]) + '%');
    c.classList.toggle('full', d[g] >= t[g]);
  });
}

function home() {
  const n = new Date(),
    A = S.active,
    L = S.logs[key(n)],
    items = A ? A.items : L ? L.exercises : S.plan[dow(n)];
  const head = `<div class="hd"><h1>${n.toLocaleDateString(undefined, { weekday: 'long' })}</h1><p class="sub">${n.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</p></div>`;
  if (!items.length) return head + rest(n);
  const live = A && !A.paused,
    ban =
      A && A.paused
        ? '<div class="ban paused">Workout paused. Your progress is kept.</div>'
        : L && !A
          ? `<div class="ban bs"><span>Saved for today: ${logSets(L)} sets logged</span><button class="btn dng" data-a="delsave">Delete</button></div>`
          : '';
  const sm = `${items.length} exercises, ${items.reduce((a, x) => a + (+x.sets || 0), 0)} sets`;
  return (
    head +
    ban +
    `<div class="${live ? '' : 'lock'}"><div class="stage"><div id="bm" class="bm"></div><div id="prog" class="pr">${sm}</div></div>${legend(items)}<ul>${items.map(row).join('')}</ul></div>` +
    (live
      ? `<button class="cta" data-a="fin">Finish workout</button>`
      : A
        ? `<button class="cta" data-a="resume">Resume workout</button>`
        : L
          ? ''
          : `<button class="cta" data-a="begin">Begin workout</button>`)
  );
}
function paint() {
  const A = S.active;
  if (!A) return;
  const d = A.items.filter(x => x.done);
  if (chart)
    try {
      chart.update({ bodyState: bodyState() });
      paintSplits();
    } catch (x) {}
  lgPaint(A.items);
  const p = document.getElementById('prog');
  if (p) p.textContent = `${d.length} of ${A.items.length} done, ${d.reduce((a, x) => a + x.sets, 0)} sets`;
}
/* ---------- 5. Workout actions ---------- */
function begin() {
  const n = new Date(),
    items = S.plan[dow(n)].map(x => ({
      id: x.id,
      name: x.name,
      muscle: x.muscle,
      aux: auxOf(x),
      sets: x.sets,
      done: false
    }));
  S.active = { date: key(n), t: Date.now(), items };
  save();
  render();
}
function tog(id, r) {
  const it = S.active.items.find(x => x.id === id);
  if (!it) return;
  it.done = !it.done;
  r.classList.toggle('done', it.done);
  r.classList.remove('pop');
  if (it.done) {
    void r.offsetWidth;
    r.classList.add('pop');
  }
  save();
  paint();
}
function finish(quiet) {
  const A = S.active;
  if (!A) return;
  const done = A.items.filter(x => x.done);
  S.active = null;
  if (done.length) {
    const d = new Date(A.date + 'T12:00:00'),
      by = {};
    Object.assign(by, muscleSets(done));
    S.logs[A.date] = {
      date: A.date,
      week: key(monday(d)),
      weekday: dow(d),
      startedAt: A.t,
      finishedAt: Date.now(),
      exercises: A.items.map(x => ({
        name: x.name,
        muscle: x.muscle,
        aux: auxOf(x),
        sets: x.sets,
        done: x.done
      })),
      setsByMuscle: by
    };
    if (!quiet) toast('Workout saved');
  } else if (!quiet) toast('Nothing ticked, nothing logged');
  save();
  if (!quiet) render();
}
function delSave() {
  const k = key(new Date());
  delete S.logs[k];
  save();
  toast('Save deleted');
  render();
}
function pause() {
  S.active.paused = true;
  save();
  toast('Workout paused');
  render();
}
/* `extra` is optional HTML shown above the buttons. Returns the overlay so callers can read inputs in it. */
function ask(title, msg, btns, extra = '') {
  const o = document.createElement('div');
  o.className = 'ov';
  o.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>${title}</h2><p class="sub">${msg}</p>${extra}<div class="dbtn"></div></div>`;
  const c = o.querySelector('.dbtn');
  btns.forEach(b => {
    const x = document.createElement('button');
    x.className = 'btn ' + (b.k || 'alt');
    x.textContent = b.t;
    x.onclick = () => {
      if (b.c && !x.dataset.arm) {
        x.dataset.arm = 1;
        x.textContent = b.c;
        return;
      }
      o.remove();
      if (b.f) b.f();
    };
    c.appendChild(x);
  });
  o.addEventListener('click', ev => {
    if (ev.target === o) o.remove();
  });
  document.body.appendChild(o);
  return o;
}
function discard() {
  const k = S.active.date;
  delete S.logs[k];
  S.active = null;
  save();
  toast('Workout discarded');
  render();
}
/* ---------- 6. Backup and restore ---------- */
const BK = `<details class="bk"><summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg><span>Backup &amp; restore</span><svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="bkb"><p class="sub">Your data lives on this phone. Export a copy now and then, and import it to restore.</p><div class="ctl"><button class="btn alt ico" data-a="exp"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Export</button><button class="btn alt ico" data-a="imp"><svg viewBox="0 0 24 24"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>Import</button></div><input id="imp" type="file" accept="application/json,.json" hidden></div></details>`;
async function exportData() {
  const blob = new Blob(
    [JSON.stringify({ app: 'liftlog', v: 1, exportedAt: new Date().toISOString(), data: S }, null, 1)],
    { type: 'application/json' }
  );
  const name = 'lift-log-backup-' + key(new Date()) + '.json',
    file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Lift Log backup' });
      return;
    }
  } catch (x) {
    if (x && x.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Backup downloaded');
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result),
        d = j && j.data;
      if (!d || typeof d.plan !== 'object' || typeof d.logs !== 'object') throw 0;
      ask('Restore backup?', 'This replaces the plan and workout history on this device with the backup.', [
        { t: 'Cancel' },
        {
          t: 'Restore',
          k: 'pri',
          f: () => {
            S = { pm: Date.now(), logs: d.logs, active: d.active || null, plan: d.plan, goals: d.goals };
            fixState();
            save();
            toast('Backup restored');
            render();
          }
        }
      ]);
    } catch (x) {
      toast('That file isn’t a Lift Log backup');
    }
  };
  r.readAsText(file);
}
/* ---------- 7. Edit plan, day editor and Stats ---------- */
const I = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>'
};
const GRIP =
  '<svg viewBox="0 0 14 22" aria-hidden="true"><circle cx="3.5" cy="4" r="1.8"/><circle cx="10.5" cy="4" r="1.8"/><circle cx="3.5" cy="11" r="1.8"/><circle cx="10.5" cy="11" r="1.8"/><circle cx="3.5" cy="18" r="1.8"/><circle cx="10.5" cy="18" r="1.8"/></svg>';
const THEMES = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark']
];
const bodyRow = () =>
  `<div class="thm"><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.6"/><path d="M7 9.5h10M12 9.5v6M12 15.5l-3 6M12 15.5l3 6"/></svg>Body map</span><div class="seg" role="radiogroup" aria-label="Body map">${[
    ['male', 'Male'],
    ['female', 'Female']
  ]
    .map(
      ([v, l]) =>
        `<button role="radio" aria-checked="${bodyType() === v}" class="${bodyType() === v ? 'on' : ''}" data-a="pbody" data-b="${v}">${l}</button>`
    )
    .join('')}</div></div>`;
/* Asked once, right after the first sign-in: which body the map shows. Saved in the profile (synced). */
function bodyPrompt(then) {
  const o = document.createElement('div');
  o.className = 'ov low';
  o.innerHTML = `<div class="sheet bodyq" role="dialog" aria-modal="true" aria-label="Body map"><div class="grab"></div><h2>Which body should the map show?</h2><p class="sub">You can change it any time in Settings.</p><div class="bq">${[
    'male',
    'female'
  ]
    .map(
      b =>
        `<button class="bqt" data-b="${b}"><span class="bm"></span><b>${b === 'male' ? 'Male' : 'Female'}</b></button>`
    )
    .join('')}</div></div>`;
  o.querySelectorAll('.bqt').forEach(t => figure(t.querySelector('.bm'), t.dataset.b));
  o.addEventListener('click', ev => {
    const t = ev.target.closest('.bqt');
    if (!t) return;
    S.profile.body = t.dataset.b;
    save();
    o.remove();
    render();
    then && then();
  });
  document.body.appendChild(o);
}
const themeRow = () =>
  `<div class="thm"><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/></svg>Theme</span><div class="seg" role="radiogroup" aria-label="Theme">${THEMES.map(([v, l]) => `<button role="radio" aria-checked="${theme === v}" class="${theme === v ? 'on' : ''}" data-a="theme" data-t="${v}">${l}</button>`).join('')}</div></div>`;
const mix = l => {
  const c = [0, 0, 0, 0];
  l.forEach(x => (c[gi(x.muscle)] += +x.sets || 0));
  return `<span class="mix">${c.map((v, g) => (v ? `<i style="flex:${v};background:var(--c${g})"></i>` : '')).join('')}</span>`;
};
/* Settings: the profile (from the Google account, with a display name and colour you can change; both are saved
   with the account), appearance, saved workouts, backup, What's new, and Sign out. */
const SW = ['Push red', 'Pull blue', 'Legs yellow', 'Core green'];
function settingsView() {
  const m = me(),
    acct = LLStore.mode === 'drive' && LLStore.account,
    row = (a, icon, title, sub) =>
      `<button class="lgb" data-a="${a}">${icon}<span><b>${title}</b><small>${sub}</small></span><svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return (
    `<button class="back" data-a="nav" data-v="${prevView}">${I.back}Back</button><div class="hd"><h1>Settings</h1></div>` +
    `<div class="prof">${avatar(m, 'big')}<span><b>${e(m.name || 'You')}</b><small>${acct ? e(m.email) : 'Saved on this phone'}</small>${acct ? `<small id="syncmsg">${e(syncLine())}</small>` : ''}</span></div>` +
    `<label>Display name</label><input class="f" data-f="pname" value="${e(S.profile.name || '')}" placeholder="${e((LLStore.account && LLStore.account.name) || 'Your name')}" maxlength="40" autocomplete="off">` +
    `<label>Colour</label><div class="sws" role="radiogroup" aria-label="Profile colour">${[0, 1, 2, 3]
      .map(
        c =>
          `<button class="swc${c === m.color ? ' on' : ''}" role="radio" aria-checked="${c === m.color}" aria-label="${SW[c]}" data-a="pcolor" data-c="${c}" style="--g:var(--c${c});--on:var(--on${c})">${c === m.color ? CK : ''}</button>`
      )
      .join('')}</div>` +
    `<div class="sh"><h2>Appearance</h2></div>` +
    themeRow() +
    bodyRow() +
    `<div class="sh"><h2>Workouts</h2></div>` +
    row(
      'logs',
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 20h6"/></svg>',
      'Edit a saved workout',
      'Change what was logged on a past day'
    ) +
    BK +
    `<div class="sh"><h2>About</h2></div>` +
    row(
      'wn',
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 5.4L20 9l-4.4 3.8L17 19l-5-3.2L7 19l1.4-6.2L4 9l5.8-.6z"/></svg>',
      'What’s new',
      'The latest changes to Lift Log'
    ) +
    (acct ? `<button class="btn dng so" data-a="signout">Sign out</button>` : '')
  );
}
function planView() {
  const t = dow(new Date());
  return (
    `<div class="hd"><h1>Edit plan</h1><p class="sub">Drag the dotted handle onto another day to move a workout there, or onto a workout to swap them.</p></div>` +
    DAYS.map((d, i) => {
      const l = S.plan[i],
        b = i === t ? '<span class="tag">Today</span>' : '';
      return l.length
        ? `<div class="day full" data-day="${i}"><span class="grip" data-drag="${i}" aria-label="Drag to move">${GRIP}</span><div class="mid"><div class="dn">${d}${b}</div><div class="ls">${l.map(x => e(x.name)).join(', ')}</div><div class="mx">${mix(l)}<small>${l.length} exercises, ${l.reduce((a, x) => a + x.sets, 0)} sets</small></div></div><button class="btn alt" data-a="open" data-day="${i}">Edit</button></div>`
        : `<div class="day rest" data-day="${i}"><div class="mid"><div class="dn">${d}${b}</div><small>Rest day</small></div><button class="btn ico" data-a="add" data-day="${i}">${I.plus}Add workout</button></div>`;
    }).join('')
  );
}
const chips = x =>
  `<div class="chips">${MG.filter(m => m !== x.muscle)
    .map(m => {
      const on = auxOf(x).includes(m);
      return `<button class="chip${on ? ' on' : ''}" data-a="aux" data-m="${m}" ${gs(m)} aria-pressed="${on}">${m}</button>`;
    })
    .join('')}</div>`;
/* The day editor edits either a plan day (editDay) or a saved workout (editLog = its date key). */
const logMode = () => !!editLog && editLog !== 'pick';
const editing = () => logMode() || editDay != null;
const curList = () => (logMode() ? S.logs[editLog].exercises : S.plan[editDay]);
function setList(l) {
  if (logMode()) S.logs[editLog].exercises = l;
  else S.plan[editDay] = l;
}
// Saving a saved workout recomputes its per-muscle sets (main full, auxiliary half), which feed Stats.
function saveCur() {
  if (!logMode()) return savePlan();
  const l = S.logs[editLog];
  l.setsByMuscle = muscleSets(l.exercises.filter(x => x.done));
  save();
}
/* Main muscle: a big plate-coloured button at the top of the open exercise; it opens a sheet of muscle tiles. */
const PLATE =
  '<svg class="plate" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="var(--g)"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="var(--on)" stroke-opacity=".32" stroke-width="2"/><circle cx="20" cy="20" r="4.5" fill="var(--s1)"/></svg>';
const mainBtn = x =>
  `<button class="mainm" data-a="pickm" aria-haspopup="dialog" aria-label="Main muscle: ${x.muscle}. Tap to change.">${PLATE}<span class="mt"><small>Main muscle</small><b>${x.muscle}</b></span><span class="gp">${GN[gi(x.muscle)]}</span><svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
function pickMain() {
  const x = curList().find(x => x.id === cur);
  if (!x) return;
  const o = document.createElement('div');
  o.className = 'ov low';
  o.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Main muscle"><div class="grab"></div><h2>Main muscle</h2><p class="sub">What this exercise mostly works. It gets the full sets.</p>${GN.map(
    (n, g) =>
      `<div class="tg" style="--g:var(--c${g})">${n}</div><div class="tiles">${M.filter(m => gi(m) === g)
        .map(
          m =>
            `<button class="tile${m === x.muscle ? ' on' : ''}" data-m="${m}" ${gs(m)} aria-pressed="${m === x.muscle}">${PLATE}<span>${m}</span>${m === x.muscle ? `<i class="tk">${CK}</i>` : ''}</button>`
        )
        .join('')}</div>`
  ).join('')}</div>`;
  o.addEventListener('click', ev => {
    const b = ev.target.closest('.tile');
    if (b && b.dataset.m !== x.muscle) {
      x.muscle = b.dataset.m;
      x.aux = auxOf(x); // the new main muscle can't also be auxiliary
      if (!x.aux.length) delete x.aux;
      saveCur();
      render();
    }
    if (b || ev.target === o) o.remove();
  });
  document.body.appendChild(o);
}
function dayView() {
  const l = curList(),
    lg = logMode(),
    d = lg && dayOf(editLog),
    head = lg
      ? `<button class="back" data-a="back">${I.back}Saved workouts</button><div class="hd"><h1>${d.toLocaleDateString(undefined, { weekday: 'long' })}</h1><p class="sub">Saved workout, ${d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p></div>`
      : `<button class="back" data-a="back">${I.back}All days</button><div class="hd"><h1>${DAYS[editDay]}</h1></div>`;
  return (
    head +
    l
      .map((x, i) =>
        x.id === cur
          ? `<div class="ex sel" data-id="${x.id}" ${gs(x.muscle)}><div class="top" data-a="sel"><span class="ord">${i + 1}</span><b>Exercise ${i + 1}</b></div>
 ${mainBtn(x)}
 <label>Name</label><input class="f" data-f="name" value="${e(x.name)}" placeholder="e.g. Incline Dumbbell Press" autocomplete="off">
 <label>Auxiliary muscles <small>count as half a set</small></label>${chips(x)}
 <label>${lg ? 'Sets' : 'Default sets'}</label><input class="f" data-f="sets" type="number" inputmode="numeric" min="0" max="99" value="${x.sets}">
 ${lg ? `<button class="donet${x.done ? ' on' : ''}" data-a="done" aria-pressed="${!!x.done}">${CK}<span>${x.done ? 'Done: counts in your stats' : 'Not done: left out of your stats'}</span></button>` : ''}
 <div class="ctl"><button class="btn alt ico" data-a="up"${i ? '' : ' disabled'}>${I.up}Up</button><button class="btn alt ico" data-a="down"${i < l.length - 1 ? '' : ' disabled'}>${I.down}Down</button><button class="btn dng" data-a="del">Delete</button></div></div>`
          : `<div class="ex${lg && !x.done ? ' off' : ''}" data-a="sel" data-id="${x.id}" ${gs(x.muscle)}><span class="ord">${i + 1}</span><div class="mid"><b>${e(x.name) || 'Untitled'}</b><small>${e(x.muscle)}${auxOf(x).length ? ' + ' + auxOf(x).join(', ') : ''}, ${x.sets} sets${lg && !x.done ? ', not done' : ''}</small></div></div>`
      )
      .join('') +
    `<button class="btn wide ico" data-a="addex">${I.plus}Add exercise</button>`
  );
}
/* Advanced settings > Edit a saved workout: every saved workout, newest first. */
function logsView() {
  const ks = Object.keys(S.logs).sort().reverse(),
    y = new Date().getFullYear();
  return (
    `<button class="back" data-a="back">${I.back}Settings</button><div class="hd"><h1>Saved workouts</h1><p class="sub">Pick a day to change what was logged, for example to add auxiliary muscles to an older workout.</p></div>` +
    (ks.length
      ? ks
          .map(k => {
            const l = S.logs[k],
              d = dayOf(k),
              done = (l.exercises || []).filter(x => x.done);
            return `<button class="ex lgr" data-a="openlog" data-k="${k}"><span class="ord">${d.getDate()}</span><span class="mid"><b>${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === y ? undefined : 'numeric' })}</b><small>${done.length ? done.map(x => e(x.name)).join(', ') : 'Nothing done'}</small></span><span class="n">${n2(logSets(l), 'set')}</span></button>`;
          })
          .join('')
      : '<p class="sub">No saved workouts yet. Finish a workout with Save and it shows up here.</p>')
  );
}
/* Stats: this week (Monday to Sunday, like the plan) and saved workouts only; a workout in progress isn't counted. */
const dayOf = k => new Date(k + 'T12:00:00');
const thisWeek = () => {
  const wk = key(monday(new Date()));
  return Object.keys(S.logs).filter(k => key(monday(dayOf(k))) === wk);
};
function weekSets() {
  const t = {};
  thisWeek().forEach(k => {
    const by = S.logs[k].setsByMuscle || {};
    for (const m in by) if (by[m] > 0) t[m] = (t[m] || 0) + by[m];
  });
  return t;
}
const daySets = k => (S.logs[k] ? logSets(S.logs[k]) : 0);
const n2 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* A muscle as a ring that fills towards its weekly goal, with a tick badge once the goal is met. */
function ring(m, s) {
  s = num(s);
  const g = goal(m),
    p = Math.min(100, (100 * s) / g),
    hit = s >= g;
  return `<button class="ring${hit ? ' hit' : ''}" data-m="${m}" ${gs(m)} aria-label="${m}: ${s} of ${g} sets this week. Hold to change the goal."><span class="rc"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="tr" cx="32" cy="32" r="28"/>${p > 0 ? `<circle class="pg" cx="32" cy="32" r="28" pathLength="100" stroke-dasharray="${p.toFixed(1)} 100"/>` : ''}</svg><span class="rv"><b>${s}</b><small>/${g}</small></span>${hit ? `<i class="badge">${CK}</i>` : ''}</span><span class="rn">${m}</span></button>`;
}

/* Heatmap: one calendar month, shaded by the sets logged each day. The year view (yearGrid) is one continuous
   GitHub-style grid: a column per week, Monday at the top. */
const shade = s => (s > 0 ? Math.min(4, 1 + Math.floor(s / 10)) : 0); // under 10, 10-19, 20-29, 30+ sets
function cal(y, mo) {
  const first = new Date(y, mo, 1),
    days = new Date(y, mo + 1, 0).getDate(),
    now = new Date(),
    today = key(now);
  let h = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(c => `<span class="wd">${c}</span>`).join('');
  for (let i = 0; i < dow(first); i++) h += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const dt = new Date(y, mo, d),
      k = key(dt),
      s = daySets(k);
    h += `<span class="c l${shade(s)}${k === today ? ' now' : dt > now ? ' fut' : ''}"${s ? ` title="${n2(s, 'set')}"` : ''}>${d}</span>`;
  }
  return `<div class="cal">${h}</div>`;
}
/* The year's weeks are too many for one row on a phone, so they're cut into two bands of consecutive weeks
   (not by month). Each column starts with a month label if the 1st of a month falls in that week. */
function yearGrid(y) {
  const start = monday(new Date(y, 0, 1)),
    now = new Date(),
    today = key(now),
    weeks = Math.ceil((Math.round((new Date(y, 11, 31) - start) / 864e5) + 1) / 7),
    half = Math.ceil(weeks / 2),
    at = (w, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
  const band = (w0, w1) => {
    let h = ['', 'M', '', 'W', '', 'F', '', ''].map(c => `<span class="wl">${c}</span>`).join('');
    for (let w = w0; w < w1; w++) {
      let lab = '';
      for (let i = 0; i < 7; i++) {
        const d = at(w, i);
        if (d.getFullYear() === y && d.getDate() === 1)
          lab = d.toLocaleDateString(undefined, { month: 'short' });
      }
      h += `<span class="ml">${lab}</span>`;
      for (let i = 0; i < 7; i++) {
        const d = at(w, i),
          k = key(d),
          s = daySets(k);
        h +=
          d.getFullYear() !== y
            ? '<span></span>'
            : `<span class="c l${shade(s)}${k === today ? ' now' : d > now ? ' fut' : ''}"${s ? ` title="${n2(s, 'set')}"` : ''}></span>`;
      }
    }
    return `<div class="yg" style="--w:${w1 - w0}">${h}</div>`;
  };
  return band(0, half) + band(half, weeks);
}
let yearOpen = false;
function heatmap() {
  const n = new Date(),
    y = n.getFullYear(),
    mo = n.getMonth(),
    ym = key(n).slice(0, 7),
    inM = Object.keys(S.logs).filter(k => k.startsWith(ym)).length,
    inY = Object.keys(S.logs).filter(k => k.startsWith(y + '-')).length;
  return `<div class="hm${yearOpen ? ' open' : ''}" data-a="year" role="button" tabindex="0" aria-expanded="${yearOpen}" aria-label="Workouts calendar. Tap to show the ${yearOpen ? 'month' : 'whole year'}.">
<div class="hmh"><div><h2><span class="vm">${n.toLocaleDateString(undefined, { month: 'long' })}</span><span class="vy">${y}</span></h2><small><span class="vm">${n2(inM, 'workout')} this month</span><span class="vy">${n2(inY, 'workout')} this year</span></small></div><svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></div>
<div class="fold vm"><div>${cal(y, mo)}</div></div><div class="fold vy"><div><div class="yr">${yearGrid(y)}</div></div></div>
<div class="key"><small>Fewer sets</small>${[0, 1, 2, 3, 4].map(l => `<span class="c l${l}"></span>`).join('')}<small>More</small></div></div>`;
}
function stats() {
  const n = new Date(),
    mon = monday(n),
    sun = new Date(mon),
    wk = weekSets(),
    total = thisWeek().reduce((a, k) => a + logSets(S.logs[k]), 0),
    w = thisWeek().length,
    md = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  sun.setDate(mon.getDate() + 6);
  const rings = MG.map(m => ring(m, wk[m] || 0)).join('');
  return `<div class="hd"><h1>Stats</h1><p class="sub">This week, ${md(mon)} to ${md(sun)}</p></div>
<div class="stage"><div id="bm" class="bm"></div><div class="pr">${total ? `${n2(total, 'set')} in ${n2(w, 'workout')}` : 'No workouts saved this week yet'}</div></div>
<div class="sh"><h2>Sets per muscle</h2><small>Hold one to set a goal</small></div><div class="rings">${rings}</div>
${heatmap()}`;
}
function goalDialog(m) {
  const o = ask(
    `Weekly goal for ${m}`,
    'How many sets a week you’re aiming for.',
    [
      {
        t: 'Save',
        k: 'pri',
        f: () => {
          S.goals[m] = goalIn(o.querySelector('#gv').value, goal(m));
          save();
          render();
          toast(`${m}: ${n2(S.goals[m], 'set')} a week`);
        }
      },
      { t: 'Cancel', k: 'txt' }
    ],
    `<div class="step" ${gs(m)}><button class="btn alt" data-a="gstep" data-d="-1" aria-label="One set fewer">${I.minus}</button><input id="gv" type="number" inputmode="numeric" min="1" max="50" value="${goal(m)}" aria-label="Sets per week"><button class="btn alt" data-a="gstep" data-d="1" aria-label="One set more">${I.plus}</button></div>`
  );
}

/* ---------- 8. Render and event handlers ---------- */
function render() {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  if (chart) {
    chart.destroy();
    chart = null;
  }
  app.innerHTML =
    view === 'home'
      ? home()
      : view === 'stats'
        ? stats()
        : view === 'settings'
          ? editLog === 'pick'
            ? logsView()
            : logMode()
              ? dayView()
              : settingsView()
          : editing()
            ? dayView()
            : planView();
  paintMe();
  mount();
  if (view === 'home') paint();
  const s = document.querySelector('.ex.sel');
  if (s) s.scrollIntoView({ block: 'nearest' });
}
function clean() {
  if (editing()) {
    setList(curList().filter(x => x.name.trim()));
    saveCur();
  }
}
function newEx() {
  const x = { id: rid(), name: '', muscle: 'Chest', sets: 3 };
  if (logMode()) x.done = true; // adding to a saved workout: something you did
  curList().push(x);
  cur = x.id;
  render();
  const f = document.querySelector('[data-f=name]');
  f && f.focus();
}
function mv(k) {
  const l = curList(),
    i = l.findIndex(x => x.id === cur),
    j = i + k;
  if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]];
  saveCur();
  render();
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-a]');
  if (!t) return;
  const a = t.dataset.a,
    r = t.closest('[data-id]'),
    id = r && r.dataset.id,
    d = +t.dataset.day;
  if (a === 'settings') {
    clean();
    if (view !== 'settings') prevView = view;
    view = 'settings';
    editDay = editLog = cur = null;
    render();
    scrollTo(0, 0);
  } else if (a === 'pbody') {
    S.profile.body = t.dataset.b;
    save();
    render();
  } else if (a === 'pcolor') {
    S.profile.color = +t.dataset.c;
    save();
    render();
  } else if (a === 'nav') {
    clean();
    view = t.dataset.v;
    editDay = null;
    editLog = null;
    cur = null;
    render();
    scrollTo(0, 0);
  } else if (a === 'begin')
    ask('Begin workout?', 'Your progress for today will be tracked from here.', [
      { t: 'Cancel' },
      { t: 'Begin', k: 'pri', f: begin }
    ]);
  else if (a === 'resume') {
    S.active.paused = false;
    save();
    render();
  } else if (a === 'delsave')
    ask(
      'Delete today’s save?',
      'This removes today’s workout from your stats. You can begin a new workout afterwards.',
      [{ t: 'Cancel' }, { t: 'Delete', k: 'dng', f: delSave }]
    );
  else if (a === 'fin')
    ask('Finish workout?', 'Save it to your stats, pause to pick it up later, or discard it.', [
      { t: 'Save', k: 'pri', f: () => finish() },
      { t: 'Pause', f: pause },
      { t: 'Discard', k: 'dng', c: 'Tap again to discard', f: discard },
      { t: 'Cancel', k: 'txt' }
    ]);
  else if (a === 'tog') tog(id, r);
  else if (a === 'add' || a === 'open') {
    editDay = d;
    cur = null;
    if (a === 'add') newEx();
    else render();
    scrollTo(0, 0);
  } else if (a === 'back') {
    clean();
    if (logMode()) editLog = 'pick';
    else {
      editLog = null; // from the saved-workouts list back to Settings, or from a plan day back to all days
      editDay = null;
    }
    cur = null;
    render();
    scrollTo(0, 0);
  } else if (a === 'logs' || a === 'openlog') {
    editLog = a === 'logs' ? 'pick' : t.dataset.k;
    if (logMode())
      S.logs[editLog].exercises = (S.logs[editLog].exercises || []).map(x => ({ id: rid(), ...x }));
    cur = null;
    render();
    scrollTo(0, 0);
  } else if (a === 'done') {
    const x = curList().find(x => x.id === cur);
    if (!x) return;
    x.done = !x.done;
    saveCur();
    render();
  } else if (a === 'wn') whatsNew();
  else if (a === 'signin') signIn(t);
  else if (a === 'sync') {
    if (LLStore.status === 'reconnect') LLStore.reconnect();
    else {
      toast(syncLine() || CHIP[LLStore.status] || '');
      if (LLStore.status !== 'syncing') LLStore.syncNow();
    }
  } else if (a === 'signout')
    ask(
      'Sign out?',
      LLStore.pending
        ? 'Some changes haven’t been saved to your account yet. Signing out now loses them.'
        : 'Your workouts stay with your account. Sign in again any time to get them back.',
      [
        { t: 'Cancel' },
        { t: 'Sign out', k: 'dng', c: LLStore.pending ? 'Tap again to lose those changes' : '', f: signOut }
      ]
    );
  else if (a === 'pickm') pickMain();
  else if (a === 'aux') {
    const x = curList().find(x => x.id === cur);
    if (!x) return;
    const m = t.dataset.m,
      on = !auxOf(x).includes(m);
    x.aux = on ? MG.filter(k => k === m || auxOf(x).includes(k)) : auxOf(x).filter(k => k !== m);
    if (!x.aux.length) delete x.aux;
    t.classList.toggle('on', on);
    t.setAttribute('aria-pressed', on);
    saveCur();
  } else if (a === 'sel') {
    cur = cur === id ? null : id;
    render();
  } else if (a === 'up') mv(-1);
  else if (a === 'down') mv(1);
  else if (a === 'del') {
    setList(curList().filter(x => x.id !== cur));
    cur = null;
    saveCur();
    render();
  } else if (a === 'addex') newEx();
  else if (a === 'exp') exportData();
  else if (a === 'imp') document.getElementById('imp').click();
  else if (a === 'gstep') {
    const i = t.parentNode.querySelector('input');
    i.value = goalIn(goalIn(i.value, GOAL) + +t.dataset.d, GOAL);
  } else if (a === 'theme') {
    setTheme(t.dataset.t);
    S.profile.theme = theme;
    save();
    document.querySelectorAll('.seg button').forEach(b => {
      b.classList.toggle('on', b.dataset.t === theme);
      b.setAttribute('aria-checked', b.dataset.t === theme);
    });
  } else if (a === 'year') {
    yearOpen = !yearOpen;
    t.classList.toggle('open', yearOpen);
    t.setAttribute('aria-expanded', yearOpen);
  }
});
document.addEventListener('keydown', ev => {
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.dataset && ev.target.dataset.a === 'year') {
    ev.preventDefault();
    ev.target.click();
  }
});
document.addEventListener('input', ev => {
  const f = ev.target.dataset.f;
  if (!f) return;
  const v = ev.target.value,
    n = Math.max(0, Math.min(99, +v || 0));
  if (f === 'pname') {
    S.profile.name = v.slice(0, 40);
    save();
    paintMe();
    const card = document.querySelector('.prof');
    if (card) {
      card.querySelector('.av').outerHTML = avatar(me(), 'big');
      card.querySelector('b').textContent = me().name || 'You';
    }
    return;
  }
  if (f === 's') {
    const it = S.active && S.active.items.find(x => x.id === ev.target.closest('[data-id]').dataset.id);
    if (it) {
      it.sets = n;
      save();
      paint();
    }
  } else if (editing()) {
    const x = curList().find(x => x.id === cur);
    if (!x) return;
    if (f === 'name') x.name = v;
    else x.sets = n;
    saveCur();
  }
});
document.addEventListener('change', ev => {
  const f = ev.target.id === 'imp' && ev.target.files[0];
  if (f) {
    importData(f);
    ev.target.value = '';
  }
});

/* ---------- 9. Drag a workout day onto another day ---------- */
/* Dropping on a rest day moves the workout there; dropping on another workout day swaps the two. */
/* Pick it up, tilt it with horizontal motion, set it down. */
const vib = n => {
  try {
    navigator.vibrate && navigator.vibrate(n);
  } catch (x) {}
};
document.addEventListener('pointerdown', ev => {
  if (dr) return;
  const g = ev.target.closest && ev.target.closest('[data-drag]');
  if (!g) return;
  ev.preventDefault();
  const c = g.closest('.day'),
    r = c.getBoundingClientRect(),
    gh = c.cloneNode(true);
  gh.classList.add('ghost');
  gh.style.width = r.width + 'px';
  gh.style.height = r.height + 'px';
  gh.style.translate = r.left + 'px ' + r.top + 'px';
  document.body.appendChild(gh);
  c.classList.add('lift');
  document.body.classList.add('dragging');
  vib(14);
  dr = {
    from: +g.dataset.drag,
    gh,
    c,
    ox: ev.clientX - r.left,
    oy: ev.clientY - r.top,
    to: null,
    lx: ev.clientX,
    tilt: 0,
    tt: 0
  };
  hover(ev);
});
function hover(ev) {
  const vx = ev.clientX - dr.lx;
  dr.lx = ev.clientX;
  dr.tilt += (Math.max(-8, Math.min(8, vx * 0.6)) - dr.tilt) * 0.4;
  dr.gh.style.translate = ev.clientX - dr.ox + 'px ' + (ev.clientY - dr.oy) + 'px';
  dr.gh.style.setProperty('--tilt', 1.2 + dr.tilt + 'deg');
  clearTimeout(dr.tt);
  dr.tt = setTimeout(() => {
    if (dr) dr.gh.style.setProperty('--tilt', '1.2deg');
  }, 90);
  const was = document.querySelector('.day.hot'),
    t = document.elementFromPoint(ev.clientX, ev.clientY),
    c = t && t.closest('.day:not(.lift)');
  if (was && was !== c) was.classList.remove('hot');
  if (c && c !== was) {
    c.classList.add('hot');
    vib(8);
  }
  dr.to = c ? +c.dataset.day : null;
  if (ev.clientY > innerHeight - 130) scrollBy(0, 10);
  else if (ev.clientY < 90) scrollBy(0, -10);
}
addEventListener('pointermove', ev => {
  if (dr && !dr.end) hover(ev);
});
function endDrag() {
  if (!dr || dr.end) return;
  const d = dr;
  d.end = 1;
  clearTimeout(d.tt);
  const hot = d.to != null ? document.querySelector('.day[data-day="' + d.to + '"]') : null,
    swap = !!hot && hot.classList.contains('full'),
    tr = (hot || d.c).getBoundingClientRect();
  d.gh.classList.add('settle');
  d.gh.style.setProperty('--tilt', '0deg');
  d.gh.style.translate = tr.left + 'px ' + tr.top + 'px';
  if (swap) {
    // the other workout slides into the slot the dragged one came from
    const fr = d.c.getBoundingClientRect();
    hot.classList.add('swapping');
    hot.style.translate = '0 ' + (fr.top - tr.top) + 'px';
  }
  if (hot) {
    [S.plan[d.to], S.plan[d.from]] = [S.plan[d.from], S.plan[d.to]];
    savePlan();
    vib(18);
  }
  setTimeout(
    () => {
      dr = null;
      d.gh.remove();
      document.body.classList.remove('dragging');
      render();
      if (hot) {
        toast(swap ? 'Swapped ' + DAYS[d.from] + ' and ' + DAYS[d.to] : 'Moved to ' + DAYS[d.to]);
        (swap ? [d.to, d.from] : [d.to]).forEach(i => {
          const n = document.querySelector('.day[data-day="' + i + '"]');
          if (n) n.classList.add('land');
        });
      }
    },
    hot ? 250 : 210
  );
}
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);

/* Hold a ring for 450 ms to edit its goal. Moving (scrolling the row) cancels; a short tap shows a hint. */
let lp = null;
const lpStop = () => {
  if (!lp) return;
  clearTimeout(lp.t);
  lp.r.classList.remove('press');
};
document.addEventListener('pointerdown', ev => {
  const r = ev.target.closest && ev.target.closest('.ring');
  lpStop();
  lp = null;
  if (!r) return;
  r.classList.add('press');
  lp = {
    r,
    x: ev.clientX,
    y: ev.clientY,
    t: setTimeout(() => {
      lp.fired = true;
      lpStop();
      vib(12);
      goalDialog(r.dataset.m);
    }, 450)
  };
});
addEventListener('pointermove', ev => {
  if (lp && !lp.fired && Math.hypot(ev.clientX - lp.x, ev.clientY - lp.y) > 10) lpStop();
});
// Lifting the finger after a hold can send a click to whatever is now under it (the new dialog's backdrop or
// one of its buttons), so swallow that one click if it comes straight away.
const swallow = ev => {
  ev.stopPropagation();
  ev.preventDefault();
  removeEventListener('click', swallow, true);
};
addEventListener('pointerup', () => {
  if (lp && lp.fired) {
    addEventListener('click', swallow, true);
    setTimeout(() => removeEventListener('click', swallow, true), 300);
  }
  lpStop();
});
addEventListener('pointercancel', lpStop);
document.addEventListener('click', ev => {
  if (ev.target.closest('.ring')) toast('Hold a muscle to change its goal');
});
document.addEventListener('contextmenu', ev => {
  if (ev.target.closest && ev.target.closest('.ring')) ev.preventDefault();
});

/* ---------- 10. Startup ---------- */
/* "What's new": UPDATES (updates.js) lists update summaries, newest first. The first time the app runs with a new
   top entry it shows that entry in a sheet, then remembers its id (per device, outside S and backups). */
const SEEN = 'liftlog.seen';
function whatsNew() {
  const u = typeof UPDATES !== 'undefined' && UPDATES[0];
  if (!u) return;
  const o = document.createElement('div');
  o.className = 'ov low';
  o.innerHTML = `<div class="sheet wn" role="dialog" aria-modal="true" aria-label="What’s new"><div class="grab"></div><h2>What’s new</h2><p class="sub">Lift Log has been updated. Here’s what changed.</p><ul>${u.items.map(([t, d], i) => `<li style="--g:var(--c${i % 4})"><b>${e(t)}</b><span>${e(d)}</span></li>`).join('')}</ul><button class="btn ok">Got it</button></div>`;
  const close = () => {
    try {
      localStorage.setItem(SEEN, String(u.id));
    } catch (x) {}
    o.remove();
  };
  o.addEventListener('click', ev => {
    if (ev.target === o || ev.target.closest('.ok')) close();
  });
  document.body.appendChild(o);
}
/* Sign-in screen (Drive mode, nobody signed in on this device). */
const GLOGO =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
function gate(err) {
  document.body.classList.add('gated');
  app.innerHTML = `<div class="gate"><svg class="gbar" viewBox="0 0 200 120" aria-hidden="true"><rect x="10" y="56" width="180" height="8" rx="4" fill="var(--mut)"/>${[
    0, 1, 2, 3
  ]
    .map(
      g =>
        `<rect x="${72 - g * 16}" y="${16 + g * 9}" width="12" height="${88 - g * 18}" rx="5" fill="var(--c${g})"/><rect x="${116 + g * 16}" y="${16 + g * 9}" width="12" height="${88 - g * 18}" rx="5" fill="var(--c${g})"/>`
    )
    .join(
      ''
    )}</svg><h1>Lift Log</h1><button class="gbtn" data-a="signin">${GLOGO}<span>Continue with Google</span></button>${err ? `<p class="gerr" role="alert">${e(err)}</p>` : ''}</div>`;
}
async function signIn(b) {
  b.disabled = true;
  b.querySelector('span').textContent = 'Signing in…';
  try {
    S = await LLStore.signIn();
    fixState();
    if (S.profile.theme && S.profile.theme !== theme) setTheme(S.profile.theme);
    document.body.classList.remove('gated');
    startup();
  } catch (x) {
    gate(
      navigator.onLine === false
        ? 'You’re offline. Connect to the internet to sign in.'
        : 'Sign-in didn’t finish. Try again.'
    );
  }
}
async function signOut() {
  await LLStore.signOut();
  if (chart) {
    chart.destroy();
    chart = null;
  }
  S = null;
  view = 'home';
  editDay = editLog = cur = null;
  gate();
  toast('Signed out');
}
function startup() {
  view = 'home';
  if (S.active && S.active.date !== key(new Date())) finish(true);
  render();
  const news = () => {
    try {
      const u = typeof UPDATES !== 'undefined' && UPDATES[0];
      if (u && localStorage.getItem(SEEN) !== String(u.id)) {
        if (firstRun) localStorage.setItem(SEEN, String(u.id));
        else whatsNew();
      }
    } catch (x) {}
  };
  // Signed in and no body chosen yet (on any device): ask once, then carry on to What's new.
  if (LLStore.mode === 'drive' && !S.profile.body) bodyPrompt(news);
  else news();
}
if (S) startup();
else gate();
try {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
} catch (x) {}
try {
  // Skipped on localhost so local edits show up immediately during development.
  if (
    'serviceWorker' in navigator &&
    location.protocol.startsWith('http') &&
    !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  )
    keepUpdated();
} catch (x) {}
/* Updates. An installed app is usually resumed from the background rather than opened fresh, and the browser only
   looks for a new sw.js when a page is loaded, so phones could run an old version for days. So: check on launch and
   every time the app comes back to the screen (reg.update() fetches sw.js from the site, i.e. what's on main). When
   a new version has installed and taken over (sw.js skips waiting), reload once to run it: straight away if
   nothing is in progress, otherwise as soon as the app is put in the background. Data is safe either way: it's
   saved before any reload (S, the workout in progress and unsynced changes all live in localStorage). */
function keepUpdated() {
  const had = !!navigator.serviceWorker.controller; // false on the very first install: nothing old to replace
  let ready = false,
    done = false;
  const busy = () =>
    !!(
      dr ||
      document.querySelector('.ov') ||
      (document.activeElement && document.activeElement.matches('input,textarea'))
    );
  const reload = () => {
    if (done) return;
    done = true;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    ready = true;
    if (!busy() && document.visibilityState === 'visible') reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (ready && (document.visibilityState === 'hidden' || !busy())) reload();
      else if (document.visibilityState === 'visible') check();
    });
    addEventListener('online', check);
  });
}
