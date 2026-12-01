using System.Net;
using System.Net.Http.Json;
using System.Reflection;

namespace Wolflog.Client.Internal;

/// <summary>
/// Lit chaque minute les règles de l'audience du service auprès de Wolflog (/v1/config) : un changement fait dans
/// Wolflog s'applique sans redéployer l'application. Un serveur trop ancien (404) est réinterrogé toutes les 10 minutes.
/// </summary>
internal sealed class AudienceRulesPoller(AudienceRules rules, WolflogOptions options, ServiceIdentity identity) : BackgroundService
{
    private sealed record Rule(string? Kind, string? Name);

    private sealed record ConfigResponse(List<Rule>? Users, string? VersionHeader, string? PlatformHeader);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Délais d'interrogation (réduits dans les tests).</summary>
    internal static TimeSpan FirstPoll = TimeSpan.FromSeconds(1);
    internal static TimeSpan PollInterval = TimeSpan.FromMinutes(1);
    internal static TimeSpan OldServerInterval = TimeSpan.FromMinutes(10);

    private static readonly string ClientVersion =
        typeof(AudienceRulesPoller).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0.0.0";

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (string.IsNullOrWhiteSpace(options.Endpoint)) return;
        // Même canal que l'envoi des données (proxy, certificats, tests) ; jamais de décompression automatique.
        var handler = options.HttpMessageHandlerFactory?.Invoke() ?? new HttpClientHandler { AutomaticDecompression = DecompressionMethods.None };
        using var http = new HttpClient(handler, disposeHandler: true)
        {
            BaseAddress = new Uri(options.Endpoint.TrimEnd('/') + "/"),
            Timeout = TimeSpan.FromSeconds(30),
            MaxResponseContentBufferSize = 256 * 1024,
        };
        if (!string.IsNullOrEmpty(options.ApiKey)) http.DefaultRequestHeaders.Add("x-wolflog-key", options.ApiKey);
        var url = $"v1/config?service={Uri.EscapeDataString(identity.Name)}&instance={identity.InstanceId}&client={Uri.EscapeDataString(ClientVersion)}";

        try { await Task.Delay(FirstPoll, stop); }
        catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            var wait = PollInterval;
            try
            {
                // Hors traces : cet appel technique ne doit pas apparaître dans l'application.
                using (SuppressInstrumentationScope.Begin())
                {
                    using var response = await http.GetAsync(url, stop);
                    if (response.StatusCode == HttpStatusCode.NotFound) wait = OldServerInterval;
                    else if (response.IsSuccessStatusCode && await response.Content.ReadFromJsonAsync<ConfigResponse>(Json, stop) is { } config)
                        rules.Set(Parse(config));
                }
            }
            catch (Exception ex) when (!stop.IsCancellationRequested)
            {
                // Wolflog injoignable : les dernières règles connues restent appliquées.
                Trace.TraceInformation($"Wolflog : règles de l'audience non lues ({ex.GetType().Name})");
            }
            try { await Task.Delay(wait, stop); }
            catch (OperationCanceledException) { return; }
        }
    }

    private static AudienceRules.Snapshot Parse(ConfigResponse config) => new(
        [.. (config.Users ?? []).Where(u => u.Kind is "claim" or "header" or "cookie" && !string.IsNullOrWhiteSpace(u.Name))
            .Take(4).Select(u => new AudienceRules.Source(u.Kind!, u.Name!.Trim()))],
        string.IsNullOrWhiteSpace(config.VersionHeader) ? null : config.VersionHeader.Trim(),
        string.IsNullOrWhiteSpace(config.PlatformHeader) ? null : config.PlatformHeader.Trim());
}
