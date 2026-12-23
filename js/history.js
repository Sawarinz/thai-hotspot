/* global maplibregl */
// 7-day history section below the live map: time player, three map views
// (hotspots, occurrence, fire events) and its own dashboard.
// It has its own controls, so it does not depend on the live map's filters.
import { t, getLang, fmtNum, fmtTime } from './i18n.js';
import { TH_BOUNDS, BASEMAPS, SENSORS, SENSOR_ORDER, LANDCOVER, FOREST_CLASS, CHORO_BREAKS, CHORO_COLORS } from './config.js';
import { showTip, hideTip, barList, countBy, roundTopRect, toCsv, saveCsv } from './dashboard.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EMPTY = { type: 'FeatureCollection', features: [] };
const DAY = 86400, TZ = 7 * 3600, DAYS = 7;
const CROP_CLASS = 5, BUILT_CLASS = 7;
const INDUSTRY_DAYS = 3; // heat on built-up land on this many days is probably a factory, not a fire
const FRAME_MS = 1200;
const PLAY_LOOPS = 10; // how many times Play runs through the 7 days before it stops

// number of days, 1..7 (light -> dark); also used for "how recent"
const DAY_BREAKS = [1, 2, 3, 4, 6];
const DAY_LABELS = ['1', '2', '3', '4–5', '6–7'];
const DAY_COLORS = ['#fdbb84', '#fc8d59', '#ef6548', '#d7301f', '#990000'];
const RECENT = [['hToday', '#990000'], ['hYesterday', '#ef6548'], ['h23', '#fc8d59'], ['h46', '#fdbb84']];
const LAND = [
  { key: 'forest', label: 'hForest', color: LANDCOVER[FOREST_CLASS].color, has: (c) => c === FOREST_CLASS },
  { key: 'crop', label: 'hCrop', color: LANDCOVER[CROP_CLASS].color, has: (c) => c === CROP_CLASS },
  { key: 'other', label: 'hOther', color: '#9aa1ab', has: (c) => c !== FOREST_CLASS && c !== CROP_CLASS },
];
const EVENT_SERIES = [
  { key: 'fresh', label: 'hNew', color: '#f47230' },
  { key: 'cont', label: 'hContinuing', color: '#257de0' },
];

const st = {
  step: 24, mode: 'points', frame: -1, province: '', conf: 'all',
  sensors: new Set(SENSOR_ORDER), basemap: 'light', timer: null, loop: 0,
};
let D = null;              // { all, meta, names, prov }
let frames = [];           // [{t0, t1, partial, rows}]
let rows = [];             // filtered rows inside the 7 days
let events = [];           // aggregated fire events
let map = null, mapReady = false, popup = null;

