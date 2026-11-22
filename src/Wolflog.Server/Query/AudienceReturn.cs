namespace Wolflog.Server.Query;

/// <summary>Part des utilisateurs revus au moins <paramref name="Days"/> jours après leur première visite, parmi <paramref name="Eligible"/>.</summary>
public sealed record AudienceReturn(int Days, long Eligible, long Returned)
{
    public double? Percent => Eligible > 0 ? Math.Round(Returned * 100.0 / Eligible, 1) : null;
}
