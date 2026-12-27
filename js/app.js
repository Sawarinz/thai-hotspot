/* global maplibregl */
import { t, setLang, getLang, fmtNum, fmtTime } from './i18n.js';
import {
  TH_BOUNDS, BASEMAPS, OVERLAYS, gibsUrl, SENSORS, SENSOR_ORDER,
  AGE_BREAKS, AGE_COLORS, CHORO_BREAKS, CHORO_COLORS, LANDCOVER,
} from './config.js';
import { renderDashboard, toCsv, saveCsv, areaFile, showTip, hideTip } from './dashboard.js';
import {
  PROVINCES, nameOf, levelOf, regionOfProvince, inArea, placeOf, getJSON,
  loadAreas, loadDistricts, loadSubdistricts, featureOf, bboxOf, areaPicker,
} from './area.js';
import { initHistory, setHistoryData, refreshHistoryLang } from './history.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EMPTY = { type: 'FeatureCollection', features: [] };
const REFRESH_MS = 5 * 60 * 1000;

// ---------------------------------------------------------------- state
const saved = JSON.parse(localStorage.getItem('hs-layers') || '{}');
const state = {
  hours: 24, sensors: new Set(SENSOR_ORDER), conf: 'all', dn: 'all',
  area: '', neighbors: false, colorBy: 'age',
  basemap: saved.basemap || 'light',
  overlays: Object.fromEntries(OVERLAYS.map((o) => [o.id, saved.overlays?.[o.id] ?? o.on])),
  opacity: Object.fromEntries(OVERLAYS.filter((o) => o.opacity).map((o) => [o.id, saved.opacity?.[o.id] ?? o.opacity])),
  gibsLayer: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor', gibsDate: '',
};
const persist = () => localStorage.setItem('hs-layers', JSON.stringify({ basemap: state.basemap, overlays: state.overlays, opacity: state.opacity }));

let ALL = [];          // all hotspot rows
let META = null;       // meta.json
let current = { map: [], stats: [] };
let mapReady = false;

class HomeControl {
  onAdd() {
    const div = document.createElement('div');
    div.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    div.innerHTML = '<button type="button" class="home-btn" title="Thailand"><svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></button>';
    div.querySelector('button').onclick = () => selectArea('', true);
    return div;
  }
  onRemove() {}
}

