namespace Wolflog.Server.Analytics;

/// <summary>
/// Source d'un identifiant d'utilisateur : <c>claim</c> (utilisateur authentifié par l'application, ex. sub, email,
/// nameidentifier), <c>header</c> (en-tête de la requête, ex. X-Device-Id) ou <c>cookie</c>.
/// </summary>
public sealed record UserSource(string Kind, string Name)
{
    public static readonly string[] Kinds = ["claim", "header", "cookie"];
}
