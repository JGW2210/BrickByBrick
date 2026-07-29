/* =========================================================================
   tower.js — SVG renderer for both views.

   Renders only. It holds no state, mutates no entries and knows nothing
   about storage or sync. Give it a model, it gives you brickwork.

   The model, bottom course first:
     { courses, runs: [{ id, type, finish, glaze, count, label }],
       scaffoldAt, layTop, milestone }

   A "run" is a stretch of consecutive courses earned by the same entry, so
   a six brick application is one run of six. The whole tower view draws a
   run as a single band once individual bricks stop being legible, which is
   what keeps a 4133 course Shard tower responsive.
   ========================================================================= */

import {
  COURSE_M, DETAIL_COURSE_LIMIT, DEFAULTS,
  BRICK_TOKENS, BRICK_GLAZE, objectPassed, objectNext,
} from './data.js';

/* --- Drawing units. Brick 26 high, 3 of mortar, so a course is 29. That
       is the design reference scale, and it keeps the lay-brick keyframes
       in theme-brick.css correctly proportioned since they are written in
       the same units. --- */
const BRICK_H = 26;
const JOINT = 3;
const PITCH = BRICK_H + JOINT;   // one course

/* Whole tower geometry. The tower's drawn width grows with its height and
   then clamps. True 2 brick width would be a hairline at 700 courses, and
   the product measures height, never width, so width is diagrammatic and
   height is exact. Every comparison in the view is a height comparison. */
const TOWER_W_MIN = 180;
const TOWER_W_MAX = 900;
const TOWER_W_RATIO = 0.18;
const OBJECT_GAP = 70;
const PAD_TOP = 46;

/* Objects longer than this are foreshortened horizontally. A double decker
   bus is genuinely 2.5 times as long as it is tall; drawn at true aspect it
   squeezes the tower off the left edge. Heights stay exact, which is the
   only dimension this product ever measures. */
const MAX_OBJECT_ASPECT = 1.6;

/* Only mark the next object up when it is close enough overhead to be worth
   the sky. Further than this and the tower would be a stub in an empty
   frame, and the pane foot already says how many courses are left. */
const NEXT_HEADROOM = 1.25;

/* The top section shows this many courses at full detail, two bricks wide. */
const TOP_W = 227;               // 112 + 3 + 112
const FULL_W = 112;
const HALF_W = (FULL_W - JOINT) / 2;
const TOP_LEFT = 26;             // room for the course numbers
const TOP_RIGHT = 8;

/* ------------------------------------------------------------------ utils */