// ---------------------------------------------------------------- map
const map = new maplibregl.Map({
  container: 'map',
  bounds: TH_BOUNDS,
  fitBoundsOptions: { padding: 20 },
  maxZoom: 18,
  attributionControl: { compact: true },
  style: buildStyle(),
  hash: false,
});
window.hotspotMap = map; // handy for debugging in the browser console
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new HomeControl(), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right');
map.addControl(new maplibregl.FullscreenControl(), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');



function buildStyle() {
  const sources = {}, layers = [];
  for (const b of BASEMAPS) {
    sources[`bm-${b.id}`] = {
      type: 'raster', tileSize: 256, maxzoom: b.maxzoom || 19, attribution: b.attribution,
      tiles: b.gibs ? [gibsUrl(state.gibsLayer, state.gibsDate)] : b.tiles,
    };
    layers.push({ id: `bm-${b.id}`, type: 'raster', source: `bm-${b.id}`, layout: { visibility: b.id === state.basemap ? 'visible' : 'none' } });
  }
  for (const o of OVERLAYS.filter((x) => x.raster)) {
    sources[o.id] = { type: 'raster', tiles: [o.raster], tileSize: 256, attribution: o.attribution, maxzoom: 17 };
    layers.push({ id: o.id, type: 'raster', source: o.id, paint: { 'raster-opacity': state.opacity[o.id] }, layout: { visibility: 'none' } });
  }
  BASEMAPS.filter((b) => b.ref).forEach((b) => { sources[`ref-${b.id}`] = { type: 'raster', tiles: b.ref, tileSize: 256, maxzoom: b.maxzoom || 19 }; });
  sources.provinces = { type: 'geojson', data: EMPTY, promoteId: 'pcode', attribution: 'Boundaries © OCHA COD-AB' };
  sources.districts = { type: 'geojson', data: EMPTY, promoteId: 'pcode' };
  sources.subdistricts = { type: 'geojson', data: EMPTY, promoteId: 'pcode' }; // only the chosen province
  sources.selected = { type: 'geojson', data: EMPTY };
  sources.ofm = { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenStreetMap' };
  sources.hotspots = { type: 'geojson', data: EMPTY, attribution: 'Hotspots: <a href="https://firms.modaps.eosdis.nasa.gov">NASA FIRMS</a>' };

  layers.push(
    { id: 'choropleth', type: 'fill', source: 'provinces', layout: { visibility: 'none' },
      paint: { 'fill-color': choroColor(), 'fill-opacity': state.opacity.choropleth, 'fill-outline-color': 'rgba(0,0,0,0)' } },
    { id: 'prov-hit', type: 'fill', source: 'provinces', paint: { 'fill-color': '#000', 'fill-opacity': 0 } },
    { id: 'dist-hit', type: 'fill', source: 'districts', paint: { 'fill-color': '#000', 'fill-opacity': 0 } },
    { id: 'sub-hit', type: 'fill', source: 'subdistricts', paint: { 'fill-color': '#000', 'fill-opacity': 0 } },
    { id: 'buildings', type: 'fill-extrusion', source: 'ofm', 'source-layer': 'building', minzoom: 13, layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': '#c9b8a6', 'fill-extrusion-opacity': 0.85,
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 4],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } },
    { id: 'subdistricts', type: 'line', source: 'subdistricts', minzoom: 7, layout: { visibility: 'none' },
      paint: { 'line-color': '#7a7f87', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.3, 12, 1], 'line-opacity': 0.8 } },
    { id: 'districts', type: 'line', source: 'districts', minzoom: 6, layout: { visibility: 'none' },
      paint: { 'line-color': '#6b6f76', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.4, 11, 1.2], 'line-dasharray': [3, 2] } },
    { id: 'provinces-casing', type: 'line', source: 'provinces', layout: { visibility: 'none' },
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.6, 10, 3.2], 'line-opacity': 0.55 } },
    { id: 'provinces', type: 'line', source: 'provinces', layout: { visibility: 'none' },
      paint: { 'line-color': '#3a3f47', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 10, 1.6] } },
    { id: 'selected', type: 'line', source: 'selected', paint: { 'line-color': '#111827', 'line-width': 2.6 } },
    ...BASEMAPS.filter((b) => b.ref).map((b) => ({ id: `ref-${b.id}`, type: 'raster', source: `ref-${b.id}`, layout: { visibility: 'none' } })),
    { id: 'heat', type: 'heatmap', source: 'hotspots', maxzoom: 12, layout: { visibility: 'none' },
      paint: {
        'heatmap-weight': ['interpolate', ['linear'], ['get', 'frp'], 0, 0.3, 50, 1],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 11, 2],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 4, 6, 8, 16, 11, 28],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.85, 12, 0],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
          0, 'rgba(253,212,158,0)', 0.15, '#fdd49e', 0.35, '#fc8d59', 0.6, '#ef6548', 0.8, '#d7301f', 1, '#7f0000'],
      } },
    { id: 'hotspots', type: 'circle', source: 'hotspots',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'],
          4, ['+', 2.2, ['min', ['/', ['get', 'frp'], 60], 2.5]],
          8, ['+', 4, ['min', ['/', ['get', 'frp'], 30], 4]],
          13, ['+', 7, ['min', ['/', ['get', 'frp'], 15], 7]]],
        'circle-color': ageColor(),
        'circle-stroke-color': ['case', ['==', ['get', 'th'], 1], '#ffffff', '#4b5563'],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 10, 1.2],
        'circle-opacity': ['case', ['==', ['get', 'th'], 1], 0.95, 0.5],
        'circle-stroke-opacity': 0.9,
      } },
  );
  return { version: 8, sources, layers };
}

