import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { AudienceSettings, AudienceStatus, UserSource } from '../core/models';
import { AgoPipe } from '../core/pipes/ago-pipe';
import { NumPipe } from '../core/pipes/num-pipe';
import { Session } from '../core/session';
import { Toasts } from '../core/toasts';
import { NavIcon } from '../shared/nav-icon';
import { RichOption } from '../shared/rich-option';

/** Sources proposées en un clic. */
const PRESETS: { label: string; hint: string; source: UserSource }[] = [
  { label: 'Compte connecté', hint: 'Claim sub / nameidentifier du jeton', source: { kind: 'claim', name: 'sub' } },
  { label: 'E-mail du compte', hint: 'Claim email du jeton', source: { kind: 'claim', name: 'email' } },
  { label: 'Appareil', hint: 'En-tête X-Device-Id envoyé par l’application', source: { kind: 'header', name: 'X-Device-Id' } },
];

const PLACEHOLDERS: Record<UserSource['kind'], string> = { claim: 'sub, email, nameidentifier…', header: 'X-Device-Id', cookie: 'nom du cookie' };

function blank(service: string): AudienceSettings {
  return { id: service, api: false, users: [], versionHeader: null, platformHeader: null };
}

/**
 * Utilisateurs uniques, par service : ce qui identifie un utilisateur (claim du jeton, en-tête, cookie) et si les requêtes
 * HTTP du service comptent dans l'audience. Wolflog.Client lit la règle chaque minute ; seul un pseudonyme est conservé.
 */
