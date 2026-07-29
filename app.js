/* =========================================================================
   app.js — state, CRUD, sync, routing.

   localStorage is the working copy. It is instant, offline capable, and it
   is always the thing the UI reads from. The gist is the sync layer and it
   is never in the critical path of a write.

   Nothing in here knows a brick weight, a height or a colour. Those live in
   data.js. Nothing in here draws. That is tower.js and charts.js.
   ========================================================================= */

import {
  BRICK_WEIGHTS, EVENT_TYPES, EVENT_BY_ID, RESPONSE_EVENTS,
  STATUSES, STATUS_BY_ID, STATUS_RANK, SOURCES, SOURCE_BY_ID,
  WORK_MODES, CV_VARIANTS, CV_BY_ID, COVER_LETTERS, COVER_BY_ID,
  INTERVIEW_MODES, MODE_BY_ID, FUNNEL_STAGES, BRICK_TOKENS,
  DEFAULTS, GHOST_MIN_SAMPLE, COURSE_M,
  objectPassed, objectNext, brickClassFor,
} from './data.js';

import { renderWhole, renderTop, onBrickActivate } from './tower.js';
import { barChart, funnel, rateBar } from './charts.js';

/* ===================================================================== state
   ======================================================================== */

const KEY = {
  entries:  'bricktower.entries',
  settings: 'bricktower.settings',
  auth:     'bricktower.auth',      // token and gist id. Never committed.
  pulled:   'bricktower.pulled',    // this device has pulled at least once
  seen:     'bricktower.milestone', // highest ladder object already celebrated
};

const state = {
  entries: [],                       // includes tombstones
  settings: { ...DEFAULTS },
  route: 'tower',
  sync: { status: 'off', error: null, last: null, busy: false },
  ui: { filter: '', statusFilter: '', sort: 'date', dir: -1, bucket: 'week' },
  layNext: false,                    // animate the newest course once
};

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* =================================================================== storage
   ======================================================================== */

function load() {
  state.entries = readJSON(KEY.entries, []);
  state.settings = { ...DEFAULTS, ...readJSON(KEY.settings, {}) };
}

function saveEntries() {
  try {
    localStorage.setItem(KEY.entries, JSON.stringify(state.entries));
  } catch (err) {
    toast('Could not save locally. Storage is full or blocked.', true);
  }
  schedulePush();
}

function saveSettings() {
  localStorage.setItem(KEY.settings, JSON.stringify(state.settings));
}

function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function auth() { return readJSON(KEY.auth, { token: '', gistId: '' }); }
function saveAuth(a) { localStorage.setItem(KEY.auth, JSON.stringify(a)); }

/* ===================================================================== CRUD
   ======================================================================== */

const uuid = () => (crypto.randomUUID
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const v = Math.random() * 16 | 0;
      return (c === 'x' ? v : (v & 0x3 | 0x8)).toString(16);
    }));

const nowISO = () => new Date().toISOString();
const todayISO = () => new Date().toLocaleDateString('en-CA');   // YYYY-MM-DD

const live = () => state.entries.filter(e => !e.deleted);
const byId = id => state.entries.find(e => e.id === id);

/** Applications and study sessions both carry the date the effort happened. */
const entryDate = e => (e.type === 'study' ? e.date : e.dateApplied) || e.created;

function newApplication(fields) {
  const e = {
    id: uuid(),
    type: 'application',
    created: nowISO(),
    modified: nowISO(),
    company: '', role: '', source: 'linkedin',
    dateApplied: todayISO(), salary: null, location: '', workMode: 'hybrid',
    cvVariant: 'default', cvVersion: '', coverLetter: 'none', longForm: false,
    status: 'applied', interviewMode: null, events: [],
    followUpDate: null, contact: '', notes: '',
    bricks: 0,
    ...fields,
  };
  e.bricks = baseBricks(e);
  return e;
}

function newStudy(fields) {
  const e = {
    id: uuid(),
    type: 'study',
    created: nowISO(),
    modified: nowISO(),
    date: todayISO(),
    minutes: 30, chapters: 0, assessments: 0,
    notes: '', events: [], bricks: 0,
    ...fields,
  };
  e.bricks = baseBricks(e);
  return e;
}

function upsert(entry) {
  entry.modified = nowISO();
  const i = state.entries.findIndex(e => e.id === entry.id);
  if (i === -1) state.entries.push(entry); else state.entries[i] = entry;
  saveEntries();
}

/** Deletions leave a tombstone so they do not resurrect on the next merge. */
function remove(id) {
  const i = state.entries.findIndex(e => e.id === id);
  if (i === -1) return;
  state.entries[i] = { id, deleted: true, modified: nowISO() };
  saveEntries();
}

/* ============================================================== brick maths

   Weights are read from data.js at the moment an entry is priced, and the
   result is stored on the entry. Changing the weights later does not
   silently rewrite history: only an entry you edit gets re-priced.
   ======================================================================== */

function baseBricks(e) {
  if (e.type === 'study') {
    const w = BRICK_WEIGHTS.study;
    return Math.floor((e.minutes || 0) / 30) * w.per30Minutes
         + (e.chapters || 0) * w.chapter
         + (e.assessments || 0) * w.practiceAssessment;
  }
  const w = BRICK_WEIGHTS.application;
  let n = w.base;
  n += w.cvVariant[e.cvVariant] ?? 0;
  n += w.coverLetter[e.coverLetter] ?? 0;
  if (e.longForm) n += w.longForm;
  if (e.source === 'speculative') n += w.speculative;
  return n;
}

const eventBricks = e => (e.events || []).reduce((s, ev) => s + (ev.bricks || 0), 0);

/** The stored base portion, so re-pricing an edit never loses event bricks. */
const storedBase = e => Math.max(0, (e.bricks || 0) - eventBricks(e));

function bricksForEvent(type, mode) {
  const def = EVENT_BY_ID[type];
  if (!def) return 0;
  return typeof def.bricks === 'number' ? def.bricks : (def.bricks[mode] ?? 0);
}

function addEvent(entry, type, date, mode) {
  const def = EVENT_BY_ID[type];
  const gained = bricksForEvent(type, mode);
  entry.events = [...(entry.events || []), { date, type, ...(mode ? { mode } : {}), bricks: gained }];
  entry.events.sort((a, b) => a.date.localeCompare(b.date));
  entry.bricks = (entry.bricks || 0) + gained;
  if (def.sets) entry.status = def.sets;
  if (mode) entry.interviewMode = mode;
  return gained;
}

/* ============================================================ derived state
   ======================================================================== */

/**
 * Read a date. A bare YYYY-MM-DD is parsed as local midnight rather than
 * UTC midnight, so day buckets and printed dates never slip backwards by
 * one for anyone west of Greenwich.
 */
function parseDate(iso) {
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(iso);
}

const daysBetween = (a, b) =>
  Math.round((parseDate(b) - parseDate(a)) / 86400000);

