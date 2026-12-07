using System.Data.Common;

namespace Wolflog.Server.Query;

/// <summary>
/// Utilisateurs identifiés (pseudonymes) : fidélité, moments d'activité, liste et fiche, couverture des règles, utilisateurs
/// touchés par une erreur. Les jours et les heures sont ceux de Wolflog (<c>offset</c> : décalage UTC en minutes).
/// </summary>
public sealed partial class QueryService
{
    private const string Identified = "kind IN (1, 2, 5) AND user_key IS NOT NULL";

    private static string LocalTs(int offset) => $"(ts + to_minutes(CAST({offset} AS BIGINT)))";
    private static string LocalDay(int offset) => $"CAST({LocalTs(offset)} AS DATE)";
    private static DateOnly LocalDate(DateTime utc, int offset) => DateOnly.FromDateTime(utc.AddMinutes(offset));
    private static string Day(DateOnly d) => $"DATE '{d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}'";
    private static DateOnly ReadDay(DbDataReader r, int i) => DateOnly.ParseExact(r.GetString(i), "yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static DateOnly Monday(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));

    // ------------------------------------------------------------------ fidélité

    public AudienceRetention AudienceRetention(DateTime from, DateTime to, AnalyticsFilter f, int offset, CancellationToken ct)
    {
        // Tout l'historique conservé : la première visite d'un utilisateur peut précéder la période.
        var (source, where) = AnalyticsScope(DateTime.MinValue, to, f, Identified);
        var cte = $"""
            WITH a AS (SELECT DISTINCT user_key, {LocalDay(offset)} AS d FROM {source} WHERE {string.Join(" AND ", where)}),
                 u AS (SELECT user_key, min(d) AS first, max(d) AS last FROM a GROUP BY user_key)
            """;
        var fromDay = LocalDate(from, offset);
        var toDay = LocalDate(to, offset);

        var days = new List<AudienceDay>();
        Read($"""
            {cte}
            SELECT CAST(a.d AS VARCHAR), count(*), count(*) FILTER (WHERE u.first = a.d)
            FROM a JOIN u USING (user_key) WHERE a.d >= {Day(fromDay)} GROUP BY a.d ORDER BY a.d
            """, ct, r => days.Add(new AudienceDay(ReadDay(r, 0), r.GetInt64(1), r.GetInt64(2))));

        long active = 0, wau = 0, mau = 0, userDays = 0, newUsers = 0;
        DateOnly? earliest = null;
        Read($"""
            {cte}
            SELECT count(DISTINCT user_key) FILTER (WHERE d >= {Day(fromDay)}),
                   count(DISTINCT user_key) FILTER (WHERE d >= {Day(toDay.AddDays(-6))}),
                   count(DISTINCT user_key) FILTER (WHERE d >= {Day(toDay.AddDays(-29))}),
                   count(*) FILTER (WHERE d >= {Day(toDay.AddDays(-29))}),
                   CAST(min(d) AS VARCHAR),
                   (SELECT count(*) FROM u WHERE first >= {Day(fromDay)})
            FROM a
            """, ct, r =>
        {
            active = r.GetInt64(0);
            wau = r.GetInt64(1);
            mau = r.GetInt64(2);
            userDays = r.GetInt64(3);
            earliest = r.IsDBNull(4) ? null : ReadDay(r, 4);
            newUsers = r.GetInt64(5);
        });
        // Moyenne quotidienne sur 30 jours, ou depuis la première donnée si l'historique est plus court.
        var windowStart = earliest is { } e && e > toDay.AddDays(-29) ? e : toDay.AddDays(-29);
        var dau = userDays == 0 ? 0 : Math.Round(userDays / (double)(toDay.DayNumber - windowStart.DayNumber + 1), 1);

        // Retour après N jours : utilisateurs arrivés dans les 90 derniers jours, assez tôt pour avoir pu revenir.
        var returned = new List<AudienceReturn>();
        foreach (var n in new[] { 1, 7, 30 })
        {
            var limit = Day(toDay.AddDays(-n));
            Read($"""
                {cte}
                SELECT count(*) FILTER (WHERE first <= {limit}), count(*) FILTER (WHERE first <= {limit} AND last >= first + {n})
                FROM u WHERE first >= {Day(toDay.AddDays(-90))}
                """, ct, r => returned.Add(new AudienceReturn(n, r.GetInt64(0), r.GetInt64(1))));
        }

        // Cohortes : semaine (lundi) de première visite, sur les 8 dernières semaines.
        var lastWeek = Monday(toDay);
        var firstWeek = lastWeek.AddDays(-7 * 7);
        var cells = new Dictionary<DateOnly, SortedDictionary<int, long>>();
        Read($"""
            {cte},
            c AS (SELECT user_key, CAST(date_trunc('week', first) AS DATE) AS cw FROM u WHERE first >= {Day(firstWeek)})
            SELECT CAST(c.cw AS VARCHAR), (CAST(date_trunc('week', a.d) AS DATE) - c.cw) // 7 AS k, count(DISTINCT a.user_key)
            FROM c JOIN a USING (user_key) GROUP BY ALL
            """, ct, r =>
        {
            var week = ReadDay(r, 0);
            if (!cells.TryGetValue(week, out var row)) cells[week] = row = [];
            row[(int)r.GetInt64(1)] = r.GetInt64(2);
        });
        var cohorts = cells.OrderBy(c => c.Key).Select(c =>
        {
            var weeks = (lastWeek.DayNumber - c.Key.DayNumber) / 7;
            var retained = Enumerable.Range(0, weeks + 1).Select(k => c.Value.GetValueOrDefault(k)).ToList();
            return new AudienceCohort(c.Key, c.Value.GetValueOrDefault(0), retained);
        }).ToList();

        return new AudienceRetention(dau, wau, mau, active, newUsers, returned, days, cohorts);
    }

    // ------------------------------------------------------------------ moments d'activité

    public AudienceActivity AudienceActivity(DateTime from, DateTime to, AnalyticsFilter f, int offset, string zone, CancellationToken ct)
    {
        var (source, where) = AnalyticsScope(from, to, f, Activity);
        var sums = new long[7][];
        var actions = new long[7][];
        for (var i = 0; i < 7; i++) { sums[i] = new long[24]; actions[i] = new long[24]; }
        // Visiteur actif dans une case : compté une fois par jour (moyenne sur les jours de la période).
        Read($"""
            SELECT isodow(lt) - 1, hour(lt), count(DISTINCT visitor || '|' || CAST(CAST(lt AS DATE) AS VARCHAR)), count(*)
            FROM (SELECT {LocalTs(offset)} AS lt, visitor FROM {source} WHERE {string.Join(" AND ", where)}) GROUP BY ALL
            """, ct, r =>
        {
            var dow = (int)r.GetInt64(0);
            var hour = (int)r.GetInt64(1);
            if (dow is < 0 or > 6 || hour is < 0 or > 23) return;
            sums[dow][hour] = r.GetInt64(2);
            actions[dow][hour] = r.GetInt64(3);
        });

        // Nombre de lundis, mardis… de la période (jours entamés compris).
        var occurrences = new int[7];
        for (var d = LocalDate(from, offset); d <= LocalDate(to, offset); d = d.AddDays(1)) occurrences[((int)d.DayOfWeek + 6) % 7]++;
        var visitors = sums.Select((row, dow) => row.Select(v => occurrences[dow] > 0 ? Math.Round(v / (double)occurrences[dow], 1) : 0).ToArray()).ToArray();
        return new AudienceActivity(visitors, actions, zone);
    }

    // ------------------------------------------------------------------ utilisateurs

    public List<AudienceUserRow> AudienceUsers(DateTime from, DateTime to, AnalyticsFilter f, int offset, string sort, int limit, CancellationToken ct)
    {
        var (source, where) = AnalyticsScope(from, to, f, Identified);
        var order = sort switch
        {
            "recent" => "last DESC",
            "errors" => "errors DESC, actions DESC",
            "new" => "first DESC",
            _ => "days DESC, actions DESC",
        };
        var list = new List<AudienceUserRow>();
        Read($"""
            SELECT {UserColumns(offset)}, count(*) AS actions
            FROM {source} WHERE {string.Join(" AND ", where)} GROUP BY user_key ORDER BY {order} LIMIT {Math.Clamp(limit, 1, 500)}
            """, ct, r => list.Add(ReadUser(r)));
        return list;
    }

    private static string UserColumns(int offset) => $"""
        user_key, min(ts) AS first, max(ts) AS last, count(DISTINCT {LocalDay(offset)}) AS days, count(DISTINCT visit),
        count(*) FILTER (WHERE kind = 1), count(*) FILTER (WHERE kind = 5), count(*) FILTER (WHERE kind = 2),
        count(*) FILTER (WHERE kind = 5 AND status >= 500) AS errors,
        arg_max(os, ts) FILTER (WHERE os IS NOT NULL), arg_max(device, ts) FILTER (WHERE device IS NOT NULL),
        arg_max(app_version, ts) FILTER (WHERE app_version IS NOT NULL)
        """;

    private static AudienceUserRow ReadUser(DbDataReader r) => new(r.GetString(0), Utc(r.GetDateTime(1)), Utc(r.GetDateTime(2)), r.GetInt64(3),
        r.GetInt64(4), r.GetInt64(5), r.GetInt64(6), r.GetInt64(7), r.GetInt64(8), Str(r, 9), Str(r, 10), Str(r, 11));

    /// <summary>Le pseudonyme a-t-il été vu (tout l'historique conservé) ?</summary>
    public bool AudienceUserExists(string key, CancellationToken ct)
    {
        var (source, where) = AnalyticsScope(DateTime.MinValue, DateTime.MaxValue, new AnalyticsFilter(), $"user_key = {Sql.Str(key)}");
        var found = false;
        Read($"SELECT 1 FROM {source} WHERE {string.Join(" AND ", where)} LIMIT 1", ct, _ => found = true);
        return found;
    }

    public AudienceUserProfile? AudienceUser(string key, DateTime from, DateTime to, AnalyticsFilter f, int offset, CancellationToken ct)
    {
        var who = $"{Activity} AND user_key = {Sql.Str(key)}";
        var (source, where) = AnalyticsScope(from, to, f, who);
        var w = string.Join(" AND ", where);
        AudienceUserRow? summary = null;
        Read($"SELECT {UserColumns(offset)} FROM {source} WHERE {w} GROUP BY user_key", ct, r => summary = ReadUser(r));
        if (summary is null) return null;

        var (all, allWhere) = AnalyticsScope(DateTime.MinValue, to, f, who);
        var firstSeen = summary.First;
        Read($"SELECT min(ts) FROM {all} WHERE {string.Join(" AND ", allWhere)}", ct, r => { if (!r.IsDBNull(0)) firstSeen = Utc(r.GetDateTime(0)); });

        var days = new List<AudienceDay>();
        Read($"""
            SELECT CAST({LocalDay(offset)} AS VARCHAR) AS d, count(*), count(*) FILTER (WHERE kind = 5 AND status >= 500)
            FROM {source} WHERE {w} GROUP BY d ORDER BY d
            """, ct, r => days.Add(new AudienceDay(ReadDay(r, 0), r.GetInt64(1), r.GetInt64(2))));

        var devices = new List<AudienceUserDevice>();
        Read($"""
            SELECT os, browser, device, app_version, count(*), max(ts) AS last FROM {source} WHERE {w}
            GROUP BY ALL ORDER BY last DESC LIMIT 10
            """, ct, r => devices.Add(new AudienceUserDevice(Str(r, 0), Str(r, 1), Str(r, 2), Str(r, 3), r.GetInt64(4), Utc(r.GetDateTime(5)))));

        var top = new List<AnalyticsBreakdownRow>();
        Read($"""
            SELECT coalesce(route, path) AS what, count(*) AS n, count(*) FILTER (WHERE status >= 500)
            FROM {source} WHERE {w} AND kind IN (1, 5) GROUP BY what ORDER BY n DESC LIMIT 12
            """, ct, r => top.Add(new AnalyticsBreakdownRow(Str(r, 0), 0, r.GetInt64(1), 0) { Errors = r.GetInt64(2) }));

        var timeline = new List<AudienceUserEvent>();
        var traces = new List<string>();
        Read($"""
            SELECT ts, kind, service, CASE WHEN kind = 2 THEN event_name ELSE coalesce(route, path) END, status, trace_id
            FROM {source} WHERE {w} ORDER BY ts DESC LIMIT 150
            """, ct, r => timeline.Add(new AudienceUserEvent(Utc(r.GetDateTime(0)), r.GetByte(1), r.GetString(2), Str(r, 3) ?? "",
                r.IsDBNull(4) ? null : r.GetInt16(4), Str(r, 5))));
        Read($"SELECT DISTINCT trace_id FROM {source} WHERE {w} AND kind = 5 AND trace_id IS NOT NULL LIMIT 3000", ct, r => traces.Add(r.GetString(0)));

        return new AudienceUserProfile(summary, firstSeen, days, devices, top, timeline, ErrorsOfTraces(traces, from, to, ct));
    }

    /// <summary>Erreurs (logs avec empreinte) survenues pendant ces traces.</summary>
    private List<AudienceUserError> ErrorsOfTraces(List<string> traces, DateTime from, DateTime to, CancellationToken ct)
    {
        var errors = new List<AudienceUserError>();
        if (traces.Count == 0) return errors;
        var snap = storage.Logs.Snapshot;
        var source = storage.Logs.Source(snap, idx => Overlaps(idx, from, to));
        var where = TimeFilter(from, to);
        where.Add("fingerprint IS NOT NULL");
        where.Add($"trace_id IN ({string.Join(", ", traces.Select(Sql.Str))})");
        Read($"""
            SELECT fingerprint, any_value(exception_type), any_value(exception_message), any_value(service), count(*) AS n, max(ts)
            FROM {source} WHERE {string.Join(" AND ", where)} GROUP BY fingerprint ORDER BY n DESC LIMIT 20
            """, ct, r => errors.Add(new AudienceUserError(r.GetString(0), Str(r, 1), Str(r, 2), r.GetString(3), r.GetInt64(4), Utc(r.GetDateTime(5)))));
        return errors;
    }

    // ------------------------------------------------------------------ règles et erreurs

    /// <summary>Requêtes d'un service sur la période et part dont l'utilisateur est identifié.</summary>
    public AudienceCoverage AudienceCoverage(string service, DateTime from, DateTime to, CancellationToken ct)
    {
        var (source, where) = AnalyticsScope(from, to, new AnalyticsFilter { Service = service }, "kind = 5");
        var coverage = new AudienceCoverage(0, 0, 0, null);
        Read($"""
            SELECT count(*), count(*) FILTER (WHERE user_key IS NOT NULL), count(DISTINCT user_key), max(ts)
            FROM {source} WHERE {string.Join(" AND ", where)}
            """, ct, r => coverage = new AudienceCoverage(r.GetInt64(0), r.GetInt64(1), r.GetInt64(2), r.IsDBNull(3) ? null : Utc(r.GetDateTime(3))));
        return coverage;
    }

    /// <summary>Utilisateurs identifiés dont une requête a déclenché cette erreur (reliés par la trace).</summary>
    public ErrorUsers ErrorUsers(string fingerprint, DateTime from, DateTime to, CancellationToken ct)
    {
        var q = new SearchQuery { Fingerprint = fingerprint };
        var logs = storage.Logs.Source(storage.Logs.Snapshot, idx => Overlaps(idx, from, to) && q.MayMatch(idx));
        var logWhere = TimeFilter(from, to);
        q.AppendLogFilters(logWhere);
        var traces = new List<string>();
        Read($"SELECT DISTINCT trace_id FROM {logs} WHERE {string.Join(" AND ", logWhere)} AND trace_id IS NOT NULL LIMIT 5000", ct,
            r => traces.Add(r.GetString(0)));
        if (traces.Count == 0) return new ErrorUsers(0, []);

        var (source, where) = AnalyticsScope(from, to, new AnalyticsFilter(),
            $"kind = 5 AND user_key IS NOT NULL AND trace_id IN ({string.Join(", ", traces.Select(Sql.Str))})");
        var users = new List<AnalyticsBreakdownRow>();
        Read($"""
            SELECT user_key, count(*) AS n FROM {source} WHERE {string.Join(" AND ", where)} GROUP BY user_key ORDER BY n DESC
            """, ct, r => users.Add(new AnalyticsBreakdownRow(r.GetString(0), 1, r.GetInt64(1), 1)));
        return new ErrorUsers(users.Count, users.Take(10).ToList());
    }
}
