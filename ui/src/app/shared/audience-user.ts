import { Component, OnDestroy, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api } from '../core/api';
import { AppState } from '../core/app-state';
import { AudienceUserProfile } from '../core/models';
import { formatNumber } from '../core/format';
import { AgoPipe } from '../core/pipes/ago-pipe';
import { NumPipe } from '../core/pipes/num-pipe';
import { TimePipe } from '../core/pipes/time-pipe';
import { Chart, ChartSeries } from './chart';
import { NavIcon } from './nav-icon';
import { Skeleton } from './skeleton';

/** Fiche d'un utilisateur identifié (pseudonyme) : activité, appareils, fonctions utilisées, erreurs rencontrées, dernières actions. */
@Component({
  selector: 'wl-audience-user',
  imports: [RouterLink, AgoPipe, NumPipe, TimePipe, Chart, NavIcon, Skeleton],
  template: `
    <section class="panel head-panel">
      <div class="panel-head">
        <button class="btn ghost" (click)="close.emit()"><wl-nav-icon name="arrow-right" [size]="14" class="back" />Utilisateurs</button>
        <span class="avatar" [style.--h]="hue()">{{ key().slice(0, 2) }}</span>
        <div class="title">
          <h2 class="mono">#{{ key().slice(0, 8) }}</h2>
          @if (data(); as d) {
            <span class="muted small">Première visite {{ d.firstSeen | ago }} · dernière activité {{ d.summary.last | ago }}</span>
          }
        </div>
        <span class="spacer"></span>
        <a class="btn ghost" routerLink="/requests" [queryParams]="{ q: 'user.key:' + key() }"><wl-nav-icon name="requests" [size]="14" />Ses requêtes</a>
      </div>
      @if (data(); as d) {
        <div class="kpis">
          @for (k of kpis(); track k.label) {
            <div class="kpi" [class.bad]="k.bad"><span class="muted small">{{ k.label }}</span><strong class="num">{{ k.value }}</strong></div>
          }
        </div>
        @if (d.days.length > 1) {
          <div class="chart">
            <wl-chart [times]="dayTimes()" [series]="daySeries()" kind="bars" [height]="110" [legend]="false" [deployments]="false" />
          </div>
        }
      } @else if (missing()) {
        <p class="none muted">Aucune activité de cet utilisateur sur la période choisie.</p>
      } @else {
        <wl-skeleton [rows]="3" />
      }
    </section>

    @if (data(); as d) {
      <div class="grid">
        <section class="panel">
          <div class="panel-head"><h3><wl-nav-icon name="list" [size]="14" />Fonctions et pages</h3></div>
          <div class="panel-body list">
            @for (t of d.top; track t.value) {
              <div class="item">
                <span class="ellipsis mono" [title]="t.value ?? ''">{{ t.value }}</span>
                @if (t.errors) { <span class="err num">{{ t.errors | num }} err.</span> }
                <span class="num">{{ t.count | num }}</span>
              </div>
            } @empty { <p class="muted small">Rien sur la période.</p> }
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h3><wl-nav-icon name="desktop" [size]="14" />Appareils</h3></div>
          <div class="panel-body list">
            @for (dv of d.devices; track $index) {
              <div class="item">
                <span class="ellipsis">{{ deviceLabel(dv) }}</span>
                <span class="muted small nowrap">{{ dv.last | ago }}</span>
                <span class="num">{{ dv.count | num }}</span>
              </div>
            }
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h3><wl-nav-icon name="errors" [size]="14" />Erreurs rencontrées</h3></div>
          <div class="panel-body list">
            @for (e of d.errors; track e.fingerprint) {
              <a class="item link" [routerLink]="['/errors', e.fingerprint]">
                <span class="ellipsis"><strong>{{ e.type ?? 'Erreur' }}</strong> <span class="muted">{{ e.message }}</span></span>
                <span class="err num">{{ e.count | num }}</span>
              </a>
            } @empty { <p class="muted small ok"><wl-nav-icon name="ok" [size]="14" />Aucune erreur pendant ses requêtes.</p> }
          </div>
        </section>
      </div>

      <section class="panel">
        <div class="panel-head"><h3><wl-nav-icon name="clock" [size]="14" />Dernières actions</h3></div>
        <div class="timeline">
          @for (e of d.timeline; track $index; let i = $index) {
            <div class="ev" [style.--i]="i">
              <span class="t muted small nowrap" [title]="e.ts | time: true">{{ e.ts | time }}</span>
              <span class="kind" [class.api]="e.kind === 5" [class.evt]="e.kind === 2"><wl-nav-icon [name]="e.kind === 5 ? 'requests' : e.kind === 2 ? 'bolt' : 'page'" [size]="12" /></span>
              <span class="ellipsis mono what" [title]="e.what">{{ e.what }}</span>
              @if (e.status) { <span class="status" [class.bad]="e.status >= 500" [class.warn]="e.status >= 400 && e.status < 500">{{ e.status }}</span> }
              <span class="muted small svc">{{ e.service }}</span>
              @if (e.traceId) {
                <a class="trace" [routerLink]="['/traces', e.traceId]" title="Ouvrir la trace"><wl-nav-icon name="traces" [size]="13" /></a>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: grid; gap: 14px; }
    .back { transform: rotate(180deg); }
    .avatar { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font: 650 12px var(--mono); text-transform: uppercase;
      color: #fff; background: hsl(var(--h) 55% 48%); }
    .title { display: grid; gap: 1px; min-width: 0; }
    .title h2 { margin: 0; font-size: 15px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px 18px; padding: 14px 20px 6px; }
    .kpi { display: grid; gap: 2px; }
    .kpi strong { font-size: 21px; font-weight: 650; }
    .kpi.bad strong { color: var(--danger); }
    .chart { padding: 0 12px 6px; }
    .none { padding: 16px 20px; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 14px; }
    h3 { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 13px; }
    h3 wl-nav-icon { color: var(--accent); }
    .list { display: grid; gap: 2px; }
    .item { display: flex; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 7px; font-size: 12.5px; color: var(--text-1); }
    .item > :first-child { flex: 1; min-width: 0; }
    .link { text-decoration: none; }
    .link:hover { background: var(--row-hover); }
    .err { color: var(--danger); font-weight: 600; }
    .ok { display: flex; align-items: center; gap: 6px; margin: 0; }
    .ok wl-nav-icon { color: var(--ok); }
    .timeline { display: grid; padding: 0 12px 12px; max-height: 520px; overflow: auto; }
    .ev { display: flex; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 7px; font-size: 12.5px;
      animation: rise .3s var(--ease) backwards; animation-delay: calc(min(var(--i), 25) * 12ms); }
    .ev:hover { background: var(--row-hover); }
    .t { width: 92px; flex: none; }
    .kind { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; color: var(--accent); background: var(--accent-soft); }
    .kind.api { color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
    .kind.evt { color: var(--warn); background: color-mix(in srgb, var(--warn) 14%, transparent); }
    .what { flex: 1; min-width: 0; }
    .status { flex: none; padding: 0 7px; border-radius: 999px; font: 600 11px/18px var(--mono); color: var(--ok); background: color-mix(in srgb, var(--ok) 12%, transparent); }
    .status.warn { color: var(--warn); background: color-mix(in srgb, var(--warn) 13%, transparent); }
    .status.bad { color: var(--danger); background: color-mix(in srgb, var(--danger) 13%, transparent); }
    .svc { flex: none; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trace { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 6px; color: var(--text-3); }
    .trace:hover { color: var(--accent); background: var(--accent-soft); }
    @keyframes rise { from { opacity: 0; transform: translateY(4px); } }
  `,
})
export class AudienceUser implements OnDestroy {
  private readonly api = inject(Api);
  private readonly state = inject(AppState);
  readonly key = input.required<string>();
  readonly filters = input.required<Record<string, string>>();
  readonly close = output<void>();

