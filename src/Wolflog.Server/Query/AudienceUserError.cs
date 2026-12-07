namespace Wolflog.Server.Query;

/// <summary>Erreur rencontrée par un utilisateur pendant ses requêtes.</summary>
public sealed record AudienceUserError(string Fingerprint, string? Type, string? Message, string Service, long Count, DateTime Last);
