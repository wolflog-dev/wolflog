using System.Text.RegularExpressions;

namespace Wolflog.Server.Api;

/// <summary>
/// Utilisateurs uniques et statistiques de l'audience : règles d'identification par service (lues par Wolflog.Client sur
/// /v1/config), fidélité, moments d'activité, utilisateurs (pseudonymes) et leur fiche, utilisateurs touchés par une erreur.
/// </summary>
public static partial class AudienceEndpoints
{
    [GeneratedRegex("^[0-9a-f]{16}$")]
    private static partial Regex KeyPattern();

    private sealed record Lookup(string? Id);

    extension(WebApplication app)
    {
        public void MapWolflogAudience(RouteGroupBuilder api, RouteGroupBuilder editor)
        {
            // Côté application (clé d'ingestion, contrôlée par le middleware /v1) : règles d'identification du service.
            app.MapGet("/v1/config", (string service, string? instance, string? client, AudienceSettingsStore store, ApiAudience audience) =>
            {
                var s = store.For(service);
                audience.Seen(service, instance, client);
                return Results.Ok(new
                {
                    users = s.Users.Select(u => new { kind = u.Kind, name = u.Name }),
                    versionHeader = s.VersionHeader,
                    platformHeader = s.PlatformHeader,
                });
            }).AllowAnonymous();

            // ------------------------------------------------------------------ réglages

            api.MapGet("/analytics/settings", (HttpContext ctx, AudienceSettingsStore store) =>
                Results.Ok(store.All().Where(s => ctx.VisibleServices.Allows(s.Id)).OrderBy(s => s.Id, StringComparer.OrdinalIgnoreCase)));

            // État d'un service : lecture des règles par l'application, part des requêtes identifiées (24 dernières heures).
            api.MapGet("/analytics/settings/{service}/status", (string service, HttpContext ctx, QueryService qs, ApiAudience audience) =>
            {
                if (!ctx.VisibleServices.Allows(service)) return Results.NotFound();
                var now = DateTime.UtcNow;
                return Results.Ok(new { client = audience.LastSeen(service), coverage = qs.AudienceCoverage(service, now.AddHours(-24), now, ctx.RequestAborted) });
            });

            editor.MapPut("/analytics/settings/{service}", (string service, AudienceSettings body, HttpContext ctx, AudienceSettingsStore store) =>
            {
                service = service.Trim();
                if (service.Length is 0 or > 200 || !ctx.VisibleServices.Allows(service)) return Results.NotFound();
                body.Id = service;
                if (AudienceSettingsStore.Normalize(body) is { } error) return Results.BadRequest(new { error });
                // Rien à suivre ni à identifier : le service revient aux réglages par défaut.
                if (!body.Api && body.Users.Count == 0 && body.VersionHeader is null && body.PlatformHeader is null)
                {
                    store.Delete(service);
                    return Results.Ok(store.For(service));
                }
                return Results.Ok(store.Upsert(body));
            });

            // ------------------------------------------------------------------ statistiques

            api.MapGet("/analytics/retention", (HttpContext ctx, QueryService qs, ServerClock clock) =>
            {
                var (from, to) = ApiEndpoints.Range(ctx);
                return Results.Ok(qs.AudienceRetention(from, to, AnalyticsFilter.From(ctx.Request.Query), clock.OffsetMinutes(to), ctx.RequestAborted));
            });

            api.MapGet("/analytics/activity", (HttpContext ctx, QueryService qs, ServerClock clock) =>
            {
                var (from, to) = ApiEndpoints.Range(ctx);
                return Results.Ok(qs.AudienceActivity(from, to, AnalyticsFilter.From(ctx.Request.Query), clock.OffsetMinutes(to), clock.Zone.DisplayName, ctx.RequestAborted));
            });

            api.MapGet("/analytics/users", (HttpContext ctx, QueryService qs, ServerClock clock, string? sort, int? limit) =>
            {
                var (from, to) = ApiEndpoints.Range(ctx);
                return Results.Ok(qs.AudienceUsers(from, to, AnalyticsFilter.From(ctx.Request.Query), clock.OffsetMinutes(to), sort ?? "active", limit ?? 100,
                    ctx.RequestAborted));
            });

            // Retrouver un utilisateur par son identifiant (dans le corps, jamais dans l'adresse) : son pseudonyme est recalculé,
            // l'identifiant n'est ni stocké ni journalisé.
            api.MapPost("/analytics/users/lookup", (Lookup body, HttpContext ctx, QueryService qs, VisitorIdentity identity) =>
            {
                if (identity.User(body.Id) is not { } key) return Results.BadRequest(new { error = "Identifiant vide." });
                return qs.AudienceUserExists(key, ctx.RequestAborted) ? Results.Ok(new { key }) : Results.NotFound();
            });

            api.MapGet("/analytics/users/{key}", (string key, HttpContext ctx, QueryService qs, ServerClock clock) =>
            {
                if (!KeyPattern().IsMatch(key)) return Results.NotFound();
                var (from, to) = ApiEndpoints.Range(ctx);
                var profile = qs.AudienceUser(key, from, to, AnalyticsFilter.From(ctx.Request.Query), clock.OffsetMinutes(to), ctx.RequestAborted);
                if (profile is null) return Results.NotFound();
                // Messages d'exception : seulement pour qui a accès aux erreurs.
                return Results.Ok(ctx.Access.Allows(AccessSections.Errors) ? profile : profile with { Errors = [] });
            });

            api.MapGet("/errors/{fingerprint}/users", (string fingerprint, HttpContext ctx, QueryService qs) =>
            {
                var (from, to) = ApiEndpoints.Range(ctx);
                var users = qs.ErrorUsers(fingerprint, from, to, ctx.RequestAborted);
                // Pseudonymes (lien vers la fiche) : seulement pour qui a accès à l'audience ; le nombre reste visible.
                return Results.Ok(ctx.Access.Allows(AccessSections.Audience) ? users : users with { Top = [] });
            });
        }
    }
}
