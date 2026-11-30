/*
 * Lift Log app script. Plain browser JS, no modules, no build step. Loaded after vendor/body-muscles.umd.min.js
 * (global `BodyMuscles`). Sections, top to bottom:
 *   1. Constants and muscle groups (DAYS, M, GN/GRP, helpers)
 *   2. State and persistence (S, save, sync, toast)
 *   3. Body map (RG mapping, bodyState, heat, mount, split* and paintFD)
 *   4. Today screen (rest day, rows, Push/Pull/Legs/Core legend, home, paint)
 *   5. Workout actions (begin, tog, finish, delSave, pause, ask dialog, discard)
 *   6. Backup and restore (BK markup, exportData, importData)
 *   7. Edit plan and day editor (planView, dayView) and Stats (stats)
 *   8. Render and event handlers (render, click, input)
 *   9. Drag a workout day onto a rest day
 *  10. Startup (stale workout clean-up, first render, storage persistence, service worker)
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
  Hamstrings: 2,
  Calves: 2,
  Abs: 3,
  Obliques: 3
};
const gi = m => (GRP[m] == null ? 0 : GRP[m]);
const enc = (g, s) => 1 + g * 2 + (s >= 4 ? 1 : 0);
const tint = (el, m) => {
  if (!el) return;
  const g = gi(m);
  el.style.setProperty('--g', 'var(--c' + g + ')');
  el.style.setProperty('--on', 'var(--on' + g + ')');
};
const gs = m => `style="--g:var(--c${gi(m)});--on:var(--on${gi(m)})"`;
/* ---------- 2. State and persistence (localStorage key liftlog.v1) ---------- */
const LS = 'liftlog.v1',
  app = document.getElementById('app');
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
  cur = null,
  col = null,
  dr = null,
  pt,
  tt;
