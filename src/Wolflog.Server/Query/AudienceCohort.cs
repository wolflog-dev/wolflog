namespace Wolflog.Server.Query;

/// <summary>
/// Utilisateurs vus pour la première fois une semaine donnée (lundi), et combien d'entre eux sont actifs la semaine 0, 1,
/// 2… qui suit (<c>Retained</c>, semaines écoulées seulement).
/// </summary>
public sealed record AudienceCohort(DateOnly Week, long Size, IReadOnlyList<long> Retained);
