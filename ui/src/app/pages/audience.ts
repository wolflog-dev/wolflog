import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Api } from '../core/api';
import { AppState } from '../core/app-state';
import { AnalyticsComparison, AnalyticsDimension, AnalyticsEventProperty, AnalyticsSeries } from '../core/models';
import { DIMENSION_NAMES, dimensionValue } from '../core/audience-labels';
import { formatDuration, formatNumber } from '../core/format';
import { NumPipe } from '../core/pipes/num-pipe';
import { Session } from '../core/session';
import { Toasts } from '../core/toasts';
import { Chart, ChartSeries } from '../shared/chart';
import { AudienceBreakdown, BreakdownTab } from '../shared/audience-breakdown';
import { AudienceFunnel } from '../shared/audience-funnel';
import { AudienceLive } from '../shared/audience-live';
import { AudienceRetentionPanel } from '../shared/audience-retention';
import { AudienceUsers } from '../shared/audience-users';
import { CodeBlock } from '../shared/code-block';
import { CountUp } from '../shared/count-up';
import { NavIcon } from '../shared/nav-icon';
import { Skeleton } from '../shared/skeleton';

interface Kpi {
  label: string;
  value: string;
  change: number | null;
  /** true : une baisse est une bonne nouvelle (taux de rebond). */
  invert?: boolean;
  icon: string;
  /** Explication (infobulle). */
  hint: string;
  /** Précision affichée à côté de la tendance (ex. nouveaux utilisateurs). */
  detail?: string;
}

/**
 * Audience : visiteurs anonymes, utilisateurs identifiés (pseudonymes), pages, requêtes d'API, sources, événements, fidélité,
 * fiches utilisateurs, temps réel et entonnoirs (script RUM, Wolflog.Client.Blazor, requêtes des API suivies).
 */