const dayIndex = (sec) => Math.floor((sec + TZ) / DAY);          // Thai calendar day number
const dayStart = (idx) => idx * DAY - TZ;
const nm = (code) => (D.names[code] ? D.names[code][getLang() === 'th' ? 1 : 0] : '-');
const fmtDay = (sec, weekday = false) => new Intl.DateTimeFormat(getLang() === 'th' ? 'th-TH' : 'en-GB',
  { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', ...(weekday ? { weekday: 'short' } : {}) }).format(new Date(sec * 1000));
const updatedSec = () => Date.parse(D.meta.updated) / 1000;
const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '–');
const dayColor = (n) => DAY_COLORS[DAY_BREAKS.filter((b) => n >= b).length - 1];

function frameLabel(i) {
  if (i < 0) return `${t('hAll')} · ${fmtDay(frames[0].t0)} – ${fmtDay(frames[frames.length - 1].t0)}`;
  const f = frames[i];
  const half = st.step === 12 ? ` · ${halfLabel(f)}` : '';
  return `${fmtDay(f.t0, true)}${half}${f.partial ? ` (${t('hUntil')} ${fmtTime(updatedSec(), false)})` : ''}`;
}
const halfLabel = (f) => ((f.t0 + TZ) % DAY === 0 ? '00–12' : '12–24');

// ---------------------------------------------------------------- data
export function setHistoryData(data) {
  D = data;
  // data written by an older version of the script has no event ids or 7-day window
  $('histOld').hidden = D.meta.hours >= 168;
  fillProvinces();
  compute();
  render();
}

export function refreshHistoryLang() {
  if (!D) return;
  fillProvinces();
  popup?.remove();
  playIcon();
  render();
}

function compute() {
  const end = updatedSec();
  const today = dayIndex(end);
  const start = dayStart(today - DAYS + 1);
  const stepS = st.step * 3600;
  frames = [];
  for (let t0 = start; t0 < end; t0 += stepS) frames.push({ t0, t1: t0 + stepS, partial: t0 + stepS > end, rows: [] });
  if (st.frame >= frames.length) st.frame = frames.length - 1;

  const confOk = { all: () => true, nh: (c) => c !== 'l', h: (c) => c === 'h' }[st.conf];
  rows = D.all.filter((r) => r.th === 1 && r.t >= start && r.t <= end && st.sensors.has(r.s) && confOk(r.c)
    && (!st.province || r.p === st.province));
  rows.forEach((r) => frames[Math.floor((r.t - start) / stepS)].rows.push(r));

  // a fire can start before the first frame: use its true first detection to tell new from continuing
  const born = new Map();
  for (const r of D.all) if (r.e) born.set(r.e, Math.min(born.get(r.e) ?? Infinity, r.t));
  const groups = new Map();
  for (const r of rows) if (r.e) { if (!groups.has(r.e)) groups.set(r.e, []); groups.get(r.e).push(r); }
  events = [...groups.entries()].map(([id, m]) => {
    const ts = m.map((r) => r.t);
    const most = (key) => [...countBy(m, key).entries()].sort((a, b) => b[1] - a[1])[0][0];
    const first = Math.min(...ts), last = Math.max(...ts);
    const avg = (key) => m.reduce((s, r) => s + r[key], 0) / m.length;
    const days = new Set(ts.map(dayIndex)).size, lc = most('lc');
    return {
      id, rows: m, n: m.length, first, last, born: born.get(id),
      days, industry: lc === BUILT_CLASS && days >= INDUSTRY_DAYS,
      frames: new Set(ts.map((x) => Math.floor((x - start) / stepS))),
      lat: avg('lat'), lon: avg('lon'), frp: Math.max(...m.map((r) => r.frp)),
      p: most('p'), d: most('d'), lc, active: end - last <= DAY,
    };
  }).sort((a, b) => b.n - a.n || b.frp - a.frp);
}

const selRows = () => (st.frame < 0 ? rows : frames[st.frame].rows);
const selEvents = () => (st.frame < 0 ? events : events.filter((e) => e.frames.has(st.frame)));

function recompute() { stop(); compute(); render(); }

function render() {
  if (!D || !frames.length) return;
  $('histRange').textContent = `${fmtDay(frames[0].t0)} – ${fmtDay(frames[frames.length - 1].t0)} · ${t('dateLocal')}`;
  renderSensors();
  renderKpis();
  renderCharts();
  renderFrame();
}

// everything that follows the selected period
function renderFrame() {
  renderTimeline();
  renderSelection();
  markFrame();
  renderEvents();
  drawMap();
  renderLegend();
}

// ---------------------------------------------------------------- player
function setFrame(i, keepPlaying = false) {
  if (!keepPlaying) stop();
  st.frame = Math.max(-1, Math.min(frames.length - 1, i));
  popup?.remove();
  renderFrame();
}
function stop() {
  clearInterval(st.timer);
  st.timer = null;
  playIcon();
}
function togglePlay() {
  if (st.timer) { stop(); return; }
  const last = () => st.frame === frames.length - 1;
  setFrame(st.frame < 0 || last() ? 0 : st.frame, true);
  st.loop = 1;
  st.timer = setInterval(() => {
    if (last()) { st.loop++; playIcon(); }
    setFrame(last() ? 0 : st.frame + 1, true);
    if (last() && st.loop >= PLAY_LOOPS) stop(); // finish on the newest period
  }, FRAME_MS);
  playIcon();
}
function playIcon() {
  const b = $('histPlay');
  b.innerHTML = st.timer
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="solid" d="M8 5l11 7-11 7z"/></svg>';
  b.setAttribute('aria-label', st.timer ? t('hPause') : t('hPlay'));
  b.title = st.timer ? t('hPause') : t('hPlay');
  $('histLoop').textContent = st.timer ? `${t('hLoop')} ${st.loop}/${PLAY_LOOPS}` : '';
}

function renderTimeline() {
  $('histLabel').textContent = frameLabel(st.frame);
  $('histAllBtn').classList.toggle('active', st.frame < 0);
  const el = $('histTimeline');
  const W = Math.max(280, el.clientWidth), H = 104, top = 20, bottom = 34;
  const bw = W / frames.length, ih = H - top - bottom;
  const max = Math.max(1, ...frames.map((f) => f.rows.length));
  let svg = `<svg width="${W}" height="${H}" aria-hidden="true">`;
  if (st.frame >= 0) svg += `<rect class="tl-on" x="${st.frame * bw + 1}" y="0" width="${bw - 2}" height="${H}" rx="8"/>`;
  frames.forEach((f, i) => {
    const n = f.rows.length, h = (n / max) * ih, w = Math.min(bw - 4, 72), x = i * bw + (bw - w) / 2;
    const on = i === st.frame;
    svg += `<g class="tl-bar${st.frame >= 0 && !on ? ' dim' : ''}${f.partial ? ' partial' : ''}">${roundTopRect(x, top + ih - h, w, h, 4, '#d7301f')}</g>`;
    svg += `<text class="tl-val" x="${i * bw + bw / 2}" y="${top + ih - h - 5}" text-anchor="middle">${fmtNum(n)}</text>`;
    if (st.step === 24) {
      svg += `<text class="axis" x="${i * bw + bw / 2}" y="${H - 18}" text-anchor="middle">${esc(fmtDay(f.t0))}</text>`;
      if (f.partial) svg += `<text class="axis" x="${i * bw + bw / 2}" y="${H - 5}" text-anchor="middle">${t('hToday')}</text>`;
    } else {
      if (bw > 38) svg += `<text class="axis" x="${i * bw + bw / 2}" y="${H - 18}" text-anchor="middle">${halfLabel(f)}</text>`;
      if (i % 2 === 0) svg += `<text class="axis strong" x="${i * bw + (frames[i + 1] ? bw : bw / 2)}" y="${H - 5}" text-anchor="middle">${esc(fmtDay(f.t0))}</text>`;
    }
  });
  svg += `<line class="baseline" x1="0" x2="${W}" y1="${top + ih}" y2="${top + ih}"/>`;
  frames.forEach((f, i) => { svg += `<rect class="tl-hit" data-i="${i}" x="${i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/>`; });
  el.innerHTML = `${svg}</svg>`;
  el.setAttribute('aria-valuemin', 0);
  el.setAttribute('aria-valuemax', frames.length);
  el.setAttribute('aria-valuenow', st.frame + 1);
  el.setAttribute('aria-valuetext', `${frameLabel(st.frame)}: ${fmtNum(selRows().length)} ${t('hotspots')}`);
}

// ---------------------------------------------------------------- dashboard
function renderKpis() {
  const byDay = countBy(rows.map((r) => ({ d: dayIndex(r.t) })), 'd');
  const peak = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const longest = events.filter((e) => !e.industry).sort((a, b) => b.days - a.days || b.n - a.n)[0];
  const tiles = [
    { k: 'hKTotal', v: fmtNum(rows.length), s: `${pct(rows.filter((r) => r.lc === FOREST_CLASS).length, rows.length)} ${t('kForest').toLowerCase()}`, hero: true },
    { k: 'hKEvents', v: fmtNum(events.length), s: `${fmtNum(events.filter((e) => e.active).length)} ${t('hActive24')}` },
    { k: 'hKPeak', v: peak ? fmtDay(dayStart(peak[0])) : '–', s: peak ? `${fmtNum(peak[1])} ${t('hotspots')}` : '' },
    { k: 'hKLongest', v: longest ? `${longest.days} ${t(longest.days === 1 ? 'hDay' : 'hDays')}` : '–', s: longest ? `${nm(longest.d)}, ${nm(longest.p)}` : '' },
  ];
  $('histKpis').innerHTML = tiles.map((x) => `<div class="kpi${x.hero ? ' hero' : ''}"><div class="kpi-label">${t(x.k)}</div>
    <div class="kpi-value">${esc(x.v)}</div><div class="kpi-sub" title="${esc(x.s)}">${esc(x.s)}</div></div>`).join('');
}

function renderSelection() {
  const s = selRows(), ev = selEvents();
  $('histSelTitle').textContent = frameLabel(st.frame);
  // compare with the same part of the previous day: day and night passes are not comparable
  let delta = '';
  if (st.frame >= 0) {
    const back = 24 / st.step, f = frames[st.frame], prev = frames[st.frame - back];
    if (f.partial) delta = t('hNotFinished');
    else if (prev) {
      const diff = f.rows.length - prev.rows.length;
      delta = `${diff > 0 ? '▲ +' : diff < 0 ? '▼ −' : '± '}${fmtNum(Math.abs(diff))} ${t('hVsPrev')}`;
    }
  }
  const forest = s.filter((r) => r.lc === FOREST_CLASS).length;
  const high = s.filter((r) => r.c === 'h').length;
  const frp = s.reduce((m, r) => Math.max(m, r.frp), 0);
  $('histSel').innerHTML = `
    <div class="sel-main"><b>${fmtNum(s.length)}</b> ${t('hotspots')}<span>${esc(delta)}</span></div>
    <dl class="sel-list">
      <div><dt>${t('hKEvents')}</dt><dd>${fmtNum(ev.length)}</dd></div>
      <div><dt>${t('kForest')}</dt><dd>${fmtNum(forest)} (${pct(forest, s.length)})</dd></div>
      <div><dt>${t('kHigh')}</dt><dd>${fmtNum(high)}</dd></div>
      <div><dt>${t('kFrp')}</dt><dd>${s.length ? `${fmtNum(Math.round(frp))} MW` : '–'}</dd></div>
    </dl>`;
  const key = st.province ? 'd' : 'p';
  $('histRankTitle').textContent = t(st.province ? 'chartDistrict' : 'chartProvince');
  const items = [...countBy(s.filter((r) => r[key]), key).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([k, v]) => ({ key: k, value: v, label: nm(k) }));
  barList($('histRank'), items, s.length, { onClick: st.province ? null : selectProvince });
}

function renderCharts() {
  renderMatrix();
  stackChart($('histLand'), $('histLandLegend'), LAND, frames.map((f) =>
    Object.fromEntries(LAND.map((l) => [l.key, f.rows.filter((r) => l.has(r.lc)).length]))));
  stackChart($('histEv'), $('histEvLegend'), EVENT_SERIES, frames.map((f, i) => {
    const on = events.filter((e) => e.frames.has(i));
    const fresh = on.filter((e) => e.born >= f.t0).length;
    return { fresh, cont: on.length - fresh };
  }));
}

function renderMatrix() {
  const key = st.province ? 'd' : 'p';
  const top = [...countBy(rows.filter((r) => r[key]), key).entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  $('histMatrixTitle').textContent = t(st.province ? 'hMatrixDist' : 'hMatrixProv');
  const el = $('histMatrix');
  if (!top.length) { el.innerHTML = `<p class="empty">${t('noData')}</p>`; return; }
  const step = (n) => CHORO_BREAKS.filter((b) => n >= b).length - 1;
  const cell = (code, f, i) => {
    const n = f.rows.reduce((s, r) => s + (r[key] === code), 0), k = step(n);
    return `<td data-i="${i}"><button data-i="${i}" data-code="${code}" data-n="${n}" tabindex="-1" class="${k >= 3 ? 'inv' : ''}"
      style="background:${n ? CHORO_COLORS[k] : '#f3f4f6'}">${n || ''}</button></td>`;
  };
  const heads = st.step === 24
    ? `<tr><th></th>${frames.map((f, i) => `<th data-i="${i}">${esc(fmtDay(f.t0))}</th>`).join('')}<th class="num">${t('hSum')}</th></tr>`
    : `<tr><th></th>${frames.filter((_, i) => i % 2 === 0).map((f, j) => `<th colspan="${frames[j * 2 + 1] ? 2 : 1}">${esc(fmtDay(f.t0))}</th>`).join('')}<th class="num">${t('hSum')}</th></tr>
       <tr class="half"><th></th>${frames.map((f, i) => `<th data-i="${i}" title="${halfLabel(f)}">${halfLabel(f).slice(0, 2)}:00</th>`).join('')}<th></th></tr>`;
  el.innerHTML = `<table class="matrix${st.step === 12 ? ' dense' : ''}"><thead>${heads}</thead><tbody>${top.map(([code, total]) =>
    `<tr><th scope="row">${st.province ? esc(nm(code)) : `<button class="link" data-p="${code}">${esc(nm(code))}</button>`}</th>
     ${frames.map((f, i) => cell(code, f, i)).join('')}<td class="num">${fmtNum(total)}</td></tr>`).join('')}</tbody></table>`;
}

// stacked columns, one per period
function stackChart(el, legendEl, series, data) {
  legendEl.innerHTML = series.map((s) => `<span class="lg-item"><i style="background:${s.color}"></i>${t(s.label)}</span>`).join('');
  const W = Math.max(260, el.clientWidth), H = 250, m = { t: 10, r: 4, b: 24, l: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b, bw = iw / frames.length;
  const totals = data.map((d) => series.reduce((s, x) => s + d[x.key], 0));
  const max = Math.max(4, ...totals);
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  const tick = [1, 2, 2.5, 5, 10].map((f) => f * unit).find((v) => v * 4 >= max && Number.isInteger(v)) || 10 * unit;
  const nice = tick * 4, y = (v) => m.t + ih - (v / nice) * ih;
  let svg = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(series.map((s) => t(s.label)).join(', '))}">`;
  for (let k = 0; k <= 4; k++) {
    svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(tick * k)}" y2="${y(tick * k)}"/>
      <text class="axis" x="${m.l - 6}" y="${y(tick * k) + 3}" text-anchor="end">${fmtNum(tick * k)}</text>`;
  }
  const w = Math.min(bw - 3, 34);
  data.forEach((d, i) => {
    const x = m.l + i * bw + (bw - w) / 2;
    const segs = series.filter((s) => d[s.key]);
    let acc = 0;
    svg += `<g class="col" data-i="${i}">`;
    segs.forEach((s, j) => {
      const y1 = y(acc + d[s.key]), y0 = y(acc) - (j ? 2 : 0), h = Math.max(0.5, y0 - y1);
      svg += j === segs.length - 1 ? roundTopRect(x, y1, w, h, Math.min(3, w / 2), s.color)
        : `<rect x="${x}" y="${y1}" width="${w}" height="${h}" fill="${s.color}"/>`;
      acc += d[s.key];
    });
    svg += '</g>';
    const every = st.step === 24 ? (bw < 38 ? 2 : 1) : (bw * 2 < 38 ? 4 : 2);
    if (i % every === 0) svg += `<text class="axis" x="${m.l + (st.step === 24 ? i + 0.5 : Math.min(i + 1, frames.length - 0.5)) * bw}" y="${H - 8}" text-anchor="middle">${esc(fmtDay(frames[i].t0))}</text>`;
  });
  svg += `<line class="baseline" x1="${m.l}" x2="${W - m.r}" y1="${m.t + ih}" y2="${m.t + ih}"/>`;
  data.forEach((_, i) => { svg += `<rect class="hit" data-i="${i}" x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent"/>`; });
  el.innerHTML = `${svg}</svg>`;
  el.querySelectorAll('.hit').forEach((h) => {
    const i = Number(h.dataset.i);
    h.addEventListener('mousemove', (ev) => showTip(`<div class="tt-title">${esc(frameLabel(i))}</div>${series.map((s) =>
      `<div class="tt-row"><i style="background:${s.color}"></i>${t(s.label)}<b>${fmtNum(data[i][s.key])}</b></div>`).join('')}
      <div class="tt-row total">${t('hSum')}<b>${fmtNum(totals[i])}</b></div>`, ev));
    h.addEventListener('mouseleave', hideTip);
    h.addEventListener('click', () => { hideTip(); setFrame(i); });
  });
}

// highlight the selected period in the matrix and the two column charts
function markFrame() {
  document.querySelectorAll('#histMatrix [data-i]').forEach((c) => c.classList.toggle('on', Number(c.dataset.i) === st.frame));
  document.querySelectorAll('#history .col').forEach((c) => c.classList.toggle('dim', st.frame >= 0 && Number(c.dataset.i) !== st.frame));
}

function statusTag(e) {
  return `<span class="tag ${e.active ? 'active' : ''}">${t(e.active ? 'hActive' : 'hQuiet')}</span>${
    e.industry ? ` <span class="tag industry">${t('hIndustry')}</span>` : ''}`;
}

function renderEvents() {
  const list = selEvents();
  $('histEvCount').textContent = `${Math.min(10, list.length)} ${t('of')} ${fmtNum(list.length)}`;
  const tbl = $('histEvents');
  if (!list.length) { tbl.innerHTML = `<tbody><tr><td class="empty">${t('noData')}</td></tr></tbody>`; return; }
  tbl.innerHTML = `<thead><tr><th>#</th><th>${t('hPlace')}</th><th>${t('hActivity')}</th><th>${t('hFirst')}</th><th>${t('hLast')}</th>
      <th class="num">${t('hDetections')}</th><th class="num">${t('hMaxFrp')}</th><th>${t('landuse')}</th><th>${t('hStatus')}</th></tr></thead>
    <tbody>${list.slice(0, 10).map((e, i) => `<tr tabindex="0" data-id="${e.id}"><td>${i + 1}</td><td>${esc(nm(e.d))}, ${esc(nm(e.p))}</td>
      <td><span class="strip" title="${e.days} ${t(e.days === 1 ? 'hDay' : 'hDays')}">${frames.map((_, k) => `<i class="${e.frames.has(k) ? 'on' : ''}"></i>`).join('')}</span></td>
      <td>${esc(fmtTime(e.first))}</td><td>${esc(fmtTime(e.last))}</td><td class="num">${fmtNum(e.n)}</td><td class="num">${fmtNum(Math.round(e.frp * 10) / 10)}</td>
      <td><i class="sw" style="background:${(LANDCOVER[e.lc] || LANDCOVER[0]).color}"></i>${esc((LANDCOVER[e.lc] || LANDCOVER[0])[getLang()])}</td>
      <td>${statusTag(e)}</td></tr>`).join('')}</tbody>`;
}

// ---------------------------------------------------------------- map
function initMap() {
  if (map) return;
  const bms = BASEMAPS.filter((b) => ['light', 'satellite'].includes(b.id));
  const sources = {
    prov: { type: 'geojson', data: D?.prov || EMPTY, attribution: 'Boundaries © OCHA COD-AB' },
    ghost: { type: 'geojson', data: EMPTY },
    pts: { type: 'geojson', data: EMPTY, attribution: 'Hotspots: <a href="https://firms.modaps.eosdis.nasa.gov">NASA FIRMS</a>' },
    cells: { type: 'geojson', data: EMPTY },
    events: { type: 'geojson', data: EMPTY },
  };
  const vis = (on) => ({ visibility: on ? 'visible' : 'none' });
  bms.forEach((b) => {
    sources[`bm-${b.id}`] = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom || 19, attribution: b.attribution };
    sources[`ref-${b.id}`] = { type: 'raster', tiles: b.ref, tileSize: 256, maxzoom: b.maxzoom || 19 };
  });
  const days = ['step', ['get', 'days'], DAY_COLORS[0], ...DAY_BREAKS.slice(1).flatMap((b, i) => [b, DAY_COLORS[i + 1]])];
  const radius = (k) => ['interpolate', ['linear'], ['zoom'], 5, 2.4 * k, 9, 5 * k, 13, 9 * k];
  const layers = [
    ...bms.map((b) => ({ id: `bm-${b.id}`, type: 'raster', source: `bm-${b.id}`, layout: vis(b.id === st.basemap) })),
    { id: 'cells', type: 'fill', source: 'cells', paint: { 'fill-color': days, 'fill-opacity': 0.85, 'fill-outline-color': '#ffffff' } },
    { id: 'prov-casing', type: 'line', source: 'prov', paint: { 'line-color': '#fff', 'line-width': 1.8, 'line-opacity': 0.5 } },
    { id: 'prov', type: 'line', source: 'prov', paint: { 'line-color': '#59606b', 'line-width': 0.7 } },
    { id: 'prov-sel', type: 'line', source: 'prov', filter: ['==', ['get', 'pcode'], ''], paint: { 'line-color': '#111827', 'line-width': 2.5 } },
    ...bms.map((b) => ({ id: `ref-${b.id}`, type: 'raster', source: `ref-${b.id}`, layout: vis(b.id === st.basemap) })),
    { id: 'ghost', type: 'circle', source: 'ghost', paint: { 'circle-radius': radius(0.6), 'circle-color': '#7b828d', 'circle-opacity': 0.4 } },
    { id: 'pts', type: 'circle', source: 'pts', paint: { 'circle-radius': radius(1), 'circle-color': ['get', 'col'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 0.7 } },
    { id: 'events', type: 'circle', source: 'events', paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, ['*', 1.9, ['sqrt', ['get', 'n']]], 10, ['*', 5, ['sqrt', ['get', 'n']]]],
      'circle-color': days, 'circle-opacity': 0.85, 'circle-stroke-color': '#7f1d1d', 'circle-stroke-width': 1 } },
  ];
  map = new maplibregl.Map({
    container: 'histMap', style: { version: 8, sources, layers }, bounds: TH_BOUNDS, fitBoundsOptions: { padding: 16 },
    maxZoom: 17, attributionControl: { compact: true },
    cooperativeGestures: true, // the page scrolls over this map, so zooming needs Ctrl/Cmd or two fingers
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': 'กด Ctrl ค้างแล้วเลื่อนเพื่อซูม · Use Ctrl + scroll to zoom',
      'CooperativeGesturesHandler.MacHelpText': 'กด ⌘ ค้างแล้วเลื่อนเพื่อซูม · Use ⌘ + scroll to zoom',
      'CooperativeGesturesHandler.MobileHelpText': 'ใช้สองนิ้วเลื่อนแผนที่ · Use two fingers to move the map',
    },
  });
  window.historyMap = map; // for debugging, like window.hotspotMap
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.FullscreenControl(), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
  popup = new maplibregl.Popup({ maxWidth: '300px', offset: 8 });
  map.once('style.load', () => { mapReady = true; bindMap(); selectOutline(); drawMap(); fitSelection(); });
  map.once('load', () => document.querySelector('#histMap .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
}

// occurrence cells get finer as you zoom in
const cellSize = () => { const z = map ? map.getZoom() : 5; return z < 6.8 ? 0.2 : z < 9 ? 0.1 : 0.02; };
let drawnCell = 0;

function drawMap() {
  if (!mapReady) return;
  const point = (r, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] }, properties: props });
  const set = (id, features) => map.getSource(id).setData({ type: 'FeatureCollection', features });
  const today = dayIndex(updatedSec());
  const recent = (r) => { const a = today - dayIndex(r.t); return RECENT[a === 0 ? 0 : a === 1 ? 1 : a <= 3 ? 2 : 3][1]; };
  const upTo = st.frame < 0 ? rows : frames.slice(0, st.frame + 1).flatMap((f) => f.rows);

  const pts = st.mode === 'points';
  set('ghost', pts && st.frame > 0 ? frames.slice(0, st.frame).flatMap((f) => f.rows).map((r) => point(r, {})) : []);
  set('pts', pts ? selRows().map((r) => point(r, { ...r, col: st.frame < 0 ? recent(r) : '#d7301f' })) : []);

  let cells = [];
  if (st.mode === 'freq') {
    const s = drawnCell = cellSize(), grid = new Map();
    for (const r of upTo) {
      const k = `${Math.floor(r.lon / s)},${Math.floor(r.lat / s)}`;
      if (!grid.has(k)) grid.set(k, { n: 0, d: new Set(), dist: r.d, p: r.p });
      const g = grid.get(k); g.n++; g.d.add(dayIndex(r.t));
    }
    cells = [...grid.entries()].map(([k, g]) => {
      const [x, y] = k.split(',').map((v) => v * s);
      return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] },
        properties: { days: g.d.size, n: g.n, d: g.dist, p: g.p } };
    });
  }
  set('cells', cells);
  // largest first, so small events stay clickable on top
  set('events', st.mode === 'events' ? selEvents().map((e) => point(e, { id: e.id, n: e.n, days: e.days })) : []);
}

