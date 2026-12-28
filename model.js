// Čistý výpočet bez DOM; používa ho appka aj testy.
export const TZ = 'Europe/Bratislava';
const GAMMA = -0.0035; // teplotný koeficient výkonu c-Si [1/°C]
const OPTIC = 0.97; // odraz na skle, ktorý GTI z Open-Meteo nezahŕňa
const SLOT = 900;

const dayFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ });
export const dayKey = t => dayFmt.format(t * 1000);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const mean = (a, f) => sum(a, f) / a.length;

/** Kompas (0 = S, 90 = V, 180 = J, 270 = Z) -> Open-Meteo (0 = J, -90 = V, 90 = Z). */
export const apiAzimuth = compass => compass - 180;

/** AC výkon [kW] z ožiarenia v rovine panelov g [W/m²], teploty [°C] a vetra [m/s]. */
export function power(p, g, temp, wind) {
  const cell = temp + g / (26.9 + 6.2 * wind);
  const kw = p.kwp * (g / 1000) * OPTIC * (1 + GAMMA * (cell - 25)) * (1 - p.loss / 100);
  return Math.max(0, Math.min(kw, p.ac || Infinity));
}

/** Predpoveď po dňoch. prices: Map(začiatok 15-min periódy v unix s -> €/MWh). */
export function forecastDays(json, p, prices) {
  const m = json.minutely_15, days = new Map();
  m.time.forEach((end, i) => {
    const g = m.global_tilted_irradiance[i], temp = m.temperature_2m[i], wind = m.wind_speed_10m[i];
    if (g == null || temp == null || wind == null) throw new Error('Predpoveď počasia je neúplná.');
    const t = end - SLOT; // žiarenie je priemer za PREDCHÁDZAJÚCICH 15 min
    const key = dayKey(t);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push({ t, g, temp, kw: power(p, g, temp, wind), ghi: m.shortwave_radiation[i], sun: m.sunshine_duration[i], price: prices.get(t) ?? null });
  });
  const clouds = new Map();
  json.hourly.time.forEach((t, i) => clouds.set(dayKey(t), [...(clouds.get(dayKey(t)) ?? []), json.hourly.cloud_cover[i]]));

  return json.daily.time.map((t, i) => {
    const date = dayKey(t), slots = days.get(date);
    const kwh = sum(slots, s => s.kw) / 4;
    const priced = slots.every(s => s.price != null || !s.kw) && slots.some(s => s.price != null);
    const revenue = priced ? sum(slots, s => s.kw / 4 * (s.price ?? 0)) / 1000 : null;
    const peak = slots.reduce((a, b) => (b.kw > a.kw ? b : a));
    return {
      date, slots, kwh, revenue, peak,
      gti: sum(slots, s => s.g) / 4000, ghi: sum(slots, s => s.ghi) / 4000, sunHours: sum(slots, s => s.sun) / 3600,
      cloud: mean(clouds.get(date), x => x), sunrise: json.daily.sunrise[i], sunset: json.daily.sunset[i],
      avgPrice: priced ? mean(slots.filter(s => s.price != null), s => s.price) : null,
      weightedPrice: priced && kwh ? revenue / kwh * 1000 : null,
      negativeKwh: priced ? sum(slots.filter(s => s.price < 0), s => s.kw) / 4 : null,
    };
  });
}

/** Hodinová tabuľka dňa; delí podľa unix hodiny, takže sedí aj 23/25-hodinový deň. */
export function hours(day) {
  const by = new Map();
  for (const s of day.slots) {
    const h = Math.floor(s.t / 3600) * 3600;
    by.set(h, [...(by.get(h) ?? []), s]);
  }
  return [...by].map(([t, s]) => {
    const priced = s.every(x => x.price != null);
    return {
      t, g: mean(s, x => x.g), temp: mean(s, x => x.temp), kwh: sum(s, x => x.kw) / 4,
      price: priced ? mean(s, x => x.price) : null,
      revenue: priced ? sum(s, x => x.kw / 4 * x.price) / 1000 : null,
    };
  });
}

/** Typický rok: priemer mesačných súčtov cez všetky roky archívu. */
export function typicalYear(json, p) {
  const years = new Map();
  const cell = time => {
    const y = time.slice(0, 4);
    if (!years.has(y)) years.set(y, Array.from({ length: 12 }, () => ({ kwh: 0, gti: 0, ghi: 0, sunHours: 0, sunny: 0, days: 0 })));
    return years.get(y)[+time.slice(5, 7) - 1];
  };
  const h = json.hourly, d = json.daily;
  h.time.forEach((time, i) => {
    const g = h.global_tilted_irradiance[i];
    if (g == null || h.temperature_2m[i] == null || h.wind_speed_10m[i] == null) throw new Error('Archív počasia je neúplný.');
    const c = cell(time); // hodnota o 00:00 patrí predošlému dňu, ale v noci je nulová
    c.gti += g / 1000;
    c.kwh += power(p, g, h.temperature_2m[i], h.wind_speed_10m[i]);
  });
  d.time.forEach((time, i) => {
    if (d.cloud_cover_mean[i] == null || d.sunshine_duration[i] == null || d.shortwave_radiation_sum[i] == null) throw new Error('Archív počasia je neúplný.');
    const c = cell(time);
    c.days++;
    c.ghi += d.shortwave_radiation_sum[i] / 3.6; // MJ -> kWh
    c.sunHours += d.sunshine_duration[i] / 3600;
    c.sunny += d.cloud_cover_mean[i] < 20; // „jasný deň“ podľa SHMÚ
  });
  const all = [...years.values()];
  const stats = pick => {
    const rows = all.map(pick);
    const out = Object.fromEntries(Object.keys(rows[0]).map(k => [k, mean(rows, r => r[k])]));
    out.sd = Math.sqrt(sum(rows, r => (r.kwh - out.kwh) ** 2) / Math.max(1, rows.length - 1));
    return out;
  };
  const total = ms => Object.fromEntries(Object.keys(ms[0]).map(k => [k, sum(ms, x => x[k])]));
  const names = [...years.keys()];
  return { from: names[0], to: names.at(-1), months: Array.from({ length: 12 }, (_, i) => stats(y => y[i])), total: stats(total) };
}
