import { League } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "./db";
import { requireAdmin } from "./admin";
import { warsawDate } from "./season";
import { htmlToText, parseFinals, parseSchedule } from "./schedule";

type LeagueKey = "PGEE" | "M2E";

const SOURCES: Record<LeagueKey, { slug: string; prefix: string; label: string }> = {
  PGEE: { slug: "pgee", prefix: "PGE", label: "PGE Ekstraliga" },
  M2E: { slug: "m2e", prefix: "M2E", label: "2 Ekstraliga" },
};
const LEAGUE_LABEL: Record<League, string> = { PGEE: "PGE Ekstraliga", M2E: "2 Ekstraliga" };
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Warsaw" });

type Status = "new" | "confirmed" | "time" | "date" | "teams" | "same" | "finished";

type Item = {
  round: number;
  home: string;
  away: string;
  label: string | null;
  group: string | null;
  date: string;
  timeConfirmed: boolean;
  status: Status;
  previousDate: string | null;
  previousTimeConfirmed: boolean | null;
};

const dateStatus = (ex: { date: Date; timeConfirmed: boolean }, date: Date, timeConfirmed: boolean): Status => {
  const sameDay = ymd(ex.date) === ymd(date);
  if (timeConfirmed) {
    if (!ex.timeConfirmed) return sameDay ? "confirmed" : "date";
    if (ex.date.getTime() === date.getTime()) return "same";
    return sameDay ? "time" : "date";
  }
  return sameDay ? "same" : "date";
};

const scheduleImportRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/api/admin/import/schedule",
    { preHandler: requireAdmin, config: { rateLimit: { max: 20, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const key = b.league as LeagueKey;
      if (key !== "PGEE" && key !== "M2E") return reply.code(400).send({ error: "Nieprawidłowa liga" });
      const seasonId = Number(b.seasonId);
      if (!Number.isInteger(seasonId)) return reply.code(400).send({ error: "Nieprawidłowy sezon" });
      const apply = b.apply === true;

      const season = await prisma.season.findUnique({ where: { id: seasonId } });
      if (!season) return reply.code(404).send({ error: "Nie ma takiego sezonu" });
      if (!/^\d{4}$/.test(season.name)) {
        return reply.code(400).send({ error: "Nazwa sezonu musi być rokiem (np. 2027)" });
      }

      const src = SOURCES[key];
      const league = League[key];
      const year = Number(season.name);
      const url = `https://ekstraliga.pl/se/terminarz-i-wyniki/${src.slug}/${season.name}`;

      let html: string;
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": "ekstrabet-schedule-import/1.0", Accept: "text/html" },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) return reply.code(502).send({ error: `Strona ligi zwróciła status ${res.status}` });
        html = await res.text();
      } catch {
        return reply.code(502).send({ error: "Nie udało się pobrać terminarza ze strony ligi" });
      }

      const text = htmlToText(html);
      const regular = parseSchedule(text);
      const finals = parseFinals(text);
      if (regular.length + finals.length === 0) {
        return reply.code(422).send({
          error: "Nie znaleziono meczów na stronie. Strona mogła zmienić układ albo ładuje dane skryptem.",
        });
      }

      const teams = await prisma.team.findMany();
      const byCode = new Map(teams.map((t) => [t.shortName.toUpperCase(), t]));
      const byId = new Map(teams.map((t) => [t.id, t]));
      const existing = await prisma.match.findMany({ where: { seasonId: season.id, league } });
      const seen = new Set<string>();

      const existingByKey = new Map(
        existing
          .filter((m) => m.stageGroup === null && m.homeTeamId !== null && m.awayTeamId !== null)
          .map((m) => [`${m.round}|${m.homeTeamId}|${m.awayTeamId}`, m]),
      );

      const counters = new Map<number, number>();
      const nextId = (round: number) => {
        const prefix = `${season.name}-${src.prefix}-R${String(round).padStart(2, "0")}-M`;
        let max = counters.get(round);
        if (max === undefined) {
          max = existing
            .filter((m) => m.round === round && m.id.startsWith(prefix))
            .reduce((mx, m) => Math.max(mx, Number(m.id.slice(prefix.length)) || 0), 0);
        }
        max += 1;
        counters.set(round, max);
        return `${prefix}${max}`;
      };

      const problems = new Set<string>();
      const items: Item[] = [];
      const creates = [];
      const updates = [];

      const checkTeam = (code: string) => {
        const t = byCode.get(code);
        if (!t) {
          problems.add(`Brak drużyny o skrócie ${code} w bazie`);
          return null;
        }
        if (t.league !== league) {
          problems.add(`${code} (${t.name}) jest w lidze ${LEAGUE_LABEL[t.league]}, a w terminarzu: ${src.label}`);
          return null;
        }
        return t;
      };

      // ── Faza zasadnicza ──────────────────────────────────────
      for (const p of regular) {
        const home = checkTeam(p.home);
        const away = checkTeam(p.away);
        if (!home || !away) continue;

        const date = warsawDate(year, p.month, p.day, p.hour ?? 12, p.minute);
        const timeConfirmed = p.hour !== null;
        const ex = existingByKey.get(`${p.round}|${home.id}|${away.id}`);

        let status: Status;
        let previousDate: string | null = null;
        let previousTimeConfirmed: boolean | null = null;

        if (!ex) {
          status = "new";
          creates.push(
            prisma.match.create({
              data: {
                id: nextId(p.round),
                seasonId: season.id,
                league,
                round: p.round,
                date,
                timeConfirmed,
                homeTeamId: home.id,
                awayTeamId: away.id,
              },
            }),
          );
        } else {
          seen.add(ex.id);
          if (ex.isFinished) {
            status = "finished";
          } else {
            previousDate = ex.date.toISOString();
            previousTimeConfirmed = ex.timeConfirmed;
            status = dateStatus(ex, date, timeConfirmed);
            if (status !== "same") {
              updates.push(prisma.match.update({ where: { id: ex.id }, data: { date, timeConfirmed } }));
            }
          }
        }

        items.push({
          round: p.round,
          home: home.shortName,
          away: away.shortName,
          label: null,
          group: null,
          date: date.toISOString(),
          timeConfirmed,
          status,
          previousDate,
          previousTimeConfirmed,
        });
      }

      // ── Faza finałowa i baraże ───────────────────────────────
      const suffix = (id: string) => Number(id.split("-M").pop()) || 0;
      const finalsExisting = new Map<string, typeof existing>();
      for (const m of existing.filter((x) => x.stageGroup !== null)) {
        const k = `${m.stageGroup}|${m.round}`;
        finalsExisting.set(k, [...(finalsExisting.get(k) ?? []), m]);
      }
      for (const list of finalsExisting.values()) list.sort((a, b) => suffix(a.id) - suffix(b.id));

      for (const f of finals) {
        let homeId: number | null = null;
        let awayId: number | null = null;
        let homeCode = "TBD";
        let awayCode = "TBD";

        if (f.home && f.away) {
          const h = checkTeam(f.home);
          const a = checkTeam(f.away);
          if (!h || !a) continue;
          homeId = h.id;
          awayId = a.id;
          homeCode = h.shortName;
          awayCode = a.shortName;
        }

        const date = warsawDate(year, f.month, f.day, f.hour ?? 12, f.minute);
        const timeConfirmed = f.hour !== null;
        const ex = finalsExisting.get(`${f.group}|${f.round}`)?.[f.order - 1];

        let status: Status;
        let previousDate: string | null = null;
        let previousTimeConfirmed: boolean | null = null;

        if (!ex) {
          status = "new";
          creates.push(
            prisma.match.create({
              data: {
                id: nextId(f.round),
                seasonId: season.id,
                league,
                round: f.round,
                date,
                timeConfirmed,
                homeTeamId: homeId,
                awayTeamId: awayId,
                stage: f.label ?? f.group,
                stageGroup: f.group,
              },
            }),
          );
        } else {
          seen.add(ex.id);
          if (ex.isFinished) {
            status = "finished";
          } else {
            previousDate = ex.date.toISOString();
            previousTimeConfirmed = ex.timeConfirmed;
            status = dateStatus(ex, date, timeConfirmed);
            const fillTeams = homeId !== null && ex.homeTeamId === null;
            if (fillTeams && status === "same") status = "teams";
            if (status !== "same") {
              updates.push(
                prisma.match.update({
                  where: { id: ex.id },
                  data: { date, timeConfirmed, ...(fillTeams && { homeTeamId: homeId, awayTeamId: awayId }) },
                }),
              );
            }
          }
        }

        items.push({
          round: f.round,
          home: homeCode,
          away: awayCode,
          label: f.label,
          group: f.group,
          date: date.toISOString(),
          timeConfirmed,
          status,
          previousDate,
          previousTimeConfirmed,
        });
      }

      if (apply) {
        if (problems.size > 0) return reply.code(409).send({ error: "Najpierw napraw problemy z drużynami" });
        await prisma.$transaction([...creates, ...updates]);
      }

      const count = (s: Status) => items.filter((i) => i.status === s).length;

      return {
        url,
        found: regular.length + finals.length,
        created: creates.length,
        updated: updates.length,
        changes: { confirmed: count("confirmed"), time: count("time"), date: count("date"), teams: count("teams") },
        notInSchedule: existing
          .filter((m) => !m.isFinished && !seen.has(m.id))
          .map((m) =>
            m.homeTeamId && m.awayTeamId
              ? `R${m.round} ${byId.get(m.homeTeamId)?.shortName}–${byId.get(m.awayTeamId)?.shortName}`
              : `R${m.round} ${m.stage ?? "?"}`,
          ),
        applied: apply,
        problems: [...problems],
        items,
      };
    },
  );
};

export default scheduleImportRoutes;