@Component({
  selector: 'wl-audience',
  imports: [RouterLink, Chart, NumPipe, AudienceBreakdown, AudienceLive, AudienceFunnel, AudienceRetentionPanel, AudienceUsers, CodeBlock, CountUp, NavIcon, Skeleton],
  template: `
    @if (loading()) { <div class="progress"></div> }
    <div class="page">
      <div class="page-head">
        <h1>Audience</h1>
        <span class="spacer"></span>
        @if (tab() === 'overview') {
          <label class="check" title="Superpose la période précédente de même durée" animate.enter="fade-in" animate.leave="fade-out">
            <input type="checkbox" class="switch" [checked]="compare()" (change)="compare.set(!compare())" /> Comparer
          </label>
        }
        <div class="seg">
          <button [class.on]="tab() === 'overview'" (click)="tab.set('overview')"><wl-nav-icon name="chart-line" [size]="13" />Vue d'ensemble</button>
          <button [class.on]="tab() === 'loyalty'" (click)="tab.set('loyalty')"><wl-nav-icon name="refresh" [size]="13" />Fidélité</button>
          <button [class.on]="tab() === 'users'" (click)="tab.set('users')"><wl-nav-icon name="users" [size]="13" />Utilisateurs</button>
          <button [class.on]="tab() === 'live'" (click)="tab.set('live')"><wl-nav-icon name="bolt" [size]="13" />Temps réel</button>
          <button [class.on]="tab() === 'funnel'" (click)="tab.set('funnel')"><wl-nav-icon name="filter" [size]="13" />Entonnoir</button>
        </div>
        <a class="btn ghost" routerLink="/audience/settings" title="Ce qui identifie un utilisateur, audience des API">
          <wl-nav-icon name="id-card" [size]="14" />Utilisateurs uniques</a>
      </div>

      @if (filterList().length) {
        <div class="chips">
          @for (f of filterList(); track f.key) {
            <span class="chip" animate.enter="chip-in" animate.leave="chip-out">
              <wl-nav-icon name="filter" [size]="12" />
              <span class="muted">{{ f.name }}</span><strong class="ellipsis" [title]="f.label">{{ f.label }}</strong>
              <button (click)="removeFilter(f.key)" title="Retirer le filtre" aria-label="Retirer le filtre"><wl-nav-icon name="close" [size]="11" /></button>
            </span>
          }
          <button class="btn ghost small clear-all" (click)="filters.set({})"><wl-nav-icon name="close" [size]="13" />Tout effacer</button>
        </div>
      }

      @switch (tab()) {
        @case ('live') { <wl-audience-live /> }
        @case ('loyalty') { <wl-audience-retention [filters]="filters()" /> }
        @case ('users') { <wl-audience-users [filters]="filters()" [(selected)]="openUser" /> }
        @case ('funnel') { <wl-audience-funnel [filters]="filters()" /> }
        @default {
          @if (empty()) {
            <section class="panel setup">
              <div class="setup-head">
                <span class="setup-icon"><wl-nav-icon name="audience" [size]="22" /></span>
                <div>
                  <h2>Aucune visite sur cette période</h2>
                  <p class="muted">Mesure anonyme, sans cookie : le script navigateur ou, pour Blazor Server, <strong>Wolflog.Client.Blazor</strong>.</p>
                </div>
              </div>
              <ol class="setup-steps">
                <li>
                  <span class="n">1</span>
                  <div>Créez une clé « navigateur » dans <a routerLink="/admin/keys">Clés API</a>.
                    @if (session.isAdmin()) {
                      <a class="btn small-btn" routerLink="/admin/keys/new"><wl-nav-icon name="keys" [size]="13" />Créer une clé</a>
                    }
                  </div>
                </li>
                <li><span class="n">2</span><div>Ajoutez dans vos pages :<wl-code [code]="snippet" /></div></li>
                <li>
                  <span class="n">3</span>
                  <div class="muted small">Événements : <code>wolflog.track('inscription', {{ '{' }} plan: 'pro' {{ '}' }})</code> ou
                    <code>data-wolflog-event="inscription"</code>. Une propriété <code>revenue</code> alimente le chiffre d'affaires.</div>
                </li>
                <li>
                  <span class="n">4</span>
                  <div class="muted small">Utilisateurs uniques : ajoutez <code>data-user="identifiant de connexion"</code> au script, ou
                    <code>TrackUsers = true</code> avec Wolflog.Client.Blazor. Wolflog n'en garde qu'un pseudonyme.</div>
                </li>
                <li>
                  <span class="n"><wl-nav-icon name="requests" [size]="12" /></span>
                  <div class="muted small">Une application mobile ou une API ? Ses requêtes peuvent compter aussi, avec l'utilisateur tiré de son jeton
                    (claim) ou d'un en-tête : <a routerLink="/audience/settings">Utilisateurs uniques</a>.</div>
                </li>
              </ol>
            </section>
          }

          <section class="panel overview">
            <div class="kpis">
              @for (k of kpis(); track k.label; let i = $index) {
                <div class="kpi" [style.--i]="i" [title]="k.hint">
                  <span class="kpi-label"><wl-nav-icon [name]="k.icon" [size]="13" />{{ k.label }}</span>
                  <strong class="num" [wlCountUp]="k.value"></strong>
                  @if (k.change !== null || k.detail) {
                    <span class="kpi-foot">
                      @if (k.change !== null) {
                        <em class="trend" [class.good]="k.invert ? k.change < 0 : k.change > 0" [class.bad]="k.invert ? k.change > 0 : k.change < 0"
                            title="Par rapport à la période précédente">
                          @if (k.change !== 0) { <wl-nav-icon [name]="k.change > 0 ? 'arrow-up' : 'arrow-down'" [size]="11" /> }
                          {{ k.change > 0 ? '+' : '' }}{{ k.change }} %
                        </em>
                      }
                      @if (k.detail) { <span class="detail ellipsis">{{ k.detail }}</span> }
                    </span>
                  }
                </div>
              } @empty {
                @for (i of [0, 1, 2, 3, 4, 5]; track i) {
                  <div class="kpi ghost" [style.--i]="i">
                    <i class="skeleton" style="width: 55%; height: 11px"></i>
                    <i class="skeleton" style="width: 75%; height: 24px; margin-top: 4px"></i>
                    <i class="skeleton" style="width: 35%; height: 10px; margin-top: 4px"></i>
                  </div>
                }
              }
            </div>
            @if (series(); as s) {
              <div class="chart">
                <div class="keys">
                  <span class="hint"><wl-nav-icon name="search" [size]="12" />glisser pour zoomer</span>
                  <span class="spacer"></span>
                  @for (c of chartSeries(); track c.label) {
                    <span><i [style.--c]="c.color" [class.dashed]="!!c.dash"></i>{{ c.label }}</span>
                  }
                </div>
                <wl-chart [times]="s.times" [series]="chartSeries()" kind="lines" [height]="200" [legend]="false" [deployments]="false"
                          (rangeSelect)="state.setAbsolute($event.from, $event.to)" />
              </div>
            } @else {
              <div class="chart"><i class="skeleton chart-skeleton"></i></div>
            }
          </section>

          <div class="grid">
            @for (p of panelList(); track $index) {
              <wl-audience-breakdown [tabs]="p" [filters]="filters()" [summary]="summary()?.current ?? null"
                (pick)="addFilter($event.dimension, $event.value)" (eventPick)="openEvent($event)" />
            }
          </div>

          @if (eventName(); as name) {
            <section class="panel props" #props animate.leave="props-out">
              <div class="panel-head">
                <span class="ev-icon"><wl-nav-icon name="bolt" [size]="14" /></span>
                <h2 class="ellipsis" [title]="name">{{ name }}</h2>
                <span class="muted small nowrap">propriétés envoyées avec l'événement</span>
                <span class="spacer"></span>
                <button class="btn ghost" (click)="addFilter('event', name)"><wl-nav-icon name="filter" [size]="14" />Filtrer</button>
                <button class="btn ghost icon" (click)="eventName.set(null)" title="Fermer" aria-label="Fermer"><wl-nav-icon name="close" [size]="15" /></button>
              </div>
              @if (propsLoading()) {
                <wl-skeleton [rows]="4" />
              } @else {
                <div class="panel-body prop-grid">
                  @for (g of propertyGroups(); track g.key; let gi = $index) {
                    <div class="prop" [style.--g]="gi">
                      <h3><wl-nav-icon name="hash" [size]="11" />{{ g.key }}</h3>
                      @for (v of g.values; track v.value; let j = $index) {
                        <div class="line" [style.--w]="g.max ? v.count / g.max : 0" [style.--j]="j">
                          <i class="bar"></i>
                          <span class="ellipsis" [class.muted]="v.value === null" [title]="v.value ?? '(vide)'">{{ v.value ?? '(vide)' }}</span>
                          <span class="num">{{ v.count | num }}</span>
                        </div>
                      }
                    </div>
                  } @empty {
                    <p class="none muted small"><wl-nav-icon name="inbox" [size]="16" />Aucune propriété envoyée avec cet événement sur la période.</p>
                  }
                </div>
              }
            </section>
          }
        }
      }
    </div>
  `,
  styles: `
    .fade-in { animation: fade-in .3s var(--ease); }
    .fade-out { animation: fade-out .15s ease-in forwards; }
    @keyframes fade-in { from { opacity: 0; transform: translateX(6px); } }
    @keyframes fade-out { to { opacity: 0; transform: translateX(6px); } }
    .seg button { display: inline-flex; align-items: center; gap: 6px; }

    .chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 360px; height: 28px; padding: 0 4px 0 10px; border-radius: 999px; font-size: 12px;
      border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border)); background: var(--accent-soft); box-shadow: inset 0 1px 0 var(--highlight); }
    .chip > wl-nav-icon { color: var(--accent); }
    .chip strong { min-width: 0; font-weight: 600; }
    .chip button { flex: none; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
      background: var(--surface-3); color: var(--text-2); transition: background-color .2s, color .2s, transform .3s var(--spring); }
    .chip button:hover { background: var(--danger); color: var(--on-accent); transform: rotate(90deg); }
    .chip-in { animation: chip-in .4s var(--spring); }
    .chip-out { animation: chip-out .2s ease-in forwards; }
    @keyframes chip-in { from { opacity: 0; transform: scale(.7); } }
    @keyframes chip-out { to { opacity: 0; transform: scale(.7); } }
    .clear-all { height: 28px; }

    .setup { overflow: hidden; }
    .setup-head { display: flex; align-items: center; gap: 14px; padding: 18px 20px 4px; }
    .setup-head h2 { margin: 0 0 2px; font-size: 15px; }
    .setup-head p { margin: 0; }
    .setup-icon { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; color: var(--on-accent);
      background: linear-gradient(135deg, var(--accent), var(--accent-2)); box-shadow: 0 10px 24px -10px var(--accent); }
    .setup-steps { display: grid; gap: 14px; margin: 0; padding: 16px 20px 20px; list-style: none; }
    .setup-steps li { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 12px; align-items: start; }
    .setup-steps .n { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; font: 650 11px var(--sans);
      color: var(--accent); background: var(--accent-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent); }
    .setup-steps li > div { min-width: 0; padding-top: 2px; }
    .setup-steps wl-code { margin-top: 8px; }
    .small-btn { height: 26px; margin-left: 8px; font-size: 12px; vertical-align: middle; }

    /* Jusqu'à huit indicateurs (utilisateurs, chiffre d'affaires) sur une ligne en grand écran. */
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 6px 20px; padding: 18px 20px 8px; }
    .kpi { display: grid; gap: 3px; align-content: start; animation: kpi-in .45s var(--ease) backwards; animation-delay: calc(var(--i) * 45ms); }
    .kpi.ghost { gap: 0; }
    .kpi-label { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-3); }
    .kpi-label wl-nav-icon { color: var(--accent); transition: transform .4s var(--spring); }
    .kpi:hover .kpi-label wl-nav-icon { transform: scale(1.18) rotate(-8deg); }
    .kpi strong { font-weight: 650; font-size: 25px; letter-spacing: -.02em; line-height: 1.2; }
    .kpi-foot { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .detail { min-width: 0; font-size: 11.5px; color: var(--text-3); }
    .trend { flex: none; justify-self: start; display: inline-flex; align-items: center; gap: 3px; padding: 0 7px; border-radius: 999px; font-style: normal;
      font: 600 11px/18px var(--sans); font-variant-numeric: tabular-nums; color: var(--text-3); background: var(--surface-2); }
    .trend.good { color: var(--ok); background: color-mix(in srgb, var(--ok) 13%, transparent); }
    .trend.bad { color: var(--danger); background: color-mix(in srgb, var(--danger) 13%, transparent); }
    @keyframes kpi-in { from { opacity: 0; transform: translateY(6px); } }

    .chart { padding: 8px 12px 6px; }
    .keys { display: flex; align-items: center; gap: 16px; padding: 0 8px 6px; font-size: 11.5px; color: var(--text-3); }
    .keys span { display: inline-flex; align-items: center; gap: 6px; }
    .keys .hint { opacity: .75; }
    .keys i { width: 14px; height: 3px; border-radius: 2px; background: var(--c); }
    .keys i.dashed { background: repeating-linear-gradient(90deg, var(--c) 0 4px, transparent 4px 7px); }
    .chart-skeleton { height: 200px; margin: 22px 8px 0; border-radius: var(--radius-sm); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 14px; }

    /* Entrée : animation « rise » de la page (enfant direct de .page) ; sortie : glisse et s'efface. */
    .props-out { animation: props-out .2s ease-in forwards; }
    @keyframes props-out { to { opacity: 0; transform: translateY(8px); } }
    .props h2 { min-width: 0; }
    .ev-icon { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; color: var(--warn);
      background: color-mix(in srgb, var(--warn) 15%, transparent); }
    .btn.icon { width: 32px; padding: 0; justify-content: center; }
    .prop-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 18px; }
    .prop { min-width: 0; animation: kpi-in .4s var(--ease) backwards; animation-delay: calc(var(--g) * 50ms); }
    .prop h3 { display: flex; align-items: center; gap: 5px; margin-bottom: 6px; }
    .line { position: relative; display: flex; justify-content: space-between; gap: 10px; padding: 4px 6px; border-radius: 6px; font-size: 12.5px; }
    .line > span { position: relative; }
    /* Part de chaque valeur : barre en arrière-plan qui se remplit (transform). */
    .line .bar { position: absolute; inset: 1px 0; border-radius: inherit; background: var(--accent-soft); transform-origin: left;
      transform: scaleX(var(--w)); transition: transform .6s var(--ease); animation: grow .7s var(--ease) backwards; animation-delay: calc(var(--j) * 30ms); }
    @keyframes grow { from { transform: scaleX(0); } }
    .none { display: flex; align-items: center; gap: 8px; margin: 0; }
  `,
})
export class AudiencePage implements OnDestroy {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly state = inject(AppState);
  protected readonly session = inject(Session);

