import { Component, OnDestroy, effect, inject, input, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api } from '../core/api';
import { AppState } from '../core/app-state';
import { AudienceUserRow } from '../core/models';
import { AgoPipe } from '../core/pipes/ago-pipe';
import { NumPipe } from '../core/pipes/num-pipe';
import { AudienceUser } from './audience-user';
import { NavIcon } from './nav-icon';
import { Skeleton } from './skeleton';

const SORTS = [
  { value: 'active', label: 'Plus actifs', icon: 'trend-up' },
  { value: 'recent', label: 'Récents', icon: 'clock' },
  { value: 'new', label: 'Nouveaux', icon: 'sparkles' },
  { value: 'errors', label: 'Erreurs', icon: 'warning' },
];

/**
 * Utilisateurs identifiés de la période (pseudonymes) : les plus actifs, récents, nouveaux ou touchés par des erreurs,
 * recherche par identifiant (le pseudonyme est recalculé côté serveur, l'identifiant n'est jamais stocké), fiche.
 */
@Component({
  selector: 'wl-audience-users',
  imports: [FormsModule, RouterLink, AgoPipe, NumPipe, AudienceUser, NavIcon, Skeleton],
  template: `
    @if (selected(); as key) {
      <wl-audience-user [key]="key" [filters]="filters()" (close)="selected.set(null)" />
    } @else {
      <section class="panel">
        <div class="panel-head bar">
          <form class="search" (ngSubmit)="lookup()">
            <wl-nav-icon name="search" [size]="14" />
            <input name="id" [(ngModel)]="query" placeholder="Retrouver un utilisateur par son identifiant (id, e-mail…)" autocomplete="off"
                   aria-label="Identifiant de l'utilisateur" />
            <button class="btn" type="submit" [disabled]="!query.trim() || searching()">Ouvrir</button>
          </form>
          <span class="spacer"></span>
          <div class="seg">
            @for (s of sorts; track s.value) {
              <button [class.on]="sort() === s.value" (click)="sort.set(s.value)"><wl-nav-icon [name]="s.icon" [size]="13" />{{ s.label }}</button>
            }
          </div>
        </div>
        @if (notFound()) {
          <p class="nf small" animate.enter="rise"><wl-nav-icon name="info" [size]="14" />Aucun utilisateur avec cet identifiant dans l'historique conservé.
            Vérifiez la règle dans <a routerLink="/audience/settings">Utilisateurs uniques</a>.</p>
        }
        @if (loading() && !rows().length) {
          <wl-skeleton [rows]="8" />
        } @else if (rows().length) {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Utilisateur</th><th class="r">Jours actifs</th><th class="r">Visites</th><th class="r">Actions</th><th class="r">Erreurs</th>
                  <th>Appareil</th><th class="r">Dernière activité</th>
                </tr>
              </thead>
              <tbody [class.stale]="loading()">
                @for (u of rows(); track u.key; let i = $index) {
                  <tr class="click" [style.--i]="i" (click)="selected.set(u.key)" tabindex="0" (keydown.enter)="selected.set(u.key)">
                    <td><span class="who"><span class="avatar" [style.--h]="hue(u.key)">{{ u.key.slice(0, 2) }}</span><span class="mono">#{{ u.key.slice(0, 8) }}</span></span></td>
                    <td class="r num">{{ u.days | num }}</td>
                    <td class="r num">{{ u.visits | num }}</td>
                    <td class="r num" [title]="actionsTitle(u)">{{ u.pageviews + u.requests + u.events | num }}</td>
                    <td class="r num">@if (u.errors) { <span class="err">{{ u.errors | num }}</span> } @else { <span class="muted">0</span> }</td>
                    <td class="ellipsis muted">{{ device(u) }}</td>
                    <td class="r muted">{{ u.last | ago }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="foot muted small">Pseudonymes : Wolflog ne connaît pas l'identifiant de ces utilisateurs. Recherchez-le ci-dessus pour ouvrir sa fiche.</p>
        } @else {
          <div class="none">
            <wl-nav-icon name="users" [size]="22" />
            <p>Aucun utilisateur identifié sur cette période.</p>
            <p class="muted small">Indiquez ce qui identifie un utilisateur dans <a routerLink="/audience/settings">Utilisateurs uniques</a>
              (applications et API), ou ajoutez <code>data-user</code> au script navigateur.</p>
          </div>
        }
      </section>
    }
  `,
  styles: `
    .bar { flex-wrap: wrap; gap: 10px; }
    .search { display: flex; align-items: center; gap: 8px; flex: 1; min-width: min(420px, 100%); max-width: 560px; }
    .search wl-nav-icon { color: var(--text-3); }
    .search input { flex: 1; min-width: 0; }
    .seg button { display: inline-flex; align-items: center; gap: 6px; }
    .nf { display: flex; align-items: center; gap: 8px; margin: 0; padding: 0 16px 10px; color: var(--warn); }
    .table-wrap { overflow-x: auto; padding: 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { font: 600 10.5px var(--sans); color: var(--text-3); text-transform: uppercase; letter-spacing: .05em; padding: 8px 10px; text-align: left; white-space: nowrap; }
    td { padding: 7px 10px; border-top: 1px solid var(--border-soft); white-space: nowrap; max-width: 260px; }
    tbody.stale { opacity: .6; transition: opacity .3s; }
    tr.click { cursor: pointer; animation: rise .3s var(--ease) backwards; animation-delay: calc(min(var(--i), 20) * 15ms); }
    tr.click:hover td { background: var(--row-hover); }
    .r { text-align: right; }
    .who { display: inline-flex; align-items: center; gap: 8px; }
    .avatar { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; font: 650 10px var(--mono); text-transform: uppercase;
      color: #fff; background: hsl(var(--h) 55% 48%); }
    .err { color: var(--danger); font-weight: 600; }
    .foot { margin: 0; padding: 8px 16px 12px; }
    .none { display: grid; justify-items: center; gap: 6px; padding: 40px 16px; text-align: center; }
    .none wl-nav-icon { color: var(--accent); }
    .none p { margin: 0; }
    code { font: 11.5px var(--mono); }
    .rise { animation: rise .3s var(--ease); }
    @keyframes rise { from { opacity: 0; transform: translateY(4px); } }
  `,
})
export class AudienceUsers implements OnDestroy {
  private readonly api = inject(Api);
  private readonly state = inject(AppState);
  readonly filters = input.required<Record<string, string>>();
  /** Utilisateur ouvert (pseudonyme), aussi réglable de l'extérieur (lien depuis une erreur). */
  readonly selected = model<string | null>(null);