function ageColor() {
  const e = ['step', ['get', 'age'], AGE_COLORS[0]];
  AGE_BREAKS.slice(0, -1).forEach((b, i) => e.push(b, AGE_COLORS[i + 1]));
  return e;
}
function sensorColor() {
  return ['match', ['get', 's'], ...SENSOR_ORDER.flatMap((s) => [s, SENSORS[s].color]), '#888888'];
}
function choroColor() {
  const n = ['coalesce', ['feature-state', 'n'], 0];
  const step = ['step', n, CHORO_COLORS[0]];
  CHORO_BREAKS.slice(1).forEach((b, i) => step.push(b, CHORO_COLORS[i + 1]));
  return ['case', ['>', n, 0], step, 'rgba(0,0,0,0)'];
}

// ---------------------------------------------------------------- data
async function loadStatic() {
  await loadAreas();
  drawPicker(state.area);
}

async function loadHotspots() {
  $('loading').hidden = false;
  try {
    META = await getJSON('data/meta.json');
    const hs = await getJSON(`data/hotspots.json?v=${encodeURIComponent(META.updated)}`);
    const f = hs.fields;
    ALL = hs.rows.map((row) => {
      const r = Object.fromEntries(f.map((k, i) => [k, row[i]]));
      r.rg = regionOfProvince(r.p);
      r.sd ??= ''; // data written by an older version of the script
      return r;
    });
    updateStatus();
    buildSensorList();
    apply();
    setHistoryData({ all: ALL, meta: META });
  } catch (err) {
    console.error(err);
    $('statusText').textContent = `⚠ ${err.message}`;
    $('status').classList.add('error');
  } finally {
    $('loading').hidden = true;
  }
}

// ---------------------------------------------------------------- filtering
function apply() {
  const now = Date.now() / 1000;
  const minT = now - state.hours * 3600;
  const confOk = state.conf === 'all' ? () => true : state.conf === 'h' ? (c) => c === 'h' : (c) => c !== 'l';
  const base = ALL.filter((r) => r.t >= minT && state.sensors.has(r.s) && confOk(r.c) && (state.dn === 'all' || r.dn === state.dn));
  const stats = base.filter((r) => r.th === 1 && inArea(r, state.area));
  const mapRows = state.area ? stats : base.filter((r) => r.th === 1 || state.neighbors);
  current = { map: mapRows, stats, base };

  if (mapReady) {
    map.getSource('hotspots').setData({
      type: 'FeatureCollection',
      features: mapRows.map((r, i) => ({
        type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
        properties: { ...r, age: (now - r.t) / 3600 },
      })),
    });
    updateChoropleth();
  }
  updateSensorCounts(base);
  renderDashboard(stats, {
    hours: state.hours, area: state.area, nowSec: now, meta: META,
    sensors: [...state.sensors],
    onArea: (code) => selectArea(code, true),
    onPoint: (r) => flyToPoint(r),
  });
  renderLegend();
}

function updateChoropleth() {
  if (!PROVINCES) return;
  const counts = {};
  const now = Date.now() / 1000;
  for (const r of current.base || []) if (r.th === 1 && r.t >= now - state.hours * 3600) counts[r.p] = (counts[r.p] || 0) + 1;
  for (const f of PROVINCES.features) map.setFeatureState({ source: 'provinces', id: f.properties.pcode }, { n: counts[f.properties.pcode] || 0 });
}

// ---------------------------------------------------------------- UI: filters
function segmented(id, key, cb) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    state[key] = key === 'hours' ? Number(b.dataset.v) : b.dataset.v;
    (cb || apply)();
  });
}
segmented('segTime', 'hours');
segmented('segConf', 'conf');
segmented('segDN', 'dn');
segmented('segColor', 'colorBy', () => {
  if (mapReady) map.setPaintProperty('hotspots', 'circle-color', state.colorBy === 'age' ? ageColor() : sensorColor());
  renderLegend();
});

