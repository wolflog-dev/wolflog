namespace Wolflog.Server.Query;

/// <summary>Activité d'un utilisateur : page vue, événement ou requête d'API (avec sa trace).</summary>
public sealed record AudienceUserEvent(DateTime Ts, byte Kind, string Service, string What, short? Status, string? TraceId);