  protected readonly sorts = SORTS;
  protected readonly sort = signal('active');
  protected readonly rows = signal<AudienceUserRow[]>([]);
  protected readonly loading = signal(false);
  protected readonly searching = signal(false);
  protected readonly notFound = signal(false);
  protected query = '';
  private sub?: Subscription;

  constructor() {
    effect(() => {
      const filters = this.filters();
      const sort = this.sort();
      this.state.range();
      this.state.tick();
      this.state.service();
      this.state.env();
      untracked(() => this.load(filters, sort));
    });
  }

  private load(filters: Record<string, string>, sort: string) {
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.sub = this.api.audienceUsers(this.state.range(), this.state.service(), filters, sort).subscribe({
      next: (rows) => { this.rows.set(rows); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected lookup() {
    const id = this.query.trim();
    if (!id) return;
    this.searching.set(true);
    this.notFound.set(false);
    this.api.audienceLookup(id).subscribe({
      next: (r) => { this.searching.set(false); this.query = ''; this.selected.set(r.key); },
      error: () => { this.searching.set(false); this.notFound.set(true); },
    });
  }

  protected device(u: AudienceUserRow) {
    return [u.os, u.appVersion ? 'v' + u.appVersion : null].filter(Boolean).join(' · ') || '–';
  }

  protected actionsTitle(u: AudienceUserRow) {
    return `${u.pageviews} page(s) vue(s), ${u.requests} requête(s) d’API, ${u.events} événement(s)`;
  }

  /** Couleur stable dérivée du pseudonyme. */
  protected hue(key: string) {
    return parseInt(key.slice(0, 4), 16) % 360;
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
}
