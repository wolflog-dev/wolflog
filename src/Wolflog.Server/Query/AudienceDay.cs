namespace Wolflog.Server.Query;

/// <summary>Utilisateurs actifs un jour donné (heure de Wolflog), dont nouveaux.</summary>
public sealed record AudienceDay(DateOnly Day, long Active, long New);
