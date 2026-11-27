export interface Place { name: string; country: string; lat: number; lon: number; tz?: string; admin?: string }
export interface Forecast {
  fetchedAt: number; place: Place; localTime: string; timezone: string;
  current: { temp: number; feels: number; humidity: number; code: number; wind: number; windDir: number; pressure: number; isDay: boolean; visibility: number | null; cloud: number | null };
  hourly: { time: string; temp: number; code: number; pop: number; day: boolean }[];
  daily: { date: string; code: number; max: number; min: number; sunrise: string; sunset: string; uv: number }[];
}

export type Kind = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';
export function kindOf(code: number): Kind {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2 || code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloud';
}
export const kindLabel: Record<Kind, { ar: string; en: string; icon?: string }> = {
  clear: { ar: 'صافي', en: 'Clear' }, cloud: { ar: 'غائم', en: 'Cloudy' }, fog: { ar: 'ضباب', en: 'Fog' },
  rain: { ar: 'مطر', en: 'Rain' }, snow: { ar: 'ثلج', en: 'Snow' }, storm: { ar: 'عاصفة رعدية', en: 'Thunderstorm' },
};
export function iconName(kind: Kind, isDay: boolean): string { return kind === 'clear' && !isDay ? 'moon' : kind; }
export function labelFor(kind: Kind, isDay: boolean, lang: 'ar' | 'en'): string {
  if (kind === 'clear' && !isDay) return lang === 'ar' ? 'سماء صافية ليلًا' : 'Clear night';
  return kindLabel[kind][lang];
}
export const toF = (c: number) => Math.round(c * 9 / 5 + 32);
export const fmtTemp = (c: number, unit: 'C' | 'F') => `${unit === 'C' ? Math.round(c) : toF(c)}°`;
export function compass(deg: number, lang: 'ar' | 'en') {
  const en = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], ar = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  return (lang === 'ar' ? ar : en)[Math.round(((deg % 360) / 45)) % 8];
}
export function advice(f: Forecast, lang: 'ar' | 'en'): string {
  const k = kindOf(f.current.code), t = f.current.temp, pop = Math.max(...f.hourly.slice(0, 12).map(h => h.pop), 0);
  if (k === 'storm') return lang === 'ar' ? 'عاصفة رعدية: خليك في مكان آمن.' : 'Thunderstorm: stay somewhere safe.';
  if (pop >= 50 || k === 'rain') return lang === 'ar' ? 'خد شمسية معاك.' : 'Take an umbrella.';
  if (t >= 35) return lang === 'ar' ? 'حر شديد: اشرب مياه وتجنب الشمس.' : 'Very hot: drink water and avoid midday sun.';
  if (t <= 10) return lang === 'ar' ? 'جو بارد: البس تقيل.' : 'Cold out: dress warm.';
  return lang === 'ar' ? 'جو مناسب للخروج.' : 'A good day to be outside.';
}

export function parseForecast(place: Place, json: any, now = Date.now()): Forecast {
  const c = json.current, h = json.hourly, d = json.daily;
  if (!c || !h || !d) throw new Error('bad response');
  const idx = Math.max(0, h.time.findIndex((x: string) => x >= c.time.slice(0, 13)));
  return {
    fetchedAt: now, place, localTime: c.time, timezone: json.timezone ?? place.tz ?? '',
    current: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, code: c.weather_code, wind: c.wind_speed_10m, windDir: c.wind_direction_10m, pressure: c.pressure_msl, isDay: !!c.is_day, visibility: typeof c.visibility === 'number' ? c.visibility / 1000 : null, cloud: typeof c.cloud_cover === 'number' ? c.cloud_cover : null },
    hourly: h.time.slice(idx, idx + 24).map((time: string, i: number) => ({ time, temp: h.temperature_2m[idx + i], code: h.weather_code[idx + i], pop: h.precipitation_probability[idx + i] ?? 0, day: h.is_day ? !!h.is_day[idx + i] : true })),
    daily: d.time.map((date: string, i: number) => ({ date, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], sunrise: d.sunrise[i], sunset: d.sunset[i], uv: d.uv_index_max[i] })),
  };
}

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEO = 'https://geocoding-api.open-meteo.com/v1/search';

export async function searchPlaces(q: string, lang: 'ar' | 'en', signal?: AbortSignal): Promise<Place[]> {
  const r = await fetch(`${GEO}?name=${encodeURIComponent(q)}&count=6&language=${lang}`, { signal });
  if (!r.ok) throw new Error('geo ' + r.status);
  const j = await r.json();
  return (j.results ?? []).map((x: any) => ({ name: x.name, country: x.country ?? '', admin: x.admin1, lat: x.latitude, lon: x.longitude, tz: x.timezone }));
}

export async function fetchForecast(p: Place, signal?: AbortSignal): Promise<Forecast> {
  const url = `${FORECAST}?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,is_day,visibility,cloud_cover&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&timezone=auto&forecast_days=7`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('forecast ' + r.status);
  return parseForecast(p, await r.json());
}

export const defaults: Place[] = [
  { name: 'Cairo', country: 'Egypt', lat: 30.0626, lon: 31.2497 },
  { name: 'Alexandria', country: 'Egypt', lat: 31.2001, lon: 29.9187 },
  { name: 'Riyadh', country: 'Saudi Arabia', lat: 24.6877, lon: 46.7219 },
  { name: 'Dubai', country: 'United Arab Emirates', lat: 25.0657, lon: 55.17128 },
];
export const placeKey = (p: Place) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

export function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0].x},${pts[0].y}` : '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)},${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)},${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}
const mins = (s: string) => +s.slice(11, 13) * 60 + +s.slice(14, 16);
export function sunProgress(sunrise: string, sunset: string, local: string): number {
  const r = mins(sunrise), e = mins(sunset);
  if (e <= r) return 0;
  return Math.min(1, Math.max(0, (mins(local) - r) / (e - r)));
}
export function quadPoint(t: number, p0: { x: number; y: number }, c: { x: number; y: number }, p1: { x: number; y: number }) {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y };
}