@Component({
  selector: 'wl-audience-settings',
  imports: [FormsModule, RouterLink, AgoPipe, NumPipe, NavIcon, RichOption],
  template: `
    <div class="page">
      <div class="page-head">
        <a routerLink="/audience" class="small crumb"><wl-nav-icon name="audience" [size]="14" />Audience</a>
        <span class="muted">/</span>
        <h1>Utilisateurs uniques</h1>
      </div>

      <p class="intro muted">
        Pour chaque application, choisissez ce qui désigne un utilisateur : un claim du jeton déjà validé par l'application
        (identifiant du compte, e-mail…), un en-tête ou un cookie. <strong>Wolflog.Client</strong> (0.4.8 ou plus récent) lit
        la règle chaque minute, sans redéploiement. L'identifiant n'est jamais stocké : Wolflog n'en garde qu'un pseudonyme.
      </p>

      <div class="layout">
        <section class="panel services">
          <div class="panel-head"><h2>Applications</h2><span class="muted small">{{ services().length }}</span></div>
          <div class="list">
            @for (s of services(); track s) {
              <button class="svc" [class.on]="s === selected()" (click)="select(s)">
                <span class="ellipsis">{{ s }}</span>
                @if (saved()[s]; as cfg) {
                  @if (cfg.api) { <span class="tag api" title="Requêtes comptées dans l'audience">API</span> }
                  @if (cfg.users.length) { <span class="tag" title="Sources d'identification">{{ cfg.users.length }} source{{ cfg.users.length > 1 ? 's' : '' }}</span> }
                }
              </button>
            } @empty {
              <p class="muted small none">Aucune application n'a envoyé de données ces 7 derniers jours.</p>
            }
          </div>
        </section>

        @if (edited(); as e) {
          <section class="panel editor" animate.enter="rise">
            <div class="panel-head">
              <span class="head-icon"><wl-nav-icon name="users" /></span>
              <h2 class="ellipsis">{{ e.id }}</h2>
              <span class="spacer"></span>
              <button class="btn primary" (click)="save()" [disabled]="!session.canEdit() || saving() || !dirty()">
                @if (saving()) { <span class="spinner"></span> } @else { <wl-nav-icon name="check" [size]="15" /> }
                Enregistrer
              </button>
            </div>
            <div class="panel-body body">
              <label class="toggle">
                <input type="checkbox" class="switch" [ngModel]="e.api" (ngModelChange)="patch({ api: $event })" [disabled]="!session.canEdit()" />
                <span>
                  <strong>Compter ses requêtes HTTP dans l'audience</strong>
                  <span class="muted small">Pour une API appelée par vos utilisateurs (application mobile, site qui appelle l'API).
                    Laissez désactivé pour un site déjà mesuré par le script navigateur, ou une API interne.</span>
                </span>
              </label>

              <div class="block">
                <h3>Un utilisateur, c'est…</h3>
                <p class="muted small">Sources essayées dans l'ordre : la première renseignée l'emporte (ex. le compte connecté, sinon l'appareil).</p>
                @for (u of e.users; track $index; let i = $index; let last = $last) {
                  <div class="source" animate.enter="rise">
                    <span class="n">{{ i + 1 }}</span>
                    <select [ngModel]="u.kind" (ngModelChange)="setSource(i, { kind: $event })" aria-label="Type de source" [disabled]="!session.canEdit()">
                      <option value="claim" wlOpt="Claim du jeton" icon="id-card" desc="Utilisateur authentifié par l'application (JWT, cookie de session…)"></option>
                      <option value="header" wlOpt="En-tête" icon="code" desc="En-tête de la requête, ex. X-Device-Id"></option>
                      <option value="cookie" wlOpt="Cookie" icon="target" desc="Cookie envoyé avec la requête"></option>
                    </select>
                    <input class="mono" [ngModel]="u.name" (ngModelChange)="setSource(i, { name: $event })" [placeholder]="placeholders[u.kind]"
                           aria-label="Nom" [disabled]="!session.canEdit()" />
                    <button class="btn ghost icon" (click)="move(i, -1)" [disabled]="i === 0 || !session.canEdit()" title="Monter" aria-label="Monter">
                      <wl-nav-icon name="arrow-up" [size]="14" /></button>
                    <button class="btn ghost icon" (click)="move(i, 1)" [disabled]="last || !session.canEdit()" title="Descendre" aria-label="Descendre">
                      <wl-nav-icon name="arrow-down" [size]="14" /></button>
                    <button class="btn ghost icon del" (click)="remove(i)" [disabled]="!session.canEdit()" title="Retirer" aria-label="Retirer">
                      <wl-nav-icon name="trash" [size]="14" /></button>
                  </div>
                } @empty {
                  <p class="empty small"><wl-nav-icon name="info" [size]="14" />Aucune source : les visiteurs restent anonymes (empreinte renouvelée chaque jour).</p>
                }
                @if (session.canEdit() && e.users.length < 4) {
                  <div class="presets">
                    @for (p of presets; track p.label) {
                      <button class="chip" (click)="add(p.source)" [title]="p.hint"><wl-nav-icon name="plus" [size]="12" />{{ p.label }}</button>
                    }
                    <button class="chip" (click)="add({ kind: 'claim', name: '' })"><wl-nav-icon name="plus" [size]="12" />Autre</button>
                  </div>
                }
                <p class="muted small">Claims : <code>sub</code> ou <code>nameidentifier</code> (identifiant du compte), <code>email</code>, <code>oid</code>
                  (Entra ID), ou le nom exact d'un claim de votre jeton. Le jeton lui-même (<code>Authorization</code>) n'est jamais envoyé.</p>
              </div>

              <div class="block">
                <h3>Application cliente <span class="muted small">facultatif</span></h3>
                <div class="fields">
                  <label class="field">En-tête de la version
                    <input class="mono" [ngModel]="e.versionHeader ?? ''" (ngModelChange)="patch({ versionHeader: $event || null })" placeholder="X-App-Version"
                           [disabled]="!session.canEdit()" /></label>
                  <label class="field">En-tête de la plateforme
                    <input class="mono" [ngModel]="e.platformHeader ?? ''" (ngModelChange)="patch({ platformHeader: $event || null })" placeholder="X-Platform"
                           [disabled]="!session.canEdit()" /></label>
                </div>
                <p class="muted small">Envoyés par l'application à chaque appel (ex. <code>2.3.1</code>, <code>android</code>, <code>ios</code>) : versions et plateformes
                  apparaissent dans l'audience et la fiche de chaque utilisateur.</p>
              </div>

              <div class="block status">
                <h3>Dans l'application</h3>
                @if (status(); as st) {
                  @if (st.client; as c) {
                    <p class="line ok"><wl-nav-icon name="ok" [size]="15" />Règle lue par l'application {{ c.at | ago }}{{ c.clientVersion ? ' (Wolflog.Client ' + c.clientVersion + ')' : '' }}.</p>
                  } @else {
                    <p class="line warn"><wl-nav-icon name="warning" [size]="15" />Aucune instance n'a lu cette règle depuis le démarrage de Wolflog.
                      Les applications la relisent chaque minute : si rien n'apparaît, mettez à jour Wolflog.Client (0.4.8 ou plus récent) dans
                      l'application, puis redémarrez-la.</p>
                  }
                  @if (st.coverage.requests) {
                    <p class="line"><wl-nav-icon name="users" [size]="15" />Dernières 24 h : {{ st.coverage.requests | num }} requêtes,
                      <strong>{{ percent(st.coverage.percent) }}</strong> identifiées, {{ st.coverage.users | num }} utilisateur{{ st.coverage.users > 1 ? 's' : '' }}.</p>
                  } @else if (e.api) {
                    <p class="line muted"><wl-nav-icon name="inbox" [size]="15" />Aucune requête comptée ces dernières 24 h.</p>
                  }
                } @else {
                  <i class="skeleton" style="display: block; width: 60%; height: 14px"></i>
                }
              </div>

              @if (error()) { <p class="line danger"><wl-nav-icon name="warning" [size]="15" />{{ error() }}</p> }
            </div>
          </section>
        }
      </div>
    </div>
  `,
  styles: `
    .crumb { display: inline-flex; align-items: center; gap: 6px; }
    .intro { max-width: 900px; margin: 0; font-size: 13px; line-height: 1.6; }
    .layout { display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr); gap: 14px; align-items: start; }
    @media (max-width: 860px) { .layout { grid-template-columns: minmax(0, 1fr); } }
    .list { display: grid; gap: 2px; padding: 6px; max-height: 70vh; overflow: auto; }
    .svc { display: flex; align-items: center; gap: 6px; width: 100%; height: 34px; padding: 0 10px; border: 0; border-radius: 9px; background: none;
      color: var(--text-2); font: 13px var(--sans); text-align: left; cursor: pointer; transition: background-color .15s, color .15s; }
    .svc span:first-child { flex: 1; min-width: 0; }
    .svc:hover { background: var(--row-hover); color: var(--text-1); }
    .svc.on { background: var(--accent-soft); color: var(--text-1); font-weight: 600; }
    .tag { flex: none; padding: 0 7px; border-radius: 999px; font: 600 10.5px/18px var(--sans); color: var(--text-2); background: var(--surface-2); }
    .tag.api { color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
    .none { padding: 10px; margin: 0; }
    .head-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; color: var(--accent); background: var(--accent-soft); }
    .body { display: grid; gap: 22px; }
    .toggle { display: flex; align-items: flex-start; gap: 12px; cursor: pointer; }
    .toggle > span { display: grid; gap: 2px; }
    .block { display: grid; gap: 10px; }
    .block h3 { margin: 0; font-size: 13px; }
    .block p { margin: 0; }
    .source { display: flex; align-items: center; gap: 8px; }
    .source select { width: 190px; flex: none; }
    .source input { flex: 1; min-width: 0; }
    .n { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; font: 650 11px var(--sans);
      color: var(--accent); background: var(--accent-soft); }
    .btn.icon { width: 30px; padding: 0; justify-content: center; }
    .del:hover { color: var(--danger); }
    .empty { display: flex; align-items: center; gap: 8px; color: var(--text-3); }
    .presets { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px; border: 1px dashed var(--border); border-radius: 999px;
      background: none; color: var(--text-2); font: 12px var(--sans); cursor: pointer; transition: border-color .2s, color .2s, background-color .2s; }
    .chip:hover { border-color: var(--accent); border-style: solid; color: var(--accent); background: var(--accent-soft); }
    .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .field { display: grid; gap: 4px; font-size: 12px; color: var(--text-2); }
    code { font: 11.5px var(--mono); }
    .line { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; }
    .line wl-nav-icon { flex: none; margin-top: 1px; }
    .line.ok wl-nav-icon { color: var(--ok); }
    .line.warn, .line.warn wl-nav-icon { color: var(--warn); }
    .line.danger { color: var(--danger); }
    .rise { animation: rise .35s var(--ease) backwards; }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    .spinner { width: 13px; height: 13px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .7s linear infinite; }
    @keyframes spin { to { transform: rotate(1turn); } }
  `,
})
export class AudienceSettingsPage {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly session = inject(Session);

