// Dashboard: KPI tiles, time chart, bar lists, top table. Plain SVG/HTML, no chart library.
import { t, getLang, fmtNum, fmtTime } from './i18n.js';
import { NAMES, nameOf, fullNameOf, childLevel } from './area.js';
import { SENSORS, SENSOR_ORDER, LANDCOVER, FOREST_CLASS } from './config.js';

const $ = (id) => document.getElementById(id);
const tip = $('tooltip');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function showTip(html, ev) {
  tip.innerHTML = html;
  tip.hidden = false;
  const pad = 14, r = tip.getBoundingClientRect();
  let x = ev.clientX + pad, y = ev.clientY + pad;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - pad;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - pad;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}
export const hideTip = () => { tip.hidden = true; };

// texts for each level an area is broken down by
const LEVEL = {
  p: { kpi: 'kProv', chart: 'chartProvince', column: 'province' },
  d: { kpi: 'kDist', chart: 'chartDistrict', column: 'district' },
  sd: { kpi: 'kSub', chart: 'chartSub', column: 'subdistrict' },
};
export const rankTitle = (area) => t(LEVEL[childLevel(area)].chart);
/** Downloads need a chosen area: enable the buttons and explain why they are off. */
export function csvState(buttons, hint, area) {
  buttons.forEach((b) => { b.disabled = !area; });
  hint.textContent = area ? `${t('csvFor')} ${fullNameOf(area)}` : t('csvHint');
}
/** Area part of a file name, e.g. THA.039.001_Mueang-Chiang-Mai */
export const areaFile = (area) => `${area}_${(NAMES[area]?.[0] || '').replace(/[^\w]+/g, '-')}`;

function kpis(rows, ctx) {
  const forest = rows.filter((r) => r.lc === FOREST_CLASS).length;
  const high = rows.filter((r) => r.c === 'h').length;
  const areaKey = childLevel(ctx.area);
  const areas = new Set(rows.map((r) => r[areaKey]).filter(Boolean)).size;
  const maxFrp = rows.reduce((m, r) => Math.max(m, r.frp), 0);
  const pct = (n) => (rows.length ? `${Math.round((n / rows.length) * 100)}%` : '–');
  const tiles = [
    { k: 'kTotal', v: fmtNum(rows.length), s: t('hotspots'), hero: true },
    { k: 'kForest', v: fmtNum(forest), s: `${pct(forest)} ${t('share')}` },
    { k: 'kHigh', v: fmtNum(high), s: `${pct(high)} ${t('share')}` },
    { k: LEVEL[areaKey].kpi, v: fmtNum(areas), s: `${t('kFrp')} ${maxFrp ? fmtNum(Math.round(maxFrp)) : '–'} MW` },
  ];
  $('kpis').innerHTML = tiles.map((x) => `
    <div class="kpi${x.hero ? ' hero' : ''}">
      <div class="kpi-label">${t(x.k)}</div>
      <div class="kpi-value">${x.v}</div>
      <div class="kpi-sub">${esc(x.s)}</div>
    </div>`).join('');
}