function buildSensorList() {
  const el = $('sensorList');
  el.innerHTML = SENSOR_ORDER.map((s) => {
    const st = META?.sensors?.[s];
    const bad = st && !st.ok;
    return `<label class="check sensor${bad ? ' bad' : ''}">
      <input type="checkbox" value="${s}" ${state.sensors.has(s) ? 'checked' : ''}>
      <i class="dot" style="background:${SENSORS[s].color}"></i>
      <span class="grow">${SENSORS[s].label}<small>${SENSORS[s].res}${bad ? ` · ${t('sensorFailed')}` : ''}</small></span>
      <b class="count" data-s="${s}">0</b></label>`;
  }).join('');
  el.querySelectorAll('input').forEach((i) => i.addEventListener('change', () => {
    if (i.checked) state.sensors.add(i.value); else state.sensors.delete(i.value);
    apply();
  }));
}

function updateSensorCounts(base) {
  const now = Date.now() / 1000;
  const counts = {};
  // counts ignore the sensor filter itself so unticked sensors still show their number
  const confOk = state.conf === 'all' ? () => true : state.conf === 'h' ? (c) => c === 'h' : (c) => c !== 'l';
  for (const r of ALL) {
    if (r.t < now - state.hours * 3600 || r.th !== 1 || !confOk(r.c) || (state.dn !== 'all' && r.dn !== state.dn)) continue;
    if (!inArea(r, state.area)) continue;
    counts[r.s] = (counts[r.s] || 0) + 1;
  }
  document.querySelectorAll('#sensorList .count').forEach((b) => { b.textContent = fmtNum(counts[b.dataset.s] || 0); });
  void base;
}

const drawPicker = areaPicker({ rg: 'selRegion', p: 'selProvince', d: 'selDistrict', sd: 'selSub' }, (code) => selectArea(code, true));
$('chkNeighbors').addEventListener('change', (e) => { state.neighbors = e.target.checked; apply(); });

function selectArea(code, zoom = false) {
  state.area = code;
  drawPicker(code);
  $('chkNeighbors').disabled = !!code;
  showBoundaries();
  outlineArea(code, zoom).catch(console.error);
  apply();
  closeMobilePanels();
}

async function outlineArea(code, zoom) {
  const f = await featureOf(code);
  if (state.area !== code) return; // another area was chosen while this one was loading
  if (mapReady) map.getSource('selected').setData(f || EMPTY);
  if (!zoom) return;
  if (f) map.fitBounds(bboxOf(f.geometry), { padding: 40, maxZoom: 13 });
  else map.fitBounds(TH_BOUNDS, { padding: 20 });
}

// district and subdistrict lines are loaded only when they are needed
let districtsShown = false, subsShown = '';
async function showBoundaries() {
  if (!mapReady) return;
  const deep = ['p', 'd', 'sd'].includes(levelOf(state.area));
  const prov = deep ? state.area.slice(0, 7) : '';
  try {
    if (deep || state.overlays.districts) {
      const districts = await loadDistricts();
      if (!districtsShown) { districtsShown = true; map.getSource('districts').setData(districts); }
    }
    if (prov === subsShown) return;
    subsShown = prov;
    const subs = prov ? await loadSubdistricts(prov) : EMPTY;
    if (subsShown === prov) map.getSource('subdistricts').setData(subs);
  } catch (e) { subsShown = ''; console.error(e); }
}

$('btnReset').addEventListener('click', () => {
  Object.assign(state, { hours: 24, conf: 'all', dn: 'all', neighbors: false, colorBy: 'age' });
  state.sensors = new Set(SENSOR_ORDER);
  ['segTime', 'segConf', 'segDN', 'segColor'].forEach((id) =>
    $(id).querySelectorAll('button').forEach((b, i) => b.classList.toggle('active', i === 0)));
  $('chkNeighbors').checked = false;
  document.querySelectorAll('#sensorList input').forEach((i) => { i.checked = true; });
  if (mapReady) map.setPaintProperty('hotspots', 'circle-color', ageColor());
  selectArea('', true);
});

