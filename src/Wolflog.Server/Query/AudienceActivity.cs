namespace Wolflog.Server.Query;

/// <summary>
/// Moments d'activité : visiteurs actifs en moyenne par jour de la semaine (0 = lundi) et heure (heure de Wolflog), et
/// nombre d'actions (pages vues, événements, requêtes d'API).
/// </summary>
public sealed record AudienceActivity(double[][] Visitors, long[][] Actions, string Zone);