function timeChart(rows, ctx) {
  const el = $('chartTime');
  const binH = ctx.hours <= 24 ? 1 : 3;
  const nBins = Math.round(ctx.hours / binH);
  const binS = binH * 3600;
  const end = Math.ceil(ctx.nowSec / 3600) * 3600; // next full hour
  const start = end - nBins * binS;
  const sensors = SENSOR_ORDER.filter((s) => ctx.sensors.includes(s));
  const bins = Array.from({ length: nBins }, (_, i) => ({ t0: start + i * binS, total: 0, by: {} }));
  for (const r of rows) {
    const i = Math.floor((r.t - start) / binS);
    if (i < 0 || i >= nBins) continue;
    bins[i].total++;
    bins[i].by[r.s] = (bins[i].by[r.s] || 0) + 1;
  }
  $('timeHint').textContent = binH === 1 ? t('perHour') : t('per3h');
  $('timeLegend').innerHTML = sensors.map((s) =>
    `<span class="lg-item"><i style="background:${SENSORS[s].color}"></i>${SENSORS[s].short}</span>`).join('');

  const W = Math.max(260, el.clientWidth || 320), H = 150;
  const m = { t: 10, r: 6, b: 24, l: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const max = Math.max(1, ...bins.map((b) => b.total));
  const nice = niceMax(max);
  const y = (v) => m.t + ih - (v / nice) * ih;
  const bw = iw / nBins;
  const gap = Math.min(2, bw * 0.2);
  let svg = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(t('chartTime'))}">`;
  for (let k = 0; k <= 4; k++) {
    const v = (nice / 4) * k, yy = y(v);
    svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/>`;
    svg += `<text class="axis" x="${m.l - 6}" y="${yy + 3}" text-anchor="end">${fmtNum(v)}</text>`;
  }
  bins.forEach((b, i) => {
    const x = m.l + i * bw + gap / 2, w = Math.max(1, bw - gap);
    let acc = 0;
    const segs = sensors.filter((s) => b.by[s]);
    segs.forEach((s, j) => {
      const v = b.by[s];
      const y1 = y(acc + v), y0 = y(acc);
      const top = j === segs.length - 1;
      const h = Math.max(0, y0 - y1 - (top ? 0 : 1.5));
      svg += top ? roundTopRect(x, y1, w, h, Math.min(3, w / 2), SENSORS[s].color)
                 : `<rect x="${x}" y="${y1 + 1.5}" width="${w}" height="${h}" fill="${SENSORS[s].color}"/>`;
      acc += v;
    });
    svg += `<rect class="hit" data-i="${i}" x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent"/>`;
    if (i % 4 === 0) {
      svg += `<text class="axis" x="${m.l + i * bw}" y="${H - 8}">${esc(fmtTime(b.t0, false))}</text>`;
    }
  });
  // day separators for the 3-day view
  if (binH > 1) {
    bins.forEach((b, i) => {
      const hh = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(new Date(b.t0 * 1000)));
      if (hh === 0 || (hh < binH && i > 0)) {
        const x = m.l + i * bw;
        svg += `<line class="daysep" x1="${x}" x2="${x}" y1="${m.t}" y2="${m.t + ih}"/>`;
        const d = new Intl.DateTimeFormat(getLang() === 'th' ? 'th-TH' : 'en-GB', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' }).format(new Date(b.t0 * 1000));
        svg += `<text class="axis strong" x="${x + 3}" y="${m.t + 9}">${esc(d)}</text>`;
      }
    });
  }
  svg += `<line class="baseline" x1="${m.l}" x2="${W - m.r}" y1="${m.t + ih}" y2="${m.t + ih}"/></svg>`;
  el.innerHTML = svg;
  el.querySelectorAll('.hit').forEach((h) => {
    h.addEventListener('mousemove', (ev) => {
      const b = bins[Number(h.dataset.i)];
      const rowsH = sensors.filter((s) => b.by[s]).map((s) =>
        `<div class="tt-row"><i style="background:${SENSORS[s].color}"></i>${SENSORS[s].short}<b>${fmtNum(b.by[s])}</b></div>`).join('');
      showTip(`<div class="tt-title">${esc(fmtTime(b.t0))} – ${esc(fmtTime(b.t0 + binS, false))}</div>
        ${rowsH || `<div class="tt-row muted">0</div>`}
        <div class="tt-row total">${t('kTotal')}<b>${fmtNum(b.total)}</b></div>`, ev);
      h.classList.add('on');
    });
    h.addEventListener('mouseleave', () => { hideTip(); h.classList.remove('on'); });
  });
}

