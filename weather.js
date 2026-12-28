// Volania Open-Meteo; bez DOM, aby ich vedela overiť aj kontrola v GitHub Actions.
import { apiAzimuth, TZ } from './model.js';

export async function getJson(url, params) {
  const res = await fetch(params ? `${url}?${new URLSearchParams(params)}` : url);
  if (res.status === 429) throw new Error('Bezplatný limit služby Open-Meteo je vyčerpaný. Skúste to neskôr.');
  if (!res.ok) throw new Error(`Služba vrátila chybu ${res.status}. Skúste to neskôr.`);
  return res.json();
}
const place = p => ({ latitude: p.lat, longitude: p.lon, tilt: p.tilt, azimuth: apiAzimuth(p.az), wind_speed_unit: 'ms' });
export const getForecast = p => getJson('https://api.open-meteo.com/v1/forecast', {
  ...place(p), forecast_days: 7, timeformat: 'unixtime', timezone: TZ,
  minutely_15: 'global_tilted_irradiance,shortwave_radiation,temperature_2m,wind_speed_10m,sunshine_duration',
  hourly: 'cloud_cover', daily: 'sunrise,sunset',
});
export const getArchive = p => {
  const last = new Date(Date.now() - 10 * 864e5).getUTCFullYear() - 1; // archív mešká asi 5 dní
  return getJson('https://archive-api.open-meteo.com/v1/archive', {
    ...place(p), start_date: `${last - 9}-01-01`, end_date: `${last}-12-31`, models: 'era5_seamless', timezone: 'auto',
    hourly: 'global_tilted_irradiance,temperature_2m,wind_speed_10m',
    daily: 'shortwave_radiation_sum,sunshine_duration,cloud_cover_mean',
  });
};
