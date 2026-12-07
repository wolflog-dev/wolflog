namespace Wolflog.Server.Query;

/// <summary>
/// Fidélité des utilisateurs identifiés (les visiteurs anonymes changent d'empreinte chaque jour). <c>Dau</c> : actifs par
/// jour en moyenne sur les 30 jours qui finissent la période ; <c>Wau</c>, <c>Mau</c> : actifs sur ses 7 et 30 derniers jours ;
/// <c>Active</c> : actifs sur la période, dont <c>New</c> vus pour la première fois ; <c>Returned</c> : part des utilisateurs
/// revus au moins 1, 7 et 30 jours après leur première visite ; <c>Days</c> : actifs et nouveaux par jour ; <c>Cohorts</c> :
/// cohortes par semaine de première visite.
/// </summary>
public sealed record AudienceRetention(double Dau, long Wau, long Mau, long Active, long New, IReadOnlyList<AudienceReturn> Returned,
    IReadOnlyList<AudienceDay> Days, IReadOnlyList<AudienceCohort> Cohorts)
{
    /// <summary>Fidélité : part des utilisateurs du mois qui viennent chaque jour (DAU / MAU, en %).</summary>
    public double Stickiness => Mau > 0 ? Math.Round(Dau * 100 / Mau, 1) : 0;
}