  protected readonly data = signal<AudienceUserProfile | null>(null);
  protected readonly missing = signal(false);
  private sub?: Subscription;

  protected readonly hue = computed(() => parseInt(this.key().slice(0, 4), 16) % 360);

  protected readonly kpis = computed(() => {
    const s = this.data()?.summary;
    if (!s) return [];
    return [
      { label: 'Jours actifs', value: formatNumber(s.days), bad: false, show: true },
      { label: 'Visites', value: formatNumber(s.visits), bad: false, show: true },
      { label: 'Requêtes API', value: formatNumber(s.requests), bad: false, show: s.requests > 0 },
      { label: 'Pages vues', value: formatNumber(s.pageviews), bad: false, show: s.pageviews > 0 || s.requests === 0 },
      { label: 'Événements', value: formatNumber(s.events), bad: false, show: s.events > 0 },
      { label: 'Erreurs serveur', value: formatNumber(s.errors), bad: s.errors > 0, show: s.requests > 0 },
    ].filter((k) => k.show);
  });

  protected readonly dayTimes = computed(() => (this.data()?.days ?? []).map((d) => `${d.day}T12:00:00Z`));
  protected readonly daySeries = computed<ChartSeries[]>(() => {
    const days = this.data()?.days ?? [];
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7aa2f7';
    return [
      { label: 'Actions', color: accent, values: days.map((d) => d.active - d.new) },
      { label: 'Erreurs serveur', color: '#f7768e', values: days.map((d) => d.new) },
    ];
  });

  constructor() {
    effect(() => {
      const key = this.key();
      const filters = this.filters();
      this.state.range();
      this.state.tick();
      this.state.env();
      untracked(() => {
        this.sub?.unsubscribe();
        this.missing.set(false);
        this.sub = this.api.audienceUser(this.state.range(), this.state.service(), filters, key).subscribe({
          next: (d) => this.data.set(d),
          error: () => { this.data.set(null); this.missing.set(true); },
        });
      });
    });
  }

  protected deviceLabel(d: AudienceUserProfile['devices'][number]) {
    const device = d.device === 'mobile' ? 'Mobile' : d.device === 'tablet' ? 'Tablette' : d.device === 'desktop' ? 'Ordinateur' : null;
    return [d.os, d.browser, device, d.appVersion ? 'v' + d.appVersion : null].filter(Boolean).join(' · ') || '(inconnu)';
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
