namespace Wolflog.Server.Query;

/// <summary>Utilisateur identifié (pseudonyme) actif sur la période.</summary>
public sealed record AudienceUserRow(string Key, DateTime First, DateTime Last, long Days, long Visits, long Pageviews, long Requests,
    long Events, long Errors, string? Os, string? Device, string? AppVersion);
