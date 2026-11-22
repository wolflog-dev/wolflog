using System.Security.Claims;

/// <summary>
/// Authentification de démonstration : « Authorization: Bearer demo.&lt;compte&gt; » donne un utilisateur connecté, comme
/// le ferait la validation d'un vrai jeton (JWT) par AddJwtBearer. Claims : nameidentifier (sub) et e-mail.
/// </summary>
internal static class DemoAuth
{
    public static Task Authenticate(HttpContext ctx, RequestDelegate next)
    {
        var auth = ctx.Request.Headers.Authorization.ToString();
        if (auth.StartsWith("Bearer demo.", StringComparison.Ordinal))
        {
            var account = auth["Bearer demo.".Length..];
            ctx.User = new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim(ClaimTypes.NameIdentifier, account), new Claim(ClaimTypes.Email, account + "@exemple.fr")], "Bearer"));
        }
        return next(ctx);
    }
}
