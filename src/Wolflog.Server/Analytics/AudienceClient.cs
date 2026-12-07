namespace Wolflog.Server.Analytics;

/// <summary>Dernière lecture des règles de l'audience par une application (Wolflog.Client 0.4.8 ou plus récent).</summary>
public sealed record AudienceClient(DateTime At, string? ClientVersion, string? Instance);
