import { Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api } from '../core/api';
import { AppState } from '../core/app-state';
import { AudienceRetention } from '../core/models';
import { formatNumber } from '../core/format';
import { NumPipe } from '../core/pipes/num-pipe';
import { Chart, ChartSeries } from './chart';
import { AudienceHeatmap } from './audience-heatmap';
import { CountUp } from './count-up';
import { NavIcon } from './nav-icon';

const WEEK = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Fidélité des utilisateurs identifiés : actifs par jour, semaine et mois, part qui revient, cohortes par semaine de
 * première visite ; moments d'activité de tous les visiteurs.
 */
@Component({
  selector: 'wl-audience-retention',
  imports: [RouterLink, NumPipe, Chart, AudienceHeatmap, CountUp, NavIcon],
  template: `
    @if (data(); as d) {
      @if (!d.mau && !d.active) {
        <section class="panel empty">
          <span class="empty-icon"><wl-nav-icon name="users" [size]="22" /></span>
          <div>
            <h2>Aucun utilisateur identifié</h2>
            <p class="muted">La fidélité se mesure sur des utilisateurs reconnus d'un jour à l'autre : les visiteurs anonymes changent d'empreinte
              chaque jour. Indiquez ce qui identifie un utilisateur (claim du jeton, en-tête…) dans
              <a routerLink="/audience/settings">Utilisateurs uniques</a>.</p>
          </div>
        </section>
      } @else {
        <section class="panel">
          <div class="kpis">
            @for (k of kpis(); track k.label; let i = $index) {
              <div class="kpi" [style.--i]="i" [title]="k.hint">
                <span class="kpi-label"><wl-nav-icon [name]="k.icon" [size]="13" />{{ k.label }}</span>
                <strong class="num" [wlCountUp]="k.value"></strong>
                @if (k.detail) { <span class="detail">{{ k.detail }}</span> }
              </div>
            }
          </div>
          <div class="returns">
            @for (r of d.returned; track r.days; let i = $index) {
              <div class="ret" [style.--i]="i" [title]="r.eligible ? r.returned + ' sur ' + r.eligible + ' utilisateurs arrivés depuis assez longtemps' : 'Trop tôt pour le dire'">
                <span class="ret-label">Revenus après {{ r.days }} jour{{ r.days > 1 ? 's' : '' }}</span>
                <span class="track"><i [style.--w]="(r.percent ?? 0) / 100"></i></span>
                <strong class="num">{{ r.percent === null ? '–' : r.percent + ' %' }}</strong>
              </div>
            }
          </div>
          @if (d.days.length > 1) {
            <div class="chart">
              <div class="keys">
                <span><i style="--c: var(--accent)"></i>Utilisateurs actifs</span>
                <span><i style="--c: #2ac3a2"></i>Nouveaux</span>
              </div>
              <wl-chart [times]="dayTimes()" [series]="daySeries()" kind="bars" [height]="150" [legend]="false" [deployments]="false" />
            </div>
          }
        </section>

        @if (d.cohorts.length) {
          <section class="panel">
            <div class="panel-head">
              <h2>Cohortes</h2>
              <span class="muted small">utilisateurs arrivés chaque semaine, et part encore actifs les semaines suivantes</span>
            </div>
            <div class="cohorts">
              <table>
                <thead>
                  <tr><th>Semaine du</th><th class="r">Arrivés</th>
                    @for (w of weekHeaders(); track w) { <th class="r">{{ w === 0 ? 'S0' : '+' + w }}</th> }
                  </tr>
                </thead>
                <tbody>
                  @for (c of d.cohorts; track c.week; let i = $index) {
                    <tr [style.--i]="i">
                      <td>{{ weekLabel(c.week) }}</td>
                      <td class="r num">{{ c.size | num }}</td>
                      @for (w of weekHeaders(); track w) {
                        @if (w < c.retained.length) {
                          <td class="r cell" [style.--a]="share(c.retained[w], c.size)" [title]="c.retained[w] + ' sur ' + c.size">{{ pct(c.retained[w], c.size) }}</td>
                        } @else { <td></td> }
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      }
    } @else {
      <section class="panel"><i class="skeleton" style="display: block; height: 220px; margin: 16px"></i></section>
    }
    <wl-audience-heatmap [filters]="filters()" />
  `,
  styles: `
    :host { display: grid; gap: 14px; }
    .empty { display: flex; align-items: center; gap: 14px; padding: 18px 20px; }
    .empty h2 { margin: 0 0 4px; font-size: 15px; }
    .empty p { margin: 0; max-width: 760px; }
    .empty-icon { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; color: var(--on-accent);
      background: linear-gradient(135deg, var(--accent), var(--accent-2)); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 6px 20px; padding: 18px 20px 8px; }
    .kpi { display: grid; gap: 3px; align-content: start; animation: rise .45s var(--ease) backwards; animation-delay: calc(var(--i) * 45ms); }
    .kpi-label { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-3); }
    .kpi-label wl-nav-icon { color: var(--accent); }
    .kpi strong { font-weight: 650; font-size: 25px; letter-spacing: -.02em; line-height: 1.2; }
    .detail { font-size: 11.5px; color: var(--text-3); }
    .returns { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 24px; padding: 8px 20px 14px; }
    .ret { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; animation: rise .45s var(--ease) backwards;
      animation-delay: calc(var(--i) * 60ms + 150ms); }
    .ret-label { font-size: 12px; color: var(--text-2); }
    .ret strong { grid-row: span 2; align-self: end; font-size: 17px; }
    .track { height: 6px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
    .track i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2));
      transform-origin: left; transform: scaleX(var(--w)); transition: transform .6s var(--ease); animation: grow .8s var(--ease) backwards; }
    @keyframes grow { from { transform: scaleX(0); } }
    .chart { padding: 0 12px 6px; }
    .keys { display: flex; gap: 16px; padding: 0 8px 6px; font-size: 11.5px; color: var(--text-3); }
    .keys span { display: inline-flex; align-items: center; gap: 6px; }
    .keys i { width: 14px; height: 3px; border-radius: 2px; background: var(--c); }
    .cohorts { overflow-x: auto; padding: 0 12px 12px; }
    table { width: 100%; border-collapse: separate; border-spacing: 3px; font-size: 12.5px; }
    th { font: 600 10.5px var(--sans); color: var(--text-3); text-transform: uppercase; letter-spacing: .05em; padding: 4px 6px; text-align: left; }
    td { padding: 6px; white-space: nowrap; }
    tbody tr { animation: rise .35s var(--ease) backwards; animation-delay: calc(var(--i) * 40ms); }
    .r { text-align: right; }
    /* Part retenue : intensité de la couleur d'accent. */
    .cell { border-radius: 6px; font-variant-numeric: tabular-nums; background: color-mix(in srgb, var(--accent) calc(var(--a) * 70%), transparent);
      color: var(--text-1); }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  `,
})
export class AudienceRetentionPanel implements OnDestroy {
  private readonly api = inject(Api);
  private readonly state = inject(AppState);
  readonly filters = input.required<Record<string, string>>();
  protected readonly data = signal<AudienceRetention | null>(null);
  private sub?: Subscription;