function eventHtml(e) {
  const lc = LANDCOVER[e.lc] || LANDCOVER[0];
  return `<div class="pop"><div class="pop-head"><i class="dot" style="background:${dayColor(e.days)}"></i><b>${t('hEvent')}</b> ${statusTag(e)}</div>
    <div class="pop-place">${esc(nm(e.d))}, ${esc(nm(e.p))}</div>
    <span class="strip wide">${frames.map((_, k) => `<i class="${e.frames.has(k) ? 'on' : ''}"></i>`).join('')}</span>
    <table><tr><th>${t('hFirst')}</th><td>${esc(fmtTime(e.first))}</td></tr><tr><th>${t('hLast')}</th><td>${esc(fmtTime(e.last))}</td></tr>
    <tr><th>${t('hSeenOn')}</th><td>${e.days} ${t(e.days === 1 ? 'hDay' : 'hDays')}</td></tr>
    <tr><th>${t('hDetections')}</th><td>${fmtNum(e.n)}</td></tr><tr><th>${t('hMaxFrp')}</th><td>${fmtNum(e.frp)}</td></tr>
    <tr><th>${t('landuse')}</th><td><i class="sw" style="background:${lc.color}"></i>${esc(lc[getLang()])}</td></tr></table></div>`;
}

function bindMap() {
  map.on('click', 'events', (ev) => {
    const e = events.find((x) => x.id === ev.features[ev.features.length - 1].properties.id);
    if (e) popup.setLngLat([e.lon, e.lat]).setHTML(eventHtml(e)).addTo(map);
  });
  map.on('click', 'pts', (ev) => {
    const r = ev.features[0].properties;
    popup.setLngLat(ev.features[0].geometry.coordinates).setHTML(`<div class="pop"><div class="pop-head"><i class="dot" style="background:${SENSORS[r.s].color}"></i><b>${SENSORS[r.s].label}</b></div>
      <div class="pop-place">${esc(nm(r.d))}, ${esc(nm(r.p))}</div><table><tr><th>${t('time')}</th><td>${esc(fmtTime(r.t))}</td></tr>
      <tr><th>${t('frp')}</th><td>${fmtNum(r.frp)}</td></tr><tr><th>${t('landuse')}</th><td>${esc((LANDCOVER[r.lc] || LANDCOVER[0])[getLang()])}</td></tr></table></div>`).addTo(map);
  });
  map.on('click', 'cells', (ev) => {
    const c = ev.features[0].properties;
    popup.setLngLat(ev.lngLat).setHTML(`<div class="pop"><div class="pop-head"><i class="dot" style="background:${dayColor(c.days)}"></i><b>${c.days} ${t(c.days === 1 ? 'hDay' : 'hDays')}</b></div>
      <div class="pop-place">${t('hNear')} ${esc(nm(c.d))}, ${esc(nm(c.p))}</div>${fmtNum(c.n)} ${t('hotspots')}</div>`).addTo(map);
  });
  ['events', 'pts', 'cells'].forEach((id) => {
    map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  });
  map.on('zoomend', () => { if (st.mode === 'freq' && cellSize() !== drawnCell) { drawMap(); renderLegend(); } });
}