  /** ?user=… : fiche d'un utilisateur (lien depuis une erreur). */
  readonly user = input<string>('');
  protected readonly tab = signal<'overview' | 'loyalty' | 'users' | 'live' | 'funnel'>('overview');
  protected readonly openUser = signal<string | null>(null);
  protected readonly compare = signal(false);
  protected readonly filters = signal<Record<string, string>>({});
  protected readonly summary = signal<AnalyticsComparison | null>(null);
  protected readonly series = signal<AnalyticsSeries | null>(null);
  protected readonly loading = signal(false);
  protected readonly eventName = signal<string | null>(null);
  protected readonly properties = signal<AnalyticsEventProperty[]>([]);
  protected readonly propsLoading = signal(false);
  private readonly propsPanel = viewChild<ElementRef<HTMLElement>>('props');
  /** Événement ouvert depuis une ventilation : le panneau des propriétés est amené à l'écran. */
  private scrollToProps = false;
  private subs: Subscription[] = [];

  protected readonly snippet =
    `<script src="${location.origin}/wolflog-rum.js" defer\n        data-key="wlb_…" data-service="mon-site" data-env="prod"></script>`;

  protected readonly panels: BreakdownTab[][] = [
    [
      { dimension: 'page', label: 'Pages', column: 'Page', value: 'Vues', total: 'pageviews' },
      { dimension: 'entry', label: 'Entrées', column: "Page d'entrée", value: 'Visites', total: 'visits', filter: 'page' },
      { dimension: 'exit', label: 'Sorties', column: 'Page de sortie', value: 'Visites', total: 'visits', filter: 'page' },
      { dimension: 'title', label: 'Titres', column: 'Titre', value: 'Vues', total: 'pageviews' },
    ],
    [
      { dimension: 'referrer', label: 'Référents', column: 'Source', value: 'Visiteurs' },
      { dimension: 'utm_source', label: 'Source', column: 'utm_source', value: 'Visiteurs' },
      { dimension: 'utm_medium', label: 'Support', column: 'utm_medium', value: 'Visiteurs' },
      { dimension: 'utm_campaign', label: 'Campagne', column: 'utm_campaign', value: 'Visiteurs' },
    ],
    [
      { dimension: 'browser', label: 'Navigateurs', column: 'Navigateur', value: 'Visiteurs' },
      { dimension: 'os', label: 'Systèmes', column: 'Système', value: 'Visiteurs' },
      { dimension: 'device', label: 'Appareils', column: 'Appareil', value: 'Visiteurs' },
      { dimension: 'screen', label: 'Écrans', column: 'Résolution', value: 'Visiteurs' },
    ],
    [
      { dimension: 'country', label: 'Pays', column: 'Pays', value: 'Visiteurs' },
      { dimension: 'language', label: 'Langues', column: 'Langue', value: 'Visiteurs' },
      { dimension: 'host', label: 'Domaines', column: 'Domaine', value: 'Vues', total: 'pageviews' },
    ],
    [
      { dimension: 'event', label: 'Événements', column: 'Événement', value: 'Occurrences', total: 'events' },
      { dimension: 'source', label: 'Collecte', column: 'Origine', value: 'Visiteurs' },
    ],
  ];

