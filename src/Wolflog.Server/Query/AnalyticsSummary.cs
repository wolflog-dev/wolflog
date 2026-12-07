namespace Wolflog.Server.Query;

/// <summary>
/// Indicateurs d'audience d'une période. Utilisateurs : personnes identifiées par l'application (pseudonymes distincts),
/// dont les nouveaux, vus pour la première fois sur la période.
/// </summary>
public sealed record AnalyticsSummary(long Visitors, long Visits, long Pageviews, long Events, long Bounces, double TotalSeconds, double Revenue,
    long Users, long NewUsers)
{
    /// <summary>Requêtes reçues par les API suivies (audience des applications).</summary>
    public long Requests { get; init; }

    /// <summary>Visites d'un site (au moins une page vue ou un événement) : base du taux de rebond.</summary>
    public long WebVisits { get; init; }

    public double BounceRate => WebVisits > 0 ? Bounces * 100.0 / WebVisits : 0;
    public double AvgVisitSeconds => Visits > 0 ? TotalSeconds / Visits : 0;
}
