using System.Text.RegularExpressions;
using OpenTelemetry.Proto.Collector.Trace.V1;
using OpenTelemetry.Proto.Common.V1;

namespace Wolflog.Server.Analytics;

/// <summary>
/// Audience des API : les requêtes HTTP reçues par un service suivi (réglages de l'audience) deviennent des lignes
/// d'audience (kind 5), comptées comme les pages vues : visiteurs, visites, utilisateurs, appareils, versions de l'app.
/// <para>
/// L'identifiant d'utilisateur que Wolflog.Client lit dans l'application (claim du jeton, en-tête, cookie, selon les règles
/// de /v1/config) arrive dans l'attribut <see cref="UserAttribute"/> ; il est remplacé par son pseudonyme
/// (<see cref="KeyAttribute"/>) dans la requête OTLP elle-même, avant l'écriture du journal : l'identifiant n'est jamais stocké.
/// </para>
/// </summary>
public sealed partial class ApiAudience(AudienceSettingsStore settings, VisitorIdentity identity)
{
    /// <summary>Paramètre d'une route avec contrainte ou valeur par défaut : {id:int}, {page=1}, {*chemin:nonfile}.</summary>
    [GeneratedRegex(@"\{(\*{0,2}[^:=?}]+)[^}]*\}")]
    private static partial Regex RouteParameter();

    /// <summary>Identifiant brut envoyé par l'application (jamais stocké).</summary>
    public const string UserAttribute = "wolflog.user";
    /// <summary>Pseudonyme de l'utilisateur, sur la trace de la requête.</summary>
    public const string KeyAttribute = "user.key";
    public const string VersionAttribute = "wolflog.app.version";
    public const string PlatformAttribute = "wolflog.app.platform";
    /// <summary>Valeur gardée à la place d'un en-tête qui sert d'identifiant.</summary>
    public const string HiddenHeader = "(utilisateur)";

    private const byte ServerSpan = 2;
    private readonly ConcurrentDictionary<string, AudienceClient> _clients = new(StringComparer.Ordinal);

    // ------------------------------------------------------------------ pseudonymes

    /// <summary>
    /// Remplace l'identifiant brut de chaque span par son pseudonyme. Retourne true si la requête a changé (elle doit
    /// alors être réencodée avant d'être journalisée).
    /// </summary>
    public bool Pseudonymize(ExportTraceServiceRequest request)
    {
        var changed = false;
        foreach (var resource in request.ResourceSpans)
        {
            // En-têtes qui servent d'identifiant à ce service : jamais gardés en clair, même si l'application les envoie
            // (règle pas encore lue, client ancien, autre SDK OpenTelemetry).
            var service = resource.Resource?.Attributes.FirstOrDefault(a => a.Key == "service.name")?.Value?.StringValue;
            var headers = string.IsNullOrEmpty(service) ? [] : settings.For(service).Users.Where(u => u.Kind == "header")
                .Select(u => "http.request.header." + u.Name.ToLowerInvariant()).ToHashSet(StringComparer.Ordinal);
            foreach (var scope in resource.ScopeSpans)
                foreach (var span in scope.Spans)
                {
                    var attrs = span.Attributes;
                    for (var i = attrs.Count - 1; i >= 0; i--)
                    {
                        if (headers.Contains(attrs[i].Key) && attrs[i].Value?.StringValue is { } v && v != HiddenHeader)
                        {
                            attrs[i].Value = new AnyValue { StringValue = HiddenHeader };
                            changed = true;
                            continue;
                        }
                        if (attrs[i].Key != UserAttribute) continue;
                        var raw = attrs[i].Value?.ValueCase == AnyValue.ValueOneofCase.StringValue ? attrs[i].Value.StringValue : null;
                        attrs.RemoveAt(i);
                        changed = true;
                        if (identity.User(raw) is { } key && !attrs.Any(a => a.Key == KeyAttribute))
                            attrs.Add(new KeyValue { Key = KeyAttribute, Value = new AnyValue { StringValue = key } });
                    }
                }
        }
        return changed;
    }

    // ------------------------------------------------------------------ lignes d'audience

    /// <summary>Lignes d'audience des requêtes HTTP reçues par les services dont l'audience des API est activée.</summary>
    public List<AnalyticsRow> Rows(IReadOnlyList<SpanRow> spans)
    {
        var rows = new List<AnalyticsRow>();
        Dictionary<string, AudienceSettings>? cache = null;
        foreach (var span in spans)
        {
            if (span.Kind != ServerSpan) continue;
            cache ??= new Dictionary<string, AudienceSettings>(StringComparer.Ordinal);
            if (!cache.TryGetValue(span.Service, out var s)) cache[span.Service] = s = settings.For(span.Service);
            if (!s.Api) continue;
            if (Row(span, s) is { } row) rows.Add(row);
        }
        return rows;
    }

