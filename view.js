// Formátovanie, grafy a tabuľky spoločné pre obrazovku aj PDF.
import { TZ, hours } from './model.js';

const nf = d => new Intl.NumberFormat('sk-SK', { minimumFractionDigits: d, maximumFractionDigits: d });
const formats = [0, 1, 2].map(nf);
export const num = (x, d = 0) => (x == null ? '–' : formats[d].format(x).replace(/[\u00a0\u202f]/g, ' '));
const time = new Intl.DateTimeFormat('sk-SK', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const hm = t => time.format(t * 1000);
export const dateLabel = (date, opt = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Intl.DateTimeFormat('sk-SK', { ...opt, timeZone: 'UTC' }).format(new Date(date)).replace(/\u00a0/g, ' ');
export const MONTHS = ['Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún', 'Júl', 'August', 'September', 'Október', 'November', 'December'];

const M = { l: 46, r: 8, t: 12, b: 24 };
export const slotAt = (x, w, n) => Math.max(0, Math.min(n - 1, Math.floor((x - M.l) / (w - M.l - M.r) * n)));

/** kind: 'bar' | 'area' | 'step'; labels: [index, text][] */
export function chart({ values, labels, color, kind, w, h = 200 }) {
  const known = values.filter(v => v != null);
  const lo = Math.min(0, ...known), hi = Math.max(0, ...known);
  const raw = (hi - lo || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find(k => k * mag >= raw) * mag;
  const y0 = Math.floor(lo / step) * step, y1 = Math.max(step, Math.ceil(hi / step) * step);
  const x = i => M.l + i / values.length * (w - M.l - M.r);
  const y = v => M.t + (y1 - v) / (y1 - y0) * (h - M.t - M.b);
  const f = v => v.toFixed(1);
  const text = (tx, ty, anchor, s) => `<text x="${f(tx)}" y="${f(ty)}" text-anchor="${anchor}" font-family="Roboto, system-ui, sans-serif" font-size="11" fill="#5f5f5f">${s}</text>`;
  let s = '';
  for (let k = 0; k <= Math.round((y1 - y0) / step); k++) {
    const v = y0 + k * step, zero = Math.abs(v) < step / 1e3;
    s += `<line x1="${M.l}" x2="${w - M.r}" y1="${f(y(v))}" y2="${f(y(v))}" stroke="${zero ? '#8a8a8a' : '#e3e3e3'}" stroke-width="1"/>`;
    s += text(M.l - 6, y(v) + 4, 'end', num(zero ? 0 : v, step >= 1 ? 0 : step >= 0.1 ? 1 : 2));
  }
  if (kind === 'bar') {
    values.forEach((v, i) => {
      const bw = Math.min(40, (x(1) - x(0)) * 0.7), cx = (x(i) + x(i + 1)) / 2;
      s += `<rect x="${f(cx - bw / 2)}" y="${f(y(v))}" width="${f(bw)}" height="${f(y(0) - y(v))}" rx="3" fill="${color}"/>`;
    });
  } else {
    let d = '', open = false;
    values.forEach((v, i) => {
      if (v == null) { open = false; return; }
      d += kind === 'step' ? `${open ? 'L' : 'M'}${f(x(i))} ${f(y(v))}L${f(x(i + 1))} ${f(y(v))}` : `${open ? 'L' : 'M'}${f((x(i) + x(i + 1)) / 2)} ${f(y(v))}`;
      open = true;
    });
    if (kind === 'area') s += `<path d="${d}L${f(x(values.length - 0.5))} ${f(y(0))}L${f(x(0.5))} ${f(y(0))}Z" fill="${color}" fill-opacity="0.18"/>`;
    s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  for (const [i, l] of labels) s += text(kind === 'bar' ? (x(i) + x(i + 1)) / 2 : x(i), h - 6, 'middle', l);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`;
}

const dayLabels = day => day.slots.flatMap((s, i) => (i && hm(s.t).endsWith(':00') && +hm(s.t).slice(0, 2) % 4 === 0 ? [[i, hm(s.t)]] : []));
export const powerChart = (day, w) => chart({ values: day.slots.map(s => s.kw), labels: dayLabels(day), color: '#f47230', kind: 'area', w });
export const priceChart = (day, w) => chart({ values: day.slots.map(s => s.price), labels: dayLabels(day), color: '#257de0', kind: 'step', w });
export const yearChart = (year, w) => chart({ values: year.months.map(m => m.kwh), labels: MONTHS.map((m, i) => [i, w < 500 ? i + 1 : m.slice(0, 3)]), color: '#f47230', kind: 'bar', w });

export const dayTiles = (d, p) => [
  ['Výroba za deň', `${num(d.kwh, 1)} kWh`],
  ['Na 1 kWp', `${num(d.kwh / p.kwp, 2)} kWh`],
  ['Najvyšší výkon', d.kwh ? `${num(d.peak.kw, 2)} kW o ${hm(d.peak.t)}` : '0 kW'],
  ['Dopad na panely', `${num(d.gti, 2)} kWh/m²`],
  ['Dopad na vodorovnú plochu', `${num(d.ghi, 2)} kWh/m²`],
  ['Slnečný svit (model)', `${num(d.sunHours, 1)} h`],
  ['Priemerná oblačnosť', `${num(d.cloud)} %`],
  ['Východ a západ slnka', `${hm(d.sunrise)} – ${hm(d.sunset)}`],
  ...(d.revenue == null ? [] : [
    ['Hodnota výroby na spote', `${num(d.revenue, 2)} €`],
    ['Priemerná cena dňa', `${num(d.avgPrice, 2)} €/MWh`],
    ['Cena vážená výrobou', d.weightedPrice == null ? '–' : `${num(d.weightedPrice, 2)} €/MWh`],
    ['Výroba pri zápornej cene', `${num(d.negativeKwh, 1)} kWh`],
  ]),
];
export const yearTiles = (y, p) => [
  ['Výroba za rok', `${num(y.total.kwh)} kWh`],
  ['Kolísanie medzi rokmi', `± ${num(y.total.sd)} kWh`],
  ['Na 1 kWp', `${num(y.total.kwh / p.kwp)} kWh`],
  ['Dopad na panely', `${num(y.total.gti)} kWh/m²`],
  ['Slnečné dni', `${num(y.total.sunny)} za rok`],
];
export const hourRows = d => [
  ['Hodina', 'Dopad (W/m²)', 'Teplota (°C)', 'Výroba (kWh)', 'Cena (€/MWh)', 'Hodnota (€)'],
  ...hours(d).map(h => [hm(h.t), num(h.g), num(h.temp, 1), num(h.kwh, 2), num(h.price, 2), num(h.revenue, 2)]),
];
export const weekRows = days => [
  ['Deň', 'Výroba (kWh)', 'Dopad (kWh/m²)', 'Svit (h)', 'Oblačnosť (%)', 'Hodnota (€)'],
  ...days.map(d => [dateLabel(d.date, { weekday: 'short', day: 'numeric', month: 'numeric' }), num(d.kwh, 1), num(d.gti, 2), num(d.sunHours, 1), num(d.cloud), num(d.revenue, 2)]),
];
const monthRow = (name, m) => [name, num(m.kwh), num(m.sd), num(m.kwh / m.days, 1), num(m.gti, 1), num(m.ghi, 1), num(m.sunny, 1)];
export const yearRows = y => [
  ['Mesiac', 'Výroba (kWh)', '± medzi rokmi', 'Denne (kWh)', 'Dopad na panely (kWh/m²)', 'Dopad vodorovne (kWh/m²)', 'Slnečné dni'],
  ...y.months.map((m, i) => monthRow(MONTHS[i], m)), monthRow('Spolu', y.total),
];
export const PRICE_NOTE = 'Cena OKTE pre tento deň ešte nie je zverejnená. Ceny na zajtra vychádzajú denne okolo 13:00.';
export const SUNNY_NOTE = 'Slnečný deň = priemerná oblačnosť pod 20 % (jasný deň podľa SHMÚ), počítané z modelu ERA5. Model ráta aj tenkú vysokú oblačnosť, preto ukazuje menej dní než stanice SHMÚ (v nížinách asi 60 – 75 ročne).';