try {
  S = JSON.parse(localStorage.getItem(LS));
} catch (x) {}
S = S || {
  pm: 0,
  logs: {},
  active: null,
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
};
const fixPlan = () => {
  for (let i = 0; i < 7; i++) S.plan[i] = S.plan[i] || [];
};
fixPlan();
function save() {
  try {
    localStorage.setItem(LS, JSON.stringify(S));
  } catch (x) {}
}
function sync(id, data) {
  save();
  if (col)
    try {
      col
        .doc(id)
        .set(data)
        .catch(() => {});
    } catch (x) {}
}
function syncPlan() {
  S.pm = Date.now();
  save();
  clearTimeout(pt);
  pt = setTimeout(() => sync('plan', { plan: S.plan, pm: S.pm }), 700);
}
function toast(m) {
  const t = document.getElementById('toast');
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- 3. Body map ---------- */
/* body map: @emmorts/body-muscles. Each muscle group maps to library regions (both sides unless central). */
const RG = {
  Chest: ['chest-upper', 'chest-lower'],
  'Front Delt': ['@fd'],
  'Lateral Delt': ['shoulder-side'],
  'Rear Delt': ['deltoid-rear', 'lats-upper'],
  Biceps: ['biceps'],
  Triceps: ['triceps-long', 'triceps-lateral', '@ts', 'elbow'],
  Forearms: ['forearm', 'forearm-flexors', 'forearm-extensors'],
  Abs: ['abs-upper', 'abs-lower'],
  Obliques: ['obliques', 'serratus-anterior'],
  Traps: ['traps-upper', 'shoulder-front'],
  'Upper Back': ['traps-mid', 'traps-lower'],
  Lats: ['lats-mid', 'lats-lower'],
  'Lower Back': ['lower-back-erectors', 'lower-back-ql', 'spine'],
  Glutes: ['gluteus-medius', 'gluteus-maximus'],
  Quads: ['quads', 'adductors', '@kp'],
  Adductors: ['hip-flexor'],
  Hamstrings: ['hamstrings-medial', 'hamstrings-lateral'],
  Calves: ['calves-gastroc-medial', 'calves-gastroc-lateral', 'calves-soleus', 'tibialis-anterior', 'knee']
};
const CENTRAL = ['spine', 'nape'];
let chart = null,
  FD = 0,
  KP = 0,
  TS = 0;
function bodyState() {
  FD = 0;
  KP = 0;
  TS = 0;
  const A = S.active,
    st = {};
  if (!A) return st;
  const t = {},
    reg = {};
  let fd = 0,
    kp = 0,
    ts = 0;
  A.items.forEach(x => {
    if (x.done) t[x.muscle] = (t[x.muscle] || 0) + x.sets;
  });
  for (const m in t) {
    const s = Math.max(1, t[m]),
      g = gi(m);
    for (const b of RG[m] || []) {
      if (b === '@fd') {
        fd += s;
        continue;
      }
      if (b === '@kp') {
        kp += s;
        continue;
      }
      if (b === '@ts') {
        ts += s;
        continue;
      }
      for (const id of CENTRAL.includes(b) ? [b] : [b + '-left', b + '-right']) {
        const r = reg[id] || (reg[id] = { s: 0, g: g, top: 0 });
        r.s += s;
        if (s > r.top) {
          r.top = s;
          r.g = g;
        }
      }
    }
  }
  for (const id in reg) st[id] = { intensity: enc(reg[id].g, reg[id].s), selected: true };
  FD = fd > 0 ? enc(0, fd) : 0;
  KP = kp > 0 ? enc(2, kp) : 0;
  TS = ts > 0 ? enc(0, ts) : 0;
  return st;
}
const heat = i => {
  if (!(i > 0)) return 'var(--mus)';
  const g = Math.min(3, Math.floor((i - 1) / 2));
  return (i - 1) % 2 ? `var(--c${g})` : `color-mix(in srgb,var(--c${g}) 62%,var(--mus))`;
};
function mount() {
  const el = document.getElementById('bm');
  if (!el || !window.BodyMuscles) return;
  try {
    const { BodyChart, ViewSide } = BodyMuscles;
    chart = new BodyChart(el, {
      view: ViewSide.BOTH,
      bodyState: bodyState(),
      interactive: false,
      intensityColor: heat,
      ariaLabel: 'Muscle map, front and back',
      showViewLabel: true,
      labels: { viewLabel: v => (v === ViewSide.FRONT ? 'Front' : 'Back') }
    });
  } catch (x) {
    chart = null;
  }
  if (chart)
    try {
      splitDelts();
      splitKnees();
      splitArms();
      paintFD();
    } catch (x) {}
}

/* The library draws each deltoid cap as one region made of two shapes. Split it so the outer shape stays Lateral Delt (library-controlled) and the inner shape becomes Front Delt (painted by paintFD). */
function splitDelts() {
  const el = document.getElementById('bm'),
    D = window.BodyMuscles && BodyMuscles.MUSCLE_DEFS;
  if (!el || !D) return;
  ['left', 'right'].forEach(s => {
    const def = D['shoulder-side-' + s];
    if (!def) return;
    const full = def.path.trim(),
      parts = full
        .split(/(?=M\s)/)
        .map(x => x.trim())
        .filter(Boolean);
    if (parts.length !== 2) return;
    const o = [...el.querySelectorAll('svg path')].find(
      p =>
        (p.getAttribute('d') || '').trim() === full &&
        !(p.getAttribute('style') || '').includes('bm-background-fill')
    );
    if (!o) return;
    o.setAttribute('d', parts[0]);
    const c = o.cloneNode(false);
    c.setAttribute('d', parts[1]);
    c.classList.add('fd');
    o.after(c);
  });
}
function paintFD() {
  [
    ['fd', FD],
    ['kp', KP],
    ['ts', TS]
  ].forEach(([k, v]) =>
    document.querySelectorAll('#bm svg path.' + k).forEach(c => {
      const o = c.previousElementSibling;
      if (!o) return;
      c.style.cssText = o.style.cssText;
      c.style.fill = heat(v);
      if (v > 0) {
        c.style.stroke = 'var(--bm-region-stroke-selected)';
        c.style.strokeWidth = 'var(--bm-region-stroke-width-selected)';
        c.style.filter = 'var(--bm-region-active-shadow)';
      } else c.style.filter = 'none';
    })
  );
}
function splitKnees() {
  const el = document.getElementById('bm'),
    D = window.BodyMuscles && BodyMuscles.MUSCLE_DEFS;
  if (!el || !D) return;
  ['left', 'right'].forEach(s => {
    const def = D['knee-' + s];
    if (!def) return;
    const full = def.path.trim(),
      parts = full
        .split(/(?=M\s)/)
        .map(x => x.trim())
        .filter(Boolean);
    if (parts.length !== 3) return;
    const o = [...el.querySelectorAll('svg path')].find(
      p =>
        (p.getAttribute('d') || '').trim() === full &&
        !(p.getAttribute('style') || '').includes('bm-background-fill')
    );
    if (!o) return;
    o.setAttribute('d', parts[1] + ' ' + parts[2]);
    const c = o.cloneNode(false);
    c.setAttribute('d', parts[0]);
    c.classList.add('kp');
    o.after(c);
  });
}
function splitArms() {
  const el = document.getElementById('bm'),
    D = window.BodyMuscles && BodyMuscles.MUSCLE_DEFS;
  if (!el || !D) return;
  ['left', 'right'].forEach(s => {
    const def = D['biceps-' + s];
    if (!def) return;
    const full = def.path.trim(),
      parts = full
        .split(/(?=M\s)/)
        .map(x => x.trim())
        .filter(Boolean);
    if (parts.length !== 3) return;
    const o = [...el.querySelectorAll('svg path')].find(
      p =>
        (p.getAttribute('d') || '').trim() === full &&
        !(p.getAttribute('style') || '').includes('bm-background-fill')
    );
    if (!o) return;
    o.setAttribute('d', parts[0] + ' ' + parts[1]);
    const c = o.cloneNode(false);
    c.setAttribute('d', parts[2]);
    c.classList.add('ts');
    o.after(c);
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
const row = x =>
  `<li class="row${x.done ? ' done' : ''}" data-id="${x.id || ''}" ${gs(x.muscle)}><input class="sets" type="number" inputmode="numeric" min="0" max="99" value="${x.sets}" data-f="s" aria-label="Sets for ${e(x.name)}"><div class="nm" data-a="tog"><b>${e(x.name)}</b><small>${e(x.muscle)}</small></div><button class="chk" data-a="tog" aria-label="Mark done">${CK}</button></li>`;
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
          ? `<div class="ban bs"><span>Saved for today: ${Object.values(L.setsByMuscle || {}).reduce((a, b) => a + b, 0)} sets logged</span><button class="btn dng" data-a="delsave">Delete</button></div>`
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
      paintFD();
    } catch (x) {}
  lgPaint(A.items);
  const p = document.getElementById('prog');
  if (p) p.textContent = `${d.length} of ${A.items.length} done, ${d.reduce((a, x) => a + x.sets, 0)} sets`;
}
/* ---------- 5. Workout actions ---------- */
function begin() {
  const n = new Date(),
    k = key(n),
    L = S.logs[k];
  const items = L
    ? L.exercises.map(x => ({ ...x, id: rid() }))
    : S.plan[dow(n)].map(x => ({ id: x.id, name: x.name, muscle: x.muscle, sets: x.sets, done: false }));
  S.active = { date: k, t: Date.now(), items };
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
    done.forEach(x => (by[x.muscle] = (by[x.muscle] || 0) + x.sets));
    sync(
      'log-' + A.date,
      (S.logs[A.date] = {
        date: A.date,
        week: key(monday(d)),
        weekday: dow(d),
        startedAt: A.t,
        finishedAt: Date.now(),
        exercises: A.items.map(({ name, muscle, sets, done }) => ({ name, muscle, sets, done })),
        setsByMuscle: by
      })
    );
    if (!quiet) toast('Workout saved');
  } else if (!quiet) toast('Nothing ticked, nothing logged');
  save();
  if (!quiet) render();
}

function delSave() {
  const k = key(new Date());
  delete S.logs[k];
  if (col)
    try {
      col
        .doc('log-' + k)
        .delete()
        .catch(() => {});
    } catch (x) {}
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
function ask(title, msg, btns) {
  const o = document.createElement('div');
  o.className = 'ov';
  o.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>${title}</h2><p class="sub">${msg}</p><div class="dbtn"></div></div>`;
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
}
function discard() {
  const k = S.active.date;
  delete S.logs[k];
  if (col)
    try {
      col
        .doc('log-' + k)
        .delete()
        .catch(() => {});
    } catch (x) {}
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
            S = { pm: Date.now(), logs: d.logs, active: d.active || null, plan: d.plan };
            fixPlan();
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
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
};
const GRIP =
  '<svg viewBox="0 0 14 22" aria-hidden="true"><circle cx="3.5" cy="4" r="1.8"/><circle cx="10.5" cy="4" r="1.8"/><circle cx="3.5" cy="11" r="1.8"/><circle cx="10.5" cy="11" r="1.8"/><circle cx="3.5" cy="18" r="1.8"/><circle cx="10.5" cy="18" r="1.8"/></svg>';
const mix = l => {
  const c = [0, 0, 0, 0];
  l.forEach(x => (c[gi(x.muscle)] += +x.sets || 0));
  return `<span class="mix">${c.map((v, g) => (v ? `<i style="flex:${v};background:var(--c${g})"></i>` : '')).join('')}</span>`;
};
const mopts = cur =>
  GN.map(
    (n, g) =>
      `<optgroup label="${n}">${M.filter(m => gi(m) === g)
        .map(m => `<option${m === cur ? ' selected' : ''}>${m}</option>`)
        .join('')}</optgroup>`
  ).join('');
function planView() {
  const t = dow(new Date());
  return (
    `<div class="hd"><h1>Edit plan</h1><p class="sub">Drag the dotted handle onto a rest day to move a workout there.</p></div>` +
    DAYS.map((d, i) => {
      const l = S.plan[i],
        b = i === t ? '<span class="tag">Today</span>' : '';
      return l.length
        ? `<div class="day full" data-day="${i}"><span class="grip" data-drag="${i}" aria-label="Drag to move">${GRIP}</span><div class="mid"><div class="dn">${d}${b}</div><div class="ls">${l.map(x => e(x.name)).join(', ')}</div><div class="mx">${mix(l)}<small>${l.length} exercises, ${l.reduce((a, x) => a + x.sets, 0)} sets</small></div></div><button class="btn alt" data-a="open" data-day="${i}">Edit</button></div>`
        : `<div class="day rest" data-day="${i}"><div class="mid"><div class="dn">${d}${b}</div><small>Rest day</small></div><button class="btn ico" data-a="add" data-day="${i}">${I.plus}Add workout</button></div>`;
    }).join('') +
    BK
  );
}
function dayView() {
  const l = S.plan[editDay];
  return (
    `<button class="back" data-a="back">${I.back}All days</button><div class="hd"><h1>${DAYS[editDay]}</h1></div>` +
    l
      .map((x, i) =>
        x.id === cur
          ? `<div class="ex sel" data-id="${x.id}" ${gs(x.muscle)}><div class="top" data-a="sel"><span class="ord">${i + 1}</span><b>Exercise ${i + 1}</b></div>
 <label>Name</label><input class="f" data-f="name" value="${e(x.name)}" placeholder="e.g. Incline Dumbbell Press" autocomplete="off">
 <label>Muscle group</label><select class="f" data-f="muscle">${mopts(x.muscle)}</select>
 <label>Default sets</label><input class="f" data-f="sets" type="number" inputmode="numeric" min="0" max="99" value="${x.sets}">
 <div class="ctl"><button class="btn alt ico" data-a="up"${i ? '' : ' disabled'}>${I.up}Up</button><button class="btn alt ico" data-a="down"${i < l.length - 1 ? '' : ' disabled'}>${I.down}Down</button><button class="btn dng" data-a="del">Delete</button></div></div>`
          : `<div class="ex" data-a="sel" data-id="${x.id}" ${gs(x.muscle)}><span class="ord">${i + 1}</span><div class="mid"><b>${e(x.name) || 'Untitled'}</b><small>${e(x.muscle)}, ${x.sets} sets</small></div></div>`
      )
      .join('') +
    `<button class="btn wide ico" data-a="addex">${I.plus}Add exercise</button>`
  );
}
const BARS =
  '<svg viewBox="0 0 120 84" aria-hidden="true"><rect x="10" y="40" width="20" height="36" rx="6" fill="var(--c0)"/><rect x="36" y="16" width="20" height="60" rx="6" fill="var(--c1)"/><rect x="62" y="30" width="20" height="46" rx="6" fill="var(--c2)"/><rect x="88" y="50" width="20" height="26" rx="6" fill="var(--c3)"/><path d="M4 80h112" stroke="var(--mut)" stroke-width="2" stroke-linecap="round"/></svg>';
const stats = () => {
  const n = Object.keys(S.logs).length;
  return `<div class="hd"><h1>Stats</h1><p class="sub">${n} ${n === 1 ? 'session' : 'sessions'} saved</p></div><div class="empty">${BARS}<h2>Charts are on the way</h2><p class="sub">Every finished workout is saved with its sets per muscle group, ready for weekly totals.</p></div>`;
};

/* ---------- 8. Render and event handlers ---------- */
function render() {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  if (chart) {
    chart.destroy();
    chart = null;
  }
  app.innerHTML =
    view === 'home' ? home() : view === 'stats' ? stats() : editDay == null ? planView() : dayView();
  mount();
  if (view === 'home') paint();
  const s = document.querySelector('.ex.sel');
  if (s) s.scrollIntoView({ block: 'nearest' });
}
function clean() {
  if (editDay != null) {
    S.plan[editDay] = S.plan[editDay].filter(x => x.name.trim());
    syncPlan();
  }
}
function newEx() {
  const x = { id: rid(), name: '', muscle: 'Chest', sets: 3 };
  S.plan[editDay].push(x);
  cur = x.id;
  render();
  const f = document.querySelector('[data-f=name]');
  f && f.focus();
}
function mv(k) {
  const l = S.plan[editDay],
    i = l.findIndex(x => x.id === cur),
    j = i + k;
  if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]];
  syncPlan();
  render();
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-a]');
  if (!t) return;
  const a = t.dataset.a,
    r = t.closest('[data-id]'),
    id = r && r.dataset.id,
    d = +t.dataset.day;
  if (a === 'nav') {
    clean();
    view = t.dataset.v;
    editDay = null;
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
    editDay = null;
    cur = null;
    render();
  } else if (a === 'sel') {
    cur = cur === id ? null : id;
    render();
  } else if (a === 'up') mv(-1);
  else if (a === 'down') mv(1);
  else if (a === 'del') {
    S.plan[editDay] = S.plan[editDay].filter(x => x.id !== cur);
    cur = null;
    syncPlan();
    render();
  } else if (a === 'addex') newEx();
  else if (a === 'exp') exportData();
  else if (a === 'imp') document.getElementById('imp').click();
});
document.addEventListener('input', ev => {
  const f = ev.target.dataset.f;
  if (!f) return;
  const v = ev.target.value,
    n = Math.max(0, Math.min(99, +v || 0));
  if (f === 's') {
    const it = S.active && S.active.items.find(x => x.id === ev.target.closest('[data-id]').dataset.id);
    if (it) {
      it.sets = n;
      save();
      paint();
    }
  } else if (editDay != null) {
    const x = S.plan[editDay].find(x => x.id === cur);
    if (!x) return;
    if (f === 'name') x.name = v;
    else if (f === 'muscle') {
      x.muscle = v;
      tint(ev.target.closest('.ex'), v);
    } else x.sets = n;
    syncPlan();
  }
});

/* ---------- 9. Drag a workout day onto a rest day ---------- */
/* drag a workout day onto an empty (rest) day: pick it up, tilt with motion, set it down */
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
    c = t && t.closest('.day.rest');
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
  const hot = d.to != null ? document.querySelector('.day.rest[data-day="' + d.to + '"]') : null,
    tr = (hot || d.c).getBoundingClientRect();
  d.gh.classList.add('settle');
  d.gh.style.setProperty('--tilt', '0deg');
  d.gh.style.translate = tr.left + 'px ' + tr.top + 'px';
  if (hot) {
    S.plan[d.to] = S.plan[d.from];
    S.plan[d.from] = [];
    syncPlan();
    vib(18);
  }
  setTimeout(
    () => {
      dr = null;
      d.gh.remove();
      document.body.classList.remove('dragging');
      render();
      if (hot) {
        toast('Moved to ' + DAYS[d.to]);
        const n = document.querySelector('.day[data-day="' + d.to + '"]');
        if (n) n.classList.add('land');
      }
    },
    hot ? 250 : 210
  );
}
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);

/* ---------- 10. Startup ---------- */
if (S.active && S.active.date !== key(new Date())) finish(true);
render();

document.addEventListener('change', ev => {
  const f = ev.target.id === 'imp' && ev.target.files[0];
  if (f) {
    importData(f);
    ev.target.value = '';
  }
});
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
    navigator.serviceWorker.register('sw.js');
} catch (x) {}
