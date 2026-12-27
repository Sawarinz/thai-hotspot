// Map sources, colours and class definitions.
// To use an official Thai service later (e.g. RTSD DLG, LDD land use, RFD forest),
// replace the `tiles` URL of the matching entry below. WMS works with
// `...&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&CRS=EPSG:3857...`.

export const TH_BOUNDS = [[97.3, 5.6], [105.7, 20.5]];

// Esri / Impact Observatory 10 m land cover, the same service the data script samples.
const LULC = 'https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage';
const LULC_TIME = '1735689600000,1767225599000'; // year 2025
const lulc = (rule) =>
  `${LULC}?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&f=image` +
  `&time=${LULC_TIME}&renderingRule=${encodeURIComponent(JSON.stringify({ rasterFunction: rule }))}`;

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const PLACES = [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`];

// `ref` = optional label tiles drawn above the overlays (toggle: "Place labels")
export const BASEMAPS = [
  { id: 'light', th: 'แผนที่สว่าง', en: 'Light', maxzoom: 16,
    tiles: [`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`],
    ref: [`${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`],
    attribution: 'Basemap © Esri, HERE, Garmin, © OpenStreetMap contributors' },
  { id: 'dark', th: 'แผนที่มืด', en: 'Dark', maxzoom: 16,
    tiles: [`${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`],
    ref: [`${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`],
    attribution: 'Basemap © Esri, HERE, Garmin, © OpenStreetMap contributors' },
  { id: 'streets', th: 'แผนที่ถนน (OSM)', en: 'Streets (OSM)', maxzoom: 19,
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' },
  { id: 'satellite', th: 'ภาพดาวเทียม', en: 'Satellite', ref: PLACES,
    tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
  { id: 'topo', th: 'แผนที่ภูมิประเทศ (DLG)', en: 'Topographic (DLG)', maxzoom: 17,
    tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
    attribution: '© OpenStreetMap, SRTM | © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' },
  { id: 's2', th: 'Sentinel-2 ไร้เมฆ 2023', en: 'Sentinel-2 cloudless 2023', ref: PLACES, maxzoom: 15,
    tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg'],
    attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX (Copernicus Sentinel data 2023)' },
  { id: 'gibs', th: 'ภาพรายวัน VIIRS (NASA)', en: 'Daily VIIRS image (NASA)', ref: PLACES, maxzoom: 9,
    gibs: true, attribution: 'Imagery: NASA GIBS / Worldview' },
];

export const gibsUrl = (layer, date) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date || 'default'}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;

// overlay ids are also used as layer-group keys in app.js
export const OVERLAYS = [
  { id: 'hotspots', th: 'จุดความร้อน', en: 'Hotspots', on: true },
  { id: 'heat', th: 'แผนที่ความหนาแน่น (Heatmap)', en: 'Density heatmap', on: false },
  { id: 'choropleth', th: 'จำนวนจุดรายจังหวัด', en: 'Hotspots per province', on: false, opacity: 0.6 },
  { id: 'landuse', th: 'การใช้ที่ดิน 2025 (10 ม.)', en: 'Land use 2025 (10 m)', on: false, opacity: 0.65, raster: lulc('Cartographic Renderer for Visualization and Analysis'),
    attribution: 'Land cover © Impact Observatory, Microsoft, Esri' },
  { id: 'forest', th: 'พื้นที่ป่าไม้ 2025', en: 'Forest area 2025', on: false, opacity: 0.7, raster: lulc('Isolate Trees for Visualization and Analysis'),
    attribution: 'Tree cover © Impact Observatory, Microsoft, Esri' },
  { id: 'buildings', th: 'รูปอาคาร (Building footprint)', en: 'Building footprints', on: false, minzoom: 13 },
  { id: 'provinces', th: 'ขอบเขตจังหวัด', en: 'Province boundary', on: true },
  { id: 'districts', th: 'ขอบเขตอำเภอ', en: 'District boundary', on: false },
  { id: 'subdistricts', th: 'ขอบเขตตำบล (เมื่อเลือกจังหวัด)', en: 'Subdistrict boundary (after choosing a province)', on: true },
  { id: 'labels', th: 'ชื่อสถานที่', en: 'Place labels', on: true },
];

export const SENSOR_ORDER = ['N20', 'N21', 'MODIS', 'SNPP'];
export const SENSORS = {
  N20: { label: 'VIIRS NOAA-20', short: 'NOAA-20', color: '#257de0', res: '375 m' },
  N21: { label: 'VIIRS NOAA-21', short: 'NOAA-21', color: '#f47230', res: '375 m' },
  MODIS: { label: 'MODIS Terra/Aqua', short: 'MODIS', color: '#00b894', res: '1 km' },
  SNPP: { label: 'VIIRS S-NPP', short: 'S-NPP', color: '#6a4ce2', res: '375 m' },
};

// Hotspot age classes (hours) - sequential, newest darkest
export const AGE_BREAKS = [3, 6, 12, 24, 48, 72];
export const AGE_COLORS = ['#990000', '#d7301f', '#ef6548', '#fc8d59', '#fdbb84', '#fdd49e'];

// Province choropleth (hotspot count)
export const CHORO_BREAKS = [1, 5, 15, 30, 60];
export const CHORO_COLORS = ['#fde0d9', '#fbb4a5', '#f6816c', '#e5493a', '#b81d18'];

// Impact Observatory LULC classes (value -> label/colour)
export const LANDCOVER = {
  2: { th: 'ป่าไม้ / ต้นไม้', en: 'Forest / trees', color: '#397d49' },
  5: { th: 'พื้นที่เกษตรกรรม', en: 'Cropland', color: '#e49635' },
  11: { th: 'ทุ่งหญ้า / ไม้พุ่ม', en: 'Rangeland / shrub', color: '#d6d29a' },
  7: { th: 'สิ่งปลูกสร้าง / ชุมชน', en: 'Built-up', color: '#c4281b' },
  4: { th: 'พืชพรรณในพื้นที่น้ำท่วมขัง', en: 'Flooded vegetation', color: '#7a87c6' },
  8: { th: 'พื้นที่โล่ง', en: 'Bare ground', color: '#a59b8f' },
  1: { th: 'แหล่งน้ำ', en: 'Water', color: '#419bdf' },
  10: { th: 'เมฆ (ไม่มีข้อมูล)', en: 'Clouds (no data)', color: '#9e9e9e' },
  0: { th: 'ไม่ทราบ', en: 'Unknown', color: '#cfcfcf' },
};
export const FOREST_CLASS = 2;