// ---------------------------------------------------------------- UI: layers
function buildLayerUI() {
  const L = getLang();
  $('basemapList').innerHTML = BASEMAPS.map((b) => `
    <button class="bm${b.id === state.basemap ? ' active' : ''}" data-id="${b.id}">
      <span class="bm-thumb bm-${b.id}"></span><span>${esc(b[L])}</span></button>`).join('');
  $('basemapList').querySelectorAll('.bm').forEach((btn) => btn.addEventListener('click', () => setBasemap(btn.dataset.id)));
  $('gibsDateRow').hidden = state.basemap !== 'gibs';

  $('overlayList').innerHTML = OVERLAYS.map((o) => `
    <div class="ov">
      <label class="check"><input type="checkbox" data-id="${o.id}" ${state.overlays[o.id] ? 'checked' : ''}>
        <span class="grow">${esc(o[L])}</span></label>
      ${o.opacity ? `<input type="range" class="opacity" min="0.1" max="1" step="0.05" value="${state.opacity[o.id]}" data-id="${o.id}" aria-label="opacity">` : ''}
    </div>`).join('');
  $('overlayList').querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => {
    state.overlays[c.dataset.id] = c.checked;
    persist();
    syncLayers();
  }));
  $('overlayList').querySelectorAll('input.opacity').forEach((r) => r.addEventListener('input', () => {
    state.opacity[r.dataset.id] = Number(r.value);
    persist();
    if (!mapReady) return;
    const id = r.dataset.id;
    map.setPaintProperty(id, id === 'choropleth' ? 'fill-opacity' : 'raster-opacity', Number(r.value));
  }));
}

function setBasemap(id) {
  state.basemap = id;
  persist();
  document.querySelectorAll('#basemapList .bm').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  $('gibsDateRow').hidden = id !== 'gibs';
  syncLayers();
}

function syncLayers() {
  if (!mapReady) return;
  const vis = (id, on) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  BASEMAPS.forEach((b) => vis(`bm-${b.id}`, b.id === state.basemap));
  BASEMAPS.filter((b) => b.ref).forEach((b) => vis(`ref-${b.id}`, state.overlays.labels && b.id === state.basemap));
  vis('hotspots', state.overlays.hotspots);
  vis('heat', state.overlays.heat);
  vis('choropleth', state.overlays.choropleth);
  vis('landuse', state.overlays.landuse);
  vis('forest', state.overlays.forest);
  vis('buildings', state.overlays.buildings);
  vis('provinces', state.overlays.provinces);
  vis('provinces-casing', state.overlays.provinces);
  vis('districts', state.overlays.districts);
  vis('subdistricts', state.overlays.subdistricts);
  showBoundaries();
  updateZoomHint();
  renderLegend();
}

function updateZoomHint() {
  const show = state.overlays.buildings && map.getZoom() < 13;
  $('zoomHint').hidden = !show;
  $('zoomHint').textContent = t('buildingsZoom');
}

$('gibsDate').addEventListener('change', updateGibs);
$('gibsSat').addEventListener('change', updateGibs);
function updateGibs() {
  state.gibsDate = $('gibsDate').value;
  state.gibsLayer = $('gibsSat').value;
  map.getSource('bm-gibs').setTiles([gibsUrl(state.gibsLayer, state.gibsDate)]);
}
(() => { // default GIBS date: yesterday (UTC) - today's image is usually incomplete
  const d = new Date(Date.now() - 86400000);
  $('gibsDate').value = d.toISOString().slice(0, 10);
  $('gibsDate').max = new Date().toISOString().slice(0, 10);
  state.gibsDate = $('gibsDate').value;
})();