/** Days from applying to the first sign of life, for entries that got one. */
function responseTimes() {
  const out = [];
  for (const e of live()) {
    if (e.type === 'study') continue;
    const first = (e.events || [])
      .filter(ev => RESPONSE_EVENTS.includes(ev.type))
      .map(ev => ev.date).sort()[0];
    if (!first) continue;
    const d = daysBetween(e.dateApplied, first);
    if (d >= 0) out.push(d);
  }
  return out.sort((a, b) => a - b);
}

const percentile = (sorted, p) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null;

const median = sorted => {
  if (!sorted.length) return null;
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
};

/**
 * Silence is not a status anyone sets, so it is derived. Once there are
 * enough measured responses the threshold comes from the 90th percentile of
 * the real distribution; until then it is the fixed fallback.
 */
function ghostThreshold() {
  const s = state.settings;
  if (!s.deriveGhostThreshold) return s.ghostThresholdDays;
  const times = responseTimes();
  if (times.length < GHOST_MIN_SAMPLE) return s.ghostThresholdDays;
  return Math.max(7, Math.ceil(percentile(times, 0.9)));
}

/** Ghosting is a display state, not a stored one, so a late reply un-ghosts. */
function effectiveStatus(e, threshold = ghostThreshold()) {
  if (e.type === 'study') return 'applied';
  if (e.status !== 'applied') return e.status;
  return daysBetween(e.dateApplied, todayISO()) > threshold ? 'ghosted' : 'applied';
}

/** The furthest stage an entry ever reached, from its events and its status. */
function maxRank(e) {
  let rank = STATUS_RANK[e.status] ?? 0;
  for (const ev of e.events || []) {
    const sets = EVENT_BY_ID[ev.type]?.sets;
    if (sets) rank = Math.max(rank, STATUS_RANK[sets] ?? 0);
  }
  return rank;
}

const entryLabel = e => e.type === 'study'
  ? `AAT study, ${e.minutes || 0} min`
  : [e.company, e.role].filter(Boolean).join(', ') || 'Untitled application';

/**
 * The tower, bottom course first. Effort is laid on the day it happened, so
 * an interview attended today adds courses at the top rather than shuffling
 * the middle of the wall. Colour always reflects the entry's state now.
 */
function buildRuns() {
  const threshold = ghostThreshold();
  const runs = [];

  for (const e of live()) {
    const finish = brickClassFor(e.type, effectiveStatus(e, threshold));
    const label = entryLabel(e);
    const base = storedBase(e);
    if (base > 0) runs.push({ id: e.id, at: entryDate(e), seq: e.created, count: base, finish, label });
    for (const ev of e.events || []) {
      if (!ev.bricks) continue;
      runs.push({
        id: e.id, at: ev.date, seq: e.created, count: ev.bricks, finish,
        label: `${label}, ${EVENT_BY_ID[ev.type]?.label || ev.type}`,
      });
    }
  }

  runs.sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.seq).localeCompare(String(b.seq)));

  /* Merge adjacent runs from the same entry so the whole tower draws fewer
     bands. Purely a rendering optimisation, the course count is unchanged. */
  const merged = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.id === run.id && prev.finish === run.finish && prev.label === run.label) {
      prev.count += run.count;
    } else merged.push({ ...run });
  }
  return merged;
}

const totalCourses = () => live().reduce((s, e) => s + (e.bricks || 0), 0);

/** Bricks laid in the last n days. Deliberately rolling, never a streak. */
function bricksSince(days) {
  const from = new Date(); from.setDate(from.getDate() - days + 1);
  const cut = from.toLocaleDateString('en-CA');
  let n = 0;
  for (const e of live()) {
    if (entryDate(e) >= cut) n += storedBase(e);
    for (const ev of e.events || []) if (ev.date >= cut) n += ev.bricks || 0;
  }
  return n;
}

/** Monday of the current week, UK convention. */
function weekStart(d = new Date()) {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  x.setHours(0, 0, 0, 0);
  return x;
}

function bucketed(bucket) {
  const map = new Map();
  const key = iso => {
    const d = parseDate(iso);
    if (bucket === 'day') return d.toLocaleDateString('en-CA');
    if (bucket === 'month') return d.toLocaleDateString('en-CA').slice(0, 7);
    return weekStart(d).toLocaleDateString('en-CA');
  };
  for (const e of live()) {
    if (e.type !== 'application') continue;
    const k = key(entryDate(e));
    map.set(k, (map.get(k) || 0) + 1);
  }
  const label = k => {
    if (bucket === 'day') return k.slice(5);
    if (bucket === 'month') return k;
    return 'W' + isoWeek(parseDate(k));
  };
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-16)
    .map(([k, v]) => ({ label: label(k), value: v }));
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
}

/** Response and interview rates for a set of applications. */
function rates(apps) {
  const n = apps.length;
  return {
    n,
    responded: apps.filter(e => maxRank(e) >= 1).length,
    interviewed: apps.filter(e => maxRank(e) >= 3).length,
  };
}

const applications = () => live().filter(e => e.type === 'application');

function groupRates(keyFn, options) {
  return options.map(o => ({
    ...o,
    ...rates(applications().filter(e => keyFn(e) === o.id)),
  }));
}

/* ================================================================ follow ups
   ======================================================================== */

const CLOSED = new Set(['rejected', 'offer', 'ghosted']);

function dueFollowUps() {
  const today = todayISO();
  return applications()
    .filter(e => e.followUpDate && e.followUpDate <= today && !CLOSED.has(e.status))
    .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));
}

/* ==================================================================== sync

   The gist holds one file, applications.json. Merging is per entry, matched
   on UUID, newest `modified` wins for each entry individually. The whole
   array is never replaced wholesale, because logging on the phone and the
   laptop on the same day would then silently eat entries.
   ======================================================================== */

const GIST_API = 'https://api.github.com/gists/';
const GIST_FILE = 'applications.json';

let pushTimer = null;
let pushWanted = false;

const syncConfigured = () => { const a = auth(); return !!(a.token && a.gistId); };
const hasPulled = () => localStorage.getItem(KEY.pulled) === '1';

function setSync(status, error = null) {
  state.sync.status = status;
  state.sync.error = error;
  const dot = $('#syncDot');
  if (dot) {
    dot.dataset.state = status;
    dot.title = {
      off: 'Sync not set up',
      synced: `Synced ${state.sync.last ? new Date(state.sync.last).toLocaleTimeString('en-GB') : ''}`,
      pending: 'Changes waiting to sync',
      error: error || 'Sync problem',
    }[status] || '';
  }
  renderBanners();
}