  /** Ventilations de l'API (fonctions, versions de l'app) : seulement si des requêtes d'API sont comptées. */
  private readonly apiPanel: BreakdownTab[] = [
    { dimension: 'route', label: 'Fonctions (API)', column: 'Route', value: 'Requêtes', total: 'requests' },
    { dimension: 'app_version', label: "Versions de l'app", column: 'Version', value: 'Visiteurs' },
  ];
  private readonly hasRequests = computed(() => !!(this.summary()?.current.requests || this.summary()?.previous.requests));
  private readonly hasWeb = computed(() => !!(this.summary()?.current.webVisits || this.summary()?.previous.webVisits));
  /** Une API sans pages web : ni pages ni référents (toujours vides), ses fonctions et versions à la place. */
  protected readonly panelList = computed(() => {
    if (!this.hasRequests()) return this.panels;
    const [pages, sources, ...rest] = this.panels;
    return this.hasWeb() ? [this.apiPanel, pages, sources, ...rest] : [this.apiPanel, ...rest];
  });

  protected readonly empty = computed(() => {
    const s = this.summary();
    const any = (x: { pageviews: number; requests: number; events: number }) => x.pageviews || x.requests || x.events;
    return !!s && !any(s.current) && !any(s.previous) && !Object.keys(this.filters()).length;
  });