// ---------------------------------------------------------------- legend
function renderLegend() {
  const L = getLang();
  const parts = [];
  if (state.overlays.hotspots || state.overlays.heat) {
    if (state.colorBy === 'age') {
      const labels = ['0–3', '3–6', '6–12', '12–24', '24–48', '48–72'].slice(0, state.hours <= 24 ? 4 : 6);
      parts.push(`<div class="lg-block"><div class="lg-title">${t('legendAge')}</div><div class="lg-ramp">${
        labels.map((l, i) => `<span><i class="circle" style="background:${AGE_COLORS[i]}"></i>${l}</span>`).join('')}</div></div>`);
    } else {
      parts.push(`<div class="lg-block"><div class="lg-title">${t('legendSensor')}</div><div class="lg-ramp">${
        SENSOR_ORDER.filter((s) => state.sensors.has(s)).map((s) => `<span><i class="circle" style="background:${SENSORS[s].color}"></i>${SENSORS[s].short}</span>`).join('')}</div></div>`);
    }
  }
  if (state.overlays.choropleth) {
    const lbl = CHORO_BREAKS.map((b, i) => (i < CHORO_BREAKS.length - 1 ? `${b}–${CHORO_BREAKS[i + 1] - 1}` : `${b}+`));
    parts.push(`<div class="lg-block"><div class="lg-title">${t('legendChoro')}</div><div class="lg-ramp">${
      lbl.map((l, i) => `<span><i class="sq" style="background:${CHORO_COLORS[i]}"></i>${l}</span>`).join('')}</div></div>`);
  }
  if (state.overlays.landuse) {
    const cls = [2, 5, 11, 7, 4, 8, 1];
    parts.push(`<div class="lg-block"><div class="lg-title">${t('legendLanduse')}</div><div class="lg-ramp wrap">${
      cls.map((c) => `<span><i class="sq" style="background:${LANDCOVER[c].color}"></i>${esc(LANDCOVER[c][L])}</span>`).join('')}</div></div>`);
  } else if (state.overlays.forest) {
    parts.push(`<div class="lg-block"><div class="lg-ramp"><span><i class="sq" style="background:${LANDCOVER[2].color}"></i>${esc(OVERLAYS.find((o) => o.id === 'forest')[L])}</span></div></div>`);
  }
  $('legend').innerHTML = parts.join('');
  $('legend').hidden = !parts.length;
}

// ---------------------------------------------------------------- popups & hover
const confLabel = (c) => ({ l: t('low'), n: t('nominal'), h: t('high') }[c] || c);

function popupHtml(p) {
  const s = SENSORS[p.s];
  const lc = LANDCOVER[p.lc] || LANDCOVER[0];
  const age = (Date.now() / 1000 - p.t) / 3600;
  const place = p.th ? esc(placeOf(p)) : t('outsideTh');
  return `<div class="pop">
    <div class="pop-head"><i class="dot" style="background:${s.color}"></i><b>${s.label}${p.sub ? ` (${p.sub})` : ''}</b></div>
    <div class="pop-place">${place}</div>
    <table>
      <tr><th>${t('time')}</th><td>${esc(fmtTime(p.t))} <span class="muted">(${age < 1 ? '<1' : Math.round(age)} ${t('ageH')})</span></td></tr>
      <tr><th>${t('confidence')}</th><td>${confLabel(p.c)} · ${p.dn === 'D' ? t('day') : t('night')}</td></tr>
      <tr><th>${t('frp')}</th><td>${fmtNum(p.frp)}</td></tr>
      <tr><th>${t('brightness')}</th><td>${p.b}</td></tr>
      ${p.th ? `<tr><th>${t('landuse')}</th><td><i class="sw" style="background:${lc.color}"></i>${esc(lc[getLang()])}</td></tr>` : ''}
      <tr><th>${t('coords')}</th><td>${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}</td></tr>
    </table>
    <a class="pop-link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}">${t('openGmaps')} ↗</a>
  </div>`;
}

const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '300px', offset: 8 });

