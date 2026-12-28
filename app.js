import { forecastDays, typicalYear, apiAzimuth, TZ } from './model.js';
import { powerChart, priceChart, yearChart, dayTiles, yearTiles, hourRows, yearRows, dateLabel, num, hm, slotAt, MONTHS, PRICE_NOTE, SUNNY_NOTE } from './view.js';
import { dayPdf, yearPdf } from './pdf.js';

const $ = id => document.getElementById(id);
const form = $('form'), F = form.elements;
const KEY = 'fv-predpoved';
let plant, days, selected = 0, year, run = 0;

const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
const say = (node, text, error) => { node.textContent = text; node.className = error ? 'error' : 'note'; };
const fail = (node, e) => say(node, e instanceof TypeError ? 'Služba nie je dostupná. Skontrolujte pripojenie a skúste znova.' : e.message, true);

// --- dáta ---
async function getJson(url, params) {
  const res = await fetch(params ? `${url}?${new URLSearchParams(params)}` : url);
  if (res.status === 429) throw new Error('Bezplatný limit služby Open-Meteo je vyčerpaný. Skúste to neskôr.');
  if (!res.ok) throw new Error(`Služba vrátila chybu ${res.status}. Skúste to neskôr.`);
  return res.json();
}
const place = p => ({ latitude: p.lat, longitude: p.lon, tilt: p.tilt, azimuth: apiAzimuth(p.az), wind_speed_unit: 'ms' });
const getForecast = p => getJson('https://api.open-meteo.com/v1/forecast', {
  ...place(p), forecast_days: 7, timeformat: 'unixtime', timezone: TZ,
  minutely_15: 'global_tilted_irradiance,shortwave_radiation,temperature_2m,wind_speed_10m,sunshine_duration',
  hourly: 'cloud_cover', daily: 'sunrise,sunset',
});
const getArchive = p => {
  const last = new Date(Date.now() - 10 * 864e5).getUTCFullYear() - 1; // archív mešká asi 5 dní
  return getJson('https://archive-api.open-meteo.com/v1/archive', {
    ...place(p), start_date: `${last - 9}-01-01`, end_date: `${last}-12-31`, models: 'era5_seamless', timezone: 'auto',
    hourly: 'global_tilted_irradiance,temperature_2m,wind_speed_10m',
    daily: 'shortwave_radiation_sum,sunshine_duration,cloud_cover_mean',
  });
};
const getPrices = async () => new Map((await getJson('data/okte.json')).prices);

// --- vykreslenie ---
const tiles = (node, list) => node.replaceChildren(...list.map(([k, v]) => { const d = el('div'); d.append(el('dt', k), el('dd', v)); return d; }));
const table = (node, rows) => node.replaceChildren(...rows.map((r, i) => { const tr = el('tr'); tr.append(...r.map((c, j) => el(i && j ? 'td' : 'th', c, { scope: i ? 'row' : 'col' }))); return tr; }));