async function gist(method, body) {
  const { token, gistId } = auth();
  const res = await fetch(GIST_API + gistId, {
    method,
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401 || res.status === 403) {
    const err = new Error('token');
    err.kind = 'token';
    throw err;
  }
  if (res.status === 404) {
    const err = new Error('gist');
    err.kind = 'gist';
    throw err;
  }
  if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
  return res.json();
}

async function readRemote() {
  const data = await gist('GET');
  const file = data.files?.[GIST_FILE];
  if (!file) return [];
  const text = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
  const parsed = JSON.parse(text || '[]');
  return Array.isArray(parsed) ? parsed : [];
}

/**
 * Per entry merge. Newest `modified` wins. Ties are broken on the serialised
 * form so that both devices independently reach the same answer rather than
 * each keeping its own copy forever.
 */
function mergeEntries(local, remote) {
  const out = new Map();
  for (const e of remote) if (e && e.id) out.set(e.id, e);
  for (const e of local) {
    if (!e || !e.id) continue;
    const other = out.get(e.id);
    if (!other) { out.set(e.id, e); continue; }
    const a = Date.parse(e.modified) || 0;
    const b = Date.parse(other.modified) || 0;
    if (a > b) out.set(e.id, e);
    else if (a === b && JSON.stringify(e) > JSON.stringify(other)) out.set(e.id, e);
  }
  return [...out.values()];
}

async function pull({ quiet = false } = {}) {
  if (!syncConfigured() || state.sync.busy) return;
  state.sync.busy = true;
  try {
    const remote = await readRemote();
    const before = JSON.stringify(state.entries);
    state.entries = mergeEntries(state.entries, remote);
    localStorage.setItem(KEY.entries, JSON.stringify(state.entries));
    localStorage.setItem(KEY.pulled, '1');
    state.sync.last = Date.now();
    setSync(pushWanted ? 'pending' : 'synced');
    if (before !== JSON.stringify(state.entries)) render();
    if (!quiet) toast('Pulled from the gist.');
  } catch (err) {
    handleSyncError(err, quiet);
  } finally {
    state.sync.busy = false;
  }
}

function schedulePush() {
  if (!syncConfigured()) return;
  pushWanted = true;
  setSync('pending');
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, state.settings.syncDebounceMs);
}

async function push() {
  if (!syncConfigured() || state.sync.busy) return;

  /* First run on a new device pulls before it is allowed to write, so an
     empty local store can never overwrite a populated gist. */
  if (!hasPulled()) { await pull({ quiet: true }); if (!hasPulled()) return; }

  if (!navigator.onLine) { setSync('pending'); return; }

  state.sync.busy = true;
  try {
    const remote = await readRemote();
    const merged = mergeEntries(state.entries, remote);
    await gist('PATCH', {
      files: { [GIST_FILE]: { content: JSON.stringify(merged, null, 2) } },
    });
    state.entries = merged;
    localStorage.setItem(KEY.entries, JSON.stringify(state.entries));
    pushWanted = false;
    state.sync.last = Date.now();
    setSync('synced');
  } catch (err) {
    handleSyncError(err, true);
  } finally {
    state.sync.busy = false;
  }
}

function handleSyncError(err, quiet) {
  if (err.kind === 'token') {
    setSync('error', 'token');
  } else if (err.kind === 'gist') {
    setSync('error', 'gist');
  } else if (!navigator.onLine) {
    setSync('pending');
  } else {
    setSync('error', err.message);
    if (!quiet) toast(`Could not reach the gist. ${err.message}`, true);
  }
}

/* ============================================================ notifications
   ======================================================================== */

function toast(msg, isError = false) {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' toast--error' : '');
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), isError ? 8000 : 5000);
}

function renderBanners() {
  const root = $('#banners');
  const { status, error } = state.sync;
  let html = '';

  if (status === 'error' && error === 'token') {
    html = banner('error',
      'GitHub is refusing the token. Fine-grained tokens lapse. Your work is saved on this device and will sync once the token is replaced.',
      'Reconnect');
  } else if (status === 'error' && error === 'gist') {
    html = banner('error',
      'That gist ID does not resolve. Nothing has been lost locally, but nothing is syncing either.',
      'Check settings');
  } else if (status === 'pending' && !navigator.onLine) {
    html = banner('', 'Offline. Everything is saved here and will sync when the connection is back.', '');
  }
  root.innerHTML = html;
}

const banner = (kind, text, action) => `
  <div class="banner ${kind === 'error' ? 'banner--error' : ''}">
    <p>${text}</p>
    ${action ? `<button class="btn btn-secondary" data-go="settings">${action}</button>` : ''}
  </div>`;

/* ================================================================= routing
   ======================================================================== */

const ROUTES = ['tower', 'applications', 'insights', 'settings'];

function currentRoute() {
  const r = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ROUTES.includes(r) ? r : 'tower';
}

