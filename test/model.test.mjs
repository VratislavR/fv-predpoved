import test from 'node:test';
import assert from 'node:assert/strict';
import { power, forecastDays, hours, typicalYear, apiAzimuth, dayKey } from '../model.js';

const p = { kwp: 10, loss: 14, ac: 0 };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

// n dní po 15 min; počas `sunSlots` periód (podľa ich začiatku) svieti 1000 W/m²
function forecast(start, slots, lit) {
  const time = Array.from({ length: slots }, (_, i) => start + i * 900);
  const fill = v => time.map(() => v);
  const g = time.map(t => (lit(t - 900) ? 1000 : 0));
  const hourly = time.filter(t => t % 3600 === 0);
  return {
    minutely_15: { time, global_tilted_irradiance: g, shortwave_radiation: g, temperature_2m: fill(10), wind_speed_10m: fill(2), sunshine_duration: g.map(x => x && 900) },
    hourly: { time: hourly, cloud_cover: hourly.map(() => 50) },
    daily: { time: [start], sunrise: [start], sunset: [start] },
  };
}

test('výkon: vzorec, tma, orezanie meničom, orientácia', () => {
  near(power(p, 1000, 10, 2), 10 * 0.97 * (1 - 0.0035 * (10 + 1000 / 39.3 - 25)) * 0.86);
  assert.equal(power(p, 0, -10, 0), 0);
  assert.equal(power({ ...p, ac: 5 }, 1000, 10, 2), 5);
  assert.deepEqual([90, 180, 270].map(apiAzimuth), [-90, 0, 90]);
});

test('perióda končiaca o 12:15 sa spáruje s cenou od 12:00', () => {
  const start = Date.parse('2026-12-27T23:00:00Z') / 1000, noon = start + 12 * 3600;
  const prices = new Map(Array.from({ length: 96 }, (_, i) => [start + i * 900, start + i * 900 === noon ? -100 : 50]));
  const [d] = forecastDays(forecast(start, 192, t => t === noon), p, prices);
  assert.equal(d.date, '2026-12-28');
  assert.equal(d.slots.length, 96);
  const kwh = power(p, 1000, 10, 2) / 4;
  near(d.kwh, kwh); near(d.revenue, -kwh / 10); near(d.negativeKwh, kwh); near(d.weightedPrice, -100); near(d.gti, 0.25);
  const h = hours(d);
  assert.equal(h.length, 24);
  near(h[12].kwh, kwh); near(h[12].price, 12.5); near(h[12].revenue, -kwh / 10);
});

test('chýbajúca cena počas výroby = žiadny výnos', () => {
  const start = Date.parse('2026-12-27T23:00:00Z') / 1000;
  const [d] = forecastDays(forecast(start, 192, t => t === start + 43200), p, new Map([[start, 50]]));
  assert.equal(d.revenue, null);
});

test('zmena času: 23 a 25 hodín', () => {
  for (const [iso, n] of [['2026-03-28T23:00:00Z', 23], ['2026-10-24T22:00:00Z', 25]]) {
    const start = Date.parse(iso) / 1000;
    const [d] = forecastDays(forecast(start, 200, () => false), p, new Map());
    assert.equal(hours(d).length, n);
    assert.equal(dayKey(d.slots.at(-1).t), d.date);
  }
});

test('typický rok: priemer rokov, odchýlka, slnečné dni', () => {
  const json = { hourly: { time: [], global_tilted_irradiance: [], temperature_2m: [], wind_speed_10m: [] }, daily: { time: [], cloud_cover_mean: [], sunshine_duration: [], shortwave_radiation_sum: [] } };
  for (const [y, g] of [[2024, 400], [2025, 600]])
    for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += 86400e3) {
      const day = new Date(t).toISOString().slice(0, 10);
      json.hourly.time.push(day + 'T12:00'); json.hourly.global_tilted_irradiance.push(g); json.hourly.temperature_2m.push(20); json.hourly.wind_speed_10m.push(2);
      json.daily.time.push(day); json.daily.cloud_cover_mean.push(day.endsWith('-01') ? 19 : 20); json.daily.sunshine_duration.push(3600); json.daily.shortwave_radiation_sum.push(3.6);
    }
  const y = typicalYear(json, p);
  assert.deepEqual([y.from, y.to, y.total.sunny], ['2024', '2025', 12]);
  near(y.months[0].kwh, 31 * (power(p, 400, 20, 2) + power(p, 600, 20, 2)) / 2);
  near(y.months[1].days, 28.5); near(y.total.gti, (366 * 0.4 + 365 * 0.6) / 2); near(y.total.kwh, y.months.reduce((s, m) => s + m.kwh, 0));
  assert.ok(y.total.sd > 0);
});