function draw(node, make, n, label, name) {
  const w = node.clientWidth;
  node.innerHTML = make(w); // len čísla a pevné popisky z view.js
  node.firstChild.setAttribute('role', 'img');
  node.firstChild.setAttribute('aria-label', name);
  const tip = el('div', '', { className: 'tip', hidden: true });
  node.append(tip);
  node.onpointermove = node.onpointerdown = e => {
    const x = e.clientX - node.getBoundingClientRect().left;
    tip.textContent = label(slotAt(x, w, n));
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(w - tip.offsetWidth, x + 12))}px`;
  };
  node.onpointerleave = () => { tip.hidden = true; };
}

function showDay() {
  const d = days[selected];
  $('days').replaceChildren(...days.map((x, i) => {
    const b = el('button', '', { type: 'button', onclick: () => { selected = i; showDay(); $('days').children[i].focus(); } });
    b.setAttribute('aria-pressed', i === selected);
    b.append(el('small', dateLabel(x.date, { weekday: 'short', day: 'numeric', month: 'numeric' })), el('strong', `${num(x.kwh, 1)} kWh`), el('small', `svit ${num(x.sunHours, 1)} h`));
    return b;
  }));
  $('daytitle').textContent = dateLabel(d.date);
  tiles($('tiles'), dayTiles(d, plant));
  $('pricenote').textContent = d.avgPrice == null ? PRICE_NOTE : '';
  $('pricebox').hidden = d.avgPrice == null;
  table($('hours'), hourRows(d));
  const at = i => hm(d.slots[i].t);
  draw($('chpower'), w => powerChart(d, w), d.slots.length, i => `${at(i)}  ${num(d.slots[i].kw, 2)} kW`, 'Priebeh výkonu počas dňa, hodnoty sú v hodinovej tabuľke');
  if (d.avgPrice != null) draw($('chprice'), w => priceChart(d, w), d.slots.length, i => `${at(i)}  ${num(d.slots[i].price, 2)} €/MWh`, 'Priebeh ceny počas dňa, hodnoty sú v hodinovej tabuľke');
}

function showYear() {
  tiles($('ytiles'), yearTiles(year, plant));
  table($('months'), yearRows(year));
  draw($('chyear'), w => yearChart(year, w), 12, i => `${MONTHS[i]}  ${num(year.months[i].kwh)} kWh`, 'Výroba po mesiacoch, hodnoty sú v tabuľke');
  say($('ystatus'), `Priemer rokov ${year.from} – ${year.to}. ${SUNNY_NOTE}`);
}

// --- výpočet ---
async function calculate() {
  if (!form.reportValidity()) return;
  const id = ++run;
  const p = { name: form.dataset.name, ac: F.ac.valueAsNumber || null };
  for (const k of ['lat', 'lon', 'kwp', 'tilt', 'az', 'loss']) p[k] = F[k].valueAsNumber;
  localStorage.setItem(KEY, JSON.stringify(p));
  year = null; $('year').hidden = $('pdfyear').hidden = true; say($('ystatus'), '');
  $('forecast').hidden = true;
  plant = p;
  say($('status'), 'Načítavam predpoveď…');
  try {
    let priceError = '';
    const [json, prices] = await Promise.all([getForecast(p), getPrices().catch(() => { priceError = 'Ceny OKTE sa nepodarilo načítať, zobrazujem len výrobu.'; return new Map(); })]);
    if (id !== run) return; // medzitým bol spustený novší výpočet
    days = forecastDays(json, p, prices); selected = 0;
    $('forecast').hidden = false;
    say($('status'), priceError, true);
    showDay();
  } catch (e) { if (id === run) fail($('status'), e); }
}

async function calculateYear() {
  if (!plant) return;
  const id = run, p = plant;
  $('calcyear').disabled = true;
  say($('ystatus'), 'Načítavam 10 rokov počasia, môže to chvíľu trvať…');
  try {
    const y = typicalYear(await getArchive(p), p);
    if (id !== run) return;
    year = y; $('year').hidden = $('pdfyear').hidden = false;
    showYear();
  } catch (e) { if (id === run) fail($('ystatus'), e); } finally { $('calcyear').disabled = false; }
}

// --- poloha ---
const map = L.map('map');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
const pin = L.circleMarker([0, 0], { radius: 9, color: '#fff', weight: 2, fillColor: '#f47230', fillOpacity: 1 }).addTo(map);
function setPlace(lat, lon, name = '', zoom = map.getZoom()) {
  F.lat.value = +lat.toFixed(5); F.lon.value = +lon.toFixed(5); form.dataset.name = name;
  pin.setLatLng([lat, lon]); map.setView([lat, lon], zoom);
}
const moveTo = (...a) => { setPlace(...a); calculate(); };
map.on('click', e => { const c = e.latlng.wrap(); moveTo(c.lat, c.lng); });
for (const k of ['lat', 'lon']) F[k].addEventListener('change', () => { if (F.lat.validity.valid && F.lon.validity.valid) setPlace(F.lat.valueAsNumber, F.lon.valueAsNumber); });

$('gps').onclick = () => {
  if (!navigator.geolocation) return say($('status'), 'Prehliadač nepodporuje určenie polohy. Zadajte obec alebo súradnice.', true);
  say($('status'), 'Zisťujem polohu…');
  navigator.geolocation.getCurrentPosition(
    g => moveTo(g.coords.latitude, g.coords.longitude, 'Moja poloha', 12),
    () => say($('status'), 'Polohu sa nepodarilo zistiť. Povoľte prístup k polohe alebo zadajte obec.', true),
    { enableHighAccuracy: true, timeout: 15000 });
};

let typing;
$('town').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
$('town').addEventListener('input', () => {
  clearTimeout(typing);
  const name = $('town').value.trim();
  if (name.length < 2) return $('towns').replaceChildren();
  typing = setTimeout(async () => {
    try {
      const { results = [] } = await getJson('https://geocoding-api.open-meteo.com/v1/search', { name, count: 5, language: 'sk', countryCode: 'SK' });
      if (name !== $('town').value.trim()) return;
      $('towns').replaceChildren(...(results.length ? results.map(r => {
        const li = el('li');
        li.append(el('button', [r.name, r.admin2, r.admin1].filter(Boolean).join(', '), { type: 'button', onclick: () => { $('towns').replaceChildren(); $('town').value = r.name; moveTo(r.latitude, r.longitude, r.name, 12); } }));
        return li;
      }) : [el('li', 'Obec sa nenašla.')]));
    } catch (e) { fail($('status'), e); }
  }, 350);
});

// --- ovládanie ---
async function exportPdf(button, node, make) {
  button.disabled = true;
  try { await make(); } catch (e) { fail(node, e); } finally { button.disabled = false; }
}
form.onsubmit = e => { e.preventDefault(); calculate(); };
$('calcyear').onclick = calculateYear;
$('pdfday').onclick = () => exportPdf($('pdfday'), $('status'), () => dayPdf(days[selected], days, plant));
$('pdfyear').onclick = () => exportPdf($('pdfyear'), $('ystatus'), () => yearPdf(year, plant));
let resizing;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (!$('forecast').hidden) showDay(); if (year) showYear(); }, 150); });

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* poškodené uloženie ignorujeme */ }
const start = { lat: 48.1486, lon: 17.1077, name: 'Bratislava', kwp: 10, tilt: 35, az: 180, loss: 14, ac: null, ...saved };
for (const k of ['kwp', 'tilt', 'az', 'loss', 'ac']) F[k].value = start[k] ?? '';
setPlace(start.lat, start.lon, start.name, 11);
calculate();
