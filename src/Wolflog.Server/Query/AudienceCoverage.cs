namespace Wolflog.Server.Query;

/// <summary>Requêtes d'une API sur la période, et part d'entre elles dont l'utilisateur est identifié (règle de l'audience).</summary>
public sealed record AudienceCoverage(long Requests, long Identified, long Users, DateTime? Last)
{
    public double? Percent => Requests > 0 ? Math.Round(Identified * 100.0 / Requests, 1) : null;
}
