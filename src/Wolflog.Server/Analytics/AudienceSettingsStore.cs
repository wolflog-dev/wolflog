namespace Wolflog.Server.Analytics;

/// <summary>Réglages de l'audience par service (audience-settings.json, inclus dans les sauvegardes de la configuration).</summary>
public sealed class AudienceSettingsStore(IOptions<WolflogServerOptions> o, IHostEnvironment env)
    : Configuration.JsonCollection<AudienceSettings>(o.Value.ResolveDataDirectory(env.ContentRootPath), "audience-settings.json")
{
    /// <summary>Réglages d'un service, ou valeurs par défaut (requêtes non comptées, aucune règle).</summary>
    public AudienceSettings For(string service) => Get(service) ?? new AudienceSettings { Id = service };

    /// <summary>
    /// Vérifie et nettoie des réglages saisis : sources connues, noms sans espace ni caractère de contrôle, quatre sources
    /// au plus. Retourne un message d'erreur, ou null.
    /// </summary>
    public static string? Normalize(AudienceSettings s)
    {
        s.Users = [.. (s.Users ?? []).OfType<UserSource>()
            .Select(u => new UserSource((u.Kind ?? "").Trim().ToLowerInvariant(), (u.Name ?? "").Trim()))
            .Where(u => u.Name.Length > 0)
            .DistinctBy(u => (u.Kind, u.Name.ToLowerInvariant()))];
        if (s.Users.Count > 4) return "Quatre sources au plus.";
        foreach (var u in s.Users)
        {
            if (!UserSource.Kinds.Contains(u.Kind)) return $"Source inconnue : {u.Kind} (claim, header ou cookie).";
            if (!ValidName(u.Name)) return $"Nom invalide : « {u.Name} ».";
            if (u.Kind == "header" && IsSecretHeader(u.Name))
                return $"L'en-tête {u.Name} porte un secret : choisissez un claim du jeton (ex. sub) plutôt que l'en-tête lui-même.";
        }
        s.VersionHeader = Header(s.VersionHeader, out var versionError);
        s.PlatformHeader = Header(s.PlatformHeader, out var platformError);
        return versionError ?? platformError;

        static string? Header(string? name, out string? error)
        {
            error = null;
            var v = name?.Trim();
            if (string.IsNullOrEmpty(v)) return null;
            if (!ValidName(v)) error = $"En-tête invalide : « {v} ».";
            return v;
        }
    }

    private static bool ValidName(string name) =>
        name.Length <= 200 && name.All(c => !char.IsWhiteSpace(c) && !char.IsControl(c) && c is not (',' or ';' or '"'));

    /// <summary>Le jeton lui-même ne sert jamais d'identifiant : ce serait l'envoyer à Wolflog.</summary>
    private static bool IsSecretHeader(string name) =>
        name.Equals("Authorization", StringComparison.OrdinalIgnoreCase) || name.Equals("Proxy-Authorization", StringComparison.OrdinalIgnoreCase)
        || name.Equals("Cookie", StringComparison.OrdinalIgnoreCase);
}
