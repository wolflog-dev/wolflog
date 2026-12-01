namespace Wolflog.Server.Query;

/// <summary>
/// Visiteurs, utilisateurs identifiés, pages vues et requêtes d'API par tranche de temps (série complète, tranches vides incluses).
/// </summary>
public sealed record AnalyticsSeries(int Step, List<DateTime> Times, List<long> Visitors, List<long> Users, List<long> Pageviews, List<long>? PreviousVisitors)
{
    public List<long> Requests { get; init; } = [];
}
