namespace Wolflog.Server.Query;

/// <summary>Appareil d'un utilisateur : système, navigateur, type, version de l'application.</summary>
public sealed record AudienceUserDevice(string? Os, string? Browser, string? Device, string? AppVersion, long Count, DateTime Last);
