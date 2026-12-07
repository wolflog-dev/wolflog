using System.Net.Http.Headers;

/// <summary>
/// Application mobile simulée (pour l'audience des API) : des appareils (en-tête X-Device-Id), des clients qui se
/// connectent (jeton « Bearer demo.client-N », lu par <see cref="DemoAuth"/>), plusieurs versions de l'app et plateformes.
/// Dans Wolflog : Audience > Utilisateurs uniques > Wolflog.Demo, claim « sub » puis en-tête « X-Device-Id ».
/// </summary>
internal sealed class MobileAppSimulator(IHttpClientFactory http, IConfiguration config) : BackgroundService
{
    private sealed record Device(string Id, string Platform, string Version, string? Account);

    private static readonly string[] Versions = ["2.3.0", "2.3.1", "2.3.1", "2.4.0", "2.4.0", "2.4.0"];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("Demo:Traffic", true)) return;
        await Task.Delay(3000, stoppingToken);
        var client = http.CreateClient("self");
        var random = new Random(42);
        // 60 appareils, dont 40 avec un compte connecté (certains clients sur deux appareils).
        var devices = Enumerable.Range(1, 60).Select(i => new Device(
            $"appareil-{i:000}", random.Next(3) == 0 ? "ios" : "android", Versions[random.Next(Versions.Length)],
            i <= 40 ? $"client-{random.Next(1, 33)}" : null)).ToList();
        while (!stoppingToken.IsCancellationRequested)
        {
            // Une séance : quelques appels d'un même appareil, puis une pause.
            var device = devices[(int)(Math.Pow(Random.Shared.NextDouble(), 1.6) * devices.Count)];
            var calls = Random.Shared.Next(2, 7);
            for (var c = 0; c < calls && !stoppingToken.IsCancellationRequested; c++)
            {
                try
                {
                    var (method, path) = Random.Shared.Next(10) switch
                    {
                        < 5 => (HttpMethod.Get, $"/api/orders/{Random.Shared.Next(1, 500)}"),
                        < 7 => (HttpMethod.Get, $"/api/stock/{Random.Shared.Next(1, 200)}"),
                        < 9 => (HttpMethod.Post, "/api/payments"),
                        _ => (HttpMethod.Get, "/api/fail"),
                    };
                    using var request = new HttpRequestMessage(method, path);
                    request.Headers.UserAgent.ParseAdd("Dart/3.5 (dart:io)");
                    request.Headers.Add("X-Device-Id", device.Id);
                    request.Headers.Add("X-App-Version", device.Version);
                    request.Headers.Add("X-Platform", device.Platform);
                    request.Headers.AcceptLanguage.ParseAdd("fr-FR");
                    if (device.Account is { } account) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "demo." + account);
                    if (method == HttpMethod.Post)
                        request.Content = JsonContent.Create(new PaymentRequest(Random.Shared.Next(1, 500), Math.Round(Random.Shared.NextDouble() * 180, 2),
                            "4970101234567890", "123"));
                    using var _ = await client.SendAsync(request, stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    // Démo : un appel perdu n'a pas d'importance.
                }
                await Task.Delay(Random.Shared.Next(300, 1500), stoppingToken);
            }
            await Task.Delay(Random.Shared.Next(1000, 4000), stoppingToken);
        }
    }
}