  protected readonly presets = PRESETS;
  protected readonly placeholders = PLACEHOLDERS;
  /** Réglages enregistrés, par service. */
  protected readonly saved = signal<Record<string, AudienceSettings>>({});
  private readonly seen = signal<string[]>([]);
  protected readonly selected = signal<string | null>(null);
  protected readonly edited = signal<AudienceSettings | null>(null);
  protected readonly status = signal<AudienceStatus | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** Applications vues ces 7 derniers jours et applications déjà réglées. */
  protected readonly services = computed(() =>
    [...new Set([...this.seen(), ...Object.keys(this.saved())])].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' })));

  protected readonly dirty = computed(() => {
    const e = this.edited();
    if (!e) return false;
    return JSON.stringify(e) !== JSON.stringify(this.saved()[e.id] ?? blank(e.id));
  });

  constructor() {
    this.api.services({ from: '7d', to: '' }).subscribe((list) => this.seen.set(list.map((s) => s.name)));
    this.api.audienceSettings().subscribe((list) => {
      this.saved.set(Object.fromEntries(list.map((s) => [s.id, s])));
      // Première application suivie, sinon la première de la liste.
      if (!this.selected()) this.select(list.find((s) => s.api)?.id ?? list[0]?.id ?? null);
    });
    effect(() => {
      const first = this.services()[0];
      if (first && !this.selected()) untracked(() => this.select(first));
    });
  }

  protected percent(p: number | null) {
    return p === null ? '–' : `${p.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
  }

  protected select(service: string | null) {
    this.selected.set(service);
    this.error.set('');
    this.status.set(null);
    if (!service) { this.edited.set(null); return; }
    const s = this.saved()[service] ?? blank(service);
    this.edited.set({ ...s, users: s.users.map((u) => ({ ...u })) });
    this.api.audienceStatus(service).subscribe({ next: (st) => this.status.set(st), error: () => {} });
  }

  protected patch(change: Partial<AudienceSettings>) {
    this.edited.update((e) => (e ? { ...e, ...change } : e));
  }

  protected setSource(i: number, change: Partial<UserSource>) {
    this.edited.update((e) => (e ? { ...e, users: e.users.map((u, j) => (j === i ? { ...u, ...change } : u)) } : e));
  }

  protected add(source: UserSource) {
    this.edited.update((e) => (e && e.users.length < 4 ? { ...e, users: [...e.users, { ...source }] } : e));
  }

  protected remove(i: number) {
    this.edited.update((e) => (e ? { ...e, users: e.users.filter((_, j) => j !== i) } : e));
  }

  protected move(i: number, by: number) {
    this.edited.update((e) => {
      if (!e) return e;
      const users = [...e.users];
      const [u] = users.splice(i, 1);
      users.splice(i + by, 0, u);
      return { ...e, users };
    });
  }

  protected save() {
    const e = this.edited();
    if (!e) return;
    this.saving.set(true);
    this.error.set('');
    const body = { ...e, users: e.users.filter((u) => u.name.trim()) };
    this.api.saveAudienceSettings(body).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.saved.update((all) => ({ ...all, [s.id]: s }));
        this.edited.set({ ...s, users: s.users.map((u) => ({ ...u })) });
        this.toasts.ok('Règle enregistrée : l’application la lira dans la minute', 'users');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.error ?? 'Enregistrement impossible.');
      },
    });
  }
}
