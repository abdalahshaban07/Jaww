import { Component, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { IconComponent } from './icon.component';
import { SceneComponent, type Phase } from './scene.component';
import { load, save } from './storage';
import { defaults, fetchForecast, searchPlaces, kindOf, kindLabel, iconName, labelFor, fmtTemp, compass, advice, placeKey, smoothPath, sunProgress, quadPoint, type Forecast, type Place, type Kind } from './weather';

const T = {
  ar: { search: 'ابحث عن مدينة', searching: 'بدوّر...', noResults: 'مفيش مدينة بالاسم ده', feels: 'الإحساس', humidity: 'الرطوبة', wind: 'الرياح', pressure: 'الضغط', sunrise: 'الشروق', sunset: 'الغروب', uv: 'الأشعة فوق البنفسجية',
    hourly: 'الساعات الجاية', daily: '٧ أيام', saved: 'مدنك', prev: 'الساعات اللي قبل', next: 'الساعات اللي بعد', save: 'احفظ المدينة', unsave: 'شيل من المحفوظات', locate: 'موقعي', loading: 'بنحمّل الطقس...', offline: 'مفيش اتصال. عرض آخر تحديث محفوظ', retry: 'حاول تاني', failed: 'تعذّر تحميل الطقس',
    today: 'النهارده', geoDenied: 'مش قادر أحدد موقعك', live: 'مباشر', cached: 'نسخة محفوظة', localTime: 'توقيت المدينة', fetched: 'اتحمّل', unit: 'الوحدة', lang: 'اللغة', source: 'بيانات الطقس من Open-Meteo.com',
    cloudCover: 'الغيوم', visibility: 'الرؤية', km: 'كم', now: 'دلوقتي', cond: 'الحالة دلوقتي', dayLen: 'طول النهار', uvMax: 'أعلى أشعة النهارده', demoBadge: 'مشهد تجريبي للتصميم - مش الطقس الفعلي', forecastAt: 'توقع', backNow: 'ارجع لدلوقتي', details: 'التفاصيل', scrub: 'تحرك في توقعات ٢٤ ساعة', actualNow: 'الوقت الفعلي' },
  en: { search: 'Search a city', searching: 'Searching...', noResults: 'No city with that name', feels: 'Feels like', humidity: 'Humidity', wind: 'Wind', pressure: 'Pressure', sunrise: 'Sunrise', sunset: 'Sunset', uv: 'UV index',
    hourly: 'Next hours', daily: '7 days', saved: 'Your cities', prev: 'Earlier hours', next: 'Later hours', save: 'Save city', unsave: 'Remove from saved', locate: 'My location', loading: 'Loading weather...', offline: 'Offline. Showing the last saved update', retry: 'Retry', failed: 'Could not load weather',
    today: 'Today', geoDenied: 'Could not get your location', live: 'Live', cached: 'Cached copy', localTime: 'Local time in the city', fetched: 'Fetched', unit: 'Unit', lang: 'Language', source: 'Weather data by Open-Meteo.com',
    cloudCover: 'Cloud cover', visibility: 'Visibility', km: 'km', now: 'Now', cond: 'Current condition', dayLen: 'Day length', uvMax: "Today's max UV", demoBadge: 'Simulated design scene - not live conditions', forecastAt: 'Forecast', backNow: 'Back to now', details: 'Details', scrub: 'Scrub the 24-hour forecast', actualNow: 'Actual time' },
};

const demoParam = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('demo') : null;
const demoCode: Record<string, number> = { clear: 0, cloud: 3, fog: 45, rain: 63, snow: 73, storm: 95 };

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, IconComponent, SceneComponent, DecimalPipe],
  templateUrl: './app.html',
})
export class App {
  lang = signal<'ar' | 'en'>(load('jaww:lang', 'ar'));
  unit = signal<'C' | 'F'>(load('jaww:unit', 'C'));
  saved = signal<Place[]>(load('jaww:saved', defaults));
  current = signal<Place>(load('jaww:current', defaults[0]));
  cache = signal<Record<string, Forecast>>(load('jaww:cache', {}));
  data = signal<Forecast | null>(null);
  state = signal<'loading' | 'ok' | 'offline' | 'error'>('loading');
  q = signal('');
  results = signal<Place[] | null>(null);
  busy = signal(false);
  msg = signal('');
  shown = signal<number | null>(null);
  readonly demo = !!demoParam;
  selIdx = signal(0);
  searchOpen = signal(false);
  private ac: AbortController | null = null;
  private traf = 0;
  private reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  t = computed(() => T[this.lang()]);
  view = computed(() => {
    const d = this.data();
    if (!d) return null;
    const i = Math.min(this.selIdx(), d.hourly.length - 1);
    const h = d.hourly[i];
    const date = h.time.slice(0, 10);
    const day = d.daily.find(x => x.date === date) ?? d.daily[0];
    const minsOf = (s: string) => +s.slice(11, 13) * 60 + +s.slice(14, 16);
    const t = minsOf(h.time), r = minsOf(day.sunrise), e = minsOf(day.sunset);
    let phase: Phase, frac: number;
    if (t >= r && t <= e) { phase = 'day'; frac = (t - r) / (e - r || 1); }
    else { phase = 'night'; const nl = 1440 - (e - r); const into = t > e ? t - e : t + 1440 - e; frac = into / (nl || 1); }
    return { h, i, phase, frac: Math.min(1, Math.max(0, frac)), isNow: i === 0, day };
  });
  kind = computed<Kind>(() => {
    if (demoParam) return (demoParam.replace('-night', '') || 'clear') as Kind;
    const v = this.view();
    return v ? (v.isNow ? kindOf(this.data()!.current.code) : kindOf(v.h.code)) : 'cloud';
  });
  night = computed(() => {
    if (demoParam) return demoParam.endsWith('-night');
    return this.view()?.phase === 'night';
  });
  isSaved = computed(() => this.saved().some(s => placeKey(s) === placeKey(this.current())));
  readonly maxRange = computed(() => {
    const d = this.data()?.daily ?? [];
    return { lo: Math.min(...d.map(x => x.min)), hi: Math.max(...d.map(x => x.max)) };
  });

