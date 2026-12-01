import { Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { Api } from '../core/api';
import { AppState } from '../core/app-state';
import { AudienceActivity } from '../core/models';
import { NavIcon } from './nav-icon';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Moments d'activité : visiteurs actifs en moyenne par jour de la semaine et heure (heure de Wolflog). */
@Component({
  selector: 'wl-audience-heatmap',
  imports: [NavIcon],
  template: `
    <section class="panel">
      <div class="panel-head">
        <h2>Moments d'activité</h2>
        <span class="muted small">visiteurs actifs en moyenne, heure de Wolflog{{ data()?.zone ? ' (' + data()!.zone + ')' : '' }}</span>
        <span class="spacer"></span>
        @if (peak(); as p) { <span class="peak"><wl-nav-icon name="bolt" [size]="12" />Pic : {{ p }}</span> }
      </div>
      @if (data(); as d) {
        <div class="grid" role="table" aria-label="Visiteurs actifs par jour et par heure">
          <span></span>
          @for (h of hours; track h) { <span class="hour">{{ h % 3 === 0 ? h + ' h' : '' }}</span> }
          @for (row of d.visitors; track $index; let dow = $index) {
            <span class="day">{{ days[dow].slice(0, 3) }}</span>
            @for (v of row; track $index; let h = $index) {
              <span class="cell" [style.--a]="intensity(v)" [style.--i]="dow * 24 + h" [title]="title(dow, h, v, d.actions[dow][h])"></span>
            }
          }
        </div>
      } @else {
        <i class="skeleton" style="display: block; height: 170px; margin: 12px 16px 16px"></i>
      }
    </section>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 38px repeat(24, minmax(0, 1fr)); gap: 3px; padding: 6px 16px 16px; }
    .hour { font: 10px var(--sans); color: var(--text-3); text-align: left; white-space: nowrap; }
    .day { font: 600 11px var(--sans); color: var(--text-3); align-self: center; }
    .cell { aspect-ratio: 1.6; min-height: 14px; border-radius: 4px; background: color-mix(in srgb, var(--accent) calc(var(--a) * 90%), var(--surface-2));
      animation: pop .4s var(--ease) backwards; animation-delay: calc(min(var(--i), 168) * 2ms); transition: transform .2s var(--spring); }
    .cell:hover { transform: scale(1.25); outline: 1px solid var(--accent); }
    @keyframes pop { from { opacity: 0; transform: scale(.6); } }
    .peak { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--text-2); }
    .peak wl-nav-icon { color: var(--warn); }
  `,
})
export class AudienceHeatmap implements OnDestroy {
  private readonly api = inject(Api);
  private readonly state = inject(AppState);
  readonly filters = input.required<Record<string, string>>();
  protected readonly data = signal<AudienceActivity | null>(null);
  protected readonly days = DAYS;
  protected readonly hours = Array.from({ length: 24 }, (_, i) => i);
  private sub?: Subscription;

  private readonly max = computed(() => Math.max(0, ...(this.data()?.visitors ?? []).flat()));
  protected readonly peak = computed(() => {
    const d = this.data();
    const max = this.max();
    if (!d || max <= 0) return null;
    for (let dow = 0; dow < 7; dow++) {
      const h = d.visitors[dow].indexOf(max);
      if (h >= 0) return `${DAYS[dow].toLowerCase()} ${h} h – ${h + 1} h`;
    }
    return null;
  });

  constructor() {
    effect(() => {
      const filters = this.filters();
      this.state.range();
      this.state.tick();
      this.state.service();
      this.state.env();
      untracked(() => {
        this.sub?.unsubscribe();
        this.sub = this.api.audienceActivity(this.state.range(), this.state.service(), filters).subscribe((d) => this.data.set(d));
      });
    });
  }

  protected intensity(v: number) {
    const max = this.max();
    return max > 0 ? (v / max).toFixed(3) : '0';
  }

  protected title(dow: number, h: number, visitors: number, actions: number) {
    const avg = visitors.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    return `${DAYS[dow]}, ${h} h – ${h + 1} h : ${avg} visiteur${visitors >= 2 ? 's' : ''} actif${visitors >= 2 ? 's' : ''} en moyenne, ${actions.toLocaleString('fr-FR')} action${actions > 1 ? 's' : ''}`;
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
