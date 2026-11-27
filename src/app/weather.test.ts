import { describe, it, expect } from 'vitest';
import { iconName, labelFor, kindOf, toF, fmtTemp, compass, parseForecast, advice, placeKey } from './weather';
const json = { timezone: 'Africa/Cairo', current: { time: '2026-11-23T11:30', temperature_2m: 22.5, apparent_temperature: 22, relative_humidity_2m: 50, weather_code: 3, wind_speed_10m: 10, wind_direction_10m: 90, pressure_msl: 1015, is_day: 1 },
  hourly: { time: ['2026-11-23T10:00', '2026-11-23T11:00', '2026-11-23T12:00'], temperature_2m: [20, 22, 23], weather_code: [0, 3, 3], precipitation_probability: [0, 10, 70], is_day: [1, 1, 0] },
  daily: { time: ['2026-11-23'], weather_code: [3], temperature_2m_max: [25], temperature_2m_min: [15], sunrise: ['2026-11-23T06:15'], sunset: ['2026-11-23T16:55'], uv_index_max: [5] } };
describe('jaww', () => {
  it('maps codes', () => { expect(kindOf(0)).toBe('clear'); expect(kindOf(63)).toBe('rain'); expect(kindOf(75)).toBe('snow'); expect(kindOf(95)).toBe('storm'); expect(kindOf(45)).toBe('fog'); });
  it('converts units', () => { expect(toF(0)).toBe(32); expect(fmtTemp(100, 'F')).toBe('212°'); expect(fmtTemp(21.6, 'C')).toBe('22°'); });
  it('compass wraps', () => { expect(compass(0, 'en')).toBe('N'); expect(compass(359, 'en')).toBe('N'); expect(compass(90, 'en')).toBe('E'); });
  it('parses forecast starting at current hour', () => { const f = parseForecast({ name: 'X', country: 'Y', lat: 1, lon: 2 }, json); expect(f.hourly[0].temp).toBe(22); expect(f.daily[0].max).toBe(25); expect(f.current.isDay).toBe(true); expect(f.localTime).toBe('2026-11-23T11:30'); expect(f.timezone).toBe('Africa/Cairo'); });
  it('hourly carries day/night and clear night uses moon', () => { const f = parseForecast({ name: 'X', country: 'Y', lat: 1, lon: 2 }, json); expect(f.hourly.map(h => h.day)).toEqual([true, false]); expect(iconName('clear', false)).toBe('moon'); expect(iconName('clear', true)).toBe('clear'); expect(labelFor('clear', false, 'en')).toBe('Clear night'); });
  it('rejects malformed response', () => expect(() => parseForecast({ name: 'X', country: 'Y', lat: 1, lon: 2 }, {})).toThrow());
  it('advice uses rain chance', () => { const f = parseForecast({ name: 'X', country: 'Y', lat: 1, lon: 2 }, json); expect(advice(f, 'en')).toBe('Take an umbrella.'); });
  it('place key', () => expect(placeKey({ name: 'a', country: '', lat: 30.0626, lon: 31.2497 })).toBe('30.06,31.25'));
});
