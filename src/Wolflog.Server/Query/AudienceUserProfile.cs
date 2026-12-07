namespace Wolflog.Server.Query;

/// <summary>
/// Fiche d'un utilisateur identifié : activité sur la période, première visite connue (tout l'historique conservé), actions
/// et erreurs serveur par jour, appareils, fonctions et pages les plus utilisées, dernières actions, erreurs rencontrées.
/// </summary>
public sealed record AudienceUserProfile(AudienceUserRow Summary, DateTime FirstSeen, IReadOnlyList<AudienceDay> Days,
    IReadOnlyList<AudienceUserDevice> Devices, IReadOnlyList<AnalyticsBreakdownRow> Top, IReadOnlyList<AudienceUserEvent> Timeline,
    IReadOnlyList<AudienceUserError> Errors);