function renderLegend() {
  const item = (color, label, cls = 'circle') => `<span><i class="${cls}" style="background:${color}"></i>${esc(label)}</span>`;
  let title, body;
  if (st.mode === 'points') {
    title = t(st.frame < 0 ? 'hLegWhen' : 'hLegPoints');
    body = st.frame < 0 ? RECENT.map(([k, c]) => item(c, t(k))).join('')
      : item('#d7301f', t('hThisPeriod')) + (st.frame > 0 ? item('#a7acb3', t('hEarlier')) : '');
  } else {
    const freq = st.mode === 'freq';
    title = freq ? `${t('hLegFreq')} (${t('hCell')} ~${Math.round(cellSize() * 111)} ${t('hKm')})` : t('hLegEvents');
    body = DAY_COLORS.map((c, i) => item(c, DAY_LABELS[i], freq ? 'sq' : 'circle')).join('');
  }
  $('histLegend').innerHTML = `<div class="lg-title">${title}</div><div class="lg-ramp">${body}</div>
    ${st.mode === 'events' ? `<div class="lg-note">${t('hLegSize')}</div>` : ''}
    ${st.mode === 'freq' && st.frame >= 0 ? `<div class="lg-note">${t('hCumulative')}</div>` : ''}`;
}

const selectOutline = () => { if (mapReady) map.setFilter('prov-sel', ['==', ['get', 'pcode'], st.province]); };
function fitSelection() {
  if (!mapReady) return;
  const f = st.province && D.prov.features.find((x) => x.properties.pcode === st.province);
  const b = f ? JSON.parse(f.properties.bbox) : TH_BOUNDS.flat();
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: f ? 30 : 16, maxZoom: 11 });
}