function flyToPoint(r) {
  map.flyTo({ center: [r.lon, r.lat], zoom: Math.max(map.getZoom(), 12), speed: 1.4 });
  popup.setLngLat([r.lon, r.lat]).setHTML(popupHtml(r)).addTo(map);
  closeMobilePanels();
}

function bindMapEvents() {
  map.on('click', 'hotspots', (e) => {
    const f = e.features[0];
    const p = { ...f.properties };
    ['lat', 'lon', 't', 'frp', 'b', 'th', 'lc'].forEach((k) => { p[k] = Number(p[k]); });
    popup.setLngLat(f.geometry.coordinates).setHTML(popupHtml(p)).addTo(map);
  });
  map.on('mouseenter', 'hotspots', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'hotspots', () => { map.getCanvas().style.cursor = ''; });

  // hover and click work on the next level down: provinces, then districts of the
  // chosen province, then subdistricts of the chosen district
  const areaLayers = () => state.overlays.choropleth || state.overlays.provinces;
  const areaAt = (point) => {
    if (!areaLayers() || map.queryRenderedFeatures(point, { layers: ['hotspots'] }).length) return '';
    const level = levelOf(state.area);
    const tryLayer = (id, within) => map.queryRenderedFeatures(point, { layers: [id] })
      .map((f) => f.properties.pcode).find((c) => c.startsWith(within)) || '';
    return ((level === 'd' || level === 'sd') && tryLayer('sub-hit', state.area.slice(0, 11)))
      || (level && level !== 'rg' && tryLayer('dist-hit', state.area.slice(0, 7)))
      || tryLayer('prov-hit', '');
  };
  const countIn = (code) => (current.base || []).reduce((n, r) => n + (r.th === 1 && inArea(r, code)), 0);
  map.on('mousemove', 'prov-hit', (e) => {
    const code = areaAt(e.point);
    if (!code) { hideTip(); return; }
    showTip(`<div class="tt-title">${esc(nameOf(code))}</div><div class="tt-row">${t('kTotal')}<b>${fmtNum(countIn(code))}</b></div>`, e.originalEvent);
  });
  map.on('mouseleave', 'prov-hit', hideTip);
  map.on('click', (e) => {
    const code = areaAt(e.point);
    if (!code) return;
    hideTip();
    popup.setLngLat(e.lngLat).setHTML(`<div class="pop"><div class="pop-head"><b>${esc(nameOf(code))}</b></div>
      <div class="pop-place">${fmtNum(countIn(code))} ${t('hotspots')} · ${state.hours <= 24 ? t('last24') : t('last72')}</div>
      <button class="btn sm full" data-zoom="${code}">${t('zoomTo')}</button></div>`).addTo(map);
    popup.getElement().querySelector('[data-zoom]').onclick = () => { popup.remove(); selectArea(code, true); };
  });
  map.on('zoomend', updateZoomHint);
}

// ---------------------------------------------------------------- header, status, panels
function updateStatus() {
  if (!META) return;
  const mins = Math.round((Date.now() - Date.parse(META.updated)) / 60000);
  const ago = mins < 1 ? t('justNow') : mins < 60 ? `${mins} ${t('min')} ${t('ago')}` : `${Math.round(mins / 60)} ${t('hr')} ${t('ago')}`;
  $('statusText').innerHTML = `${t('updated')} ${esc(fmtTime(Date.parse(META.updated) / 1000))} <span class="muted">(${ago})</span> · <span class="src ${META.source}">${META.source === 'api' ? t('sourceApi') : t('sourcePublic')}</span>`;
  $('status').classList.toggle('stale', mins > 90);
  $('status').classList.remove('error');
}

async function checkForUpdate() {
  try {
    const m = await getJSON('data/meta.json');
    if (!META || m.updated !== META.updated) await loadHotspots();
    else apply(); // hotspot ages move on even without new data
  } catch (e) { console.warn(e); }
  updateStatus();
}

