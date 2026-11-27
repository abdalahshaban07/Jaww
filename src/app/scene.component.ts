import { AfterViewInit, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild, inject } from '@angular/core';
import type { Kind } from './weather';

type P = { x: number; y: number; vx: number; vy: number; r: number; a: number; t: number; seed: number; len?: number };
type RGB = [number, number, number];
export type Phase = 'day' | 'night';

const DAY_STOPS: { f: number; top: RGB; mid: RGB; bot: RGB; hor: RGB }[] = [
  { f: 0.0, top: [26, 18, 58], mid: [96, 48, 92], bot: [216, 112, 82], hor: [255, 160, 104] },
  { f: 0.22, top: [12, 52, 102], mid: [26, 94, 160], bot: [90, 162, 216], hor: [172, 212, 242] },
  { f: 0.5, top: [10, 58, 122], mid: [30, 112, 192], bot: [112, 184, 238], hor: [196, 228, 252] },
  { f: 0.78, top: [16, 44, 96], mid: [42, 84, 150], bot: [150, 138, 168], hor: [252, 188, 138] },
  { f: 1.0, top: [24, 16, 54], mid: [92, 44, 88], bot: [228, 116, 84], hor: [255, 170, 112] },
];
const NIGHT_STOPS: { f: number; top: RGB; mid: RGB; bot: RGB; hor: RGB }[] = [
  { f: 0.0, top: [18, 12, 46], mid: [36, 22, 68], bot: [66, 40, 86], hor: [122, 82, 142] },
  { f: 0.5, top: [4, 6, 15], mid: [10, 16, 48], bot: [24, 31, 74], hor: [46, 60, 112] },
  { f: 1.0, top: [15, 12, 44], mid: [42, 27, 72], bot: [92, 54, 98], hor: [152, 98, 142] },
];
const KIND_TINT: Record<Kind, { mix: RGB; amt: number; dark: number }> = {
  clear: { mix: [255, 255, 255], amt: 0, dark: 0 },
  cloud: { mix: [96, 110, 134], amt: 0.42, dark: 0.14 },
  fog: { mix: [142, 152, 160], amt: 0.55, dark: 0.1 },
  rain: { mix: [52, 74, 104], amt: 0.5, dark: 0.3 },
  snow: { mix: [152, 174, 202], amt: 0.38, dark: 0.1 },
  storm: { mix: [30, 22, 54], amt: 0.55, dark: 0.42 },
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpRGB = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

function stopsAt(stops: typeof DAY_STOPS, f: number) {
  let i = 0;
  while (i < stops.length - 2 && f > stops[i + 1].f) i++;
  const a = stops[i], b = stops[i + 1];
  const k = Math.min(1, Math.max(0, (f - a.f) / (b.f - a.f || 1)));
  return { top: lerpRGB(a.top, b.top, k), mid: lerpRGB(a.mid, b.mid, k), bot: lerpRGB(a.bot, b.bot, k), hor: lerpRGB(a.hor, b.hor, k) };
}

@Component({
  selector: 'app-scene',
  standalone: true,
  template: '<canvas #cv aria-hidden="true"></canvas>',
  styles: [':host{position:absolute;inset:0;pointer-events:none}canvas{width:100%;height:100%;display:block}'],
})
export class SceneComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() kind: Kind = 'cloud';
  @Input() phase: Phase = 'day';
  @Input() frac = 0.5; // progress through daylight (or through the night)
  @ViewChild('cv', { static: true }) cv!: ElementRef<HTMLCanvasElement>;
  private zone = inject(NgZone);
  private ctx!: CanvasRenderingContext2D;
  private raf = 0;
  private w = 0; private h = 0;
  private parts: P[] = [];
  private splash: P[] = [];
  private stars: P[] = [];
  private towers: { x: number; w: number; h: number; wins: { x: number; y: number }[]; neon: boolean; antenna: boolean }[] = [];
  private bolt: { pts: { x: number; y: number }[]; life: number } | null = null;
  private flash = 0;
  private nextBolt = 2;
  private last = 0;
  private clock = 0;
  private ready = false;
  private cur = { top: [4, 6, 15] as RGB, mid: [10, 16, 48] as RGB, bot: [24, 31, 74] as RGB, hor: [46, 60, 112] as RGB, celX: 0.5, celY: 0.5, dark: 1 };
  private tgt = JSON.parse(JSON.stringify(this.cur)) as typeof this.cur;
  private reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private onResize = () => { this.size(); this.buildSkyline(); if (this.reduce) this.draw(); };

  ngAfterViewInit() {
    this.ctx = this.cv.nativeElement.getContext('2d')!;
    this.size();
    this.buildSkyline();
    this.build();
    this.targets(true);
    this.ready = true;
    if (this.reduce) { this.snap(); this.draw(); return; }
    addEventListener('resize', this.onResize);
    this.zone.runOutsideAngular(() => { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); });
  }
  ngOnChanges() { if (this.ready) { this.build(); this.targets(this.reduce); if (this.reduce) { this.snap(); this.draw(); } } }
  ngOnDestroy() { cancelAnimationFrame(this.raf); removeEventListener('resize', this.onResize); }

  private rnd(a: number, b: number) { return a + Math.random() * (b - a); }

  private size() {
    const el = this.cv.nativeElement.parentElement!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.w = el.clientWidth || innerWidth; this.h = el.clientHeight || innerHeight;
    const c = this.cv.nativeElement;
    c.width = this.w * dpr; c.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private targets(snap = false) {
    const base = stopsAt(this.phase === 'day' ? DAY_STOPS : NIGHT_STOPS, Math.min(1, Math.max(0, this.frac)));
    const tint = KIND_TINT[this.kind] ?? KIND_TINT.cloud;
    const mixTo = (c: RGB): RGB => { const m = lerpRGB(c, tint.mix, tint.amt); const d = 1 - tint.dark; return [m[0] * d, m[1] * d, m[2] * d]; };
    this.tgt.top = mixTo(base.top); this.tgt.mid = mixTo(base.mid); this.tgt.bot = mixTo(base.bot); this.tgt.hor = mixTo(base.hor);
    this.tgt.celX = 0.12 + 0.76 * this.frac;
    this.tgt.celY = 0.88 - 0.6 * Math.sin(Math.PI * this.frac);
    this.tgt.dark = this.phase === 'night' ? 1 : 0;
    if (snap) this.snap();
  }
  private snap() { this.cur = JSON.parse(JSON.stringify(this.tgt)); }

  private buildSkyline() {
    this.towers = [];
    let x = -20;
    while (x < this.w + 40) {
      const w = this.rnd(26, 68);
      const h = this.rnd(this.h * 0.07, this.h * 0.3);
      const wins: { x: number; y: number }[] = [];
      const cols = Math.floor(w / 11), rows = Math.floor(h / 16);
      for (let cx = 0; cx < cols; cx++) for (let cy = 0; cy < rows; cy++) if (Math.random() < 0.32) wins.push({ x: 4 + cx * 11, y: 6 + cy * 16 });
      this.towers.push({ x, w, h, wins, neon: Math.random() < 0.4, antenna: h > this.h * 0.24 });
      x += w + this.rnd(2, 14);
    }
  }

  private build() {
    const area = this.w * this.h;
    this.parts = []; this.splash = []; this.stars = []; this.bolt = null; this.flash = 0;
    const n = Math.min(240, area / 6500);
    for (let i = 0; i < n; i++) this.stars.push({ x: this.rnd(0, this.w), y: this.rnd(0, this.h * 0.7), vx: 0, vy: 0, r: this.rnd(0.4, 1.5), a: this.rnd(0.25, 0.9), t: 0, seed: this.rnd(0, 6.28) });
    const k = this.kind;
    if (k === 'rain' || k === 'storm') {
      const m = Math.min(190, area / 8000);
      for (let i = 0; i < m; i++) this.parts.push({ x: this.rnd(-40, this.w), y: this.rnd(-this.h, 0), vx: this.rnd(-70, -25), vy: this.rnd(650, 1050), r: this.rnd(0.7, 1.4), a: this.rnd(0.25, 0.55), t: 0, seed: 0, len: this.rnd(12, 26) });
    } else if (k === 'snow') {
      const m = Math.min(170, area / 9500);
      for (let i = 0; i < m; i++) this.parts.push({ x: this.rnd(0, this.w), y: this.rnd(-this.h, 0), vx: 0, vy: this.rnd(28, 70), r: this.rnd(1.2, 3.2), a: this.rnd(0.5, 0.95), t: 0, seed: this.rnd(0, 6.28) });
    } else if (k === 'cloud' || k === 'fog') {
      const m = k === 'fog' ? 10 : 8;
      for (let i = 0; i < m; i++) this.parts.push({ x: this.rnd(-this.w * 0.4, this.w), y: k === 'fog' ? this.rnd(this.h * 0.4, this.h * 0.9) : this.rnd(0, this.h * 0.55), vx: this.rnd(8, k === 'fog' ? 22 : 16), vy: 0, r: k === 'fog' ? this.rnd(180, 320) : this.rnd(110, 230), a: k === 'fog' ? this.rnd(0.12, 0.22) : this.rnd(0.08, 0.16), t: 0, seed: 0 });
    } else if (k === 'clear' && this.phase === 'day') {
      for (let i = 0; i < 34; i++) this.parts.push({ x: this.rnd(0, this.w), y: this.rnd(0, this.h), vx: this.rnd(-4, 4), vy: this.rnd(-14, -6), r: this.rnd(0.8, 2), a: this.rnd(0.15, 0.4), t: 0, seed: this.rnd(0, 6.28) });
    }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now; this.clock += dt;
    const k = Math.min(1, dt * 4);
    for (const key of ['top', 'mid', 'bot', 'hor'] as const) this.cur[key] = lerpRGB(this.cur[key], this.tgt[key], k);
    this.cur.celX = lerp(this.cur.celX, this.tgt.celX, k);
    this.cur.celY = lerp(this.cur.celY, this.tgt.celY, k);
    this.cur.dark = lerp(this.cur.dark, this.tgt.dark, k);
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private step(dt: number) {
    const k = this.kind;
    for (const p of this.parts) {
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (k === 'snow') p.x += Math.sin(p.t * 1.4 + p.seed) * 18 * dt;
      if ((k === 'rain' || k === 'storm') && p.y > this.h - 4) {
        if (this.splash.length < 60 && Math.random() < 0.5) this.splash.push({ x: p.x, y: this.h - this.rnd(0, 6), vx: 0, vy: 0, r: 1, a: 0.5, t: 0, seed: 0 });
        p.y = this.rnd(-60, -10); p.x = this.rnd(-40, this.w);
      }
      if (k === 'snow' && p.y > this.h + 5) { p.y = this.rnd(-40, -5); p.x = this.rnd(0, this.w); }
      if ((k === 'cloud' || k === 'fog') && p.x - p.r > this.w) { p.x = -p.r; }
      if (k === 'clear' && this.phase === 'day' && p.y < -6) { p.y = this.h + 6; p.x = this.rnd(0, this.w); }
    }
    for (const s of this.splash) { s.t += dt; s.r += 26 * dt; s.a -= 1.6 * dt; }
    this.splash = this.splash.filter(s => s.a > 0);
    if (k === 'storm') {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = this.rnd(2.5, 7);
        this.flash = 0.55;
        const x0 = this.rnd(this.w * 0.15, this.w * 0.85);
        const pts = [{ x: x0, y: -10 }];
        let x = x0, y = -10;
        while (y < this.h * this.rnd(0.35, 0.6)) { x += this.rnd(-34, 34); y += this.rnd(24, 60); pts.push({ x, y }); }
        this.bolt = { pts, life: 0.28 };
      }
      if (this.bolt) { this.bolt.life -= dt; if (this.bolt.life <= 0) this.bolt = null; }
      this.flash = Math.max(0, this.flash - dt * 1.4);
    }
  }

  private draw() {
    const ctx = this.ctx, k = this.kind, w = this.w, h = this.h;
    const { top, mid, bot, hor, celX, celY, dark } = this.cur;
    // sky
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(top)); g.addColorStop(0.55, css(mid)); g.addColorStop(1, css(bot));
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // horizon glow around the celestial body
    const hx = celX * w, hy = celY * h;
    const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, h * 0.55);
    glow.addColorStop(0, css(hor, 0.5)); glow.addColorStop(1, css(hor, 0));
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    // stars
    if (dark > 0.05) {
      for (const s of this.stars) {
        const tw = 0.55 + 0.45 * Math.sin(this.clock * 1.6 + s.seed);
        ctx.globalAlpha = s.a * tw * dark * (1 - (this.kind === 'clear' ? 0 : this.kind === 'snow' ? 0.6 : 0.85));
        ctx.fillStyle = '#dfe8ff';
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
      }
    }
    // celestial body
    ctx.globalAlpha = 1;
    if (this.phase === 'day') {
      const sg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 90);
      sg.addColorStop(0, 'rgba(255,244,214,0.95)'); sg.addColorStop(0.25, 'rgba(255,209,102,0.85)'); sg.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(hx, hy, 90, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fff6dd'; ctx.beginPath(); ctx.arc(hx, hy, 26, 0, 6.283); ctx.fill();
    } else {
      const mg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 70);
      mg.addColorStop(0, 'rgba(230,238,255,0.9)'); mg.addColorStop(0.3, 'rgba(180,200,255,0.5)'); mg.addColorStop(1, 'rgba(180,200,255,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(hx, hy, 70, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.arc(hx, hy, 20, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(170,185,225,0.5)';
      ctx.beginPath(); ctx.arc(hx - 6, hy - 4, 4, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(hx + 5, hy + 6, 3, 0, 6.283); ctx.fill();
    }
    // clouds / fog banks
    if (k === 'cloud' || k === 'fog') {
      for (const p of this.parts) {
        const cg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        const cc = lerpRGB(mid, [210, 220, 235], 0.5);
        cg.addColorStop(0, css(cc, p.a)); cg.addColorStop(1, css(cc, 0));
        ctx.globalAlpha = 1; ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
    }
    // skyline silhouette
    const sil: RGB = [lerp(bot[0], 4, 0.86), lerp(bot[1], 6, 0.86), lerp(bot[2], 14, 0.86)];
    const groundY = h;
    for (const t of this.towers) {
      ctx.fillStyle = css(sil);
      ctx.fillRect(t.x, groundY - t.h, t.w, t.h);
      if (t.neon) {
        ctx.globalAlpha = 0.35 + 0.25 * dark;
        ctx.strokeStyle = css(hor);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(t.x + 0.5, groundY - t.h + 0.5, t.w - 1, t.h - 1);
        ctx.globalAlpha = 1;
      }
      if (t.antenna) {
        ctx.strokeStyle = css(sil); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(t.x + t.w / 2, groundY - t.h); ctx.lineTo(t.x + t.w / 2, groundY - t.h - 18); ctx.stroke();
        ctx.globalAlpha = (Math.sin(this.clock * 2.4) > 0.4 ? 0.9 : 0.15);
        ctx.fillStyle = '#ff5566';
        ctx.beginPath(); ctx.arc(t.x + t.w / 2, groundY - t.h - 19, 2.2, 0, 6.283); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (dark > 0.1) {
        ctx.fillStyle = '#ffd9a0';
        for (const wn of t.wins) {
          ctx.globalAlpha = dark * 0.75 * (0.6 + 0.4 * Math.sin(wn.x * 3 + wn.y + this.clock * 0.3));
          ctx.fillRect(t.x + wn.x, groundY - t.h + wn.y, 3.4, 4.6);
        }
        ctx.globalAlpha = 1;
      }
    }
    // ground haze
    const hg = ctx.createLinearGradient(0, h - 90, 0, h);
    hg.addColorStop(0, css(hor, 0)); hg.addColorStop(1, css(hor, 0.22));
    ctx.fillStyle = hg; ctx.fillRect(0, h - 90, w, 90);
    // precipitation / motes
    if (k === 'rain' || k === 'storm') {
      ctx.strokeStyle = k === 'storm' ? 'rgba(174,197,255,0.55)' : 'rgba(160,205,255,0.55)';
      ctx.lineWidth = 1.1;
      for (const p of this.parts) {
        ctx.globalAlpha = p.a;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx * (p.len! / p.vy), p.y + p.len!); ctx.stroke();
      }
      for (const s of this.splash) { ctx.globalAlpha = s.a; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, Math.PI, 6.283); ctx.stroke(); }
    }
    if (k === 'snow') {
      ctx.fillStyle = '#eaf4ff';
      for (const p of this.parts) { ctx.globalAlpha = p.a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
    }
    if (k === 'clear' && this.phase === 'day') {
      ctx.fillStyle = '#fff3d6';
      for (const p of this.parts) {
        ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(p.t * 2 + p.seed));
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
    }
    if (this.bolt) {
      ctx.globalAlpha = Math.min(1, this.bolt.life * 4);
      ctx.strokeStyle = '#e6dcff'; ctx.lineWidth = 2.4;
      ctx.shadowColor = '#b388ff'; ctx.shadowBlur = 14;
      ctx.beginPath();
      this.bolt.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (this.flash > 0) { ctx.globalAlpha = this.flash * 0.35; ctx.fillStyle = '#cfd8ff'; ctx.fillRect(0, 0, w, h); }
    ctx.globalAlpha = 1;
  }
}
