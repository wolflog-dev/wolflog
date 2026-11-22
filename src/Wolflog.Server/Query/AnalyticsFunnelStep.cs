namespace Wolflog.Server.Query;

/// <summary>Étape d'entonnoir : page (<c>url</c>, joker *), événement (<c>event</c>) ou requête d'API (<c>route</c>, ex. POST /api/orders).</summary>
public sealed record AnalyticsFunnelStep(string Type, string Value);