  protected readonly kpis = computed<Kpi[]>(() => {
    const s = this.summary();
    if (!s) return [];
    const c = s.current, p = s.previous;
    const change = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
    const list: Kpi[] = [];
    // Utilisateurs connectés : seulement si l'application les identifie (data-user, TrackUsers).
    if (c.users || p.users) {
      list.push({ label: 'Utilisateurs', value: formatNumber(c.users), change: change(c.users, p.users), icon: 'users',
        detail: c.newUsers ? `${formatNumber(c.newUsers)} nouveau${c.newUsers > 1 ? 'x' : ''}` : undefined,
        hint: 'Utilisateurs connectés distincts sur la période, comptés une seule fois quel que soit le poste ou le jour. '
          + 'Nouveaux : vus pour la première fois. L’identifiant transmis par l’application n’est conservé que sous forme de pseudonyme.' });
    }
    const web = !!(c.webVisits || p.webVisits);
    list.push(
      { label: 'Visiteurs', value: formatNumber(c.visitors), change: change(c.visitors, p.visitors), icon: 'audience',
        hint: 'Visiteurs distincts : empreinte anonyme renouvelée chaque jour, ou utilisateur identifié' },
      { label: 'Visites', value: formatNumber(c.visits), change: change(c.visits, p.visits), icon: 'target',
        hint: 'Sessions : une visite se termine après 30 minutes sans activité' },
    );
    if (c.requests || p.requests) {
      list.push({ label: 'Requêtes API', value: formatNumber(c.requests), change: change(c.requests, p.requests), icon: 'requests',
        detail: c.users ? `${formatNumber(Math.round(c.requests / c.users))} par utilisateur` : undefined,
        hint: 'Requêtes reçues par les API suivies (Utilisateurs uniques)' });
    }
    if (web || !(c.requests || p.requests)) {
      list.push(
        { label: 'Pages vues', value: formatNumber(c.pageviews), change: change(c.pageviews, p.pageviews), icon: 'page', hint: 'Pages affichées, toutes visites confondues' },
        { label: 'Taux de rebond', value: `${Math.round(c.bounceRate)} %`, change: change(c.bounceRate, p.bounceRate), invert: true, icon: 'logout',
          hint: 'Visites d’un site d’une seule page : une baisse est une bonne nouvelle' },
      );
    }
    list.push({ label: 'Durée moyenne', value: formatDuration(c.avgVisitSeconds * 1000), change: change(c.avgVisitSeconds, p.avgVisitSeconds), icon: 'timer',
      hint: 'Durée moyenne d’une visite' });
    if (web || c.events || p.events) {
      list.push({ label: 'Événements', value: formatNumber(c.events), change: change(c.events, p.events), icon: 'bolt', hint: 'Événements envoyés (wolflog.track, data-wolflog-event)' });
    }
    if (c.revenue || p.revenue) {
      list.push({ label: "Chiffre d'affaires", value: c.revenue.toLocaleString('fr-FR', { maximumFractionDigits: 0 }), change: change(c.revenue, p.revenue),
        icon: 'sigma', hint: 'Somme des propriétés revenue des événements' });
    }
    return list;
  });

