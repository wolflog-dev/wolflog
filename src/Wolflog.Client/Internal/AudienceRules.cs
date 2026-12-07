using System.Security.Claims;
using Microsoft.AspNetCore.Http;

namespace Wolflog.Client.Internal;

/// <summary>
/// Règles de l'audience du service, réglées dans Wolflog (Audience > Utilisateurs uniques) et lues par
/// <see cref="AudienceRulesPoller"/> : où trouver l'identifiant d'un utilisateur (claim du jeton déjà validé par
/// l'application, en-tête, cookie) et la version ou la plateforme de l'application cliente. L'identifiant part avec la
/// trace de la requête ; Wolflog le remplace aussitôt par un pseudonyme et ne le stocke jamais.
/// </summary>
internal sealed class AudienceRules
{
    internal sealed record Source(string Kind, string Name);

    internal sealed record Snapshot(IReadOnlyList<Source> Users, string? VersionHeader, string? PlatformHeader)
    {
        public static readonly Snapshot Empty = new([], null, null);
        public bool IsEmpty => Users.Count == 0 && VersionHeader is null && PlatformHeader is null;
    }

    /// <summary>Noms courts des claims d'un jeton (JWT) et leur forme dans ASP.NET Core (correspondance des claims entrants).</summary>
    private static readonly Dictionary<string, string[]> Aliases = new(StringComparer.OrdinalIgnoreCase)
    {
        ["sub"] = [ClaimTypes.NameIdentifier],
        ["nameid"] = [ClaimTypes.NameIdentifier],
        ["nameidentifier"] = [ClaimTypes.NameIdentifier],
        ["email"] = [ClaimTypes.Email],
        ["name"] = [ClaimTypes.Name],
        ["unique_name"] = [ClaimTypes.Name],
        ["upn"] = [ClaimTypes.Upn],
        ["given_name"] = [ClaimTypes.GivenName],
        ["family_name"] = [ClaimTypes.Surname],
        ["phone_number"] = [ClaimTypes.MobilePhone, ClaimTypes.HomePhone, ClaimTypes.OtherPhone],
        ["oid"] = ["http://schemas.microsoft.com/identity/claims/objectidentifier"],
        ["tid"] = ["http://schemas.microsoft.com/identity/claims/tenantid"],
    };

    private volatile Snapshot _current = Snapshot.Empty;

    public Snapshot Current => _current;

    public void Set(Snapshot rules) => _current = rules;

    /// <summary>Identifiant de l'utilisateur de cette requête selon les règles (première source renseignée), sinon null.</summary>
    public static string? UserId(HttpContext ctx, IReadOnlyList<Source> sources)
    {
        foreach (var s in sources)
        {
            var value = s.Kind switch
            {
                "claim" => Claim(ctx.User, s.Name),
                "header" => ctx.Request.Headers[s.Name].ToString(),
                "cookie" => ctx.Request.Cookies[s.Name],
                _ => null,
            };
            if (!string.IsNullOrWhiteSpace(value)) return Clip(value, 256);
        }
        return null;
    }

    /// <summary>
    /// Claim de l'utilisateur authentifié : nom exact (ex. http://schemas…/nameidentifier, EmailConfirmed), nom court d'un
    /// jeton (sub, email, oid…) ou dernière partie d'un nom en adresse (nameidentifier).
    /// </summary>
    internal static string? Claim(ClaimsPrincipal? user, string name)
    {
        if (user is null || !user.Identities.Any(i => i.IsAuthenticated)) return null;
        var claims = user.Identities.Where(i => i.IsAuthenticated).SelectMany(i => i.Claims).ToList();
        var exact = claims.FirstOrDefault(c => c.Type.Equals(name, StringComparison.OrdinalIgnoreCase));
        if (exact is not null) return exact.Value;
        if (Aliases.TryGetValue(name, out var types))
            foreach (var type in types)
                if (claims.FirstOrDefault(c => c.Type == type) is { } alias) return alias.Value;
        return claims.FirstOrDefault(c => c.Type.EndsWith("/" + name, StringComparison.OrdinalIgnoreCase))?.Value;
    }

    public static string? Header(HttpContext ctx, string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : Clip(ctx.Request.Headers[name].ToString(), 60);

    private static string? Clip(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        value = value.Trim();
        return value.Length > max ? value[..max] : value;
    }
}