const clamp = (lo, v, hi) => Math.max(lo, Math.min(v, hi));
const esc = s => String(s).replace(/[&<>"]/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Deterministic per brick variation. Seeded from the entry's UUID and the
   brick's position, so a given brick looks identical on every reload and on
   every device. Randomising at render time would make the wall shimmer. */
function hash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
function rand(seed, n) {
  let x = (seed ^ Math.imul(n + 1, 2654435761)) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822507) >>> 0;
  x ^= x >>> 13; x = Math.imul(x, 3266489909) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Expand runs into one entry per course. Bottom course first. */
function expand(runs) {
  const out = [];
  for (const r of runs) for (let i = 0; i < r.count; i++) out.push(r);
  return out;
}

function fillFor(finish) {
  return BRICK_TOKENS[finish] || BRICK_TOKENS.applied;
}

/* Shared gradient and pattern definitions. One copy per SVG. */
function defs(idPrefix, withTexture, castBlur = 6) {
  let s = `<defs>
    <linearGradient id="${idPrefix}-bevel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="#fff" stop-opacity="0.16"/>
      <stop offset="34%"  stop-color="#fff" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.10"/>
    </linearGradient>
    <linearGradient id="${idPrefix}-glaze" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0%"   stop-color="#fff" stop-opacity="0.75"/>
      <stop offset="42%"  stop-color="#fff" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="${idPrefix}-cast" x="-40%" y="-10%" width="200%" height="140%">
      <feGaussianBlur stdDeviation="${r(castBlur)}"/>
    </filter>`;

  if (withTexture) {
    /* Grain: fine irregular speckle, multiplied over the face. Enough to
       feel fired clay, not enough to read as noise. */
    s += `<pattern id="${idPrefix}-grain" width="17" height="11"
             patternUnits="userSpaceOnUse">
      <circle cx="3.7"  cy="4.2" r="0.6" fill="#000" opacity="0.30"/>
      <circle cx="11.5" cy="2.6" r="0.7" fill="#000" opacity="0.22"/>
      <circle cx="7.4"  cy="8.4" r="0.5" fill="#000" opacity="0.26"/>
      <circle cx="14.3" cy="7.0" r="0.8" fill="#000" opacity="0.18"/>
      <circle cx="1.2"  cy="9.3" r="0.5" fill="#000" opacity="0.20"/>
    </pattern>`;
  }
  return s + '</defs>';
}

/* ============================================================== whole tower

   Always scaled to fit the pane, however tall the tower gets. The object
   already passed stands beside it at the same vertical scale, and the next
   one up is marked as a dashed target across the top.
   ========================================================================= */

export function renderWhole(host, model) {
  const courses = Math.max(model.courses, 0);

  if (!courses) {
    host.innerHTML = '';
    return;
  }

  const towerH = courses * PITCH;
  const towerW = clamp(TOWER_W_MIN, towerH * TOWER_W_RATIO, TOWER_W_MAX);

  const passed = objectPassed(courses);
  const next = objectNext(courses);

  const objH = passed ? (passed.metres / COURSE_M) * PITCH : 0;
  const drawAspect = passed ? Math.min(passed.aspect, MAX_OBJECT_ASPECT) : 0;
  const objW = objH * drawAspect;
  const nextH = next ? (next.metres / COURSE_M) * PITCH : 0;
  const showNext = next && nextH <= towerH * NEXT_HEADROOM;

  /* The scaffold line usually sits above the tower, because that is what a
     target it. The frame has to make room for it or it is never seen on the
     one day it matters, which is any day the week's work is not yet done. */
  const scaffoldH = (model.scaffoldAt > 0 ? model.scaffoldAt : 0) * PITCH;
  const showScaffold = scaffoldH > 0 && scaffoldH <= towerH * 1.6 + 10 * PITCH;

  const W = towerW + (passed ? OBJECT_GAP + objW : 0);
  const H = PAD_TOP + Math.max(towerH, showNext ? nextH : 0, showScaffold ? scaffoldH : 0);
  const ground = H;

  /* How big one course lands on screen decides how much brickwork detail is
     worth drawing. Below a couple of pixels a mortar joint is just noise. */
  const box = host.getBoundingClientRect();
  const scale = Math.min((box.width || 400) / W, (box.height || 600) / H);
  const pitchPx = PITCH * scale;
  const perBrick = courses <= DETAIL_COURSE_LIMIT && pitchPx >= 5;

  /* User units per screen pixel. Annotation, unlike brickwork, must stay a
     constant size on screen: at 4000 courses the whole tower is scaled down
     so far that a 9 unit label would render at a fraction of a pixel. */
  const k = 1 / scale;

  let s = `<svg viewBox="0 0 ${r(W)} ${r(H)}" preserveAspectRatio="xMidYMax meet"
      style="width:100%;height:100%" role="img"
      aria-label="Whole tower, ${courses} courses, ${(courses * COURSE_M).toFixed(2)} metres">`;

  s += defs('w', false, towerW * 0.02);

  /* Gentle cast shadow behind the tower. */
  s += `<rect x="${r(towerW * 0.16)}" y="${r(ground - towerH)}"
        width="${r(towerW)}" height="${r(towerH)}"
        fill="hsl(20 20% 14% / 0.20)" filter="url(#w-cast)"/>`;

  /* The object already passed, standing on the same ground line. Scaled
     uniformly from its true proportions, then foreshortened only if it is
     wider than MAX_OBJECT_ASPECT allows. */
  if (passed) {
    const ox = towerW + OBJECT_GAP;
    const sy = objH / 100;
    const sx = sy * (drawAspect / passed.aspect);
    s += `<g class="silhouette" transform="translate(${r(ox)} ${r(ground - objH)}) scale(${r(sx, 4)} ${r(sy, 4)})">
        <path d="${passed.d}" fill-rule="evenodd"/>
      </g>`;
    s += label(ox, ground + 16 * k, `${esc(passed.name)} &middot; ${fmtM(passed.metres)}`, k);
  }

  /* Brickwork. */
  s += perBrick ? bondedTower(model.runs, towerW, ground)
                : bandedTower(model.runs, towerW, ground, pitchPx);

  /* The next object up, as a target across the top. */
  if (showNext) {
    const y = ground - nextH;
    s += `<line x1="0" y1="${r(y)}" x2="${r(W)}" y2="${r(y)}"
           style="stroke:var(--line-strong);stroke-width:${r(k)};stroke-dasharray:${r(6 * k)} ${r(5 * k)}"/>`;
    s += label(0, y - 8 * k, `Next &middot; ${esc(next.name)} &middot; ${next.bricks} courses`, k);
  }

  /* Scaffold line at the weekly target. */
  if (showScaffold) {
    const y = ground - scaffoldH;
    s += `<line x1="${r(-towerW * 0.1)}" y1="${r(y)}" x2="${r(towerW * 1.3)}" y2="${r(y)}"
           style="stroke:var(--accent);stroke-width:${r(k)};stroke-dasharray:${r(5 * k)} ${r(4 * k)}"/>`;
    s += label(towerW * 1.36, y + 3 * k, 'Week target', k, 'fill:var(--accent)');
  }

  /* Ground line. */
  s += `<line x1="0" y1="${r(ground)}" x2="${r(W)}" y2="${r(ground)}"
         style="stroke:var(--line-strong);stroke-width:${r(k)}"/>`;

  if (model.milestone) {
    s += `<rect class="milestone-flash" x="0" y="${r(ground - towerH)}"
           width="${r(towerW)}" height="${r(towerH)}" fill="var(--brick-offer)"/>`;
  }

  s += '</svg>';
  host.innerHTML = s;
}

/* Individual bricks in stretcher bond. Used while the tower is short enough
   that a single brick is still worth more than one pixel. */
function bondedTower(runs, towerW, ground) {
  const full = (towerW - JOINT) / 2;
  const half = (full - JOINT) / 2;
  let s = '<g>';
  let course = 0;

  for (const run of runs) {
    const fill = fillFor(run.finish);
    for (let i = 0; i < run.count; i++, course++) {
      const y = ground - (course + 1) * PITCH + JOINT;
      const title = `<title>${esc(run.label)}</title>`;
      s += `<g class="brick-hit" data-id="${esc(run.id)}">${title}`;
      if (course % 2 === 0) {
        s += rect(0, y, full, BRICK_H, fill);
        s += rect(full + JOINT, y, full, BRICK_H, fill);
      } else {
        s += rect(0, y, half, BRICK_H, fill);
        s += rect(half + JOINT, y, full, BRICK_H, fill);
        s += rect(half + JOINT + full + JOINT, y, half, BRICK_H, fill);
      }
      s += `<rect x="0" y="${r(y)}" width="${r(towerW)}" height="${BRICK_H}"
              fill="url(#w-bevel)" pointer-events="none"/>`;
      s += '</g>';
    }
  }
  return s + '</g>';
}

/* One band per run. Course joints are overlaid only while they would still
   land more than a couple of pixels apart. */
function bandedTower(runs, towerW, ground, pitchPx) {
  let s = '<g>';
  let course = 0;

  for (const run of runs) {
    const top = ground - (course + run.count) * PITCH + JOINT;
    const h = run.count * PITCH - JOINT;
    s += `<g class="brick-hit" data-id="${esc(run.id)}"><title>${esc(run.label)}</title>`;
    s += rect(0, top, towerW, h, fillFor(run.finish));
    s += '</g>';
    course += run.count;
  }

  if (pitchPx >= 2.5) {
    const total = course * PITCH;
    let lines = '';
    for (let c = 1; c < course; c++) {
      const y = ground - c * PITCH;
      lines += `M0 ${r(y)}H${r(towerW)}`;
    }
    s += `<path d="${lines}" stroke="var(--surface)" stroke-width="${r(JOINT)}"
            fill="none" pointer-events="none" opacity="0.9"/>`;
    s += `<rect x="0" y="${r(ground - total)}" width="${r(towerW)}" height="${r(total)}"
            fill="url(#w-bevel)" pointer-events="none"/>`;
  }
  return s + '</g>';
}

function rect(x, y, w, h, fill) {
  return `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}"
           rx="1" style="fill:${fill}"/>`;
}

/* ============================================================== top section

   The most recent courses at full detail, so individual bricks are legible
   and hoverable. This is the "I did a thing today" view.
   ========================================================================= */

export function renderTop(host, model) {
  const all = expand(model.runs);
  const total = all.length;

  if (!total) {
    host.innerHTML = '';
    return;
  }

  const n = Math.min(DEFAULTS.detailCourses, total);
  const start = total - n;               // absolute index of the lowest shown
  const shown = all.slice(start);

  const H = n * PITCH + 10;
  const ground = H - 5;
  const W = TOP_LEFT + TOP_W + TOP_RIGHT;
  const ox = TOP_LEFT;

  let s = `<svg viewBox="0 0 ${r(W)} ${r(H)}" preserveAspectRatio="xMidYMax meet"
      style="width:100%;height:100%" role="group"
      aria-label="Top ${n} courses at full detail">`;
  s += defs('t', true);

  for (let i = 0; i < shown.length; i++) {
    const run = shown[i];
    const course = start + i;            // absolute course number, so the
                                         // bond never shifts as it grows
    const y = ground - (i + 1) * PITCH + JOINT;
    const seed = hash(run.id + ':' + course);
    const isTop = i === shown.length - 1;

    const cls = 'brick-hit' + (isTop && model.layTop ? ' is-laying' : '');
    s += `<g class="${cls}" data-id="${esc(run.id)}" tabindex="0" role="button"
            aria-label="${esc(run.label)}"><title>${esc(run.label)}</title>`;

    const pieces = course % 2 === 0
      ? [[0, FULL_W], [FULL_W + JOINT, FULL_W]]
      : [[0, HALF_W], [HALF_W + JOINT, FULL_W], [HALF_W + JOINT + FULL_W + JOINT, HALF_W]];

    pieces.forEach(([bx, bw], k) => {
      s += brickFace(ox + bx, y, bw, run, seed, k);
    });
    s += '</g>';
  }

  /* Course numbers up the left edge, the way a gauge rod is marked. */
  for (let i = 0; i < n; i += Math.max(1, Math.ceil(n / 7))) {
    const y = ground - i * PITCH - JOINT;
    s += `<text class="tower-label" x="1" y="${r(y)}"
            style="font-size:8px">${start + i + 1}</text>`;
  }

  s += `<line class="tower-rule" x1="${r(ox)}" y1="${r(ground)}" x2="${r(ox + TOP_W)}" y2="${r(ground)}"/>`;
  s += '</svg>';
  host.innerHTML = s;
}

/* One brick face: warm base, fired top edge catching light, shadowed
   underside, grain, and a glaze on the states that earn one. Rotation and
   tone are jittered so no two bricks read identical, and the jitter is
   seeded so they stay that way. */
function brickFace(x, y, w, run, seed, k) {
  const rot = (rand(seed, k) - 0.5) * 0.8;          // degrees
  const dx = (rand(seed, k + 40) - 0.5) * 1.1;      // mortar is never straight
  const dy = (rand(seed, k + 80) - 0.5) * 0.9;
  const tone = (rand(seed, k + 120) - 0.5) * 0.11;
  const cx = x + w / 2, cy = y + BRICK_H / 2;
  const glaze = run.glaze ?? BRICK_GLAZE[run.finish] ?? 0;

  let s = `<g transform="rotate(${r(rot, 3)} ${r(cx)} ${r(cy)}) translate(${r(dx, 2)} ${r(dy, 2)})">`;
  s += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${BRICK_H}" rx="1"
          style="fill:${fillFor(run.finish)}"/>`;

  /* Tone variation, warm or cool by a hair. */
  s += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${BRICK_H}" rx="1"
          fill="${tone > 0 ? '#fff' : '#000'}" opacity="${r(Math.abs(tone), 3)}"/>`;

  s += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${BRICK_H}" rx="1"
          fill="url(#t-grain)" opacity="0.32" style="mix-blend-mode:multiply"/>`;

  if (glaze > 0.01) {
    s += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${BRICK_H}" rx="1"
            fill="url(#t-glaze)" opacity="${r(glaze, 2)}"/>`;
  }

  s += `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${BRICK_H}" rx="1"
          fill="url(#t-bevel)"/>`;
  /* Arris highlight on top, shadow underneath. */
  s += `<line x1="${r(x)}" y1="${r(y) + 0.5}" x2="${r(x + w)}" y2="${r(y) + 0.5}"
          stroke="#fff" stroke-opacity="0.18"/>`;
  s += `<line x1="${r(x)}" y1="${r(y + BRICK_H) - 0.5}" x2="${r(x + w)}" y2="${r(y + BRICK_H) - 0.5}"
          stroke="#000" stroke-opacity="0.22"/>`;
  return s + '</g>';
}

/* ------------------------------------------------------------------ shared */

function r(n, dp = 1) {
  const f = Math.pow(10, dp);
  return Math.round(n * f) / f;
}

/** A label that stays 9 screen pixels however far the tower is scaled down. */
function label(x, y, text, k, extra = '') {
  return `<text class="tower-label" x="${r(x)}" y="${r(y)}"
    style="font-size:${r(9 * k, 2)}px;${extra}">${text}</text>`;
}

function fmtM(m) {
  return m < 1 ? `${(m * 100).toFixed(0)} cm` : `${m} m`;
}

/** Wire brick clicks. Returns a teardown function. */
export function onBrickActivate(host, fn) {
  const hit = e => {
    const g = e.target.closest('[data-id]');
    if (g) fn(g.getAttribute('data-id'));
  };
  const key = e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const g = e.target.closest('[data-id]');
    if (g) { e.preventDefault(); fn(g.getAttribute('data-id')); }
  };
  host.addEventListener('click', hit);
  host.addEventListener('keydown', key);
  return () => {
    host.removeEventListener('click', hit);
    host.removeEventListener('keydown', key);
  };
}
