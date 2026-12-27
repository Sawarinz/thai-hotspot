// Administrative areas: region > province > district > subdistrict (tambon).
// An area is one code: '' = Thailand, 'R.N' = region, 'THA.039' = province,
// 'THA.039.001' = district, 'THA.039.001.001' = subdistrict.
import { t, getLang } from './i18n.js';

export const NAMES = {};       // code -> [English, Thai]
export let PROVINCES = null;   // GeoJSON, used by both maps
let REGIONS = null;
const regionOf = {};           // province code -> region code
const children = {};           // code -> child codes ('' -> regions)
const files = {};              // url -> promise of GeoJSON

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const nameOf = (code) => (NAMES[code] ? NAMES[code][getLang() === 'th' ? 1 : 0] : '');
/** Hotspot row field that holds this area's code: rg, p, d or sd ('' for Thailand). */
export const levelOf = (code) => (!code ? '' : code.startsWith('R.') ? 'rg' : ['p', 'd', 'sd'][code.split('.').length - 2]);
/** Field to break an area down by, e.g. districts inside a province. */
export const childLevel = (code) => ({ '': 'p', rg: 'p', p: 'd', d: 'sd', sd: 'sd' }[levelOf(code)]);
export const parentOf = (code) => ({ p: regionOf[code], d: code.slice(0, 7), sd: code.slice(0, 11) }[levelOf(code)] || '');
export const regionOfProvince = (p) => regionOf[p] || '';
export const inArea = (row, code) => !code || row[levelOf(code)] === code;
/** "Subdistrict, District, Province" of a hotspot or fire event. */
export const placeOf = (r) => [r.sd, r.d, r.p].map(nameOf).filter(Boolean).join(', ');
/** Name with the areas above it, because many districts and subdistricts share a name. */
export const fullNameOf = (code) => (levelOf(code) === 'rg' ? nameOf(code)
  : placeOf({ p: code.slice(0, 7), d: code.length > 7 && code.slice(0, 11), sd: code.length > 11 && code }));

export async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
const boundary = (name) => {
  files[name] ??= getJSON(`data/boundaries/${name}.geojson`).catch((e) => { delete files[name]; throw e; });
  return files[name];
};
export const loadDistricts = () => boundary('districts');
/** Subdistricts are stored in one file per province. */
export const loadSubdistricts = (code) => boundary(`subdistricts/${code.slice(0, 7)}`);

export async function loadAreas() {
  const [names, regions, provinces] = await Promise.all([
    getJSON('data/boundaries/admin_names.json'), boundary('regions'), boundary('provinces')]);
  Object.assign(NAMES, names);
  REGIONS = regions;
  PROVINCES = provinces;
  regions.features.forEach((f) => f.properties.provinces.forEach((p) => { regionOf[p] = f.properties.pcode; }));
  children[''] = regions.features.map((f) => f.properties.pcode);
  for (const code of Object.keys(NAMES)) if (!code.startsWith('R.')) (children[parentOf(code)] ??= []).push(code);
}

/** Boundary of an area, or null for Thailand. */
export async function featureOf(code) {
  const level = levelOf(code);
  if (!level) return null;
  const set = await { rg: () => REGIONS, p: () => PROVINCES, d: loadDistricts, sd: () => loadSubdistricts(code) }[level]();
  return set.features.find((f) => f.properties.pcode === code) || null;
}

export function bboxOf(geom) {
  let w = 180, s = 90, e = -180, n = -90;
  const walk = (c) => {
    if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk);
  };
  walk(geom.coordinates);
  return [w, s, e, n];
}

/**
 * Four linked selects. ids = { rg, p, d, sd } element ids; onSelect gets the new area code.
 * Returns draw(code), which fills the selects for that area.
 */
export function areaPicker(ids, onSelect) {
  const el = Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, document.getElementById(id)]));
  let area = '';
  const sorted = (codes) => [...codes].sort((a, b) => nameOf(a).localeCompare(nameOf(b), getLang()));
  const options = (codes) => codes.map((c) => `<option value="${c}">${esc(nameOf(c))}</option>`).join('');
  const fill = (key, all, body, value, enabled = true) => {
    el[key].innerHTML = `<option value="">${esc(t(all))}</option>${body}`;
    el[key].value = value;
    el[key].disabled = !enabled;
  };
  // choosing "All ..." goes back to the area above
  const above = { rg: () => '', p: () => (levelOf(area) === 'rg' ? area : regionOf[area.slice(0, 7)] || ''), d: () => area.slice(0, 7), sd: () => area.slice(0, 11) };
  Object.keys(el).forEach((k) => el[k].addEventListener('change', () => onSelect(el[k].value || above[k]())));

  return function draw(code) {
    area = code;
    const level = levelOf(code);
    const p = ['p', 'd', 'sd'].includes(level) ? code.slice(0, 7) : '';
    const d = ['d', 'sd'].includes(level) ? code.slice(0, 11) : '';
    const rg = level === 'rg' ? code : regionOf[p] || '';
    fill('rg', 'allRegions', options(children['']), rg);
    // provinces grouped by region: only the chosen region, or all of them once a province is chosen
    const groups = level === 'rg' ? [rg] : children[''];
    fill('p', 'allProvinces', groups.map((g) => `<optgroup label="${esc(nameOf(g))}">${options(sorted(children[g]))}</optgroup>`).join(''), p);
    fill('d', 'allDistricts', p ? options(sorted(children[p])) : '', d, !!p);
    fill('sd', 'allSubdistricts', d ? options(sorted(children[d] || [])) : '', level === 'sd' ? code : '', !!d);
  };
}