// On your own computer the button downloads new data from NASA through
// scripts/dev_server.py. On the public site it only reloads the published data.
const IS_LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
let updating = false;
function drawRefresh() {
  if (!IS_LOCAL) return;
  $('btnRefresh').classList.add('wide');
  $('btnRefresh').classList.toggle('busy', updating);
  $('btnRefresh').disabled = updating;
  $('refreshLabel').hidden = false;
  $('refreshLabel').textContent = t(updating ? 'updating' : 'updateData');
}
async function updateData() {
  updating = true;
  drawRefresh();
  let error = '';
  try {
    const r = await fetch('api/update', { method: 'POST' });
    // 404, 405 or 501: another local server without this feature, so only reload
    if (!r.ok && ![404, 405, 501].includes(r.status)) error = (await r.json()).error;
  } catch (e) { error = e.message; }
  updating = false;
  drawRefresh();
  if (error) {
    $('statusText').textContent = `⚠ ${t('updateFailed')}: ${error}`;
    $('status').classList.add('error');
  } else await loadHotspots();
}
$('btnRefresh').addEventListener('click', () => (IS_LOCAL ? updateData() : loadHotspots()));
document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => {
  setLang(b.dataset.lang);
  drawRefresh();
  buildLayerUI();
  if (PROVINCES) drawPicker(state.area);
  if (META) { buildSensorList(); updateStatus(); }
  apply();
  refreshHistoryLang();
}));

document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => { x.classList.toggle('active', x === tab); x.setAttribute('aria-selected', x === tab); });
  document.querySelectorAll('.tabpane').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab.dataset.tab}`));
}));

function togglePanel(btn, panel, other, otherBtn) {
  if (scrollY > 0) { scrollTo({ top: 0 }); if (panel.classList.contains('open')) return; }
  const open = !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', open);
  other.classList.remove('open');
  otherBtn.setAttribute('aria-expanded', 'false');
}
$('btnFilters').addEventListener('click', () => togglePanel($('btnFilters'), $('sidePanel'), $('dashPanel'), $('btnDash')));
$('btnDash').addEventListener('click', () => togglePanel($('btnDash'), $('dashPanel'), $('sidePanel'), $('btnFilters')));
function closeMobilePanels() {
  if (innerWidth > 900) return;
  ['sidePanel', 'dashPanel'].forEach((id) => $(id).classList.remove('open'));
  ['btnFilters', 'btnDash'].forEach((id) => $(id).setAttribute('aria-expanded', 'false'));
}

$('btnCsv').addEventListener('click', () => {
  saveCsv(toCsv(current.stats), `hotspots_${areaFile(state.area)}_${state.hours}h_${new Date().toISOString().slice(0, 10)}.csv`);
});

// redraw the time chart when the dashboard width changes
let rT;
new ResizeObserver(() => { clearTimeout(rT); rT = setTimeout(() => { if (ALL.length) apply(); }, 150); }).observe($('chartTime'));

// ---------------------------------------------------------------- boot
setLang(getLang());
drawRefresh();
buildLayerUI();
initHistory();
// load data in parallel with the map; the dashboard renders as soon as data arrives
const dataReady = loadStatic().then(loadHotspots).catch((e) => { console.error(e); });

map.once('style.load', async () => {
  await dataReady;
  if (PROVINCES) map.getSource('provinces').setData(PROVINCES);
  mapReady = true;
  outlineArea(state.area, false).catch(console.error);
  bindMapEvents();
  syncLayers();
  apply();
});
// start with the attribution collapsed (the (i) button opens it)
map.once('load', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
setInterval(checkForUpdate, REFRESH_MS);
setInterval(updateStatus, 30000);

// top navigation: show which section is on screen
const nav = document.querySelectorAll('.sections a');
new IntersectionObserver(([e]) => {
  const live = e.intersectionRatio > 0.5;
  nav.forEach((a) => a.classList.toggle('active', (a.hash === '#live') === live));
}, { threshold: [0, 0.5, 1] }).observe($('live'));