function route() {
  state.route = currentRoute();
  $$('#nav a').forEach(a => {
    const on = a.getAttribute('href') === `#/${state.route}`;
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  render();
}

/* =================================================================== views
   ======================================================================== */

function render() {
  const courses = totalCourses();
  $('#mCourses').textContent = courses.toLocaleString('en-GB');
  $('#mMetres').textContent = (courses * COURSE_M).toFixed(2);

  const view = $('#view');
  if (state.route === 'tower') view.innerHTML = towerView();
  if (state.route === 'applications') view.innerHTML = applicationsView();
  if (state.route === 'insights') view.innerHTML = insightsView();
  if (state.route === 'settings') view.innerHTML = settingsView();

  if (state.route === 'tower') paintTower();
  if (state.route === 'insights') paintCharts();
}

/* ------------------------------------------------------------------ tower */

function towerView() {
  const courses = totalCourses();
  if (!courses) {
    return `<div class="card empty">
      <h3 style="margin-bottom:var(--space-2)">No bricks yet</h3>
      <p>The first course goes down the moment you log an application.</p>
      <button class="btn btn-primary" data-log="application">Log the first one</button>
    </div>`;
  }

  const next = objectNext(courses);
  const passed = objectPassed(courses);
  const week = bricksThisWeek();
  const due = dueFollowUps();
  const split = brickSplit();

  return `
    ${due.length ? followUpStrip(due) : ''}
    <div class="tower-grid">
      <section class="pane">
        <span class="eyebrow">Whole tower</span>
        <div class="pane-canvas" id="wholeCanvas"></div>
        <div class="pane-foot">
          <span>${passed ? `Passed: ${passed.name}` : 'Below the first mark'}</span>
          <span>${next ? `${plural(next.bricks - courses, 'course')} to ${next.name}` : 'Top of the ladder'}</span>
        </div>
      </section>

      <section class="pane">
        <span class="eyebrow">Top section</span>
        <div class="pane-canvas" id="topCanvas"></div>
        <div class="pane-foot">
          <span>Most recent ${Math.min(DEFAULTS.detailCourses, courses)} courses</span>
          <span>Tap a brick for its record</span>
        </div>
      </section>
    </div>

    <div class="stats">
      <div class="stat">
        <span class="eyebrow">Height</span>
        <span class="value num">${(courses * COURSE_M).toFixed(2)} m</span>
        <span class="sub">${courses.toLocaleString('en-GB')} courses</span>
      </div>
      <div class="stat">
        <span class="eyebrow">Last 7 days</span>
        <span class="value num">${bricksSince(7)}</span>
        <span class="sub">bricks laid</span>
      </div>
      <div class="stat">
        <span class="eyebrow">This week</span>
        <span class="value num">${week} / ${state.settings.weeklyTarget}</span>
        <span class="sub">against the scaffold line</span>
      </div>
      <div class="stat">
        <span class="eyebrow">Split</span>
        <span class="value num">${split.applied} / ${split.study}</span>
        <span class="sub">hired against qualified</span>
        <div class="split">
          <span style="width:${split.pct}%;background:${BRICK_TOKENS.applied}"></span>
          <span style="width:${100 - split.pct}%;background:${BRICK_TOKENS.study}"></span>
        </div>
      </div>
    </div>`;
}

function followUpStrip(due) {
  return `<div class="card" style="margin-bottom:var(--space-4)">
    <span class="eyebrow">Follow up due</span>
    <ul class="timeline">
      ${due.slice(0, 5).map(e => `
        <li>
          <span class="when">${fmtDate(e.followUpDate)}</span>
          <span>${escapeHtml(entryLabel(e))}</span>
          <span class="gain"><button class="btn btn-quiet" data-open="${e.id}">Open</button></span>
        </li>`).join('')}
    </ul>
  </div>`;
}

function bricksThisWeek() {
  const cut = weekStart().toLocaleDateString('en-CA');
  let n = 0;
  for (const e of live()) {
    if (entryDate(e) >= cut) n += storedBase(e);
    for (const ev of e.events || []) if (ev.date >= cut) n += ev.bricks || 0;
  }
  return n;
}

function brickSplit() {
  let applied = 0, study = 0;
  for (const e of live()) (e.type === 'study' ? (study += e.bricks || 0) : (applied += e.bricks || 0));
  const total = applied + study;
  return { applied, study, pct: total ? Math.round((applied / total) * 100) : 100 };
}

let teardown = [];

function paintTower() {
  teardown.forEach(fn => fn());
  teardown = [];

  const runs = buildRuns();
  const courses = totalCourses();

  /* The scaffold line sits where the week's target would put the tower: the
     height at the start of the week, plus the target. */
  const scaffoldAt = courses - bricksThisWeek() + state.settings.weeklyTarget;

  const model = {
    courses, runs, scaffoldAt,
    layTop: state.layNext,
    milestone: state.milestoneFlash,
  };

  const whole = $('#wholeCanvas');
  const top = $('#topCanvas');
  if (whole) { renderWhole(whole, model); teardown.push(onBrickActivate(whole, openRecord)); }
  if (top)   { renderTop(top, model);     teardown.push(onBrickActivate(top, openRecord)); }

  state.layNext = false;
  state.milestoneFlash = false;
}

/* ----------------------------------------------------------- applications */

function applicationsView() {
  const threshold = ghostThreshold();
  const q = state.ui.filter.toLowerCase();
  let rows = live().filter(e => {
    if (state.ui.statusFilter === 'study') {
      if (e.type !== 'study') return false;
    } else if (state.ui.statusFilter) {
      /* Study entries have no application status, so they never match one. */
      if (e.type === 'study') return false;
      if (effectiveStatus(e, threshold) !== state.ui.statusFilter) return false;
    }
    if (!q) return true;
    return [entryLabel(e), e.location, e.notes, e.contact].join(' ').toLowerCase().includes(q);
  });

  const dir = state.ui.dir;
  const sorters = {
    date: (a, b) => String(entryDate(a)).localeCompare(String(entryDate(b))),
    company: (a, b) => entryLabel(a).localeCompare(entryLabel(b)),
    bricks: (a, b) => (a.bricks || 0) - (b.bricks || 0),
    status: (a, b) => effectiveStatus(a, threshold).localeCompare(effectiveStatus(b, threshold)),
  };
  rows = [...rows].sort((a, b) => sorters[state.ui.sort](a, b) * dir);

  const th = (key, label, cls = '') =>
    `<th class="sortable ${cls}" data-sort="${key}" aria-sort="${
      state.ui.sort === key ? (dir === 1 ? 'ascending' : 'descending') : 'none'
    }">${label}</th>`;

  return `
    <div class="toolbar">
      <input class="input grow" id="filter" placeholder="Filter by company, role, note" value="${escapeHtml(state.ui.filter)}">
      <select class="select" id="statusFilter">
        <option value="">All states</option>
        ${STATUSES.map(s => `<option value="${s.id}"${state.ui.statusFilter === s.id ? ' selected' : ''}>${s.label}</option>`).join('')}
        <option value="study"${state.ui.statusFilter === 'study' ? ' selected' : ''}>AAT study</option>
      </select>
      <span class="count">${rows.length} of ${live().length}</span>
      <span style="margin-left:auto"></span>
      <button class="btn btn-secondary" data-log="study">Log study</button>
      <button class="btn btn-primary" data-log="application">Log application</button>
    </div>

    ${rows.length ? `
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            ${th('date', 'Date')}
            ${th('company', 'Company and role')}
            <th>Source</th><th>CV</th>
            ${th('status', 'State')}
            ${th('bricks', 'Bricks', 'num')}
          </tr></thead>
          <tbody>
            ${rows.map(e => row(e, threshold)).join('')}
          </tbody>
        </table>
      </div>
    </div>` : `
    <div class="card empty">
      <h3 style="margin-bottom:var(--space-2)">Nothing matches</h3>
      <p>Clear the filter, or log something new.</p>
    </div>`}`;
}

function row(e, threshold) {
  const st = effectiveStatus(e, threshold);
  const isStudy = e.type === 'study';
  const tagLabel = isStudy ? 'Study' : STATUS_BY_ID[st].label;
  const token = isStudy ? BRICK_TOKENS.study : BRICK_TOKENS[STATUS_BY_ID[st].brick];
  return `<tr data-id="${e.id}">
    <td class="muted num">${fmtDate(entryDate(e))}</td>
    <td>${escapeHtml(entryLabel(e))}${e.location ? `<br><span class="muted" style="font-size:var(--size-2xs)">${escapeHtml(e.location)}</span>` : ''}</td>
    <td class="muted">${isStudy ? '' : (SOURCE_BY_ID[e.source]?.label || '')}</td>
    <td class="muted">${isStudy ? '' : (CV_BY_ID[e.cvVariant]?.label || '')}</td>
    <td><span class="tag" style="color:${token}">${tagLabel}</span></td>
    <td class="col-num">${e.bricks || 0}</td>
  </tr>`;
}

/* --------------------------------------------------------------- insights */

function insightsView() {
  const apps = applications();
  const times = responseTimes();
  const med = median(times);
  const threshold = ghostThreshold();
  const derived = state.settings.deriveGhostThreshold && times.length >= GHOST_MIN_SAMPLE;

  return `
    <div class="stats" style="margin-top:0;margin-bottom:var(--space-5)">
      <div class="stat">
        <span class="eyebrow">Applications</span>
        <span class="value num">${apps.length}</span>
        <span class="sub">${live().filter(e => e.type === 'study').length} study sessions</span>
      </div>
      <div class="stat">
        <span class="eyebrow">Median first reply</span>
        <span class="value num">${med == null ? 'n/a' : `${med} d`}</span>
        <span class="sub">n=${times.length}</span>
      </div>
      <div class="stat">
        <span class="eyebrow">Ghost threshold</span>
        <span class="value num">${threshold} d</span>
        <span class="sub">${derived ? '90th percentile of replies' : 'fixed, not enough data yet'}</span>
      </div>
      <div class="stat">
        <span class="eyebrow">Silent now</span>
        <span class="value num">${apps.filter(e => effectiveStatus(e, threshold) === 'ghosted').length}</span>
        <span class="sub">past the threshold, no reply</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <span class="eyebrow">Funnel</span>
        <div id="funnelChart"></div>
        ${apps.length < 20 ? `<p class="finding">${apps.length} applications. Drop-off percentages start meaning something at about 40.</p>` : ''}
      </div>

      <div class="card">
        <div class="toolbar" style="margin-bottom:var(--space-3)">
          <span class="eyebrow" style="margin:0">Applications per</span>
          <select class="select" id="bucket" style="width:auto">
            <option value="day"${state.ui.bucket === 'day' ? ' selected' : ''}>Day</option>
            <option value="week"${state.ui.bucket === 'week' ? ' selected' : ''}>Week</option>
            <option value="month"${state.ui.bucket === 'month' ? ' selected' : ''}>Month</option>
          </select>
        </div>
        <div id="barChart"></div>
      </div>
    </div>

    <div class="grid-2" style="margin-top:var(--space-4)">
      <div class="card">
        <span class="eyebrow">Response rate by CV</span>
        ${rateTable(groupRates(e => e.cvVariant, CV_VARIANTS))}
        <p class="finding">The one that pays for itself. Three default applications take about the time one rewritten one does, so the question is whether the rate more than triples.</p>
      </div>

      <div class="card">
        <span class="eyebrow">Response rate by cover letter</span>
        ${rateTable(groupRates(e => e.coverLetter, COVER_LETTERS))}
      </div>
    </div>

    <div class="card" style="margin-top:var(--space-4)">
      <span class="eyebrow">Source performance</span>
      ${rateTable(groupRates(e => e.source, SOURCES), true)}
    </div>`;
}

function rateTable(groups, withInterview = false) {
  return `<div class="table-wrap"><table class="table rate-table">
    <thead><tr>
      <th></th><th>Replied</th>${withInterview ? '<th>Interviewed</th>' : ''}
    </tr></thead>
    <tbody>
      ${groups.map(g => `<tr>
        <td>${g.label}</td>
        <td>${rateBar(g.responded, g.n, { brick: 'acknowledged' })}</td>
        ${withInterview ? `<td>${rateBar(g.interviewed, g.n, { brick: 'interview' })}</td>` : ''}
      </tr>`).join('')}
    </tbody>
  </table></div>`;
}

function paintCharts() {
  const apps = applications();
  const stages = FUNNEL_STAGES.map(s => ({
    label: s.label, brick: s.brick,
    value: apps.filter(e => maxRank(e) >= STATUS_RANK[s.id]).length,
  }));
  const f = $('#funnelChart');
  if (f) f.innerHTML = funnel(stages);

  const b = $('#barChart');
  if (b) b.innerHTML = barChart(bucketed(state.ui.bucket), {
    title: `Applications per ${state.ui.bucket}`,
    target: state.ui.bucket === 'week' ? state.settings.weeklyTarget : 0,
  });
}

/* --------------------------------------------------------------- settings */

function settingsView() {
  const a = auth();
  const times = responseTimes();
  return `
    <div class="settings-grid">
      <div class="card">
        <div class="datum"><span class="datum-mark"></span><h3>Sync</h3></div>
        <p style="font-size:var(--size-xs);color:var(--ink-muted)">
          A secret gist holding one file, <code>applications.json</code>. Paste a
          fine-grained token with only the Gists permission, read and write. Both
          values stay in this browser and are never committed anywhere.
        </p>
        <div class="field">
          <label for="gistId">Gist ID</label>
          <input class="input" id="gistId" value="${escapeHtml(a.gistId)}" placeholder="the hash at the end of the gist URL" autocomplete="off">
        </div>
        <div class="field">
          <label for="token">Access token</label>
          <input class="input" id="token" type="password" value="${escapeHtml(a.token)}" placeholder="github_pat_..." autocomplete="off">
          <span class="hint">A secret gist is unlisted, not private. Anyone with the URL can read it.</span>
        </div>
        <div class="toolbar" style="margin:0">
          <button class="btn btn-primary" id="saveAuth">Save and pull</button>
          <button class="btn btn-secondary" id="pullNow">Pull now</button>
          <button class="btn btn-secondary" id="pushNow">Push now</button>
        </div>
        <div style="margin-top:var(--space-4)">
          <div class="kv"><span>State</span><span>${state.sync.status}</span></div>
          <div class="kv"><span>Last sync</span><span>${state.sync.last ? new Date(state.sync.last).toLocaleString('en-GB') : 'never'}</span></div>
          <div class="kv"><span>Entries held</span><span>${live().length} live, ${state.entries.length - live().length} tombstoned</span></div>
        </div>
      </div>

      <div class="card">
        <div class="datum"><span class="datum-mark"></span><h3>Targets</h3></div>
        <div class="field">
          <label for="weeklyTarget">Weekly target, in bricks</label>
          <input class="input" id="weeklyTarget" type="number" min="0" step="1" value="${state.settings.weeklyTarget}">
          <span class="hint">Drawn as the scaffold line across the tower.</span>
        </div>
        <div class="field">
          <label class="check">
            <input type="checkbox" id="deriveGhost" ${state.settings.deriveGhostThreshold ? 'checked' : ''}>
            Derive the ghosting threshold from my own reply times
          </label>
          <span class="hint">Uses the 90th percentile once there are ${GHOST_MIN_SAMPLE} measured replies. Currently ${times.length}.</span>
        </div>
        <div class="field">
          <label for="ghostDays">Fallback threshold, in days</label>
          <input class="input" id="ghostDays" type="number" min="1" step="1" value="${state.settings.ghostThresholdDays}">
        </div>
        <button class="btn btn-primary" id="saveSettings">Save</button>
      </div>

      <div class="card">
        <div class="datum"><span class="datum-mark"></span><h3>Data</h3></div>
        <p style="font-size:var(--size-xs);color:var(--ink-muted)">
          Everything is held in this browser. Export before clearing site data.
        </p>
        <div class="toolbar" style="margin:0">
          <button class="btn btn-secondary" id="exportCsv">Export CSV</button>
          <button class="btn btn-secondary" id="exportJson">Export JSON</button>
        </div>
      </div>

      <div class="card danger">
        <div class="datum"><span class="datum-mark"></span><h3>Clear this device</h3></div>
        <p style="font-size:var(--size-xs);color:var(--ink-muted)">
          Wipes the local copy and the saved token. The gist is left alone, so
          a later pull brings everything back. The tower does not lose height.
        </p>
        <button class="btn btn-secondary" id="wipe">Clear local data</button>
      </div>
    </div>`;
}

/* ================================================================== modals
   ======================================================================== */

function closeModal() { $('#modalRoot').innerHTML = ''; }

function openModal(html) {
  $('#modalRoot').innerHTML = `<div class="scrim" data-scrim><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  const first = $('#modalRoot input, #modalRoot select, #modalRoot textarea, #modalRoot button');
  first?.focus();
}

/* ------------------------------------------------------------- entry form */

function openForm(type, existing = null) {
  const e = existing || (type === 'study' ? newStudy({}) : newApplication({}));
  const isStudy = e.type === 'study';
  const editing = !!existing;

  const opts = (list, sel) => list.map(o =>
    `<option value="${o.id}"${o.id === sel ? ' selected' : ''}>${o.label}</option>`).join('');

  const body = isStudy ? `
    <div class="row-2">
      <div class="field"><label for="f-date">Date</label>
        <input class="input" id="f-date" type="date" value="${e.date || todayISO()}"></div>
      <div class="field"><label for="f-minutes">Minutes logged</label>
        <input class="input" id="f-minutes" type="number" min="0" step="15" value="${e.minutes ?? 30}">
        <span class="hint">Every 30 minutes lays a brick.</span></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-chapters">Chapters completed</label>
        <input class="input" id="f-chapters" type="number" min="0" step="1" value="${e.chapters ?? 0}"></div>
      <div class="field"><label for="f-assessments">Practice assessments</label>
        <input class="input" id="f-assessments" type="number" min="0" step="1" value="${e.assessments ?? 0}"></div>
    </div>
    <div class="field"><label for="f-notes">Notes</label>
      <textarea class="textarea" id="f-notes">${escapeHtml(e.notes || '')}</textarea></div>
  ` : `
    <div class="row-2">
      <div class="field"><label for="f-company">Company</label>
        <input class="input" id="f-company" value="${escapeHtml(e.company)}" placeholder="Who you applied to"></div>
      <div class="field"><label for="f-role">Role</label>
        <input class="input" id="f-role" value="${escapeHtml(e.role)}"></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-date">Date applied</label>
        <input class="input" id="f-date" type="date" value="${e.dateApplied}"></div>
      <div class="field"><label for="f-source">Source</label>
        <select class="select" id="f-source">${opts(SOURCES, e.source)}</select>
        <span class="hint">Speculative approaches lay an extra brick.</span></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-cv">CV used</label>
        <select class="select" id="f-cv">${opts(CV_VARIANTS, e.cvVariant)}</select></div>
      <div class="field"><label for="f-cover">Cover letter</label>
        <select class="select" id="f-cover">${opts(COVER_LETTERS, e.coverLetter)}</select></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-cvVersion">CV version</label>
        <input class="input" id="f-cvVersion" value="${escapeHtml(e.cvVersion)}" placeholder="e.g. v3-accounts"></div>
      <div class="field"><label for="f-status">State</label>
        <select class="select" id="f-status">${opts(STATUSES, e.status)}</select></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-location">Location</label>
        <input class="input" id="f-location" value="${escapeHtml(e.location)}"></div>
      <div class="field"><label for="f-workMode">Working pattern</label>
        <select class="select" id="f-workMode">${opts(WORK_MODES, e.workMode)}</select></div>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-salary">Salary</label>
        <input class="input" id="f-salary" type="number" step="500" value="${e.salary ?? ''}" placeholder="optional"></div>
      <div class="field"><label for="f-followUp">Follow up on</label>
        <input class="input" id="f-followUp" type="date" value="${e.followUpDate || ''}"></div>
    </div>
    <div class="field">
      <label class="check">
        <input type="checkbox" id="f-longForm" ${e.longForm ? 'checked' : ''}>
        Long portal form with free-text questions
      </label>
    </div>
    <div class="row-2">
      <div class="field"><label for="f-contact">Contact</label>
        <input class="input" id="f-contact" value="${escapeHtml(e.contact)}"></div>
    </div>
    <div class="field"><label for="f-notes">Notes</label>
      <textarea class="textarea" id="f-notes">${escapeHtml(e.notes || '')}</textarea></div>
  `;

  openModal(`
    <div class="sheet-head">
      <h3>${editing ? 'Edit' : isStudy ? 'Log study' : 'Log application'}</h3>
      ${editing ? '' : `<div class="seg" role="group" aria-label="Entry type">
        <button data-type="application" aria-pressed="${!isStudy}">Application</button>
        <button data-type="study" aria-pressed="${isStudy}">AAT study</button>
      </div>`}
      <button class="btn btn-quiet" data-close aria-label="Close">Close</button>
    </div>
    <div class="sheet-body" data-form="${e.type}" data-id="${editing ? e.id : ''}">${body}</div>
    <div class="sheet-foot">
      <span class="tally spacer">Lays <b id="tally">0</b> bricks</span>
      <button class="btn btn-quiet" data-close>Cancel</button>
      <button class="btn btn-primary" id="saveEntry">${editing ? 'Save' : isStudy ? 'Log study' : 'Log application'}</button>
    </div>`);

  updateTally();
}

/** Reads the form back into an entry shape. The form is the source of truth. */
function readForm() {
  const box = $('#modalRoot [data-form]');
  const type = box.dataset.form;
  const id = box.dataset.id;
  const existing = id ? byId(id) : null;
  const val = sel => $(sel)?.value ?? '';

  if (type === 'study') {
    const draft = {
      ...(existing || newStudy({})),
      date: val('#f-date') || todayISO(),
      minutes: +val('#f-minutes') || 0,
      chapters: +val('#f-chapters') || 0,
      assessments: +val('#f-assessments') || 0,
      notes: val('#f-notes'),
    };
    return draft;
  }
  return {
    ...(existing || newApplication({})),
    company: val('#f-company').trim(),
    role: val('#f-role').trim(),
    dateApplied: val('#f-date') || todayISO(),
    source: val('#f-source'),
    cvVariant: val('#f-cv'),
    coverLetter: val('#f-cover'),
    cvVersion: val('#f-cvVersion').trim(),
    status: val('#f-status'),
    location: val('#f-location').trim(),
    workMode: val('#f-workMode'),
    salary: val('#f-salary') === '' ? null : +val('#f-salary'),
    followUpDate: val('#f-followUp') || null,
    longForm: $('#f-longForm')?.checked || false,
    contact: val('#f-contact').trim(),
    notes: val('#f-notes'),
  };
}

function updateTally() {
  const el = $('#tally');
  if (!el) return;
  const draft = readForm();
  el.textContent = baseBricks(draft) + eventBricks(draft);
}

function saveForm() {
  const box = $('#modalRoot [data-form]');
  const editing = !!box.dataset.id;
  const draft = readForm();

  if (draft.type === 'application' && !draft.company.trim()) {
    toast('A company name is needed, so the brick has something to be.', true);
    $('#f-company')?.focus();
    return;
  }
  if (draft.type === 'study' && baseBricks(draft) === 0) {
    toast('Nothing to lay. Log at least 30 minutes, a chapter or an assessment.', true);
    return;
  }

  /* Re-price only the base portion, so events keep the bricks they earned. */
  draft.bricks = baseBricks(draft) + eventBricks(draft);

  const before = totalCourses();
  upsert(draft);
  closeModal();

  const after = totalCourses();
  state.layNext = after > before;
  checkMilestone(before, after);
  render();

  const gained = after - before;
  if (!editing) {
    toast(`Logged. That's ${plural(gained, 'brick')}, ${plural(after, 'course')}, ${(after * COURSE_M).toFixed(2)} m.`);
  } else {
    toast(`Saved. ${plural(after, 'course')}, ${(after * COURSE_M).toFixed(2)} m.`);
  }
}

/* ------------------------------------------------------------------ record */

function openRecord(id) {
  const e = byId(id);
  if (!e || e.deleted) return;
  const isStudy = e.type === 'study';
  const st = effectiveStatus(e);
  const token = isStudy ? BRICK_TOKENS.study : BRICK_TOKENS[STATUS_BY_ID[st].brick];

  const detail = (k, v) => v ? `<div class="kv"><span>${k}</span><span>${escapeHtml(String(v))}</span></div>` : '';

  openModal(`
    <div class="sheet-head">
      <h3>${escapeHtml(entryLabel(e))}</h3>
      <span class="tag" style="color:${token}">${isStudy ? 'Study' : STATUS_BY_ID[st].label}</span>
      <button class="btn btn-quiet" data-close aria-label="Close">Close</button>
    </div>
    <div class="sheet-body">
      <div class="stats" style="margin-top:0;margin-bottom:var(--space-5)">
        <div class="stat">
          <span class="eyebrow">Laid</span>
          <span class="value num">${e.bricks || 0}</span>
          <span class="sub">${((e.bricks || 0) * COURSE_M).toFixed(2)} m of the tower</span>
        </div>
        <div class="stat">
          <span class="eyebrow">${isStudy ? 'Studied' : 'Applied'}</span>
          <span class="value num" style="font-size:var(--size-m)">${fmtDate(entryDate(e))}</span>
          <span class="sub">${daysBetween(entryDate(e), todayISO())} days ago</span>
        </div>
      </div>

      ${isStudy ? `
        ${detail('Minutes', e.minutes)}
        ${detail('Chapters', e.chapters)}
        ${detail('Practice assessments', e.assessments)}
      ` : `
        ${detail('Source', SOURCE_BY_ID[e.source]?.label)}
        ${detail('CV', CV_BY_ID[e.cvVariant]?.label + (e.cvVersion ? `, ${e.cvVersion}` : ''))}
        ${detail('Cover letter', COVER_BY_ID[e.coverLetter]?.label)}
        ${detail('Long form', e.longForm ? 'Yes' : '')}
        ${detail('Location', e.location)}
        ${detail('Working pattern', WORK_MODES.find(w => w.id === e.workMode)?.label)}
        ${detail('Salary', e.salary ? `£${e.salary.toLocaleString('en-GB')}` : '')}
        ${detail('Contact', e.contact)}
        ${detail('Follow up', e.followUpDate ? fmtDate(e.followUpDate) : '')}
      `}
      ${e.notes ? `<p style="margin-top:var(--space-4);font-size:var(--size-xs)">${escapeHtml(e.notes)}</p>` : ''}

      <div class="datum" style="margin-top:var(--space-6)"><span class="datum-mark"></span><h4>History</h4></div>
      <ul class="timeline">
        <li><span class="when">${fmtDate(entryDate(e))}</span>
            <span>${isStudy ? 'Study session logged' : 'Application submitted'}</span>
            <span class="gain">+${storedBase(e)}</span></li>
        ${(e.events || []).map(ev => `
          <li><span class="when">${fmtDate(ev.date)}</span>
              <span>${EVENT_BY_ID[ev.type]?.label || ev.type}${ev.mode ? `, ${MODE_BY_ID[ev.mode]?.label.toLowerCase()}` : ''}</span>
              <span class="gain">${ev.bricks ? `+${ev.bricks}` : '0'}</span></li>`).join('')}
      </ul>

      ${isStudy ? '' : `
      <div class="datum" style="margin-top:var(--space-6)"><span class="datum-mark"></span><h4>Log an event</h4></div>
      <div class="row-2">
        <div class="field"><label for="ev-type">What happened</label>
          <select class="select" id="ev-type">
            ${EVENT_TYPES.map(t => `<option value="${t.id}">${t.label}${
              typeof t.bricks === 'number' && t.bricks ? ` (+${t.bricks})` : ''
            }</option>`).join('')}
          </select></div>
        <div class="field"><label for="ev-date">When</label>
          <input class="input" id="ev-date" type="date" value="${todayISO()}"></div>
      </div>
      <div class="field" id="modeField" hidden>
        <label for="ev-mode">Interview mode</label>
        <select class="select" id="ev-mode">
          ${INTERVIEW_MODES.map(m => `<option value="${m.id}">${m.label} (+${EVENT_BY_ID.interview_attended.bricks[m.id]})</option>`).join('')}
        </select>
      </div>
      <button class="btn btn-secondary" id="addEvent" data-id="${e.id}">Add event</button>`}
    </div>
    <div class="sheet-foot">
      <button class="btn btn-quiet spacer" id="deleteEntry" data-id="${e.id}">Delete</button>
      <button class="btn btn-secondary" id="editEntry" data-id="${e.id}">Edit</button>
      <button class="btn btn-primary" data-close>Done</button>
    </div>`);

  syncModeField();
}

function syncModeField() {
  const type = $('#ev-type');
  const field = $('#modeField');
  if (!type || !field) return;
  field.hidden = !EVENT_BY_ID[type.value]?.needsMode;
}

/* ============================================================== milestones
   ======================================================================== */

function checkMilestone(before, after) {
  const was = objectPassed(before);
  const now = objectPassed(after);
  if (!now || (was && was.name === now.name)) return;
  if (localStorage.getItem(KEY.seen) === now.name) return;
  localStorage.setItem(KEY.seen, now.name);
  state.milestoneFlash = true;
  const next = objectNext(after);
  toast(`${now.name} passed, ${now.metres} m.${next ? ` Next up: ${next.name} at ${next.bricks} courses.` : ''}`);
}

/* ==================================================================== export
   ======================================================================== */

function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);          // Safari ignores a detached anchor
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCSV() {
  const cols = ['type', 'date', 'company', 'role', 'source', 'location', 'workMode',
    'salary', 'cvVariant', 'cvVersion', 'coverLetter', 'longForm', 'status',
    'bricks', 'events', 'followUpDate', 'contact', 'notes'];
  const cell = v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = live().map(e => cols.map(c => {
    if (c === 'date') return cell(entryDate(e));
    if (c === 'events') return cell((e.events || []).map(ev => `${ev.date} ${ev.type}`).join('; '));
    return cell(e[c]);
  }).join(','));
  return [cols.join(','), ...rows].join('\n');
}

