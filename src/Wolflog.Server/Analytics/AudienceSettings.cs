namespace Wolflog.Server.Analytics;

/// <summary>
/// Audience d'un service (identifiant : nom du service) : ses requêtes HTTP comptent-elles dans l'audience, et comment
/// reconnaître un utilisateur unique. Les règles sont lues par Wolflog.Client dans l'application (/v1/config), qui envoie
/// l'identifiant trouvé ; Wolflog le remplace aussitôt par un pseudonyme.
/// </summary>
public sealed class AudienceSettings : Configuration.IEntity
{
    public string Id { get; set; } = "";

    /// <summary>Les requêtes HTTP reçues par ce service (API d'une application mobile, d'un site) comptent dans l'audience.</summary>
    public bool Api { get; set; }

    /// <summary>Où lire l'identifiant d'un utilisateur, par ordre de priorité : la première source renseignée l'emporte.</summary>
    public List<UserSource> Users { get; set; } = [];

    /// <summary>En-tête qui porte la version de l'application cliente (ex. X-App-Version).</summary>
    public string? VersionHeader { get; set; }

    /// <summary>En-tête qui porte la plateforme de l'application cliente (ex. X-Platform : android, ios, web).</summary>
    public string? PlatformHeader { get; set; }
}
