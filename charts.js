/* =========================================================================
   charts.js — hand rolled SVG charts.

   Drawing only, same as tower.js. Give it numbers, it gives you a chart.
   Colours come from the same brick tokens the tower uses, so a bar that is
   engineering blue means interviews here too.

   House rules, from the design reference:
     - gridlines are setting out lines: dashed, hairline, behind the data
     - axis labels use the data face, small and muted
     - sample size sits next to every rate
     - no gradients, no 3D, no shadows on data
   ========================================================================= */

import { BRICK_TOKENS } from './data.js';

const esc = s => String(s).replace(/[&<>"]/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r = (n, dp = 1) => { const f = 10 ** dp; return Math.round(n * f) / f; };

const AXIS = `font-family="var(--font-data)" fill="var(--ink-muted)"`;

/* ------------------------------------------------------------------ bars */

/**
 * Applications per day, week or month.
 * @param {{label:string, value:number}[]} data  oldest first
 * @param {{title?:string, target?:number}} opts target draws the scaffold
 *        line across the plot, same meaning as on the tower.
 */
export function barChart(data, opts = {}) {
  const W = 320, H = 170;
  const padL = 26, padR = 8, padT = 12, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const base = padT + plotH;

  if (!data.length) return empty(W, H, 'Nothing logged yet');

  const peak = Math.max(1, ...data.map(d => d.value), opts.target || 0);
  const ticks = niceTicks(peak);
  const top = ticks[ticks.length - 1];
  const y = v => base - (v / top) * plotH;

  const slot = plotW / data.length;
  const bw = Math.max(3, Math.min(30, slot * 0.62));

  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img"
      aria-label="${esc(opts.title || 'Bar chart')}">`;

  /* Setting out lines. */
  s += `<g stroke="var(--line)" stroke-width="1" stroke-dasharray="3 4">`;
  for (const t of ticks) if (t > 0) s += `<line x1="${padL}" y1="${r(y(t))}" x2="${W - padR}" y2="${r(y(t))}"/>`;
  s += `</g>`;
  s += `<g ${AXIS} font-size="7" text-anchor="end">`;
  for (const t of ticks) if (t > 0) s += `<text x="${padL - 5}" y="${r(y(t)) + 2.5}">${t}</text>`;
  s += `</g>`;

  /* Bars. */
  data.forEach((d, i) => {
    const cx = padL + slot * i + slot / 2;
    const h = Math.max(d.value > 0 ? 1 : 0, base - y(d.value));
    s += `<rect x="${r(cx - bw / 2)}" y="${r(base - h)}" width="${r(bw)}" height="${r(h)}"
            style="fill:${BRICK_TOKENS.applied}"><title>${esc(d.label)}: ${d.value}</title></rect>`;
  });

  if (opts.target) {
    s += `<line x1="${padL}" y1="${r(y(opts.target))}" x2="${W - padR}" y2="${r(y(opts.target))}"
            stroke="var(--accent)" stroke-width="1" stroke-dasharray="5 4"/>`;
  }

  s += `<line x1="${padL}" y1="${base}" x2="${W - padR}" y2="${base}"
          stroke="var(--line-strong)" stroke-width="1"/>`;

  /* Labels, thinned so they never collide. */
  const every = Math.ceil(data.length / 8);
  s += `<g ${AXIS} font-size="7" text-anchor="middle">`;
  data.forEach((d, i) => {
    if (i % every) return;
    const cx = padL + slot * i + slot / 2;
    s += `<text x="${r(cx)}" y="${base + 13}">${esc(d.label)}</text>`;
  });
  s += `</g></svg>`;
  return s;
}

/* ---------------------------------------------------------------- funnel */

/**
 * Applied to offered, with the drop-off at each stage.
 * @param {{label:string, value:number, brick:string}[]} stages widest first
 */
export function funnel(stages) {
  const rowH = 34, padT = 8, labelW = 92, barX = labelW + 8, barW = 172;
  const H = padT + stages.length * rowH + 4;
  const W = 320;
  const top = Math.max(1, stages[0]?.value || 0);

  if (!stages.length || !stages[0].value) return empty(W, 120, 'Nothing logged yet');

  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img"
      aria-label="Conversion funnel from applied to offer">`;

  stages.forEach((st, i) => {
    const y = padT + i * rowH;
    const w = Math.max(st.value > 0 ? 2 : 0, (st.value / top) * barW);
    const prev = i ? stages[i - 1].value : null;
    const pct = prev ? (st.value / prev) * 100 : 0;

    s += `<text x="${labelW}" y="${y + 13}" text-anchor="end"
            font-family="var(--font-body)" font-size="9" fill="var(--ink)">${esc(st.label)}</text>`;
    s += `<rect x="${barX}" y="${y + 3}" width="${r(w)}" height="16"
            style="fill:${BRICK_TOKENS[st.brick]}"/>`;
    s += `<text x="${r(barX + w + 6)}" y="${y + 15}" ${AXIS} font-size="8"
            fill="var(--ink)">${st.value}</text>`;

    if (prev !== null) {
      s += `<text x="${barX}" y="${y + 30}" ${AXIS} font-size="7">${
        prev === 0 ? 'no sample' : `${r(pct)}% of ${esc(stages[i - 1].label.toLowerCase())}`
      }</text>`;
    }
  });

  s += '</svg>';
  return s;
}

/* --------------------------------------------------------- inline rate bar */

/**
 * A small horizontal rate, for the CV and cover letter comparison tables.
 * The sample size is drawn as part of the graphic, never as an afterthought,
 * because a conversion percentage without an n is a guess wearing a suit.
 */
export function rateBar(numerator, denominator, opts = {}) {
  const W = 130, H = 16, barW = 78;
  if (!denominator) {
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" style="width:${W}px"
        role="img" aria-label="No sample"><text x="0" y="12" ${AXIS} font-size="8">no sample</text></svg>`;
  }
  const pct = (numerator / denominator) * 100;
  const w = (pct / 100) * barW;
  const thin = denominator < (opts.minSample ?? 10);

  return `<svg viewBox="0 0 ${W} ${H}" class="chart" style="width:${W}px"
      role="img" aria-label="${r(pct)} percent of ${denominator}">
    <rect x="0" y="3" width="${barW}" height="10" fill="var(--ground-deep)"/>
    <rect x="0" y="3" width="${r(w)}" height="10"
      style="fill:${BRICK_TOKENS[opts.brick || 'acknowledged']}"${thin ? ' opacity="0.55"' : ''}/>
    <text x="${barW + 6}" y="12" ${AXIS} font-size="8" fill="var(--ink)">${r(pct)}%</text>
    <text x="${barW + 34}" y="12" ${AXIS} font-size="7">n=${denominator}</text>
  </svg>`;
}

/* ------------------------------------------------------------------ utils */

function empty(W, H, msg) {
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(msg)}">
    <text x="${W / 2}" y="${H / 2}" text-anchor="middle" ${AXIS} font-size="9">${esc(msg)}</text>
  </svg>`;
}

/** Round the axis up to something a person would draw by hand. */
function niceTicks(peak) {
  const raw = peak / 3;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].find(m => m * mag >= raw) * mag;
  const out = [];
  for (let v = 0; v <= peak + step * 0.001; v += step) out.push(Math.round(v * 100) / 100);
  if (out[out.length - 1] < peak) out.push(Math.round((out[out.length - 1] + step) * 100) / 100);
  return out;
}