/* ==================================================================== events
   ======================================================================== */

function wire() {
  window.addEventListener('hashchange', route);

  document.addEventListener('click', e => {
    const t = e.target;

    if (t.closest('[data-close]') || t.hasAttribute('data-scrim')) return closeModal();
    if (t.closest('#logBtn')) return openForm('application');

    const log = t.closest('[data-log]');
    if (log) return openForm(log.dataset.log);

    const go = t.closest('[data-go]');
    if (go) { location.hash = `#/${go.dataset.go}`; return; }

    const open = t.closest('[data-open]');
    if (open) return openRecord(open.dataset.open);

    const seg = t.closest('.seg [data-type]');
    if (seg) return openForm(seg.dataset.type);

    const tr = t.closest('tr[data-id]');
    if (tr) return openRecord(tr.dataset.id);

    const sort = t.closest('[data-sort]');
    if (sort) {
      const key = sort.dataset.sort;
      state.ui.dir = state.ui.sort === key ? -state.ui.dir : -1;
      state.ui.sort = key;
      return render();
    }

    if (t.closest('#saveEntry')) return saveForm();
    if (t.closest('#editEntry')) { const id = t.closest('#editEntry').dataset.id; closeModal(); return openForm(null, byId(id)); }
    if (t.closest('#addEvent')) return commitEvent(t.closest('#addEvent').dataset.id);
    if (t.closest('#deleteEntry')) return confirmDelete(t.closest('#deleteEntry').dataset.id);

    if (t.closest('#saveAuth')) return commitAuth();
    if (t.closest('#pullNow')) return pull();
    if (t.closest('#pushNow')) return push().then(() => toast('Pushed to the gist.'));
    if (t.closest('#saveSettings')) return commitSettings();
    if (t.closest('#exportCsv')) return download('brick-tower.csv', toCSV(), 'text/csv');
    if (t.closest('#exportJson')) return download('applications.json', JSON.stringify(live(), null, 2), 'application/json');
    if (t.closest('#wipe')) return confirmWipe();
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'statusFilter') { state.ui.statusFilter = e.target.value; render(); }
    if (e.target.id === 'bucket') { state.ui.bucket = e.target.value; paintCharts(); }
    if (e.target.id === 'ev-type') syncModeField();
  });

  document.addEventListener('input', e => {
    /* Bound once, here, rather than per modal open: openForm runs many times
       a session and re-binding there would stack a listener each time. */
    if ($('#modalRoot [data-form]')) return updateTally();

    if (e.target.id !== 'filter') return;
    state.ui.filter = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const again = $('#filter');
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  window.addEventListener('online', () => { renderBanners(); if (pushWanted) push(); });
  window.addEventListener('offline', renderBanners);
  window.addEventListener('resize', debounce(() => { if (state.route === 'tower') paintTower(); }, 200));
}

function commitEvent(id) {
  const entry = byId(id);
  if (!entry) return;
  const type = $('#ev-type').value;
  const date = $('#ev-date').value || todayISO();
  const mode = EVENT_BY_ID[type]?.needsMode ? $('#ev-mode').value : null;

  const before = totalCourses();
  const gained = addEvent(entry, type, date, mode);
  upsert(entry);
  closeModal();

  const after = totalCourses();
  state.layNext = gained > 0;
  checkMilestone(before, after);
  render();
  toast(gained
    ? `Logged. That's ${plural(gained, 'brick')}, ${plural(after, 'course')}, ${(after * COURSE_M).toFixed(2)} m.`
    : `Logged. An outcome, so no bricks. Still ${plural(after, 'course')}, ${(after * COURSE_M).toFixed(2)} m.`);
}

function confirmDelete(id) {
  const e = byId(id);
  if (!e) return;
  openModal(`
    <div class="sheet-head"><h3>Delete this record?</h3></div>
    <div class="sheet-body">
      <p style="font-size:var(--size-xs)">
        ${escapeHtml(entryLabel(e))} accounts for ${e.bricks || 0} courses. Deleting
        it takes that height off the tower, which is the one thing the tower is
        not supposed to do. Marking it rejected keeps the height and records
        what happened.
      </p>
    </div>
    <div class="sheet-foot">
      <button class="btn btn-quiet spacer" data-close>Keep it</button>
      <button class="btn btn-secondary" id="reallyDelete" data-id="${id}">Delete anyway</button>
    </div>`);
  $('#reallyDelete').addEventListener('click', () => {
    remove(id);
    closeModal();
    render();
    toast('Deleted.');
  });
}

function confirmWipe() {
  openModal(`
    <div class="sheet-head"><h3>Clear local data?</h3></div>
    <div class="sheet-body"><p style="font-size:var(--size-xs)">
      This removes every entry and the saved token from this browser. If sync is
      set up, the gist still holds everything and the next pull restores it.
    </p></div>
    <div class="sheet-foot">
      <button class="btn btn-quiet spacer" data-close>Cancel</button>
      <button class="btn btn-secondary" id="reallyWipe">Clear it</button>
    </div>`);
  $('#reallyWipe').addEventListener('click', () => {
    Object.values(KEY).forEach(k => localStorage.removeItem(k));
    state.entries = [];
    state.settings = { ...DEFAULTS };
    closeModal();
    setSync('off');
    render();
    toast('Cleared.');
  });
}

function commitAuth() {
  saveAuth({ token: $('#token').value.trim(), gistId: $('#gistId').value.trim() });
  localStorage.removeItem(KEY.pulled);
  if (!syncConfigured()) { setSync('off'); toast('Sync switched off.'); return render(); }
  setSync('pending');
  pull().then(render);
}

function commitSettings() {
  state.settings.weeklyTarget = Math.max(0, +$('#weeklyTarget').value || 0);
  state.settings.ghostThresholdDays = Math.max(1, +$('#ghostDays').value || DEFAULTS.ghostThresholdDays);
  state.settings.deriveGhostThreshold = $('#deriveGhost').checked;
  saveSettings();
  render();
  toast('Saved.');
}

/* ================================================================== helpers
   ======================================================================== */

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = parseDate(iso);
  return isNaN(d) ? String(iso) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ===================================================================== boot
   ======================================================================== */

function boot() {
  load();
  wire();
  route();

  if (syncConfigured()) {
    setSync('pending');
    pull({ quiet: true });
  } else {
    setSync('off');
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
}

boot();
