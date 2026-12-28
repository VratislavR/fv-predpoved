// OKTE neposiela CORS hlavičky, preto ceny do repozitára sťahuje GitHub Action.
import { writeFile } from 'node:fs/promises';
import { dayKey } from '../model.js';

const now = Date.now() / 1000;
const url = `https://isot.okte.sk/api/v1/dam/results?deliveryDayFrom=${dayKey(now)}&deliveryDayTo=${dayKey(now + 86400)}`;
const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
if (!res.ok) throw new Error(`OKTE vrátilo HTTP ${res.status}`);
const prices = (await res.json())
  .filter(r => r.publicationStatus === 'final' && Number.isFinite(r.price))
  .map(r => {
    const start = Date.parse(r.deliveryStart) / 1000;
    if (Date.parse(r.deliveryEnd) / 1000 - start !== 900) throw new Error('OKTE zmenilo dĺžku periódy, očakávam 15 min.');
    return [start, r.price];
  });
if (!prices.length) throw new Error('OKTE nevrátilo žiadne konečné ceny.');
await writeFile(new URL('../data/okte.json', import.meta.url), JSON.stringify({ updated: Math.floor(now), prices }) + '\n');
console.log(`Uložených ${prices.length} cien.`);