  protected readonly kpis = computed(() => {
    const d = this.data();
    if (!d) return [];
    return [
      { label: 'Utilisateurs actifs', value: formatNumber(d.active), icon: 'users', detail: d.new ? `dont ${formatNumber(d.new)} nouveau${d.new > 1 ? 'x' : ''}` : '',
        hint: 'Utilisateurs identifiés actifs sur la période ; nouveaux : vus pour la première fois' },
      { label: 'Par jour', value: d.dau.toLocaleString('fr-FR', { maximumFractionDigits: 1 }), icon: 'calendar', detail: 'moyenne sur 30 jours',
        hint: 'Utilisateurs actifs par jour (DAU), en moyenne sur les 30 jours qui finissent la période' },
      { label: '7 derniers jours', value: formatNumber(d.wau), icon: 'chart-bar', detail: '', hint: 'Utilisateurs actifs sur les 7 derniers jours de la période (WAU)' },
      { label: '30 derniers jours', value: formatNumber(d.mau), icon: 'chart-line', detail: '', hint: 'Utilisateurs actifs sur les 30 derniers jours de la période (MAU)' },
      { label: 'Fidélité', value: `${d.stickiness.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`, icon: 'target', detail: 'actifs par jour / mois',
        hint: 'DAU / MAU : part des utilisateurs du mois qui viennent un jour donné. Au-delà de 20 %, l’usage est régulier.' },
      { label: 'Récurrents', value: formatNumber(Math.max(0, d.active - d.new)), icon: 'refresh', detail: 'déjà vus avant la période',
        hint: 'Utilisateurs actifs sur la période qui étaient déjà venus avant' },
    ];
  });

  protected readonly dayTimes = computed(() => (this.data()?.days ?? []).map((d) => `${d.day}T12:00:00Z`));
  protected readonly daySeries = computed<ChartSeries[]>(() => {
    const days = this.data()?.days ?? [];
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7aa2f7';
    return [
      { label: 'Utilisateurs actifs', color: accent, values: days.map((d) => d.active - d.new) },
      { label: 'Nouveaux', color: '#2ac3a2', values: days.map((d) => d.new) },
    ];
  });

  protected readonly weekHeaders = computed(() => {
    const max = Math.max(0, ...(this.data()?.cohorts ?? []).map((c) => c.retained.length));
    return Array.from({ length: max }, (_, i) => i);
  });

  constructor() {
    effect(() => {
      const filters = this.filters();
      this.state.range();
      this.state.tick();
      this.state.service();
      this.state.env();
      untracked(() => this.load(filters));
    });
  }

  private load(filters: Record<string, string>) {
    this.sub?.unsubscribe();
    this.sub = this.api.audienceRetention(this.state.range(), this.state.service(), filters).subscribe((d) => this.data.set(d));
  }

  protected weekLabel(day: string) {
    return WEEK.format(new Date(`${day}T00:00:00Z`));
  }

  protected share(n: number, size: number) {
    return size ? Math.min(1, n / size).toFixed(3) : '0';
  }

  protected pct(n: number, size: number) {
    if (!size) return '';
    const p = (n / size) * 100;
    return p > 0 && p < 1 ? '<1 %' : `${Math.round(p)} %`;
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
