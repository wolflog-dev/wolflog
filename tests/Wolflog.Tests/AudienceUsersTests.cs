using System.Diagnostics;
using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using OpenTelemetry.Proto.Collector.Trace.V1;
using OpenTelemetry.Proto.Common.V1;
using OpenTelemetry.Proto.Trace.V1;
using Wolflog.Server.Analytics;

namespace Wolflog.Tests;

/// <summary>
/// Utilisateurs uniques réglés dans Wolflog : l'application lit la règle (/v1/config), envoie l'identifiant trouvé
/// (claim du jeton, en-tête), Wolflog n'en garde que le pseudonyme ; les requêtes de l'API comptent dans l'audience.
/// </summary>
[Collection(InstrumentedApps.Name)]
public class AudienceUsersTests(WolflogServerFixture server) : IClassFixture<WolflogServerFixture>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static async Task<T> Eventually<T>(Func<Task<T>> probe, Func<T, bool> ok, int seconds = 20)
    {
        var sw = Stopwatch.StartNew();
        while (true)
        {
            var value = await probe();
            if (ok(value) || sw.Elapsed.TotalSeconds > seconds) return value;
            await Task.Delay(150);
        }
    }

    [Fact]
    public void Claims_are_found_by_their_short_or_full_name()
    {
        var user = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, "u-42"), new Claim(ClaimTypes.Email, "jeanne@exemple.fr"), new Claim("EmailConfirmed", "true"),
        ], "Bearer"));
        Assert.Equal("u-42", AudienceRules.Claim(user, "sub"));
        Assert.Equal("u-42", AudienceRules.Claim(user, "nameid"));
        Assert.Equal("u-42", AudienceRules.Claim(user, "nameidentifier"));
        Assert.Equal("u-42", AudienceRules.Claim(user, ClaimTypes.NameIdentifier));
        Assert.Equal("jeanne@exemple.fr", AudienceRules.Claim(user, "email"));
        Assert.Equal("true", AudienceRules.Claim(user, "emailconfirmed"));
        Assert.Null(AudienceRules.Claim(user, "tel"));
        // Utilisateur non authentifié (jeton absent ou refusé) : aucun identifiant.
        Assert.Null(AudienceRules.Claim(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "u-42")])), "sub"));
    }

    [Fact]
    public void First_source_found_wins()
    {
        var ctx = new DefaultHttpContext();
        ctx.Request.Headers["X-Device-Id"] = "appareil-7";
        ctx.Request.Headers.Cookie = "visiteur=c-1";
        AudienceRules.Source[] rules = [new("claim", "sub"), new("header", "X-Device-Id"), new("cookie", "visiteur")];
        Assert.Equal("appareil-7", AudienceRules.UserId(ctx, rules));
        ctx.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "u-42")], "Bearer"));
        Assert.Equal("u-42", AudienceRules.UserId(ctx, rules));
        Assert.Equal("c-1", AudienceRules.UserId(new DefaultHttpContext { Request = { Headers = { Cookie = "visiteur=c-1" } } }, rules));
    }

    [Fact]
    public void Raw_identifier_is_replaced_by_its_pseudonym_before_storage()
    {
        var audience = server.Services.GetRequiredService<ApiAudience>();
        var identity = server.Services.GetRequiredService<VisitorIdentity>();
        var span = new Span { Name = "GET /api/trips/{id}" };
        span.Attributes.Add(new KeyValue { Key = ApiAudience.UserAttribute, Value = new AnyValue { StringValue = "Jeanne.Martin@exemple.fr" } });
        var request = new ExportTraceServiceRequest { ResourceSpans = { new ResourceSpans { ScopeSpans = { new ScopeSpans { Spans = { span } } } } } };

        Assert.True(audience.Pseudonymize(request));
        Assert.DoesNotContain(span.Attributes, a => a.Key == ApiAudience.UserAttribute);
        Assert.Equal(identity.User("jeanne.martin@exemple.fr"), span.Attributes.Single(a => a.Key == ApiAudience.KeyAttribute).Value.StringValue);
        Assert.DoesNotContain("Jeanne", Encoding.UTF8.GetString(request.ToByteArray()), StringComparison.OrdinalIgnoreCase);
        Assert.False(audience.Pseudonymize(request));
    }

    [Fact]
    public void Identifying_header_is_hidden_by_the_server_even_if_the_application_sent_it()
    {
        // Règle pas encore lue par l'application, client ancien ou autre SDK : l'en-tête part en clair, Wolflog le masque.
        var service = "entete-" + Guid.NewGuid().ToString("N")[..6];
        server.Services.GetRequiredService<AudienceSettingsStore>().Upsert(new AudienceSettings { Id = service, Users = [new UserSource("header", "X-User-Email")] });
        var span = new Span { Name = "GET /profil" };
        span.Attributes.Add(new KeyValue { Key = "http.request.header.x-user-email", Value = new AnyValue { StringValue = "jeanne@exemple.fr" } });
        var resource = new ResourceSpans { Resource = new OpenTelemetry.Proto.Resource.V1.Resource(), ScopeSpans = { new ScopeSpans { Spans = { span } } } };
        resource.Resource.Attributes.Add(new KeyValue { Key = "service.name", Value = new AnyValue { StringValue = service } });
        var request = new ExportTraceServiceRequest { ResourceSpans = { resource } };

        Assert.True(server.Services.GetRequiredService<ApiAudience>().Pseudonymize(request));
        Assert.Equal(ApiAudience.HiddenHeader, span.Attributes.Single().Value.StringValue);
        Assert.DoesNotContain("jeanne", Encoding.UTF8.GetString(request.ToByteArray()));
    }

    [Fact]
    public void Api_requests_keep_readable_routes_and_skip_calls_between_services()
    {
        var service = "routes-" + Guid.NewGuid().ToString("N")[..6];
        server.Services.GetRequiredService<AudienceSettingsStore>().Upsert(new AudienceSettings { Id = service, Api = true });
        var audience = server.Services.GetRequiredService<ApiAudience>();
        SpanRow Span(string route, string? ua) => new()
        {
            Ts = DateTime.UtcNow, Service = service, Kind = 2, TraceId = Guid.NewGuid().ToString("N"),
            Attributes = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["http.request.method"] = "GET", ["http.route"] = route, ["http.response.status_code"] = 200, ["user_agent.original"] = ua,
            }),
        };
        var rows = audience.Rows([Span("api/orders/{id:int}", "Dart/3.5 (dart:io)"), Span("files/{*chemin:nonfile}", "MonApp/2.1 (Android 14)"),
            Span("api/stock/{id}", null), Span("api/stock/{id}", "python-requests/2.31")]);
        Assert.Equal(["GET /api/orders/{id}", "GET /files/{*chemin}"], rows.Select(r => r.Route));
    }

    [Fact]
    public async Task Rules_refuse_the_token_itself_and_unknown_sources()
    {
        var ui = await server.LoggedInClient();
        var service = "regles-" + Guid.NewGuid().ToString("N")[..6];
        var token = await ui.PutAsJsonAsync($"/api/analytics/settings/{service}", new { api = true, users = new[] { new { kind = "header", name = "Authorization" } } });
        Assert.Equal(HttpStatusCode.BadRequest, token.StatusCode);
        var unknown = await ui.PutAsJsonAsync($"/api/analytics/settings/{service}", new { api = true, users = new[] { new { kind = "query", name = "user" } } });
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
        // Corps incomplets (appel direct de l'API) : sources absentes ou nulles, sans erreur serveur.
        Assert.Equal(HttpStatusCode.OK, (await ui.PutAsync($"/api/analytics/settings/{service}",
            new StringContent("""{"api":true,"users":null}""", Encoding.UTF8, "application/json"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ui.PutAsync($"/api/analytics/settings/{service}",
            new StringContent("""{"api":true,"users":[null,{"kind":"claim","name":"sub"}]}""", Encoding.UTF8, "application/json"))).StatusCode);
    }

    [Fact]
    public async Task Api_requests_count_in_the_audience_with_users_identified_by_the_rule()
    {
        var ct = TestContext.Current.CancellationToken;
        var ui = await server.LoggedInClient();
        var service = "api-" + Guid.NewGuid().ToString("N")[..6];
        var put = await ui.PutAsJsonAsync($"/api/analytics/settings/{service}", new
        {
            api = true,
            users = new[] { new { kind = "claim", name = "sub" }, new { kind = "header", name = "X-Device-Id" } },
            versionHeader = "X-App-Version",
            platformHeader = "X-Platform",
        }, ct);
        put.EnsureSuccessStatusCode();

        AudienceRulesPoller.FirstPoll = TimeSpan.FromMilliseconds(50);
        AudienceRulesPoller.PollInterval = TimeSpan.FromMilliseconds(200);
        using var buffer = new TempDir();
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        builder.AddWolflog(o =>
        {
            o.Endpoint = "http://localhost";
            o.ApiKey = WolflogServerFixture.ApiKey;
            o.ServiceName = service;
            o.ExportInterval = TimeSpan.FromMilliseconds(200);
            o.BufferDirectory = buffer.Path;
            o.Metrics = false;
            o.HttpMessageHandlerFactory = () => server.Server.CreateHandler();
            // Le serveur Wolflog de test tourne dans le même processus : ses propres requêtes ne sont pas celles de l'application.
            o.IgnoredPaths = ["/api", "/v1"];
        });
        await using var app = builder.Build();
        // Authentification de l'application (jeton validé, ici simplifié) : le claim nameidentifier de l'utilisateur.
        app.Use((ctx, next) =>
        {
            if (ctx.Request.Headers.Authorization.ToString() is ['B', 'e', 'a', 'r', 'e', 'r', ' ', .. var id])
                ctx.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id)], "Bearer"));
            return next(ctx);
        });
        app.MapGet("/mobile/trips/{id}", (int id) => Results.Ok(new { id }));
        app.MapGet("/mobile/boom", (ILogger<AudienceUsersTests> log) =>
        {
            log.LogError(new InvalidOperationException("Itinéraire introuvable"), "Calcul du trajet impossible");
            return Results.StatusCode(500);
        });
        await app.StartAsync(ct);
        var client = app.GetTestClient();

        // L'application lit la règle avant les premières requêtes.
        var status = await Eventually(() => ui.GetFromJsonAsync<JsonElement>($"/api/analytics/settings/{service}/status", Json, ct),
            s => s.GetProperty("client").ValueKind == JsonValueKind.Object);
        Assert.Equal(JsonValueKind.Object, status.GetProperty("client").ValueKind);
        await Task.Delay(300, ct);

        async Task Call(string path, string? user = null, string? device = null)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.UserAgent.ParseAdd("Dart/3.5 (dart:io)");
            request.Headers.Add("X-App-Version", "2.3.1");
            request.Headers.Add("X-Platform", "android");
            if (user is not null) request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", user);
            if (device is not null) request.Headers.Add("X-Device-Id", device);
            (await client.SendAsync(request, ct)).Dispose();
        }
        for (var i = 1; i <= 3; i++) await Call($"/mobile/trips/{i}", user: "u-42");
        await Call("/mobile/trips/9", device: "appareil-7");
        await Call("/mobile/trips/9", device: "appareil-7");
        await Call("/mobile/trips/5");
        await Call("/mobile/boom", user: "u-42");
        // Appel d'un autre service (HttpClient de .NET, sans User-Agent) : ni visiteur ni requête de l'audience.
        (await client.GetAsync("/mobile/trips/8", ct)).Dispose();

        var summary = await Eventually(() => ui.GetFromJsonAsync<JsonElement>($"/api/analytics/summary?from=1h&service={service}", Json, ct),
            s => s.GetProperty("current").GetProperty("requests").GetInt64() >= 7);
        var current = summary.GetProperty("current");
        Assert.Equal(7, current.GetProperty("requests").GetInt64());
        Assert.Equal(2, current.GetProperty("users").GetInt64()); // u-42 et appareil-7 ; la requête anonyme n'est pas un utilisateur
        Assert.Equal(0, current.GetProperty("bounceRate").GetDouble()); // pas de visite d'un site

        var routes = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/breakdown?from=1h&service={service}&dimension=route", Json, ct);
        var trips = routes.EnumerateArray().Single(r => r.GetProperty("value").GetString() == "GET /mobile/trips/{id}");
        Assert.Equal(6, trips.GetProperty("count").GetInt64());
        Assert.Equal(2, trips.GetProperty("users").GetInt64());
        Assert.Equal(1, routes.EnumerateArray().Single(r => r.GetProperty("value").GetString() == "GET /mobile/boom").GetProperty("errors").GetInt64());
        // Une visite web (page vue sans version d'application) à côté de l'API.
        List<AnalyticsRow> web = [new AnalyticsRow { Ts = DateTime.UtcNow, Service = service + "-site", Kind = AnalyticsKind.Pageview, Visitor = "v-web", Visit = "w1", Path = "/" }];
        await server.Storage.Analytics.IngestAsync(web, AnalyticsSchema.Encode(web), ct);
        var versions = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/breakdown?from=1h&dimension=app_version", Json, ct);
        // Toutes applications confondues (visites web sans version comprises) : seulement des versions renseignées.
        Assert.All(versions.EnumerateArray(), v => Assert.Equal(JsonValueKind.String, v.GetProperty("value").ValueKind));
        Assert.Contains(versions.EnumerateArray(), v => v.GetProperty("value").GetString() == "2.3.1");
        var systems = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/breakdown?from=1h&service={service}&dimension=os", Json, ct);
        Assert.Equal("Android", systems[0].GetProperty("value").GetString());

        // Fiche : retrouvée par l'identifiant (jamais stocké), avec les requêtes, l'appareil et l'erreur rencontrée.
        var lookup = await ui.PostAsJsonAsync("/api/analytics/users/lookup", new { id = "u-42" }, ct);
        var key = (await lookup.Content.ReadFromJsonAsync<JsonElement>(Json, ct)).GetProperty("key").GetString()!;
        var profile = await Eventually(() => ui.GetFromJsonAsync<JsonElement>($"/api/analytics/users/{key}?from=1h&service={service}", Json, ct),
            p => p.GetProperty("errors").GetArrayLength() > 0);
        Assert.Equal(4, profile.GetProperty("summary").GetProperty("requests").GetInt64());
        Assert.Equal(1, profile.GetProperty("summary").GetProperty("errors").GetInt64());
        Assert.Equal("2.3.1", profile.GetProperty("summary").GetProperty("appVersion").GetString());
        Assert.Contains("Itinéraire introuvable", profile.GetProperty("errors")[0].GetProperty("message").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await ui.PostAsJsonAsync("/api/analytics/users/lookup", new { id = "inconnu" }, ct)).StatusCode);

        // Trace de la requête : pseudonyme seulement, ni l'identifiant ni l'en-tête qui le porte.
        var traceId = profile.GetProperty("timeline").EnumerateArray().First(e => e.GetProperty("traceId").ValueKind == JsonValueKind.String)
            .GetProperty("traceId").GetString();
        var trace = await (await ui.GetAsync($"/api/traces/{traceId}", ct)).Content.ReadAsStringAsync(ct);
        Assert.Contains(key, trace);
        Assert.DoesNotContain("u-42", trace);
        Assert.DoesNotContain(ApiAudience.UserAttribute, trace);
        var device = (await (await ui.PostAsJsonAsync("/api/analytics/users/lookup", new { id = "appareil-7" }, ct)).Content.ReadFromJsonAsync<JsonElement>(Json, ct))
            .GetProperty("key").GetString();
        var deviceProfile = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/users/{device}?from=1h&service={service}", Json, ct);
        var deviceTrace = await ui.GetStringAsync($"/api/traces/{deviceProfile.GetProperty("timeline")[0].GetProperty("traceId").GetString()}", ct);
        Assert.DoesNotContain("appareil-7", deviceTrace);
        Assert.Contains("(utilisateur)", deviceTrace);

        // Utilisateurs touchés par l'erreur, fidélité, moments d'activité, liste des utilisateurs, couverture de la règle.
        var errors = await ui.GetFromJsonAsync<JsonElement>("/api/errors?from=1h", Json, ct);
        var fingerprint = errors.GetProperty("items").EnumerateArray().First(e => e.GetProperty("service").GetString() == service).GetProperty("fingerprint").GetString();
        var touched = await ui.GetFromJsonAsync<JsonElement>($"/api/errors/{fingerprint}/users?from=1h", Json, ct);
        Assert.Equal(1, touched.GetProperty("count").GetInt64());
        Assert.Equal(key, touched.GetProperty("top")[0].GetProperty("value").GetString());

        var retention = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/retention?from=1h&service={service}", Json, ct);
        Assert.Equal(2, retention.GetProperty("active").GetInt64());
        Assert.Equal(2, retention.GetProperty("new").GetInt64());
        Assert.Equal(2, retention.GetProperty("mau").GetInt64());
        Assert.Single(retention.GetProperty("cohorts").EnumerateArray());

        var activity = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/activity?from=1h&service={service}", Json, ct);
        Assert.Equal(7, activity.GetProperty("actions").EnumerateArray().Sum(d => d.EnumerateArray().Sum(h => h.GetInt64())));

        var users = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/users?from=1h&service={service}", Json, ct);
        Assert.Equal(2, users.GetArrayLength());
        Assert.Equal(key, users[0].GetProperty("key").GetString()); // le plus actif d'abord

        status = await ui.GetFromJsonAsync<JsonElement>($"/api/analytics/settings/{service}/status", Json, ct);
        Assert.Equal(7, status.GetProperty("coverage").GetProperty("requests").GetInt64());
        Assert.Equal(6, status.GetProperty("coverage").GetProperty("identified").GetInt64());

        await app.StopAsync(ct);
    }
}