function selectProvince(code) {
  st.province = code;
  $('histProvince').value = code;
  popup?.remove();
  recompute();
  selectOutline();
  fitSelection();
}

// ---------------------------------------------------------------- controls
function fillProvinces() {
  const L = getLang();
  const opts = D.prov.features.map((f) => f.properties.pcode).sort((a, b) => nm(a).localeCompare(nm(b), L));
  $('histProvince').innerHTML = `<option value="">${t('allThailand')}</option>${opts.map((p) => `<option value="${p}">${esc(nm(p))}</option>`).join('')}`;
  $('histProvince').value = st.province;
}

function renderSensors() {
  $('histSensors').innerHTML = SENSOR_ORDER.map((s) => `<button class="chip${st.sensors.has(s) ? ' on' : ''}" data-s="${s}" aria-pressed="${st.sensors.has(s)}">
    <i style="background:${SENSORS[s].color}"></i>${SENSORS[s].short}</button>`).join('');
}

function seg(id, cb) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    cb(b.dataset.v);
  });
}

function eventsCsv() {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const iso = (x) => new Date((x + TZ) * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const head = ['first_seen_th', 'last_seen_th', 'days_seen', 'detections', 'max_frp_mw', 'latitude', 'longitude', 'province', 'district', 'landcover', 'seen_last_24h', 'possible_factory'];
  return `\ufeff${[head.join(','), ...selEvents().map((e) => [iso(e.first), iso(e.last), e.days, e.n, e.frp, e.lat.toFixed(5), e.lon.toFixed(5),
    D.names[e.p]?.[1], D.names[e.d]?.[1], (LANDCOVER[e.lc] || LANDCOVER[0]).en, e.active ? 'yes' : 'no', e.industry ? 'yes' : 'no'].map(q).join(','))].join('\n')}`;
}
const fileTag = () => `${st.province || 'TH'}_${new Date(frames[0].t0 * 1000 + TZ * 1000).toISOString().slice(0, 10)}_7d.csv`;

export function initHistory() {
  playIcon();
  seg('histStep', (v) => { st.step = Number(v); st.frame = -1; recompute(); });
  seg('histMode', (v) => { st.mode = v; popup?.remove(); drawMap(); renderLegend(); });
  seg('histBase', (v) => {
    st.basemap = v;
    if (mapReady) ['light', 'satellite'].forEach((b) => ['bm', 'ref'].forEach((k) => map.setLayoutProperty(`${k}-${b}`, 'visibility', b === v ? 'visible' : 'none')));
  });
  $('histProvince').addEventListener('change', (e) => selectProvince(e.target.value));
  $('histConf').addEventListener('change', (e) => { st.conf = e.target.value; recompute(); });
  $('histSensors').addEventListener('click', (e) => {
    const s = e.target.closest('button')?.dataset.s;
    if (!s) return;
    if (st.sensors.has(s)) st.sensors.delete(s); else st.sensors.add(s);
    recompute();
    $('histSensors').querySelector(`[data-s="${s}"]`).focus();
  });
  $('histPlay').addEventListener('click', togglePlay);
  $('histPrev').addEventListener('click', () => setFrame(st.frame < 0 ? frames.length - 1 : Math.max(0, st.frame - 1)));
  $('histNext').addEventListener('click', () => setFrame(st.frame + 1));
  $('histAllBtn').addEventListener('click', () => setFrame(-1));
  const tl = $('histTimeline');
  tl.addEventListener('click', (e) => { const i = e.target.dataset.i; if (i !== undefined) setFrame(Number(i)); });
  tl.addEventListener('keydown', (e) => {
    const to = { ArrowRight: st.frame + 1, ArrowLeft: st.frame - 1, Home: 0, End: frames.length - 1, Escape: -1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setFrame(to); }
  });

  const mx = $('histMatrix');
  mx.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    hideTip();
    if (b.dataset.p) selectProvince(b.dataset.p); else setFrame(Number(b.dataset.i));
  });
  mx.addEventListener('mousemove', (e) => {
    const b = e.target.closest('button[data-n]');
    if (b) showTip(`<div class="tt-title">${esc(nm(b.dataset.code))}</div><div class="tt-row">${esc(frameLabel(Number(b.dataset.i)))}<b>${fmtNum(Number(b.dataset.n))}</b></div>`, e);
    else hideTip();
  });
  mx.addEventListener('mouseleave', hideTip);

  const openEvent = (e) => {
    const ev = events.find((x) => x.id === Number(e.target.closest('tr[data-id]')?.dataset.id));
    if (!ev) return;
    $('histMapCard').scrollIntoView({ block: 'start' });
    initMap();
    if (st.mode !== 'events') $('histMode').querySelector('[data-v=events]').click();
    const go = () => { map.flyTo({ center: [ev.lon, ev.lat], zoom: 11, speed: 1.8, offset: [0, -130] }); popup.setLngLat([ev.lon, ev.lat]).setHTML(eventHtml(ev)).addTo(map); };
    if (mapReady) go(); else map.once('style.load', go);
  };
  $('histEvents').addEventListener('click', openEvent);
  $('histEvents').addEventListener('keydown', (e) => { if (e.key === 'Enter') openEvent(e); });
  $('histCsvEvents').addEventListener('click', () => saveCsv(eventsCsv(), `fire_events_${fileTag()}`));
  $('histCsvRows').addEventListener('click', () => saveCsv(toCsv(rows, D.names), `hotspots_${fileTag()}`));

  // create the second map only when the section is scrolled into view
  new IntersectionObserver((en, ob) => { if (en[0].isIntersecting) { ob.disconnect(); initMap(); } }).observe($('histMap'));
  let timer, width = 0;
  new ResizeObserver(([e]) => {
    if (Math.abs(e.contentRect.width - width) < 2) return;
    width = e.contentRect.width;
    clearTimeout(timer);
    timer = setTimeout(() => { if (D) { renderCharts(); renderTimeline(); markFrame(); } }, 150);
  }).observe($('history'));
}