export function roundTopRect(x, y, w, h, r, fill) {
  if (h <= 0) return '';
  r = Math.min(r, h);
  return `<path fill="${fill}" d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z"/>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const f of [1, 2, 2.5, 4, 5, 10]) if (f * p >= v) return f * p;
  return 10 * p;
}

// Horizontal bar list. items: [{key,label,value,swatch?,meta?}]
export function barList(el, items, total, { onClick, emptyText } = {}) {
  if (!items.length) { el.innerHTML = `<p class="empty">${esc(emptyText || t('noData'))}</p>`; return; }
  const max = Math.max(...items.map((i) => i.value), 1);
  el.innerHTML = items.map((i) => `
    <div class="bar-row" data-key="${esc(i.key)}" ${onClick ? 'tabindex="0" role="button"' : ''}>
      <div class="bar-label">${i.swatch ? `<i class="sw" style="background:${i.swatch}"></i>` : ''}<span>${esc(i.label)}</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${(i.value / max) * 100}%"></div></div>
      <div class="bar-val">${fmtNum(i.value)}</div>
    </div>`).join('');
  el.querySelectorAll('.bar-row').forEach((row, idx) => {
    const it = items[idx];
    row.addEventListener('mousemove', (ev) => showTip(
      `<div class="tt-title">${esc(it.label)}</div><div class="tt-row">${t('kTotal')}<b>${fmtNum(it.value)}</b></div>
       <div class="tt-row">${t('share')}<b>${total ? ((it.value / total) * 100).toFixed(1) : 0}%</b></div>${it.meta || ''}`, ev));
    row.addEventListener('mouseleave', hideTip);
    if (onClick) {
      row.addEventListener('click', () => { hideTip(); onClick(it.key); });
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter') onClick(it.key); });
    }
  });
}

export function countBy(rows, key) {
  const m = new Map();
  for (const r of rows) m.set(r[key], (m.get(r[key]) || 0) + 1);
  return m;
}

export function renderDashboard(rows, ctx) {
  const L = getLang();
  $('dashScope').textContent = ctx.area ? nameOf(ctx.area) : t('thailand');
  csvState([$('btnCsv')], $('csvHint'), ctx.area);
  $('dashWindow').textContent = `${ctx.hours <= 24 ? t('last24') : t('last72')} · ${t('dateLocal')}`;
  kpis(rows, ctx);
  timeChart(rows, ctx);

  const lc = countBy(rows, 'lc');
  const lcItems = [...lc.entries()].map(([k, v]) => ({
    key: k, value: v, label: (LANDCOVER[k] || LANDCOVER[0])[L], swatch: (LANDCOVER[k] || LANDCOVER[0]).color,
  })).sort((a, b) => b.value - a.value);
  barList($('chartLanduse'), lcItems, rows.length);
  $('lcHint').textContent = `ESA/IO LULC ${ctx.meta?.lulc_year || 2025}`;

  const sc = countBy(rows, 's');
  const sItems = SENSOR_ORDER.filter((s) => ctx.sensors.includes(s)).map((s) => {
    const st = ctx.meta?.sensors?.[s];
    const last = st?.latest ? fmtTime(Date.parse(st.latest) / 1000) : '–';
    return { key: s, value: sc.get(s) || 0, label: `${SENSORS[s].short} · ${SENSORS[s].res}`, swatch: SENSORS[s].color,
      meta: `<div class="tt-row">${t('lastPass')}<b>${esc(last)}</b></div>` };
  });
  barList($('chartSensor'), sItems, rows.length);

  $('regionCard').hidden = !!ctx.area;
  if (!ctx.area) {
    const items = [...countBy(rows, 'rg').entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, value: v, label: nameOf(k) }));
    barList($('chartRegion'), items, rows.length, { onClick: ctx.onArea });
  }
  const areaKey = childLevel(ctx.area);
  $('rankTitle').textContent = rankTitle(ctx.area);
  const ac = countBy(rows.filter((r) => r[areaKey]), areaKey);
  const aItems = [...ac.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([k, v]) => ({ key: k, value: v, label: nameOf(k) }));
  barList($('chartProvince'), aItems, rows.length, { onClick: ctx.onArea });

  const top = [...rows].sort((a, b) => b.frp - a.frp).slice(0, 10);
  const tbl = $('topTable');
  tbl.innerHTML = top.length ? `<thead><tr><th>#</th><th>${t('time')}</th><th>${t(LEVEL[areaKey].column)}</th><th class="num">FRP</th><th>${t('sensor')}</th></tr></thead>
    <tbody>${top.map((r, i) => `<tr tabindex="0" data-i="${i}"><td>${i + 1}</td><td>${esc(fmtTime(r.t))}</td>
      <td>${esc(nameOf(r[areaKey]))}</td><td class="num">${fmtNum(Math.round(r.frp * 10) / 10)}</td>
      <td><i class="sw" style="background:${SENSORS[r.s].color}"></i>${SENSORS[r.s].short}</td></tr>`).join('')}</tbody>`
    : `<tbody><tr><td class="empty">${t('noData')}</td></tr></tbody>`;
  tbl.querySelectorAll('tbody tr[data-i]').forEach((tr) => {
    const go = () => ctx.onPoint(top[Number(tr.dataset.i)]);
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });

  notes(ctx);
}

function notes(ctx) {
  const m = ctx.meta || {};
  const th = getLang() === 'th';
  const sensorLines = SENSOR_ORDER.map((s) => {
    const st = m.sensors?.[s];
    if (!st) return '';
    const state = st.ok ? (st.latest ? `${t('lastPass')} ${fmtTime(Date.parse(st.latest) / 1000)}` : '0') : `<span class="bad">${t('sensorFailed')}</span>`;
    return `<li><i class="sw" style="background:${SENSORS[s].color}"></i>${SENSORS[s].label}: ${state}</li>`;
  }).join('');
  $('notes').innerHTML = `
    <ul class="plain">${sensorLines}</ul>
    ${m.source === 'public' ? `<p class="warn">${t('noKey')}</p>` : ''}
    <p>${th
      ? 'จุดความร้อน (hotspot) คือพิกเซลที่ดาวเทียมตรวจพบความร้อนผิดปกติ ไม่จำเป็นต้องเป็นไฟป่าเสมอไป ข้อมูลอาจล่าช้า 3 ชั่วโมงหลังดาวเทียมโคจรผ่าน ตำแหน่งคือจุดกึ่งกลางพิกเซล (VIIRS 375 ม., MODIS 1 กม.)'
      : 'A hotspot is a pixel where the satellite detected unusual heat. It is not always a wildfire. Data can arrive up to 3 hours after the overpass. The location is the pixel centre (VIIRS 375 m, MODIS 1 km).'}</p>
    <p class="small">${th ? 'แหล่งข้อมูล' : 'Sources'}: NASA FIRMS (LANCE) · Impact Observatory/Esri LULC · OCHA COD-AB (ขอบเขตการปกครอง) · OpenStreetMap / OpenFreeMap · Esri, EOX, NASA GIBS, OpenTopoMap.</p>`;
}

export function saveCsv(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function toCsv(rows) {
  const head = ['latitude', 'longitude', 'datetime_utc', 'datetime_th', 'sensor', 'satellite', 'confidence', 'frp_mw', 'daynight', 'brightness_k', 'region', 'province_code', 'province', 'district_code', 'district', 'subdistrict_code', 'subdistrict', 'landcover'];
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) => {
    const d = new Date(r.t * 1000);
    const local = new Date((r.t + 7 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ');
    return [r.lat, r.lon, d.toISOString().slice(0, 16).replace('T', ' '), local, SENSORS[r.s].label, r.sub, r.c, r.frp, r.dn, r.b,
      NAMES[r.rg]?.[1], r.p, NAMES[r.p]?.[1], r.d, NAMES[r.d]?.[1], r.sd, NAMES[r.sd]?.[1], (LANDCOVER[r.lc] || LANDCOVER[0]).en].map(q).join(',');
  });
  return '\ufeff' + [head.join(','), ...lines].join('\n');
}
