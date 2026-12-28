// Overí skutočné odpovede Open-Meteo a porovná ročnú výrobu s orientačným rozsahom PVGIS pre Slovensko.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { forecastDays, typicalYear } from '../model.js';
import { getForecast, getArchive } from '../weather.js';
import { yearRows, weekRows } from '../view.js';

const p = { lat: 48.1486, lon: 17.1077, kwp: 1, tilt: 35, az: 180, loss: 14, ac: null };
const { prices } = JSON.parse(await readFile(new URL('../data/okte.json', import.meta.url)));
const print = rows => console.log(rows.map(r => r.join(' | ')).join('\n') + '\n');

const days = forecastDays(await getForecast(p), p, new Map(prices));
print(weekRows(days));
assert.equal(days.length, 7);
assert.ok(days[0].revenue != null, 'dnešku chýba cena');
assert.ok(days.every(d => d.kwh >= 0 && d.kwh < 9));

const south = typicalYear(await getArchive(p), p);
print(yearRows(south));
assert.ok(south.total.kwh > 1000 && south.total.kwh < 1300, `ročná výroba ${south.total.kwh} kWh/kWp je mimo rozsahu`);