  curve = computed(() => {
    const h = this.data()?.hourly ?? [];
    if (h.length < 2) return null;
    const W = 720, H = 180, padT = 36, padB = 46, padX = 16;
    const temps = h.map(x => x.temp);
    const lo = Math.min(...temps), hi = Math.max(...temps), span = hi - lo || 1;
    const pts = h.map((x, i) => ({
      i, time: x.time, temp: x.temp, pop: x.pop,
      x: padX + (i * (W - 2 * padX)) / (h.length - 1),
      y: padT + (1 - (x.temp - lo) / span) * (H - padT - padB),
    }));
    const line = smoothPath(pts);
    const area = `${line}L${pts[pts.length - 1].x},${H} L${pts[0].x},${H} Z`;
    return { W, H, pts, line, area };
  });

  sun = computed(() => {
    const d = this.data();
    if (!d) return null;
    const p0 = { x: 8, y: 62 }, c = { x: 75, y: -16 }, p1 = { x: 142, y: 62 };
    const t = sunProgress(d.daily[0].sunrise, d.daily[0].sunset, d.localTime);
    const dot = quadPoint(t, p0, c, p1);
    const dayMins = (+d.daily[0].sunset.slice(11, 13) * 60 + +d.daily[0].sunset.slice(14, 16)) - (+d.daily[0].sunrise.slice(11, 13) * 60 + +d.daily[0].sunrise.slice(14, 16));
    return { t, dot, up: !d.current.isDay && t === 0 || t >= 1 ? false : d.current.isDay, dayLen: `${Math.floor(dayMins / 60)}:${String(dayMins % 60).padStart(2, '0')}` };
  });

  humidityRing = computed(() => {
    const d = this.data();
    const r = 26, circ = 2 * Math.PI * r;
    const frac = d ? d.current.humidity / 100 : 0;
    return { r, circ, dash: `${(frac * circ).toFixed(1)} ${circ.toFixed(1)}` };
  });

  uvArc = computed(() => {
    const d = this.data();
    const v = d ? Math.min(1, d.daily[0].uv / 11) : 0;
    const len = Math.PI * 30;
    return { len, dash: `${(v * len).toFixed(1)} ${len.toFixed(1)}` };
  });

  constructor() {
    effect(() => { document.documentElement.lang = this.lang(); document.documentElement.dir = this.lang() === 'ar' ? 'rtl' : 'ltr'; save('jaww:lang', this.lang()); });
    effect(() => { save('jaww:unit', this.unit()); });
    effect(() => { save('jaww:saved', this.saved()); });
    effect(() => { save('jaww:current', this.current()); });
    effect(() => { save('jaww:cache', this.cache()); });
    effect(() => { const cls = `k-${this.kind()}${this.night() ? ' night' : ''}`; document.body.className = cls; document.documentElement.className = cls; });
    effect(() => { const p = this.current(); queueMicrotask(() => this.load(p)); }, { allowSignalWrites: true });
  }

