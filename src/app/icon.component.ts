import { Component, Input, computed, signal, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

const P: Record<string, string> = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  cloud: '<path d="M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117 18z"/>',
  fog: '<path d="M4 8h16M2 12h16M6 16h16M4 20h12"/>',
  rain: '<path d="M7 14a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
  snow: '<path d="M12 2v20M3.5 7l17 10M3.5 17l17-10"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  storm: '<path d="M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117 13z"/><path d="M12 11l-3 5h4l-2 5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z"/>',
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"/>',
  thermo: '<path d="M10 13.5V4a2 2 0 114 0v9.5a4.5 4.5 0 11-4 0z"/><circle cx="12" cy="17.6" r="1.5"/>',
  wind: '<path d="M3 8h9a3 3 0 10-3-3M3 12h13a3 3 0 11-3 3M3 16h7a2.5 2.5 0 11-2.5 2.5"/>',
  gauge: '<path d="M4 14a8 8 0 1116 0"/><path d="M12 14l4.5-4.5"/><circle cx="12" cy="14" r="1.4"/>',
  eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
  sunrise: '<path d="M5 18a7 7 0 0114 0"/><path d="M2 18h20"/><path d="M12 8V2M9 5l3-3 3 3"/>',
  sunset: '<path d="M5 18a7 7 0 0114 0"/><path d="M2 18h20"/><path d="M12 2v6M9 5l3 3 3-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

@Component({
  selector: 'app-icon',
  standalone: true,
  template: `<svg class="ic" [attr.width]="size" [attr.height]="size" viewBox="0 0 24 24" aria-hidden="true" [attr.fill]="fill ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-0.2em;flex-shrink:0" [innerHTML]="html()"></svg>`,
})
export class IconComponent {
  private s = inject(DomSanitizer);
  private n = signal('cloud');
  @Input() set name(v: string) { this.n.set(v); }
  @Input() size = 18;
  @Input() fill = false;
  html = computed<SafeHtml>(() => this.s.bypassSecurityTrustHtml(P[this.n()] ?? '')); // static, app-owned strings only
}