    private AnalyticsRow? Row(SpanRow span, AudienceSettings s)
    {
        Dictionary<string, string> a;
        try { a = Attributes(span.Attributes); }
        catch (JsonException) { return null; }
        var method = a.GetValueOrDefault("http.request.method") ?? a.GetValueOrDefault("http.method");
        if (method is null) return null;

        var userKey = a.GetValueOrDefault(KeyAttribute);
        var ua = a.GetValueOrDefault("user_agent.original") ?? a.GetValueOrDefault("http.request.header.user-agent");
        var info = UserAgentInfo.Parse(ua);
        // Visiteur anonyme : pas un appel entre services (sans User-Agent, comme HttpClient de .NET, ou client serveur connu :
        // python, java, curl…), ni un robot ou une sonde. Un utilisateur identifié compte toujours.
        if (userKey is null && (string.IsNullOrWhiteSpace(ua) || UserAgentInfo.IsAutomated(ua))) return null;

        // Route lisible : contraintes et valeurs par défaut retirées ({id:int} → {id}).
        var route = a.GetValueOrDefault("http.route") is { } template ? RouteParameter().Replace(template, "{$1}") : null;
        var path = AnalyticsCollector.NormalizePath(route ?? a.GetValueOrDefault("url.path") ?? a.GetValueOrDefault("http.target"));
        var platform = Platform(a.GetValueOrDefault(PlatformAttribute) ?? Header(a, s.PlatformHeader));
        var language = Clip(a.GetValueOrDefault("http.request.header.accept-language")?.Split(',')[0], 35);
        var ip = a.GetValueOrDefault("client.address") ?? a.GetValueOrDefault("http.request.header.x-forwarded-for")?.Split(',')[0].Trim();
        var visitor = userKey is null ? identity.Visitor(span.Service, ip, ua, span.Ts) : identity.UserVisitor(span.Service, userKey);
        short? status = short.TryParse(a.GetValueOrDefault("http.response.status_code") ?? a.GetValueOrDefault("http.status_code"),
            NumberStyles.Integer, CultureInfo.InvariantCulture, out var code) ? code : null;

        return new AnalyticsRow
        {
            Ts = span.Ts,
            Service = span.Service,
            Env = span.Env,
            Kind = AnalyticsKind.Request,
            Source = "api",
            Visitor = visitor,
            UserKey = userKey,
            Visit = identity.Visit(visitor, span.Ts),
            Path = path,
            Route = Clip($"{method.ToUpperInvariant()} {path}", 320),
            Status = status,
            TraceId = span.TraceId,
            AppVersion = Clip(a.GetValueOrDefault(VersionAttribute) ?? Header(a, s.VersionHeader), 60),
            Hostname = Clip(a.GetValueOrDefault("server.address")?.ToLowerInvariant(), 100),
            Browser = info.IsBot || info.Browser == "Autre" ? null : info.Browser,
            Os = platform ?? (info.IsBot || info.Os == "Autre" ? null : info.Os),
            Device = platform is "Android" or "iOS" ? "mobile" : platform == "iPadOS" ? "tablet" : info.IsBot ? null : info.Device,
            Language = language,
            Country = Country(a, language),
        };
    }

    private static Dictionary<string, string> Attributes(string json)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        using var doc = JsonDocument.Parse(json);
        foreach (var p in doc.RootElement.EnumerateObject())
        {
            var v = p.Value.ValueKind switch
            {
                JsonValueKind.String => p.Value.GetString(),
                JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => p.Value.GetRawText(),
                // En-têtes répétés : première valeur.
                JsonValueKind.Array when p.Value.GetArrayLength() > 0 => p.Value[0].ValueKind == JsonValueKind.String ? p.Value[0].GetString() : p.Value[0].GetRawText(),
                _ => null,
            };
            if (!string.IsNullOrEmpty(v)) map[p.Name] = v;
        }
        return map;
    }

    private static string? Header(Dictionary<string, string> a, string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : a.GetValueOrDefault("http.request.header." + name.Trim().ToLowerInvariant());

    /// <summary>Plateforme annoncée par l'application, écrite comme les systèmes détectés dans le User-Agent.</summary>
    internal static string? Platform(string? value)
    {
        var v = Clip(value, 40);
        if (v is null) return null;
        return v.ToLowerInvariant() switch
        {
            "android" => "Android",
            "ios" or "iphone" => "iOS",
            "ipados" or "ipad" => "iPadOS",
            "web" or "browser" => "Web",
            "windows" => "Windows",
            "macos" or "mac" or "osx" => "macOS",
            "linux" => "Linux",
            _ => char.ToUpperInvariant(v[0]) + v[1..],
        };
    }

    private static string? Country(Dictionary<string, string> a, string? language)
    {
        foreach (var h in AnalyticsCollector.CountryHeaders)
            if (a.GetValueOrDefault("http.request.header." + h) is { Length: 2 } v && char.IsAsciiLetter(v[0]) && char.IsAsciiLetter(v[1])
                && !v.Equals("XX", StringComparison.OrdinalIgnoreCase))
                return v.ToUpperInvariant();
        var m = AnalyticsCollector.LanguageRegion().Match(language ?? "");
        return m.Success ? m.Groups[1].Value.ToUpperInvariant() : null;
    }

    private static string? Clip(string? s, int max)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        s = s.Trim();
        return s.Length > max ? s[..max] : s;
    }

    // ------------------------------------------------------------------ applications qui lisent les règles

    /// <summary>Une instance de l'application a lu ses règles (/v1/config).</summary>
    public void Seen(string service, string? instance, string? clientVersion) =>
        _clients[service] = new AudienceClient(DateTime.UtcNow, Clip(clientVersion, 40), Clip(instance, 40));

    /// <summary>Dernière lecture des règles par une instance du service, ou null si aucune (client trop ancien, coupé).</summary>
    public AudienceClient? LastSeen(string service) => _clients.GetValueOrDefault(service);
}
