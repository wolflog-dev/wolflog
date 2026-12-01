<p align="center"><img src="docs/logo.svg" width="96" alt=""></p>

# Wolflog

Logs, traces, métriques et crashs de vos applications .NET dans un seul serveur, installé en une commande.
Wolflog remplace la combinaison OpenTelemetry Collector + Loki + Tempo + Prometheus + Grafana.

- **Un binaire** : réception OTLP, stockage, requêtes et interface web embarqués. Aucune base de données à installer.
- **Compatible OpenTelemetry** : OTLP/HTTP (protobuf ou JSON) et OTLP/gRPC. N'importe quel langage peut envoyer ses données.
- **Lib .NET** : `builder.AddWolflog();`. Reprend les logs `ILogger` et Serilog, trace ASP.NET Core et HttpClient, collecte les métriques runtime.
- **Crashs** : exceptions non gérées capturées sur disque avant l'arrêt du processus, arrêts brutaux (StackOverflow, kill, recyclage IIS) détectés au redémarrage suivant, avec les derniers logs émis.
- **Tableaux de bord personnalisables** : autant que nécessaire, panneaux au choix (requêtes HTTP, métriques, logs, erreurs, chiffres clés), réorganisables par glisser-déposer.
- **Contenu HTTP** : en-têtes et corps des requêtes reçues et des appels HttpClient, secrets masqués.
- **Plusieurs applications et environnements** dans la même interface (filtres service et environnement).
- **Surveillance** : alertes (requêtes HTTP sur n'importe quelle réponse, latence, nouvelle erreur ou erreur qui se répète, service muet,
  requête libre, sondes, SLO, santé de Wolflog ; plage d'activité au choix)
  envoyées par e-mail, Microsoft Teams, Slack ou webhook, avec un message personnalisable (éditeur visuel, informations de l'alerte, mentions) ;
  sondes de disponibilité HTTP/TCP et de messagerie (envoi SMTP puis réception IMAP vérifiés de bout en bout) ;
  objectifs de service et budget d'erreur.
- **Grafana** : Wolflog comme source de données (plugin Infinity, clé en lecture seule), tableau de bord d'exemple fourni.
- **Au quotidien** : statut des erreurs (à traiter, résolue, ignorée, réapparue, assignée), déploiements marqués sur les graphiques,
  recherches enregistrées, export CSV/JSON, carte des services, variables de tableau de bord, exemplars (d'une métrique à la trace).
- **Au-delà de .NET** : fichiers de logs (texte, JSON, IIS, Docker, Kubernetes), syslog, mode agent, suivi navigateur (erreurs JS, Web Vitals).
- **Audience web anonyme** (à la Umami) : visiteurs, pages, sources et campagnes UTM, pays, appareils, événements et chiffre d'affaires,
  temps réel, entonnoirs ; **utilisateurs uniques** des applications avec connexion (comptés une fois, quels que soient le poste et le
  jour, sous un pseudonyme) ; **cartes de chaleur** des clics et du défilement (à la Microsoft Clarity) avec rage clicks et dead clicks.
  Sans cookie ni IP stockée. Blazor Server : `builder.AddWolflogBlazor();`.
- **Profilage** CPU et mémoire à la demande, en un clic, affiché en graphe en flammes.
- **Comptes et rôles** (lecteur, éditeur, administrateur), clés API par application, **connexion unique** réglée dans l'interface :
  Microsoft 365 (Entra ID), comptes Windows (Active Directory, Kerberos/NTLM), annuaire LDAP / Active Directory (identifiant et mot de
  passe de l'entreprise dans le formulaire), ou tout fournisseur OpenID Connect (Keycloak, Google).
- **Profils d'accès** : à chacun ses parties de Wolflog (un product owner l'audience et les cartes de chaleur, un administrateur système les logs, métriques et alertes), contrôlées par le serveur.
- **Aux couleurs de l'entreprise** : logo, nom et couleur (palette lisible en thème clair comme sombre), page de connexion avec message d'accueil.
- **Interface** : thème clair, sombre ou celui du système, palettes de couleurs, préférences propres à chacun (animations, menu réduit),
  adaptée aux tablettes et aux téléphones.
- **Rapide** : écriture en colonnes (Parquet + zstd), requêtes vectorisées (DuckDB embarqué), segments ignorés sans lecture grâce à des index (plage de temps, services, trigrammes du texte, filtre de Bloom des trace_id).

## Démarrage rapide

Depuis les sources (SDK .NET 10, Node.js 22.22 ou plus récent) :

```bash
cd ui && npm ci && npm run build && cd ..                                      # interface, une seule fois
dotnet run --project src/Wolflog.Server -- --Wolflog:Auth:Enabled=false          # http://localhost:5080
dotnet run --project samples/Wolflog.Demo                                       # optionnel : données de démo
dotnet run --project samples/Wolflog.DemoDirectory                              # optionnel : annuaire LDAP / AD de démo
```

La démo remplit tous les écrans (logs, traces, erreurs, audience, cartes de chaleur) et sert une boutique instrumentée sur
http://localhost:5190/boutique. Avec l'authentification (sans `--Wolflog:Auth:Enabled=false`), le mot de passe administrateur
et la clé API sont générés au premier démarrage (`<data>/secrets.json`) ; passez la clé à la démo avec `-- --Wolflog:ApiKey=wlk_…`.
L'annuaire de démonstration (entreprise fictive Contoso, `ldap://127.0.0.1:10389`) permet d'essayer la connexion avec un identifiant
d'entreprise sans contrôleur de domaine : comptes et réglages dans `samples/Wolflog.DemoDirectory/README.md`.

Brancher une application ensuite :

- **.NET** : `dotnet add package Wolflog.Client`, puis `builder.AddWolflog();` avec `"Wolflog": { "Endpoint": "http://localhost:5080", "ApiKey": "wlk_…" }`.
- **Site web** : créez une clé « navigateur » (Administration > Clés API), puis
  `<script src="http://localhost:5080/wolflog-rum.js" defer data-key="wlb_…" data-service="mon-site"></script>`.
- **Blazor Server** : `dotnet add package Wolflog.Client.Blazor`, `builder.AddWolflogBlazor();`, `app.UseWolflogHeatmapPreview();`
  et `<WolflogAnalytics />` dans `MainLayout.razor`.

Détails ci-dessous. En production, préférez les [archives publiées](#1-installer-le-serveur).

---

## 1. Installer le serveur

Téléchargez l'archive correspondant au serveur depuis les [versions publiées](https://github.com/wolflog-dev/wolflog/releases/latest) : `wolflog-linux-x64.tar.gz`, `wolflog-linux-arm64.tar.gz` ou `wolflog-win-x64.zip`.

### Linux (systemd)

```bash
tar xzf wolflog-linux-x64.tar.gz && cd wolflog-linux-x64
sudo bash install.sh              # options : --port 5080 --data /var/lib/wolflog
```

Le script copie le binaire dans `/opt/wolflog`, crée l'utilisateur système `wolflog` et le service `wolflog.service`, puis affiche l'adresse, le mot de passe administrateur et la clé API.
Relancer le script avec une nouvelle version met à jour l'installation en conservant la configuration et les données.

### Windows : IIS

Prérequis : IIS et le module ASP.NET Core (Hosting Bundle .NET 10). Le script peut installer les deux.

```powershell
Expand-Archive wolflog-win-x64.zip C:\temp\wolflog ; cd C:\temp\wolflog
.\install-iis.ps1                                   # site "Wolflog" sur le port 5080
.\install-iis.ps1 -Port 8080 -HostName wolflog.mondomaine.fr
.\install-iis.ps1 -EnableIis -InstallHostingBundle  # serveur vierge
```

Le pool d'applications est configuré pour Wolflog : toujours démarré, pas d'arrêt pour inactivité, pas de recyclage périodique ni de recyclage avec chevauchement. Les données sont dans `C:\ProgramData\Wolflog`.
Sous IIS, l'OTLP passe par HTTP sur le port du site. Le gRPC (port 4317) n'est disponible qu'en service.
Le `web.config` fourni retire le module WebDAV d'IIS, qui intercepterait les requêtes PUT et DELETE : sans cela, rien ne
pourrait être modifié ni supprimé (erreur 405). Gardez ces lignes si vous utilisez votre propre `web.config`.

### Windows : service

Copiez le dossier à son emplacement définitif (par exemple `C:\Program Files\Wolflog`), puis dans une console administrateur :

```powershell
.\wolflog.exe install --port 5080 --open-firewall
```

### Docker

```bash
docker run -d --name wolflog -p 5080:5080 -p 4317:4317 -p 4318:4318 -v wolflog-data:/data ghcr.io/wolflog-dev/wolflog
docker logs wolflog        # identifiants générés au premier démarrage
```

Image pour `amd64` et `arm64`. Pour la construire soi-même : `docker build -t wolflog .`

Ou `docker compose -f deploy/docker/docker-compose.yml up -d`.

**Connexion Windows (Kerberos) dans Docker** : l'image contient la bibliothèque GSSAPI (`libgssapi-krb5-2`). À fournir :

- un nom DNS pour Wolflog : les navigateurs ne font pas de Kerberos vers une adresse IP ;
- un compte de service de l'annuaire portant le SPN `HTTP/wolflog.contoso.local`, et son keytab, par exemple
  `ktpass /out wolflog.keytab /princ HTTP/wolflog.contoso.local@CONTOSO.LOCAL /mapuser CONTOSO\svc-wolflog-web /pass * /crypto AES256-SHA1 /ptype KRB5_NT_PRINCIPAL` ;
- le keytab monté dans le conteneur, lisible par l'utilisateur `app` (uid 1654), et la variable `KRB5_KTNAME` ;
- l'adresse de Wolflog dans la zone Intranet local des navigateurs, et l'horloge du serveur synchronisée avec les contrôleurs de
  domaine.

NTLM demanderait en plus `gss-ntlmssp` et un serveur joint au domaine : sous Docker, c'est Kerberos seulement. Tant que la
bibliothèque ou le keytab manque, Wolflog refuse d'activer la connexion Windows et dit quoi faire.

**LDAPS avec une autorité de certification interne** (AD CS) : collez-la dans les réglages de l'annuaire (Administration >
Connexion SSO), ou approuvez-la pour tout le conteneur sans reconstruire l'image. .NET lit le fichier `SSL_CERT_FILE` en plus des
autorités de l'image :

```yaml
services:
  wolflog:
    image: ghcr.io/wolflog-dev/wolflog:0.4.8
    environment:
      KRB5_KTNAME: /secrets/wolflog.keytab
      SSL_CERT_FILE: /certs/ad-ca.pem              # autorité racine de l'annuaire
    volumes:
      - ./wolflog.keytab:/secrets/wolflog.keytab:ro  # lisible par app (uid 1654)
      - ./ad-ca.pem:/certs/ad-ca.pem:ro              # chmod 644
```

Vérification : `openssl s_client -connect dc1.contoso.local:636 -CAfile ad-ca.pem -verify_hostname dc1.contoso.local` doit afficher
`Verify return code: 0 (ok)`. Les contrôleurs de domaine envoient en général l'autorité intermédiaire : la racine suffit.

### Commandes utiles

| Commande | Effet |
|---|---|
| `wolflog credentials` | Affiche l'utilisateur, le mot de passe et la clé API |
| `wolflog install` / `wolflog uninstall` | Installe ou retire le service (les données restent) |
| `wolflog init --data <dir>` | Génère `wolflog.json` sans installer de service |
| `wolflog healthcheck` | Code de sortie 0 si le serveur local répond |
| `wolflog reset-password [user]` | Nouveau mot de passe provisoire (défaut : admin) |
| `wolflog backup <fichier.zip> [--config-only]` | Sauvegarde configuration et données (serveur démarré ou non) |
| `wolflog restore <fichier.zip>` | Restaure une sauvegarde (serveur arrêté) |
| `wolflog agent …` | Lit des fichiers de logs sur une autre machine et les envoie à Wolflog (voir « Autres sources ») |

---

## 2. Connecter une application .NET

```bash
dotnet add package Wolflog.Client
dotnet add package Wolflog.Client.Serilog   # seulement si vous utilisez Serilog
```

`appsettings.json` :

```json
"Wolflog": {
  "Endpoint": "http://wolflog.mondomaine.fr:5080",
  "ApiKey": "la clé affichée à l'installation"
}
```

`Program.cs` :

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddWolflog();
```

Cela suffit pour recevoir :

- les logs `ILogger` avec leurs propriétés structurées, les scopes et le `trace_id` ;
- les traces des requêtes entrantes (ASP.NET Core) et sortantes (HttpClient), de Npgsql, MySqlConnector, Azure SDK, MassTransit, et de vos propres `ActivitySource` dont le nom commence comme votre application ;
- les métriques ASP.NET Core, HttpClient et runtime .NET (GC, threads, exceptions), et vos propres `Meter` ;
- les crashs.

### Serilog

Ajoutez `.WriteTo.Wolflog()` à votre configuration existante :

```csharp
builder.AddWolflog();
builder.Services.AddSerilog((services, log) => log
    .ReadFrom.Configuration(builder.Configuration)
    .WriteTo.Console()
    .WriteTo.Wolflog(services));
```

Si vous créez `Log.Logger` avant l'hôte (logger de démarrage), `.WriteTo.Wolflog()` sans argument fonctionne aussi. Les événements émis avant le démarrage sont conservés puis envoyés.

### Options

Toutes les options se règlent dans la section `Wolflog` ou dans `AddWolflog(o => …)` :

| Option | Défaut | Rôle |
|---|---|---|
| `Enabled` | `true` | Désactive tout l'envoi, par exemple en développement |
| `ServiceName` / `ServiceVersion` / `Environment` | nom et version de l'application, `IHostEnvironment` | Identité du service |
| `Logs` / `Traces` / `Metrics` / `Crashes` | `true` | Active chaque type de donnée |
| `TraceSampleRatio` | `1.0` | Échantillonnage des traces |
| `MinimumLevel` | règles `Logging:LogLevel` | Niveau minimum envoyé |
| `ActivitySources` / `Meters` | | Sources supplémentaires, jokers acceptés (`MaSociete.*`) |
| `IgnoredPaths` | `/health`, `/healthz`… | Requêtes non tracées |
| `BufferDirectory` / `MaxBufferSizeMb` | `%TEMP%/wolflog/<service>`, 200 | Tampon disque utilisé quand le serveur est injoignable |
| `ConfigureTracing` / `ConfigureMetrics` | | Accès direct au SDK OpenTelemetry, par exemple `t => t.AddEntityFrameworkCoreInstrumentation()` |

### Fonctionnement côté application

- Les envois sont groupés toutes les 2 s, compressés en gzip et authentifiés par la clé API.
- **Serveur injoignable** : les lots sont écrits dans le tampon disque et renvoyés dans l'ordre dès que le serveur répond. Les files d'attente en mémoire sont bornées : l'application n'est jamais ralentie ni bloquée.
- **Crash** : en cas d'exception non gérée, le rapport est écrit sur disque de façon synchrone avec les 40 derniers logs, puis envoyé immédiatement si possible, sinon au démarrage suivant.
- **Arrêt brutal** : StackOverflow, OutOfMemory, `kill -9` ou recyclage IIS forcé ne laissent aucune chance au code .NET. Wolflog le détecte au démarrage suivant grâce au marqueur de session et le signale comme crash `Wolflog.AbnormalTermination`, avec les derniers logs connus.

### Contenu des requêtes HTTP

Les en-têtes et corps des requêtes reçues (ASP.NET Core) et des appels sortants (HttpClient) sont attachés aux traces
et visibles dans **Requêtes HTTP** et dans le détail d'un span.

```json
"Wolflog": {
  "Http": {
    "Bodies": "Errors",          // Off | Errors (défaut : requêtes en échec uniquement) | All
    "Headers": true,
    "MaxBodyBytes": 16384,
    "RedactedWords": [ "numero secu" ],  // ajoutés à la liste par défaut : numeroSecu, NUMERO_SECU…
    "RedactedFields": [ "sftpSyncUrl" ], // noms exacts, ajoutés à la liste par défaut
    "RedactedHeaders": [ "X-Custom-Secret" ]
  }
}
```

Toujours masqués : en-têtes `Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`…, et tout champ JSON, champ de formulaire,
paramètre d'adresse ou en-tête dont le nom contient un mot sensible. Le nom est découpé en mots (`accountNewPassword` :
account, new, password ; `RADIUS_PASSWORD` : radius, password ; `Model.UserPassword` : model, user, password), si bien que
`password`, `passwd`, `pwd`, `secret`, `token`, `api key`, `authorization`, `credential`, `mdp`, `mot de passe`, `iban`,
`cvv`, `card number`… couvrent toutes les écritures, sans masquer `cmdPortList` (« mdp » n'y est pas un mot). `RedactedFields`
ajoute des noms exacts, pour les champs dont le nom ne trahit rien. Les contenus binaires ne sont pas enregistrés (seulement
leur type et leur taille).

Les données personnelles (e-mail, téléphone, adresse, position GPS) ne sont pas masquées par défaut, seulement les secrets :
avec `"Bodies": "Errors"`, elles restent visibles dans le corps des requêtes en échec. Pour les masquer aussi, ajoutez leurs mots,
par exemple `"RedactedWords": [ "email", "phone", "address", "lat", "lng", "latitude", "longitude" ]` (couvre `pilotPhone`,
`pickupLat`, `StripeEmail`…).

### Audience d'une API et utilisateurs uniques

Les requêtes reçues par une API (celle d'une application mobile, d'un site qui l'appelle) peuvent compter dans **Audience**,
avec leurs utilisateurs, sans modifier l'application : dans **Audience > Utilisateurs uniques**, choisissez l'application,
activez « Compter ses requêtes HTTP dans l'audience » et indiquez ce qui désigne un utilisateur, par ordre de priorité :

- un **claim** de l'utilisateur authentifié par l'application (jeton déjà validé) : `sub` ou `nameidentifier` (identifiant
  du compte), `email`, `oid`, ou le nom exact d'un claim ;
- un **en-tête** de la requête, par exemple `X-Device-Id` pour reconnaître un appareil sans compte ;
- un **cookie**.

Wolflog.Client (0.4.8 ou plus récent) lit la règle chaque minute et l'applique après le traitement de la requête. L'identifiant
part avec la trace ; Wolflog le remplace aussitôt par un pseudonyme et ne le stocke jamais (l'en-tête qui le porte n'est pas
gardé en clair non plus). Le jeton lui-même (`Authorization`, `Cookie`) ne peut pas servir d'identifiant. En option, deux
en-têtes envoyés par l'application donnent sa version et sa plateforme (ex. `X-App-Version: 2.3.1`, `X-Platform: android`).
L'écran indique si l'application a lu la règle et la part de ses requêtes identifiées. Les appels entre services (sans
User-Agent) et les clients serveur (curl, python…) ne comptent pas comme visiteurs.

L'audience gagne alors : requêtes par fonction (route) avec leurs utilisateurs et leurs erreurs, versions de l'app,
plateformes ; **Fidélité** (actifs par jour, 7 et 30 jours, DAU/MAU, retour après 1, 7 et 30 jours, cohortes par semaine,
moments d'activité) ; **Utilisateurs** (les plus actifs, récents, nouveaux ou touchés par des erreurs, recherche par
identifiant, fiche : fonctions utilisées, appareils, erreurs rencontrées, dernières actions avec leur trace) ; et, sur chaque
erreur, le nombre d'utilisateurs touchés.

### Plusieurs applications et environnements

Chaque application est identifiée par son nom (`ServiceName`, par défaut le nom du projet) et son environnement
(`Environment`, par défaut `ASPNETCORE_ENVIRONMENT`). Toutes peuvent envoyer au même serveur : l'interface filtre
par service et par environnement (prod, recette, dev…).

### Profilage à la demande

```
dotnet add package Wolflog.Client.Profiling
```

```csharp
builder.AddWolflog();
builder.AddWolflogProfiling();
```

Page **Profils** : choisir le service, CPU ou mémoire, « Profiler maintenant ». L'application enregistre 15 à 60 s par EventPipe
(le mécanisme de dotnet-trace, sans outil à installer) et le graphe en flammes s'affiche dès réception. Aucun coût hors profil.
Wolflog coupé (`Wolflog:Enabled=false`, sur un poste de développement) ou sans `Endpoint` : l'application démarre normalement,
sans profilage.

### Déploiements

Une nouvelle version d'un service (`service.version`, par défaut la version de l'assembly) est détectée automatiquement et marquée
sur tous les graphiques. Depuis l'intégration continue :

```
curl -X POST http://wolflog:5080/v1/deployments -H "x-wolflog-key: <clé>" -H "content-type: application/json" \
     -d '{"service":"api","env":"prod","version":"1.4.2","description":"Build 481"}'
```

### Autres langages

Tout SDK OpenTelemetry fonctionne. Configurez l'exporteur OTLP vers `http://serveur:5080` (ou `:4318`, ou `:4317` en gRPC) avec l'en-tête `x-wolflog-key: <clé>`.

### Autres sources : fichiers, IIS, Docker, Kubernetes, syslog

Administration > **Sources** : un chemin (`*` accepté) et un format (détection automatique, texte, JSON, IIS W3C, Docker json-file,
Kubernetes/containerd). Un aperçu montre les dernières lignes telles qu'elles seront lues. Les piles d'appels sur plusieurs lignes
deviennent des erreurs regroupées ; les journaux IIS deviennent des requêtes HTTP (page Requêtes HTTP). Syslog : écoute UDP/TCP
(RFC 5424 et 3164) sur le port choisi.

Fichiers situés sur une autre machine : le même binaire, en mode agent.

```
wolflog agent --endpoint https://wolflog:5080 --key <clé> --file "C:\inetpub\logs\LogFiles\W3SVC1\*.log" --format iis --service site
./wolflog agent --config agent.json
```

### Navigateur (RUM)

Créer une clé « navigateur » (Administration > Clés API, en indiquant les sites autorisés), puis dans les pages :

```html
<script src="https://wolflog:5080/wolflog-rum.js" defer data-key="wlb_…" data-service="mon-site" data-env="prod"
        data-trace-origins="https://api.mondomaine.fr"></script>
```

**Script relayé par le site** (application ASP.NET Core avec `app.UseWolflogHeatmapPreview()`, voir Blazor ci-dessous) :
`<script src="/_wolflog/wolflog-rum.js" …>`. Le site sert lui-même le script (copie incluse dans le paquet `Wolflog.Client.Blazor`,
de la même version) : le chargement des pages ne dépend jamais de Wolflog. Les envois passent par le site, qui les transmet à
Wolflog avec l'adresse du visiteur (pour l'empreinte anonyme), jamais avec ses identifiants auprès du site. Si Wolflog ne répond
pas en 5 secondes, le site cesse de le solliciter pendant 30 secondes et répond aussitôt 503 : aucune requête n'attend une panne.
Indispensable quand le site est en HTTPS et Wolflog en HTTP (adresse IP, pas de certificat) : le navigateur bloquerait l'envoi
comme « contenu mixte ». Utile aussi avec un certificat que les navigateurs ne connaissent pas, ou contre les bloqueurs de
publicité. La clé navigateur reste limitée aux sites déclarés. Application sous un chemin (sous-application IIS) :
`src="_wolflog/wolflog-rum.js"` sans barre au début avec le `<base href>` de Blazor, ou `src="~/_wolflog/wolflog-rum.js"` dans
une vue Razor.

Le script envoie à son propre dossier (Wolflog, ou `/_wolflog/` du site) depuis la 0.4.3. Une copie du script servie ailleurs par
le site (`/js/wolflog-rum.js`) doit donc indiquer l'adresse d'envoi : `data-endpoint="https://wolflog.entreprise.fr"`, ou
`data-endpoint="/_wolflog"` avec le relais.

Erreurs JavaScript (regroupées dans Erreurs), chargement des pages, appels fetch/XHR reliés aux traces du serveur par `traceparent`,
Web Vitals (LCP, INP, CLS). Tableau fourni : « Expérience navigateur ». La démo sert une petite boutique instrumentée (`/boutique`, parcourue par des visiteurs simulés)
et un atelier pour déclencher erreurs et appels (`/boutique/atelier`).

Le même script mesure l'**audience** (pages Audience et Clics & défilement) :

- pages vues avec titre, référent (domaine seulement) et paramètres UTM ; les autres paramètres d'URL ne sont jamais conservés ;
- événements : `wolflog.track('inscription', { plan: 'pro' })` ou `<button data-wolflog-event="inscription" data-wolflog-event-plan="pro">` ;
  une propriété `revenue` alimente le chiffre d'affaires ;
- clics (position, sélecteur CSS, libellé des liens et boutons, rage et dead clicks) et défilement maximal, pour les cartes de chaleur.
  Ajoutez `data-wolflog-mask` sur un élément pour ne jamais envoyer son libellé ;
- **captures de page** pour les cartes de chaleur, **facultatives** (`data-snapshots="true"`) : une par page, par appareil et par
  jour au plus (Wolflog dit au script s'il en manque une). La carte est dessinée dessus quand la page en direct ne peut pas
  s'afficher dans Wolflog.
  - Masqué : le texte du contenu, toujours les cellules de tableau, et les adresses e-mail et numéros (4 chiffres ou plus :
    téléphone, client, commande) même dans les zones lisibles.
  - Lisible : le texte des menus, titres, boutons, liens et libellés, hors tableaux, et celui de l'en-tête et de la navigation.
  - Jamais envoyés : valeurs des champs, titre de la page, balises meta, commentaires (dont l'état des composants Blazor),
    libellés d'accessibilité (`aria-label`), attributs `data-*` en texte libre, adresses des liens et images (aplats).
  - Un nom affiché dans une zone lisible reste visible : nom de l'utilisateur connecté dans l'en-tête, titre « Fiche de Jean
    Dupont », liste de personnes en liens. Ajoutez `data-wolflog-mask` sur l'élément ou son conteneur (`data-wolflog-unmask`
    laisse voir une partie).
  - Gardées dans `<data>/snapshots` : la plus récente par page et appareil, 90 jours au plus, lisible par ceux qui voient le
    service dans Wolflog ;
- **utilisateurs uniques** d'une application avec connexion : `data-user="@User.Identity?.Name"` sur le script (vide si personne
  n'est connecté), ou `wolflog.identify('jdupont')` après la connexion et `wolflog.identify(null)` à la déconnexion.

Options du script : `data-analytics="false"` (pas d'audience), `data-heatmaps="false"` (ni clics ni défilement ni captures),
`data-snapshots="true"` (captures de page), `data-pageviews="server"` (pages vues mesurées par l'application, voir Blazor
ci-dessous), `data-endpoint` (adresse d'envoi, pour une copie du script servie ailleurs).

**Anonymat** : ni cookie ni stockage chez le visiteur pour l'audience, pas d'IP enregistrée. Un visiteur est une empreinte
HMAC-SHA256 (service + IP + navigateur) avec un sel quotidien détruit le lendemain : impossible de suivre quelqu'un d'un jour à l'autre.
Pays : en-tête du CDN (Cloudflare, Vercel, CloudFront) ou région de la langue du navigateur.

**Utilisateurs connectés** : Wolflog remplace aussitôt l'identifiant reçu (casse ignorée) par un pseudonyme HMAC-SHA256, calculé
avec une clé propre à l'installation (`analytics-users.json`, comprise dans les sauvegardes de la configuration) ; l'identifiant
n'est jamais stocké. Le pseudonyme est stable : un utilisateur compte une seule fois sur la période choisie, sur tous ses postes,
et des collègues derrière la même adresse (proxy, Citrix) restent distincts. C'est une donnée pseudonyme au sens du RGPD :
mentionnez-la dans l'information de vos utilisateurs (et, pour une application interne, de vos salariés).

### Blazor Server

```bash
dotnet add package Wolflog.Client.Blazor
```

```csharp
builder.AddWolflogBlazor();            // même section "Wolflog" (Endpoint, ApiKey…) que Wolflog.Client
app.UseWolflogHeatmapPreview();         // le plus tôt possible : relais /_wolflog et aperçu des cartes de chaleur
```

Placez `app.UseWolflogHeatmapPreview()` le plus tôt possible dans le pipeline : avant les journaux HTTP (`UseHttpLogging()`,
`UseSerilogRequestLogging()`), les pages d'erreur (`UseStatusCodePages…`), la session, l'authentification (middleware maison
compris) et `UseAntiforgery()`. Sinon, chaque envoi du script et chaque capture de page passeraient par eux. Le relais désactive
de lui-même les pages d'erreur pour ses réponses, et `AddWolflogBlazor()` retire ses routes des journaux de `UseHttpLogging()`.

```razor
<WolflogAnalytics />                                        @* une fois, dans MainLayout.razor *@
<WolflogErrorBoundary Name="Commande">…</WolflogErrorBoundary>
@inject IWolflogTracker Tracker
await Tracker.TrackAsync("achat", new { revenue = 49.90, plan = "pro" });
```

Événements C# côté serveur (invisibles pour les bloqueurs de publicité), santé des circuits (`blazor-disconnect`, `blazor-reconnect`,
`blazor-circuit-end` avec la durée), exceptions de composants (`blazor-error`, et log d'erreur dans la boîte Erreurs).
Les pages vues peuvent aussi être mesurées côté serveur (`TrackNavigation = true`) : ajoutez alors `data-pageviews="server"` au script navigateur.

Utilisateurs uniques : `TrackUsers = true` (ou `"TrackUsers": true` dans la section `Wolflog`) envoie l'utilisateur connecté avec
chaque mesure, connexion et déconnexion pendant le circuit comprises, et le transmet au script navigateur de la page. Identifiant
retenu : objet Entra ID (`oid`), sinon identifiant du compte (`NameIdentifier`, `sub`), sinon nom de connexion (`DOMAINE\compte`
en authentification Windows) ; à remplacer par `o.UserId = user => user.FindFirst("matricule")?.Value`.
Authentification maison qui ne remplit pas `HttpContext.User` (utilisateur gardé dans la session, en mémoire ou en cache SQL
Server) : `o.UserIdFromRequest = ctx => ctx.Session.GetString("Login")`, lu à l'affichage de chaque page et à l'ouverture du
circuit (la session doit aussi être active pour `/_blazor`) ; une session illisible laisse simplement l'utilisateur inconnu.

**Cartes de chaleur dans tous les cas.** L'aperçu de Clics & défilement affiche la page en direct dans une iframe de Wolflog.
Quand c'est impossible, Wolflog dessine la carte sur la dernière capture de la page, si les captures sont activées
(`data-snapshots="true"`, voir Navigateur), et en donne la raison :

- page protégée par une connexion : si Wolflog n'est pas sur le même site que l'application (même schéma et même domaine, par
  exemple `https://wolflog.entreprise.fr` et `https://appli.entreprise.fr`, ou `http://localhost` des deux côtés), le navigateur
  n'envoie pas la session de l'application à l'iframe, qui affiche sa page de connexion ;
- site en HTTP et Wolflog en HTTPS : le navigateur interdit l'iframe (contenu mixte) ;
- site injoignable depuis votre poste.

| Site | Wolflog | Mesures du navigateur | Carte dans Wolflog |
|---|---|---|---|
| HTTPS | HTTPS | directes ou relayées | page en direct |
| HTTP | HTTP | directes ou relayées | page en direct |
| HTTPS | HTTP (adresse IP, sans certificat) | relayées par le site (`/_wolflog/wolflog-rum.js`) | page en direct |
| HTTP | HTTPS | directes, ou relayées si le certificat de Wolflog n'est pas reconnu | capture de la page (`data-snapshots="true"`), ou « Ouvrir sur le site » |
| page derrière une connexion | | directes ou relayées | capture de la page (`data-snapshots="true"`), ou « Ouvrir sur le site » |

« Ouvrir sur le site » affiche la carte sur la page en direct, sur le site lui-même et avec votre session :
`app.UseWolflogHeatmapPreview()` y sert `/_wolflog/heatmap`, dans toute
application ASP.NET Core (sans `AddWolflogBlazor()`, l'adresse de Wolflog est lue dans `Wolflog:Endpoint`). Pour un autre site, une
page servie à `/_wolflog/heatmap` suffit : `<script src="https://wolflog.entreprise.fr/wolflog-heatmap.js" defer></script>`.
Les pages s'y affichent en lecture seule (aucun clic ne les atteint, rien n'est mesuré) ; les clics sont lus avec un jeton valable
4 heures, limité au service, à l'environnement et à la période choisis dans Wolflog. Soyez connecté à l'application dans le même
navigateur ; si votre middleware d'authentification redirige `/_wolflog/heatmap` vers la connexion, placez
`app.UseWolflogHeatmapPreview()` avant lui (la page ne contient aucune donnée). Le site relaie le script et les clics de la
carte : le navigateur ne s'adresse qu'au site, ce qui marche aussi avec Wolflog en HTTP sur une adresse IP ou avec un certificat
que le navigateur ne connaît pas. Application dans un sous-dossier (sous-application IIS) : indiquez son adresse complète dans
le champ « Site » de Clics & défilement (`https://serveur/appli`).

---

## 3. Utiliser l'interface

| Page | Contenu |
|---|---|
| Vue d'ensemble | Ce qui demande de l'attention (alertes, sondes, objectifs, santé), volumes, services et dernière version déployée, erreurs à traiter |
| Tableaux de bord | Tableaux personnalisés avec variables (`$route`…) ; fournis : Santé HTTP, Runtime .NET, Expérience navigateur, exemples |
| Logs | Recherche instantanée, histogramme, suivi en direct, défilement sur des millions de lignes, densité compacte, menu contextuel (clic droit : même service, machine, catégorie, messages semblables, ou leur exclusion), détail, recherches enregistrées, export CSV/JSON, « Alerter » |
| Requêtes HTTP | Requêtes reçues ou sortantes, recherche dans les routes, en-têtes et corps (requête comme réponse), filtres par type de route (API, pages, fichiers statiques, santé), défilement sur des millions de lignes, menu contextuel (même route, préfixe, méthode, statut…), détail avec en-têtes et corps, recherches enregistrées, export, alerte sur le taux d'erreur |
| Traces | Liste filtrable, vue en cascade, logs de chaque span |
| Erreurs | Onglets À traiter / Assignées à moi / Résolues / Ignorées ; résoudre ou ignorer en un clic (touches R et I), sélection multiple, assignation, note, versions touchées |
| Métriques | Toutes les métriques reçues ; traces d'exemple (exemplars) sous le graphique |
| Carte des services | Qui appelle qui (services, bases, API externes), débit, erreurs, p95 ; clic pour les requêtes et traces |
| Profils | Profilage CPU / mémoire à la demande et graphe en flammes |
| Audience | Utilisateurs uniques et nouveaux (règle réglée dans Wolflog : claim du jeton, en-tête, cookie), visiteurs, visites, pages vues, requêtes d'API, rebond, durée, comparaison avec la période précédente ; pages, entrées/sorties, fonctions de l'API, versions de l'app, référents, UTM, navigateurs, appareils, pays, langues, événements et leurs propriétés, avec le nombre d'utilisateurs de chacun (clic = filtre) ; fidélité (DAU/WAU/MAU, retours, cohortes, moments d'activité) ; liste et fiche des utilisateurs ; temps réel ; entonnoirs (pages, événements, routes d'API) |
| Clics & défilement | Carte des clics superposée à la page réelle, ou à sa capture quand elle n'est pas affichable (connexion demandée, site en HTTP et Wolflog en HTTPS), carte de défilement (ligne de flottaison, 75/50/25 %), éléments les plus cliqués, rage clicks et dead clicks, par appareil ; « Ouvrir sur le site » pour voir la page en direct avec votre session |
| Alertes | En cours, règles, historique, canaux e-mail / Teams / Slack / webhook, message personnalisable. Éditeur de règle pas à pas : condition en phrase avec la valeur actuelle, jauge face au seuil, zone de déclenchement sur le graphique, gravité, canaux avec leur dernier envoi, vérification avant création. Requêtes HTTP : taux d'erreur, part des réponses qui remplissent une condition (`status:4xx`, `response:"…"`, en-têtes, durée), nombre, débit, latences p50 à p99, moyenne, maximum ; requêtes concernées dans la syntaxe de recherche ; une alerte par route, statut, méthode, hôte ou type ; dépasse ou passe sous. Sondes : en panne, trop lente (délai de livraison pour une messagerie), disponibilité, certificat. Erreurs : nouvelle, ou qui se répète plus de N fois, filtrées par type ou message. Périodes, délai et rappel au choix ; plage d'activité (jours et heures) : hors plage, rien ne part, et un problème qui dure se déclenche au début de la plage suivante |
| Disponibilité | Sondes HTTP/TCP : état, disponibilité, temps de réponse, certificat TLS. Sondes de messagerie : un e-mail envoyé par SMTP puis attendu dans la boîte IMAP, chaque étape chronométrée (connexion, authentification, envoi, réception), délai de livraison, arrivée en indésirables signalée ; réglages trouvés à partir de l'adresse (DNS du domaine : Microsoft 365, Google, OVH… ou serveur de l'entreprise), connexion par mot de passe ou compte Microsoft (OAuth), test immédiat depuis le formulaire, alerte au premier échec. Vérification à intervalle libre ou à heures fixes (jours au choix) |
| Objectifs (SLO) | Cible, mesure, budget d'erreur restant, vitesse de consommation |
| Administration | Utilisateurs et rôles, profils d'accès (parties visibles par profil), connexion SSO (Microsoft 365, Windows, annuaire LDAP / AD), personnalisation (logo, nom, couleurs), clés API (code d'intégration prêt à coller), sources, santé, stockage, sauvegarde |
| Mon compte | Identité, rôle et profil d'accès, mode de connexion, préférences d'affichage, changement de mot de passe (comptes Wolflog) |

`Ctrl K` ouvre la recherche globale (texte, identifiant de trace, page, tableau, service, métrique, recherche enregistrée).
Les graphiques affichent les déploiements (ligne pointillée, info-bulle). Tout filtre actif est surligné dans la barre du haut.

**Mes préférences** (avatar en haut à droite, ou page Mon compte), propres à chaque navigateur : thème clair, sombre ou celui du
système ; couleurs (Océan, Émeraude, Graphite, Aurore, et celles de l'entreprise si elle en a) ; **Animations** ; lueur qui suit le
pointeur ; menu automatique, réduit ou complet. Par défaut, les animations suivent le réglage du système : si les « Effets
d'animation » de Windows sont désactivés, les navigateurs demandent des animations réduites et l'interface les coupe ;
l'interrupteur permet de les réactiver. Le même menu mène à Mon compte, aux raccourcis clavier et à la déconnexion.

Personnalisation (Administration > Personnalisation) : nom et logo de l'entreprise (menu, titres des onglets, page de
connexion avec « propulsé par Wolflog »), message d'accueil de la page de connexion, et couleur de l'entreprise, dont
Wolflog tire une palette « Entreprise » lisible en thème clair comme sombre : proposée par défaut, ou imposée à tous.
Logo : PNG, JPEG, WebP ou SVG (sans script ni ressource extérieure), 1 Mo au plus ; il fait partie des sauvegardes de la configuration.

**Environnements** (Administration > Environnements) : sans réglage, le sélecteur de la barre du haut propose les valeurs
envoyées par les applications telles quelles (`Environment`, sinon `ASPNETCORE_ENVIRONMENT`). Un environnement configuré en
regroupe plusieurs, sans tenir compte des majuscules (*Production* : `prod`, `Production`, `prd`), avec un libellé, une couleur
(production, recette, développement, autre ou au choix), une place dans le sélecteur, et peut y être masqué. Une application
peut avoir ses propres règles : son `prod` peut être votre préproduction, sans effet sur les autres ; elle peut aussi masquer
des environnements de son sélecteur. « Regrouper automatiquement » propose des regroupements d'après les valeurs reçues sur
30 jours, à revoir avant d'enregistrer. Le filtre s'applique partout (pages, `env:production` dans la recherche, suivi en direct,
alertes, déploiements, API Grafana) ; une valeur non configurée, ou un ancien lien vers elle (`?env=prod`), se filtre toujours
telle quelle. Les réglages (`environments.json`) font partie des sauvegardes de la configuration.

L'interface s'adapte à la largeur de l'écran : sur tablette, le menu se réduit aux icônes (bouton **Réduire le menu**, aussi
disponible sur grand écran) ; sur téléphone, il s'ouvre en tiroir (☰), la barre du haut passe sur deux lignes et les tableaux
gardent leurs colonnes essentielles. Rien ne change de taille au survol : les actions d'un panneau étroit passent dans un menu « ⋯ ».

### Tableaux de bord et requêtes personnalisées

Chaque panneau se construit à partir des données, sans langage de requête à apprendre :

1. **Données** : logs, traces (spans) ou métriques, avec un filtre dans la syntaxe de recherche ci-dessous. Le bouton
   « Ajouter une condition sur… » propose les champs et les valeurs réellement présents dans vos données.
2. **Calcul** : nombre, nombre par seconde, valeurs distinctes, moyenne, somme, min, max, p50, p90, p95, p99 d'un champ numérique
   (durée des spans, attribut numérique comme `cart.items`…).
3. **Regroupement** : n'importe quel champ ou attribut (service, niveau, route, code HTTP, modèle du message, `tenant.id`…).
4. **Affichage** : courbe, barres empilées, classement, tableau ou chiffre, avec un aperçu en direct pendant la configuration.

Depuis les pages Logs, Requêtes HTTP et Métriques, **Ajouter au tableau de bord** transforme la vue affichée en panneau.
En lecture, chaque panneau propose Modifier (enregistré immédiatement), Agrandir et Voir les données. Un clic sur une ligne
d'un classement de logs ouvre les logs correspondants. La période et les filtres sont dans l'URL : un lien copié ouvre la même vue.

### Message des alertes

Le message envoyé se personnalise dans un éditeur visuel (étape 4 d'une règle ; message par défaut de toutes les règles dans
Alertes > Canaux) : gras, italique, liens, listes, mentions, et **informations** insérées en un clic (« + Information » ou `{{`) :

| Information | Exemple | Information | Exemple |
|---|---|---|---|
| `{{statut}}` | Alerte, Résolu | `{{valeur}}` / `{{seuil}}` | 7,2 % / 5 % |
| `{{regle}}` | nom de la règle | `{{fenetre}}` / `{{duree}}` | 5 min / 12 min (à la résolution) |
| `{{message}}` | description générée | `{{requetes}}` / `{{erreurs}}` | 500 / 36 (alertes HTTP) |
| `{{service}}` / `{{env}}` | api-commandes / prod | `{{exception}}` / `{{erreur}}` / `{{occurrences}}` | alertes d'erreur |
| `{{element}}` | service, sonde, groupe… | `{{derniere_erreur}}` | dernier log d'erreur du service |
| `{{lien}}` / `{{consigne}}` / `{{date}}` | | | |

Une ligne dont toutes les informations sont vides n'est pas envoyée (ex. « Consigne : {{consigne}} » sans consigne).

- **Modèles prêts à l'emploi** : Court (l'essentiel en une ligne, idéal sur mobile), Détaillé (service, valeur, seuil, dernière erreur, lien),
  Astreinte, et Erreur applicative pour les alertes d'erreur.
- **Informations** : sous l'éditeur, chacune avec sa valeur actuelle pour la règle ; un clic l'insère dans le titre ou le message, là où
  se trouve le curseur.
- **Aperçu** fidèle, calculé par le serveur avec les données actuelles de la règle : Teams, Slack, e-mail et notification mobile, en thème
  clair ou sombre, au déclenchement (et à chaque rappel), à la résolution (avec sa durée) ou pour un test. Il signale un titre trop long
  pour une notification mobile, un message vide et les informations vides pour cette règle.
- **Envoyer un test** l'envoie pour de vrai aux canaux cochés.

Mentions : adresse e-mail de la personne pour Teams, identifiant membre (`U0123…`) ou `here` pour Slack.

### Grafana

Wolflog sert de source de données à Grafana via le plugin gratuit **Infinity** : requêtes HTTP, logs, erreurs, métriques,
requêtes libres, audience web et alertes en cours, sans rien dupliquer.

1. Administration > Clés API > « Grafana ou un outil de lecture » : clé `wlr_…` en lecture seule (elle ne permet ni d'envoyer
   des données ni d'utiliser l'interface). La page affiche ensuite la configuration à reprendre.
2. Dans Grafana : installer « Infinity », puis ajouter la source (ou `deploy/grafana/datasource.yaml` en provisioning) :
   authentification « API Key », en-tête `x-wolflog-key`, hôte autorisé = l'adresse de Wolflog.
3. Importer `deploy/grafana/wolflog-dashboard.json`, ou créer un panneau : Type JSON, Parser Backend, URL par exemple
   `https://wolflog/api/grafana/http?stat=rate,errors,p95&from=${__from}&to=${__to}`.

| URL (`/api/grafana/…`) | Résultat |
|---|---|
| `http?stat=rate,errors,errorRate,p95&service=&route=&groupBy=service` | série temporelle |
| `query?source=logs&filter=&agg=count&field=&groupBy=&format=timeseries` (ou `table`, `stat`) | requête libre |
| `metrics?name=&groupBy=&stat=` (sans `name` : liste des métriques) | série temporelle |
| `logs?filter=&limit=`, `errors?service=`, `alerts` | tableaux |
| `audience?service=`, `audience/summary`, `audience/breakdown?dimension=page` | audience web (visiteurs, utilisateurs, pages vues) |

Séries au format large (`time` puis une colonne par série) ; `env` filtre l'environnement partout.
Ces adresses s'ouvrent aussi avec la session de l'interface, mais seulement pour les comptes qui voient tout : avec un profil
d'accès restreint, elles demandent une clé de lecture (sinon elles contourneraient le profil).

Raccourcis : `?` affiche l'aide, `g` puis une lettre ouvre une page (`g l` logs, `g e` erreurs, `g r` requêtes, `g t` traces,
`g m` métriques, `g d` tableaux de bord, `g u` audience, `g a` alertes…), `/` place le curseur dans la recherche des logs,
`Échap` ferme les panneaux ouverts.

