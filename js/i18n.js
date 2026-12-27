// UI strings (Thai / English)
export const STR = {
  th: {
    title: 'ระบบติดตามจุดความร้อน', subtitle: 'ข้อมูล NASA FIRMS · ประเทศไทย',
    refresh: 'รีเฟรชข้อมูล', updateData: 'อัปเดตข้อมูล', updating: 'กำลังดาวน์โหลด…', updateFailed: 'อัปเดตไม่สำเร็จ', tabFilters: 'ตัวกรอง', tabLayers: 'ชั้นข้อมูล',
    timeWindow: 'ช่วงเวลา', h24: '24 ชั่วโมง', d3: '3 วัน',
    sensors: 'ดาวเทียม / เซนเซอร์', confidence: 'ความเชื่อมั่น', all: 'ทั้งหมด',
    nomHigh: 'ปานกลาง+สูง', high: 'สูง', low: 'ต่ำ', nominal: 'ปานกลาง',
    dayNight: 'กลางวัน / กลางคืน', day: 'กลางวัน', night: 'กลางคืน',
    area: 'พื้นที่', region: 'ภาค', subdistrict: 'ตำบล/แขวง',
    allRegions: 'ทุกภาค', allProvinces: 'ทุกจังหวัด', allDistricts: 'ทุกอำเภอ/เขต', allSubdistricts: 'ทุกตำบล/แขวง',
    chartRegion: 'ตามภาค', chartSub: 'ตำบลที่พบมากที่สุด', kSub: 'ตำบลที่พบ', hMatrixSub: 'ตำบล × เวลา',
    csvHint: 'เลือกภาค จังหวัด อำเภอ หรือตำบลก่อน จึงจะดาวน์โหลดได้', csvFor: 'ดาวน์โหลดเฉพาะพื้นที่:',
    neighbors: 'แสดงจุดความร้อนประเทศเพื่อนบ้าน (ไม่นับในสถิติ)',
    colorBy: 'สีของจุด', byAge: 'ตามอายุ', bySensor: 'ตามเซนเซอร์',
    resetFilters: 'ล้างตัวกรอง', basemap: 'แผนที่ฐาน', overlays: 'ชั้นข้อมูลซ้อนทับ',
    imageDate: 'วันที่ภาพ', loading: 'กำลังโหลดข้อมูล…', downloadCsv: 'ดาวน์โหลด CSV',
    chartTime: 'จำนวนจุดความร้อนตามเวลา', chartLanduse: 'ตามประเภทการใช้ที่ดิน',
    chartSensor: 'ตามเซนเซอร์', chartProvince: 'จังหวัดที่พบมากที่สุด', chartDistrict: 'อำเภอที่พบมากที่สุด',
    clickToZoom: 'คลิกเพื่อซูม', topHotspots: 'จุดที่มีความรุนแรงสูงสุด (FRP)', aboutData: 'เกี่ยวกับข้อมูล',
    thailand: 'ประเทศไทย', last24: 'ย้อนหลัง 24 ชั่วโมง', last72: 'ย้อนหลัง 3 วัน (72 ชั่วโมง)',
    kTotal: 'จุดความร้อนทั้งหมด', kForest: 'ในพื้นที่ป่า', kHigh: 'ความเชื่อมั่นสูง',
    kProv: 'จังหวัดที่พบ', kDist: 'อำเภอที่พบ', kFrp: 'FRP สูงสุด',
    updated: 'อัปเดต', ago: 'ที่แล้ว', min: 'นาที', hr: 'ชม.', justNow: 'เมื่อสักครู่',
    sourceApi: 'FIRMS API', sourcePublic: 'FIRMS ไฟล์สาธารณะ',
    hotspots: 'จุด', noData: 'ไม่มีจุดความร้อนตามเงื่อนไขที่เลือก',
    time: 'เวลา', sensor: 'เซนเซอร์', province: 'จังหวัด', district: 'อำเภอ', landuse: 'การใช้ที่ดิน',
    frp: 'FRP (MW)', brightness: 'อุณหภูมิความสว่าง (K)', coords: 'พิกัด', age: 'อายุ',
    ageH: 'ชม. ที่แล้ว', outsideTh: 'นอกประเทศไทย', zoomTo: 'ซูม / กรองพื้นที่นี้',
    openGmaps: 'เปิดใน Google Maps', legendAge: 'อายุของจุด (ชั่วโมง)', legendSensor: 'เซนเซอร์',
    legendChoro: 'จำนวนจุดต่อจังหวัด', legendLanduse: 'การใช้ที่ดิน', buildingsZoom: 'ซูมเข้า (ระดับ 13+) เพื่อดูอาคาร',
    dateLocal: 'เวลาประเทศไทย (UTC+7)', sensorFailed: 'โหลดไม่สำเร็จ', lastPass: 'รอบล่าสุด',
    noKey: 'ใช้ไฟล์สาธารณะของ FIRMS (ยังไม่ได้ตั้งค่า MAP_KEY)', latest: 'ล่าสุด',
    unknownLc: 'ไม่ทราบ', perHour: 'ต่อ 1 ชั่วโมง', per3h: 'ต่อ 3 ชั่วโมง',
    of: 'จาก', share: 'ของทั้งหมด',
    navLive: 'แผนที่ปัจจุบัน', navHistory: 'ย้อนหลัง 7 วัน',
    hTitle: 'ประวัติจุดความร้อน 7 วัน', hStep: 'ช่วงละ', h12: '12 ชั่วโมง', hDaily: 'รายวัน',
    hView: 'มุมมองแผนที่', hPoints: 'จุดความร้อน', hFreq: 'ความถี่ที่พบ', hEvents: 'เหตุการณ์ไฟ',
    hPlay: 'เล่น', hLoop: 'รอบที่', hPause: 'หยุดชั่วคราว', hPrev: 'ช่วงก่อนหน้า', hNext: 'ช่วงถัดไป', hAll: 'ทั้ง 7 วัน', hUntil: 'ถึง',
    hToday: 'วันนี้', hYesterday: 'เมื่อวาน', h23: '2–3 วันก่อน', h46: '4–6 วันก่อน',
    hForest: 'ป่าไม้', hCrop: 'เกษตรกรรม', hOther: 'อื่น ๆ', hNew: 'เริ่มใหม่', hContinuing: 'ต่อเนื่อง',
    hKTotal: 'จุดความร้อน 7 วัน', hKEvents: 'เหตุการณ์ไฟ', hActive24: 'ยังพบใน 24 ชม.', hKPeak: 'วันที่พบมากที่สุด', hKLongest: 'พบต่อเนื่องนานสุด',
    hDay: 'วัน', hDays: 'วัน', hSelected: 'ช่วงที่เลือก', hVsPrev: 'เทียบวันก่อนหน้า', hNotFinished: 'ข้อมูลยังไม่ครบช่วง',
    hMatrixProv: 'จังหวัด × เวลา', hMatrixDist: 'อำเภอ × เวลา', hSum: 'รวม', hLandTitle: 'การใช้ที่ดินตามเวลา', hEvTitle: 'เหตุการณ์ไฟ: เริ่มใหม่ / ต่อเนื่อง',
    hEvTable: 'เหตุการณ์ไฟขนาดใหญ่ที่สุด', hPlace: 'สถานที่', hActivity: 'ช่วงที่พบ', hFirst: 'พบครั้งแรก', hLast: 'พบล่าสุด', hDetections: 'จำนวนจุด',
    hMaxFrp: 'FRP สูงสุด (MW)', hStatus: 'สถานะ', hIndustry: 'อาจเป็นโรงงาน', hActive: 'พบใน 24 ชม.', hQuiet: 'ไม่พบใน 24 ชม.', hEvent: 'เหตุการณ์ไฟ', hSeenOn: 'พบทั้งหมด', hNear: 'ใกล้',
    hLegWhen: 'วันที่พบ', hLegPoints: 'จุดความร้อน', hThisPeriod: 'ช่วงนี้', hEarlier: 'ก่อนหน้านี้', hLegFreq: 'จำนวนวันที่พบ', hCell: 'ช่อง', hKm: 'กม.',
    hLegEvents: 'จำนวนวันที่พบไฟ', hLegSize: 'วงใหญ่ = จำนวนจุดมาก', hCumulative: 'สะสมถึงช่วงที่เลือก',
    hLight: 'แผนที่', hSat: 'ดาวเทียม', hClickPeriod: 'คลิกเพื่อเลือกช่วงเวลา', hCsvEvents: 'CSV เหตุการณ์', hCsvRows: 'CSV จุดความร้อน',
    hOld: 'ไฟล์ข้อมูลยังมีไม่ครบ 7 วัน กรุณารัน scripts/fetch_firms.py อีกครั้ง',
    hNote: 'เหตุการณ์ไฟ = จุดความร้อนตั้งแต่ 3 จุดขึ้นไป ที่อยู่ห่างกันไม่เกิน 1 กม. และพบห่างกันไม่เกิน 36 ชั่วโมง เป็นการประมาณจากดาวเทียม ไม่ใช่รายงานไฟที่ยืนยันแล้ว ไฟดวงเดียวอาจถูกนับหลายจุดจากหลายดาวเทียม เมฆอาจบังไฟ ความร้อนในเขตสิ่งปลูกสร้างที่พบตั้งแต่ 3 วันขึ้นไปจะติดป้าย “อาจเป็นโรงงาน” และไม่นับเป็นไฟที่พบนานสุด วันในส่วนนี้นับตามปฏิทินไทย (00:00–24:00) จึงอาจไม่ตรงกับยอด 24 ชั่วโมงด้านบน',
  },
  en: {
    title: 'Thailand Hotspot Monitor', subtitle: 'NASA FIRMS data · Thailand',
    refresh: 'Refresh data', updateData: 'Update data', updating: 'Downloading…', updateFailed: 'Update failed', tabFilters: 'Filters', tabLayers: 'Layers',
    timeWindow: 'Time window', h24: '24 hours', d3: '3 days',
    sensors: 'Satellite / sensor', confidence: 'Confidence', all: 'All',
    nomHigh: 'Nominal+high', high: 'High', low: 'Low', nominal: 'Nominal',
    dayNight: 'Day / night', day: 'Day', night: 'Night',
    area: 'Area', region: 'Region', subdistrict: 'Subdistrict',
    allRegions: 'All regions', allProvinces: 'All provinces', allDistricts: 'All districts', allSubdistricts: 'All subdistricts',
    chartRegion: 'By region', chartSub: 'Top subdistricts', kSub: 'Subdistricts affected', hMatrixSub: 'Subdistrict by period',
    csvHint: 'Select a region, province, district or subdistrict to download', csvFor: 'Downloads cover only:',
    neighbors: 'Show hotspots in neighbouring countries (not counted)',
    colorBy: 'Colour points by', byAge: 'Age', bySensor: 'Sensor',
    resetFilters: 'Reset filters', basemap: 'Basemap', overlays: 'Overlays',
    imageDate: 'Image date', loading: 'Loading data…', downloadCsv: 'Download CSV',
    chartTime: 'Hotspots over time', chartLanduse: 'By land use',
    chartSensor: 'By sensor', chartProvince: 'Top provinces', chartDistrict: 'Top districts',
    clickToZoom: 'Click to zoom', topHotspots: 'Strongest hotspots (FRP)', aboutData: 'About the data',
    thailand: 'Thailand', last24: 'Last 24 hours', last72: 'Last 3 days (72 hours)',
    kTotal: 'Total hotspots', kForest: 'In forest', kHigh: 'High confidence',
    kProv: 'Provinces affected', kDist: 'Districts affected', kFrp: 'Max FRP',
    updated: 'Updated', ago: 'ago', min: 'min', hr: 'h', justNow: 'just now',
    sourceApi: 'FIRMS API', sourcePublic: 'FIRMS public files',
    hotspots: 'hotspots', noData: 'No hotspots match the selected filters',
    time: 'Time', sensor: 'Sensor', province: 'Province', district: 'District', landuse: 'Land use',
    frp: 'FRP (MW)', brightness: 'Brightness temp. (K)', coords: 'Coordinates', age: 'Age',
    ageH: 'h ago', outsideTh: 'Outside Thailand', zoomTo: 'Zoom / filter to this area',
    openGmaps: 'Open in Google Maps', legendAge: 'Hotspot age (hours)', legendSensor: 'Sensor',
    legendChoro: 'Hotspots per province', legendLanduse: 'Land use', buildingsZoom: 'Zoom in (level 13+) to see buildings',
    dateLocal: 'Thailand time (UTC+7)', sensorFailed: 'failed to load', lastPass: 'Latest pass',
    noKey: 'Using FIRMS public files (MAP_KEY not set yet)', latest: 'Latest',
    unknownLc: 'Unknown', perHour: 'per hour', per3h: 'per 3 hours',
    of: 'of', share: 'of total',
    navLive: 'Live map', navHistory: '7-day history',
    hTitle: '7-day hotspot history', hStep: 'Period', h12: '12 hours', hDaily: 'Daily',
    hView: 'Map view', hPoints: 'Hotspots', hFreq: 'Occurrence', hEvents: 'Fire events',
    hPlay: 'Play', hLoop: 'Loop', hPause: 'Pause', hPrev: 'Previous period', hNext: 'Next period', hAll: 'All 7 days', hUntil: 'until',
    hToday: 'Today', hYesterday: 'Yesterday', h23: '2–3 days ago', h46: '4–6 days ago',
    hForest: 'Forest', hCrop: 'Cropland', hOther: 'Other', hNew: 'New', hContinuing: 'Continuing',
    hKTotal: 'Hotspots, 7 days', hKEvents: 'Fire events', hActive24: 'seen in last 24 h', hKPeak: 'Peak day', hKLongest: 'Longest-lasting fire',
    hDay: 'day', hDays: 'days', hSelected: 'Selected period', hVsPrev: 'vs previous day', hNotFinished: 'Period not finished yet',
    hMatrixProv: 'Province by period', hMatrixDist: 'District by period', hSum: 'Total', hLandTitle: 'Land use over time', hEvTitle: 'Fire events: new and continuing',
    hEvTable: 'Largest fire events', hPlace: 'Place', hActivity: 'When seen', hFirst: 'First seen', hLast: 'Last seen', hDetections: 'Detections',
    hMaxFrp: 'Max FRP (MW)', hStatus: 'Status', hIndustry: 'Possible factory', hActive: 'Seen in 24 h', hQuiet: 'Not seen in 24 h', hEvent: 'Fire event', hSeenOn: 'Seen on', hNear: 'Near',
    hLegWhen: 'Day detected', hLegPoints: 'Hotspots', hThisPeriod: 'This period', hEarlier: 'Earlier', hLegFreq: 'Days with hotspots', hCell: 'cells', hKm: 'km',
    hLegEvents: 'Days the fire was seen', hLegSize: 'Larger circle = more detections', hCumulative: 'Total up to the selected period',
    hLight: 'Map', hSat: 'Satellite', hClickPeriod: 'Click to pick a period', hCsvEvents: 'Events CSV', hCsvRows: 'Hotspots CSV',
    hOld: 'The data file does not cover 7 days yet. Run scripts/fetch_firms.py again.',
    hNote: 'A fire event is 3 or more hotspots linked by steps of at most 1 km and 36 hours. It is a satellite estimate, not a confirmed fire report. One fire can be detected by several satellites, and clouds can hide fires. Heat on built-up land seen on 3 or more days is tagged “Possible factory” and is not counted as the longest-lasting fire. Days here are Thai calendar days (00:00–24:00), so totals can differ from the rolling 24 hours above.',
  },
};

let lang = localStorage.getItem('lang') || 'th';
export const getLang = () => lang;
export const t = (k) => (STR[lang] && STR[lang][k]) ?? STR.en[k] ?? k;

export function setLang(l) {
  lang = l;
  localStorage.setItem('lang', l);
  document.documentElement.lang = l;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('.lang button').forEach((b) => b.classList.toggle('active', b.dataset.lang === l));
  document.title = `${t('title')} | ${lang === 'th' ? 'Thailand Hotspot Monitor' : 'ระบบติดตามจุดความร้อน'}`;
}

const nf = () => new Intl.NumberFormat(lang === 'th' ? 'th-TH' : 'en-GB');
export const fmtNum = (n) => nf().format(n);

// All times shown in Thailand local time (UTC+7)
export function fmtTime(unixSec, withDate = true) {
  const opts = { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false };
  if (withDate) Object.assign(opts, { day: 'numeric', month: 'short' });
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', opts).format(new Date(unixSec * 1000));
}
