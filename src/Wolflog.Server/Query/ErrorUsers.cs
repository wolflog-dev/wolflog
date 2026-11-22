namespace Wolflog.Server.Query;

/// <summary>Utilisateurs identifiés touchés par une erreur (requêtes d'API reliées par leur trace) : nombre et les plus touchés.</summary>
public sealed record ErrorUsers(long Count, IReadOnlyList<AnalyticsBreakdownRow> Top);