  protected readonly chartSeries = computed<ChartSeries[]>(() => {
    const s = this.series();
    if (!s) return [];
    // Visiteurs : couleur d'accent de la palette choisie (relue à chaque rechargement, donc après un changement de palette).
    const visitors = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7aa2f7';
    // Une API sans pages : ses requêtes à la place des pages vues.
    const apiOnly = !s.pageviews.some((v) => v > 0) && (s.requests ?? []).some((v) => v > 0);
    const list: ChartSeries[] = [
      { label: 'Visiteurs', color: visitors, values: s.visitors },
      apiOnly ? { label: 'Requêtes API', color: '#9ece6a', values: s.requests } : { label: 'Pages vues', color: '#e0af68', values: s.pageviews },
    ];
    if (s.users.some((u) => u > 0)) list.splice(1, 0, { label: 'Utilisateurs', color: '#2ac3a2', values: s.users });
    if (s.previousVisitors) list.push({ label: 'Période précédente', color: visitors, values: s.previousVisitors, dash: [5, 4] });
    return list;
  });

  protected readonly filterList = computed(() =>
    Object.entries(this.filters()).map(([key, value]) => ({
      key, name: DIMENSION_NAMES[key as AnalyticsDimension] ?? key, label: dimensionValue(key, value || null),
    })),
  );