Syntaxe de recherche des logs :

```
timeout                          texte dans le message ou l'exception
"connexion refusée"              phrase exacte
-healthcheck  -"requête GET"     exclut un mot, une phrase
service:api level:warn           service, niveau minimum (trace, debug, info, warn, error, fatal)
service:api,worker               plusieurs valeurs
host:web-* env:prod version:1.4  colonnes, joker *
-service:worker -host:web-3      exclut un service, une valeur de colonne ou d'attribut
http.route:/users/*              n'importe quel attribut
trace:<id>  fingerprint:<id>  crash:true  has:exception
```

Syntaxe de recherche des requêtes HTTP (les mots libres sont cherchés dans l'adresse, la route et les corps capturés) :

```
commande "paiement refusé"       adresse, route, corps de requête ou de réponse
response:"stock insuffisant"     corps de la réponse seulement (request: pour la requête, body: les deux)
method:post,delete status:4xx    méthode, statut (404, 4xx, 500-599, >=500, error)
route:/api/orders/*  path:/a/*   route ou chemin, joker *
type:api  -type:static           type de route : api, page, static, health
duration:>500ms  durée:>=2s      durée
header:application/json          en-têtes
host:boutique.fr service:api     hôte, service ; tout autre attribut : http.client_ip:10.0.*
-route:/health -status:2xx       exclusions
```

---

## 4. Configuration du serveur

Fichiers lus dans cet ordre (le dernier l'emporte) : `appsettings.json`, puis `wolflog.json` à côté du binaire, puis `/etc/wolflog/wolflog.json` (Linux), puis les variables d'environnement (`Wolflog__Retention__LogsDays=30`).

```json
{
  "Wolflog": {
    "DataDirectory": "/var/lib/wolflog",
    "Auth": { "AdminUser": "admin", "AdminPassword": "…", "ApiKeys": [ "…", "…" ] },
    "Storage": { "FlushIntervalSeconds": 60, "FlushRows": 100000, "FsyncWal": false, "MemoryLimit": "2GB" },
    "Retention": { "LogsDays": 14, "TracesDays": 7, "MetricsDays": 30, "AnalyticsDays": 400, "MaxDiskGb": 50 },
    "Ingestion": { "MaxDecompressedMb": 128 },
    "TimeZone": "Europe/Paris",
    "Mail": { "MicrosoftClientId": "…" }
  },
  "Kestrel": { "Endpoints": { "Web": { "Url": "https://0.0.0.0:443", "Certificate": { "Path": "cert.pfx", "Password": "…" } } } }
}
```

Les clés API se gèrent dans l'interface (Administration > Clés API : une par application, dernière utilisation, révocation).
Les clés de `wolflog.json` restent acceptées. Sans mot de passe ni clé configurés, le serveur en génère au premier démarrage (`<data>/secrets.json`).

Sécurité de la réception : un envoi compressé (gzip ou deflate) est refusé (413) au-delà de `MaxDecompressedMb` une fois
décompressé, sans être décompressé entièrement en mémoire ; les autres encodages (Brotli…) sont refusés (415). Le moteur de
stockage ne lit et n'écrit que dans `DataDirectory`, sans extension téléchargée. Une restauration de sauvegarde écarte les
fichiers de données illisibles ou compressés en Brotli. La santé de Wolflog (Administration > Système) signale un runtime
.NET antérieur à 10.0.14 (faille Brotli CVE-2026-111497) : mettez à jour le runtime, ou installez une archive autonome récente.

### Comptes, rôles et connexion unique

Rôles : **lecteur** (consulte), **éditeur** (tableaux, alertes, statut des erreurs, sondes, objectifs, profils),
**administrateur** (utilisateurs, clés, sources, sauvegardes). Les comptes se créent dans l'interface avec un mot de passe provisoire.

**Profils d'accès** (Administration > Profils d'accès) : le rôle dit ce qu'une personne peut faire, le profil ce qu'elle voit.
Profils fournis, modifiables : *Tout voir* (développeurs ; profil des comptes sans profil, toujours complet), *Produit* (audience,
clics et défilement, tableaux de bord) et *Exploitation* (vue d'ensemble, logs, métriques, alertes, disponibilité, objectifs) ;
d'autres se créent dans l'interface, chacun avec sa page d'accueil. Le serveur contrôle chaque appel de l'API (403 hors du profil,
changement pris en compte aussitôt) ; les administrateurs voient tout. Un profil attribué ne se supprime pas : réattribuez d'abord ses comptes.

- **Services visibles** : chaque profil peut limiter les applications visibles (liste ou motifs comme `boutique-*`), et une personne peut
  avoir sa propre liste, qui remplace celle de son profil. Les groupes de l'annuaire donnant un profil, un groupe donne aussi ses services.
  Le serveur filtre tout : logs (et suivi en direct), requêtes, traces (seulement les spans des services visibles), erreurs, métriques,
  carte des services (un appel vers un service masqué apparaît comme une dépendance externe), profils, audience, tableaux de bord,
  liste des services et des environnements, déploiements, alertes, sondes et objectifs liés à un service.
- **Tableaux de bord** : un tableau n'est proposé que si au moins un de ses panneaux est accessible ; les panneaux hors du profil sont
  masqués (« 3 panneaux masqués : hors de votre profil d'accès »). Réglage **Visible pour** sur chaque tableau : tout le monde, ou
  certains profils.

**Connexion unique** (Administration > Connexion SSO), sans redémarrage :

- **Microsoft 365 / Entra ID** : locataire, ID d'application et secret client (chiffré sur le serveur, jamais réaffiché), bouton « Tester »
  qui vérifie le locataire, l'application et le secret. La page guide l'inscription dans le portail Azure et donne l'URI de redirection
  à déclarer : `https://wolflog…/signin-oidc`, déduite de l'adresse publique de Wolflog (Alertes > Canaux) si elle est renseignée,
  indispensable derrière un reverse proxy. Microsoft exige HTTPS (sauf `localhost`). Pour les correspondances de groupes, activez la
  revendication « groups » (Configuration des jetons > Ajouter une revendication de groupe > ID de groupe).
- **Windows** (Kerberos ou NTLM, Active Directory) : bouton « Se connecter avec Windows », sans saisie sur un PC du domaine.
  Prérequis : service Windows sur un serveur joint au domaine (alias DNS : `setspn -S HTTP/wolflog.contoso.fr NOMSERVEUR$`), ou IIS avec
  l'authentification Windows du site activée **et** l'authentification anonyme laissée active (`Install-WindowsFeature Web-Windows-Auth`, puis
  Gestionnaire IIS > Authentification, puis recyclage du pool : la commande exacte est dans la page), ou Linux et Docker avec Kerberos :
  keytab du compte de service (`KRB5_KTNAME`, SPN `HTTP/wolflog.contoso.local`) et bibliothèque GSSAPI (`libgssapi-krb5-2`, déjà
  dans l'image Docker ; voir Docker). L'activation est refusée tant que l'un des deux manque.
  Avec l'**annuaire LDAP et son compte de service**, la personne connectée par Windows y est retrouvée : par son SID sous Windows,
  par son nom de compte dans le domaine de son royaume Kerberos sous Linux, jamais un homonyme d'un autre domaine. Elle garde un
  seul compte, celui de l'annuaire, avec ses groupes, même sous Linux où Kerberos ne les transmet pas. Sans compte de service,
  elle aurait deux comptes (`CONTOSO\jdupont` et `jdupont@contoso.local`) : la page Connexion SSO le signale.
  Connexion silencieuse : adresse de Wolflog dans la zone **Intranet local** (GPO « Liste des attributions de sites aux zones » ; Chrome et Edge :
  `AuthServerAllowlist` ; Firefox : `network.negotiate-auth.trusted-uris`). HTTP/1.1 uniquement, sans reverse proxy. Si le serveur web ne sait
  pas authentifier les sessions Windows, l'activation est refusée avec la marche à suivre.
- **Annuaire LDAP / Active Directory** : la personne saisit dans le formulaire de Wolflog son identifiant de l'entreprise (`jdupont`,
  `jdupont@contoso.fr` ou `CONTOSO\jdupont`) et son mot de passe, vérifiés par l'annuaire. Réglages : serveurs (essayés dans l'ordre), port,
  chiffrement **LDAPS (636, recommandé)**, StartTLS (389) ou aucun (essais seulement), DN de base (lu dans l'annuaire en un clic), filtre et
  attributs préremplis pour Active Directory ou OpenLDAP, groupes imbriqués d'AD (`LDAP_MATCHING_RULE_IN_CHAIN`).
  Le **compte de service** (lecture seule) est facultatif : son mot de passe est chiffré sur le serveur, jamais réaffiché, et n'est envoyé qu'au
  compte et aux serveurs pour lesquels il a été saisi. Sans lui, Active Directory accepte la liaison par UPN : le **suffixe UPN** complète un
  identifiant simple (`jdupont` → `jdupont@contoso.local`). « Tester la connexion » et « Tester un compte » (DN, groupes, rôle et profil prévus,
  sans créer le compte). Sans compte de service, Active Directory refuse la recherche anonyme : le test de connexion ne cherche pas le DN
  de base, que « Tester un compte » vérifie. Un compte Wolflog local passe toujours en premier : `admin` reste l'accès de secours, et
  l'annuaire ne prend jamais la place d'un compte local. Comptes désactivés dans l'annuaire refusés ; mot de passe vide refusé avant tout
  échange. Rien à installer sous Linux ou Docker (client LDAP en .NET). LDAPS avec une **autorité de certification interne** : collez-la
  dans le champ « Autorité de certification » (PEM, approuvée pour cet annuaire seulement, nom du serveur toujours vérifié ; la changer
  oblige à ressaisir le mot de passe du compte de service), ou approuvez-la sur le serveur (magasin Windows, `update-ca-certificates`,
  `SSL_CERT_FILE` dans Docker). Pour essayer sans contrôleur de domaine : annuaire de démonstration `samples/Wolflog.DemoDirectory`
  (comptes et réglages dans son README).
- **Comptes** créés à la première connexion : domaines autorisés (UPN `contoso.fr`, ou domaine Windows `CONTOSO` ; l'annuaire LDAP choisit ses
  comptes par son DN de base et son filtre), rôle et profil d'accès par défaut, groupes de l'annuaire (ID d'objet Entra ID, rôle d'application,
  `DOMAINE\groupe` ou SID, nom ou DN complet d'un groupe LDAP) donnant un rôle et/ou un profil.
  Les rôles suivent l'annuaire : quitter un groupe retire ses droits à la connexion suivante. Un compte désactivé dans Wolflog est refusé.
- **Connexion automatique** (facultative) : la page de connexion part aussitôt vers Microsoft ou Windows ; sur un PC joint à Entra ID,
  Edge connecte la personne avec sa session Windows. Formulaire local toujours accessible : `/login?local=1`.

Les clés de chiffrement des sessions et des secrets sont dans `<data>/data-protection` : les sessions survivent aux redémarrages et aux mises à jour.
Après une restauration sur un autre serveur, ressaisissez le secret client et le mot de passe du compte de service LDAP. La section `Oidc` de `wolflog.json` reste prise en charge
(prioritaire, affichée en lecture seule dans l'interface) :

```json
"Auth": {
  "Oidc": {
    "Authority": "https://login.microsoftonline.com/<tenant>/v2.0",
    "ClientId": "…", "ClientSecret": "…", "DisplayName": "Microsoft",
    "DefaultRole": "viewer", "AdminGroups": [ "<id du groupe>" ], "EditorGroups": [ "<id du groupe>" ]
  }
}
```

### Notifications et sauvegardes

Serveur d'e-mails et adresse publique de Wolflog (pour les liens des notifications) : Alertes > Canaux.

`TimeZone` : fuseau des plages d'activité des alertes et des heures fixes des sondes (« Europe/Paris » sous Linux et Docker,
« Romance Standard Time » sous Windows) ; vide, celui du serveur. Les formulaires rappellent l'heure de Wolflog et signalent
un navigateur dans un autre fuseau.

**Messageries Microsoft 365 et Outlook.com** (sondes e-mail, envoi des notifications) : Microsoft refuse le mot de passe pour
lire une boîte en IMAP, et de plus en plus pour envoyer. Choisissez la connexion « Microsoft (OAuth) » :

- **Compte Microsoft** : « Se connecter avec Microsoft » affiche un code à saisir sur microsoft.com/devicelogin avec le compte
  de la boîte ; Wolflog garde ensuite un jeton de renouvellement chiffré. Il faut une inscription d'application Entra ID
  (clients publics autorisés, autorisations déléguées `SMTP.Send`, `IMAP.AccessAsUser.All`, `offline_access`) : son ID se
  saisit dans le formulaire, ou une fois pour toutes dans `Mail:MicrosoftClientId` ; à défaut, celle de la connexion unique
  Microsoft est proposée.
- **Application Entra ID** : ID et secret d'une application à qui l'administrateur a donné `SMTP.SendAsApp` et
  `IMAP.AccessAsApp`, puis l'accès à la boîte (`New-ServicePrincipal`, `Add-MailboxPermission`, commandes prêtes à copier dans
  le formulaire).

L'envoi peut aussi passer par le relais SMTP de l'entreprise (sans identifiant, ou avec le compte du relais), par Direct Send
ou par un connecteur Microsoft 365 (adresse MX `…mail.protection.outlook.com`, port 25, sans identifiant) : le jeton ne sert
alors qu'à lire la boîte. Un jeton Microsoft n'est présenté qu'aux serveurs de Microsoft (`Mail:MicrosoftHosts`) ; `Mail:MicrosoftAuthority` sert aux
clouds souverains (ex. https://login.microsoftonline.us).
Sauvegarde : Administration > Système (configuration seule, ou avec les données : logs, traces, métriques et audience) ou
`wolflog backup` dans une tâche planifiée.
La santé de Wolflog (disque, écriture, réception, notifications, date de la dernière sauvegarde) s'affiche dans Système et peut déclencher une alerte.

### HTTPS

Utilisez un reverse proxy (IIS, Nginx, Caddy) ou configurez directement un certificat Kestrel comme dans l'exemple ci-dessus.
Derrière Nginx, désactivez le buffering pour `/api/logs/tail` : `proxy_buffering off;`.

---

## 5. Construire les livrables

Prérequis : SDK .NET 10 le plus récent (les archives autonomes exigent un runtime embarqué 10.0.14 ou plus récent : la
publication est refusée sinon) et Node.js 22.22 ou plus récent (24 LTS recommandé) pour l'interface Angular.

```powershell
./build/package.ps1             # UI, tests, publications et paquets NuGet dans dist/
./build/package.ps1 -Version 0.2.0 -SkipTests
```

Développement :

```bash
dotnet run --project src/Wolflog.Server          # API sur http://localhost:5080
cd ui && npm start                             # interface sur http://localhost:4200 (proxy vers l'API)
dotnet run --project samples/Wolflog.Demo        # application de démo qui envoie des données
dotnet run --project samples/Wolflog.DemoDirectory   # annuaire LDAP / AD de démonstration (Contoso)
dotnet test --project tests/Wolflog.Tests
```

`Wolflog__Auth__Enabled=false` désactive l'authentification en local.

Conventions du code : un type par fichier (nommé comme le type), espaces de noms « file-scoped », espaces de noms communs dans
le `GlobalUsings.cs` de chaque projet, style défini dans `.editorconfig` et vérifié à la compilation (`using` inutile = avertissement,
bloquant en CI). Les tests `CodeConventionsTests` vérifient la structure des fichiers.
Les tests qui démarrent une application instrumentée dans le processus des tests (ses écouteurs capteraient les requêtes des autres
serveurs de test) sont dans la collection `InstrumentedApps`, exécutée seule, après les autres.
Interface : un composant, pipe ou service par fichier (noms en kebab-case), types de l'API dans `core/models/` par domaine ;
vérifié par `npm run check` (aussi en CI).

Publier une version : `git tag v0.2.0 && git push origin v0.2.0`. GitHub Actions construit les archives, les joint à la version,
publie l'image `ghcr.io/wolflog-dev/wolflog` et les paquets NuGet (Trusted Publishing : aucune clé à stocker).

---

## 6. Architecture

```mermaid
flowchart TB
    subgraph apps[Applications]
        A[App .NET<br/>Wolflog.Client]
        B[Autre app .NET<br/>prod, recette…]
        C[Autre langage<br/>SDK OpenTelemetry]
        F[Fichiers, IIS, syslog<br/>sources ou wolflog agent]
        G[Navigateur<br/>wolflog-rum.js]
    end
    subgraph wolflog[Serveur Wolflog : un seul binaire]
        R[Réception OTLP<br/>HTTP, gRPC, clé API] --> W[WAL<br/>écrit avant l'accusé]
        W --> M[Tables en mémoire<br/>lisibles aussitôt]
        M --> P[Segments Parquet<br/>zstd + index]
        M --> Q[Moteur de requêtes<br/>DuckDB]
        P --> Q
        Q --> UI[API + interface]
        Q --> AL[Alertes, sondes, SLO<br/>toutes les 30 s]
    end
    A & B & C & F -->|OTLP| R
    G -->|/v1/rum| R
    AL -->|e-mail, Teams, Slack, webhook| T[Équipe]
    A <-.->|profil à la demande| UI
    UI --> N[Navigateur]
```

```
Applications ──OTLP (HTTP/gRPC, gzip, clé API)──► Wolflog
                                                  │
     ┌────────────────────────────────────────────┤
     │ 1. WAL : lot écrit sur disque avant l'accusé de réception
     │ 2. Table DuckDB en mémoire : interrogeable immédiatement
     │ 3. Toutes les 60 s ou 100 000 lignes : segment Parquet (zstd, trié par temps)
     │    avec index : min/max temps, services, sévérité max, trigrammes du texte, Bloom des trace_id
     │ 4. Compaction horaire : les segments d'une heure fusionnés en un seul fichier
     │ 5. Rétention par type de donnée et limite de disque
     └──► Requêtes : snapshot immuable → segments élagués par les index → DuckDB (SQL vectorisé)
```

| Projet | Rôle |
|---|---|
| `src/Wolflog.Server` | Serveur : ingestion OTLP, stockage, API, interface embarquée, installeur |
| `src/Wolflog.Client` | Lib .NET (NuGet) : configuration OpenTelemetry, transport avec tampon disque, crashs |
| `src/Wolflog.Client.Serilog` | Sink Serilog |
| `src/Wolflog.Client.Profiling` | Profilage CPU / mémoire à la demande (EventPipe) |
| `src/Wolflog.Protocol` | Messages OTLP générés depuis les `.proto` officiels |
| `ui/` | Interface Angular 22 (signals, zoneless), uPlot, CDK virtual scroll |
| `samples/Wolflog.Demo` | Démonstration (Serilog, trafic, erreurs, crash, page /boutique instrumentée, visiteurs simulés) |
| `samples/Wolflog.DemoDirectory` | Annuaire LDAP de démonstration qui se comporte comme Active Directory (entreprise fictive Contoso) ; utilisé aussi par les tests |
| `tests/Wolflog.Tests` | Tests unitaires, stockage (WAL, compaction, rétention) et bout en bout |

## Licence

MIT. Voir [LICENSE](LICENSE).