  key = placeKey;
  fmt(c: number) { return fmtTemp(c, this.unit()); }
  shownTemp() { const s = this.shown(); const d = this.data(); return d ? this.fmt(s ?? d.current.temp) : '--'; }
  hhmm(s: string) { return s.slice(11, 16); }
  compassOf(d: number) { return compass(d, this.lang()); }
  adviceText() {
    const d = this.data(); if (!d) return '';
    if (demoParam) {
      const fake = { ...d, current: { ...d.current, code: demoCode[demoParam.replace('-night', '')] ?? d.current.code }, hourly: d.hourly.map(h => ({ ...h, pop: 0 })) };
      return advice(fake, this.lang());
    }
    return advice(d, this.lang());
  }
  cachedTemp(p: Place) { const c = this.cache()[placeKey(p)]; return c ? this.fmt(c.current.temp) : ''; }
  cachedKind(p: Place): string | null { const c = this.cache()[placeKey(p)]; return c ? iconName(kindOf(c.current.code), c.current.isDay) : null; }
  iconFor(code: number, day: boolean) { return iconName(kindOf(code), day); }
  rail(el: HTMLElement, dir: 1 | -1) {
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * el.clientWidth * 0.8, behavior: 'smooth' });
  }
  nowLabel() { return labelFor(this.kind(), !this.night(), this.lang()); }
  viewIcon() { return iconName(this.kind(), !this.night()); }
  nowIcon() { return iconName(this.kind(), !this.night()); }
  weekday(date: string) { return new Date(date + 'T12:00').toLocaleDateString(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long' }); }
  barStyle(min: number, max: number) {
    const { lo, hi } = this.maxRange(); const span = hi - lo || 1;
    return { 'inset-inline-start': ((min - lo) / span) * 100 + '%', width: Math.max(8, ((max - min) / span) * 100) + '%' };
  }
  windStyle(deg: number) { return { transform: `rotate(${deg}deg)` }; }
  fetchedAt(f: Forecast) { return new Date(f.fetchedAt).toLocaleString(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  localTimeLabel(f: Forecast) {
    const d = new Date(f.localTime);
    return d.toLocaleString(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  private tween(to: number) {
    cancelAnimationFrame(this.traf);
    const from = this.shown();
    if (from === null || this.reduceMotion || Math.abs(to - from) < 0.4) { this.shown.set(to); return; }
    const t0 = performance.now();
    const step = (n: number) => {
      const k = Math.min(1, (n - t0) / 650);
      const e = 1 - Math.pow(1 - k, 3);
      this.shown.set(from + (to - from) * e);
      if (k < 1) this.traf = requestAnimationFrame(step);
    };
    this.traf = requestAnimationFrame(step);
  }

  async load(p: Place) {
    this.ac?.abort(); const ac = new AbortController(); this.ac = ac;
    this.state.set('loading');
    try {
      const f = await fetchForecast(p, ac.signal);
      this.data.set(f); this.state.set('ok');
      this.cache.update(c => ({ ...c, [placeKey(p)]: f }));
      this.selIdx.set(0);
      this.tween(f.current.temp);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      const c = this.cache()[placeKey(p)];
      if (c) { this.data.set(c); this.state.set('offline'); this.tween(c.current.temp); } else { this.data.set(null); this.state.set('error'); }
    }
  }

  async doSearch() {
    if (!this.q().trim()) return;
    this.busy.set(true); this.msg.set('');
    try { const r = await searchPlaces(this.q().trim(), this.lang()); this.results.set(r); if (!r.length) this.msg.set(this.t().noResults); }
    catch { this.msg.set(this.t().failed); this.results.set(null); }
    this.busy.set(false);
  }
  pick(p: Place) { this.current.set(p); this.results.set(null); this.q.set(''); this.msg.set(''); this.searchOpen.set(false); }
  locate() {
    navigator.geolocation?.getCurrentPosition(
      pos => this.pick({ name: this.lang() === 'ar' ? 'موقعي' : 'My location', country: '', lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => this.msg.set(this.t().geoDenied));
  }
  toggleSave() {
    const d = this.data(); if (!d) return;
    this.saved.update(s => (this.isSaved() ? s.filter(x => placeKey(x) !== placeKey(this.current())) : [...s, d.place]));
  }
  retry() { this.load(this.current()); }
  scrub(i: number) {
    this.selIdx.set(i);
    const v = this.view();
    if (v) this.tween(v.isNow && this.data() ? this.data()!.current.temp : v.h.temp);
  }
  backToNow() { this.scrub(0); }
  fmtH(time: string) { return time.slice(11, 16); }
  weekdayOf(date: string) { return new Date(date + 'T12:00').toLocaleDateString(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long' }); }
  viewDayLabel() {
    const v = this.view(); if (!v) return '';
    return `${this.weekdayOf(v.h.time.slice(0, 10))} ${this.fmtH(v.h.time)}`;
  }
  viewFullLabel() {
    const v = this.view(); if (!v) return '';
    return new Date(v.h.time).toLocaleString(this.lang() === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  toggleSearchPanel() { this.searchOpen.update(v => !v); if (!this.searchOpen()) { this.results.set(null); this.msg.set(''); } }
  scrollDetails() { document.getElementById('details')?.scrollIntoView({ behavior: 'smooth' }); }
}