  protected readonly propertyGroups = computed(() => {
    const groups = new Map<string, AnalyticsEventProperty[]>();
    for (const p of this.properties()) groups.set(p.key, [...(groups.get(p.key) ?? []), p]);
    return [...groups.entries()].map(([key, values]) => {
      const top = values.slice(0, 15);
      return { key, values: top, max: Math.max(0, ...top.map((v) => v.count)) };
    });
  });

  constructor() {
    // Fiche demandée par l'adresse (?user=…) : onglet Utilisateurs.
    effect(() => {
      const user = this.user();
      if (user) untracked(() => { this.openUser.set(user); this.tab.set('users'); });
    });
    effect(() => {
      this.filters();
      this.compare();
      this.state.range();
      this.state.tick();
      this.state.service();
      this.state.env();
      untracked(() => this.load());
    });
    // Panneau des propriétés ouvert depuis une ventilation (souvent plus bas) : défilement doux jusqu'à lui.
    afterRenderEffect(() => {
      this.eventName();
      const el = this.propsPanel()?.nativeElement;
      if (!el || !this.scrollToProps) return;
      this.scrollToProps = false;
      el.scrollIntoView({ behavior: document.documentElement.dataset['motion'] === 'off' ? 'auto' : 'smooth', block: 'nearest' });
    });
  }

  private load() {
    this.subs.forEach((s) => s.unsubscribe());
    const r = this.state.range(), service = this.state.service(), f = this.filters();
    this.loading.set(true);
    this.subs = [
      this.api.analyticsSummary(r, service, f).subscribe({
        next: (s) => { this.summary.set(s); this.loading.set(false); },
        error: () => { this.loading.set(false); this.toasts.error('Impossible de charger l’audience.'); },
      }),
      this.api.analyticsSeries(r, service, f, this.compare()).subscribe((s) => this.series.set(s)),
    ];
    const name = this.eventName();
    if (name) this.showEvent(name);
  }

  protected addFilter(dimension: AnalyticsDimension, value: string | null) {
    this.filters.update((f) => ({ ...f, [dimension]: value ?? '' }));
    this.tab.set('overview');
  }

  protected removeFilter(key: string) {
    this.filters.update((f) => {
      const next = { ...f };
      delete next[key];
      return next;
    });
  }

  /** Événement cliqué dans une ventilation. */
  protected openEvent(name: string) {
    this.scrollToProps = true;
    this.showEvent(name);
  }

  protected showEvent(name: string) {
    // Squelette seulement pour un nouvel événement : une actualisation garde l'affichage en place.
    if (name !== this.eventName()) {
      this.properties.set([]);
      this.propsLoading.set(true);
    }
    this.eventName.set(name);
    this.api.analyticsEventProperties(this.state.range(), this.state.service(), this.filters(), name).subscribe({
      next: (p) => {
        this.properties.set(p);
        this.propsLoading.set(false);
      },
      error: () => this.propsLoading.set(false),
    });
  }

  ngOnDestroy() {
    this.subs.forEach((s) => s.unsubscribe());
  }
}
