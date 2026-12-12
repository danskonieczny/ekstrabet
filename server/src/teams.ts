import { League, Prisma } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "./db";
import { requireAuth } from "./auth";
import { LEAGUES, LEAGUE_TO_DB, requireAdmin } from "./admin";
import type { LeagueName } from "./admin";
import { removeLogoFile, saveLogo, sniffImage } from "./uploads";

const MAX_TEAMS_PER_LEAGUE = 8;

const LEAGUE_FROM_DB: Record<League, LeagueName> = {
  [League.PGEE]: "PGE Ekstraliga",
  [League.M2E]: "2 Ekstraliga",
};

const SHORT_RE = /^[\p{L}\p{N}.-]{2,10}$/u;

const toApiTeam = (t: { id: number; name: string; shortName: string; league: League; logo: string }) => ({
  id: t.id,
  name: t.name,
  shortName: t.shortName,
  league: LEAGUE_FROM_DB[t.league],
  logo: t.logo,
});

const cleanName = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
const isUniqueError = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function validateFields(name: string, shortName: string): string | null {
  if (name.length < 2 || name.length > 60) return "Nazwa: 2–60 znaków";
  if (!SHORT_RE.test(shortName)) return "Skrót: 2–10 znaków (litery, cyfry, . -)";
  return null;
}

async function findConflict(name: string, shortName: string, excludeId?: number) {
  const clash = await prisma.team.findFirst({
    where: {
      ...(excludeId !== undefined && { id: { not: excludeId } }),
      OR: [
        { name: { equals: name, mode: "insensitive" } },
        { shortName: { equals: shortName, mode: "insensitive" } },
      ],
    },
  });
  if (!clash) return null;
  return clash.name.toLowerCase() === name.toLowerCase()
    ? "Drużyna o takiej nazwie już istnieje"
    : "Taki skrót jest już używany";
}

const unfinishedMatches = (teamId: number) =>
  prisma.match.count({
    where: { isFinished: false, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
  });

const pendingMessage = (teamName: string, count: number) =>
  `${teamName} ma ${count} niezakończonych meczów. Usuń je lub zakończ przed zmianą ligi.`;

const teamRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/teams", { preHandler: requireAuth }, async () => {
    const teams = await prisma.team.findMany({ orderBy: [{ league: "asc" }, { name: "asc" }] });
    return teams.map(toApiTeam);
  });

  app.post("/api/admin/teams", { preHandler: requireAdmin }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = cleanName(b.name);
    const shortName = cleanName(b.shortName);

    if (!LEAGUES.includes(b.league as LeagueName)) return reply.code(400).send({ error: "Nieprawidłowa liga" });
    const invalid = validateFields(name, shortName);
    if (invalid) return reply.code(400).send({ error: invalid });

    const league = LEAGUE_TO_DB[b.league as LeagueName];
    const inLeague = await prisma.team.count({ where: { league } });
    if (inLeague >= MAX_TEAMS_PER_LEAGUE) {
      return reply.code(409).send({ error: `${b.league} ma już ${MAX_TEAMS_PER_LEAGUE} drużyn` });
    }

    const conflict = await findConflict(name, shortName);
    if (conflict) return reply.code(409).send({ error: conflict });

    try {
      const last = await prisma.team.findFirst({ orderBy: { id: "desc" }, select: { id: true } });
      const team = await prisma.team.create({
        data: { id: (last?.id ?? 0) + 1, name, shortName, logo: "", league },
      });
      return reply.code(201).send(toApiTeam(team));
    } catch (e) {
      if (isUniqueError(e)) return reply.code(409).send({ error: "Taka drużyna już istnieje" });
      throw e;
    }
  });

  app.patch<{ Params: { id: string } }>("/api/admin/teams/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "Nieprawidłowe id" });

    const team = await prisma.team.findUnique({ where: { id } });
    if (!team) return reply.code(404).send({ error: "Nie ma takiej drużyny" });

    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.league !== undefined && !LEAGUES.includes(b.league as LeagueName)) {
      return reply.code(400).send({ error: "Nieprawidłowa liga" });
    }

    const name = b.name !== undefined ? cleanName(b.name) : team.name;
    const shortName = b.shortName !== undefined ? cleanName(b.shortName) : team.shortName;
    const invalid = validateFields(name, shortName);
    if (invalid) return reply.code(400).send({ error: invalid });

    const conflict = await findConflict(name, shortName, id);
    if (conflict) return reply.code(409).send({ error: conflict });

    const newLeague = b.league !== undefined ? LEAGUE_TO_DB[b.league as LeagueName] : team.league;

    try {
      if (newLeague === team.league) {
        const updated = await prisma.team.update({ where: { id }, data: { name, shortName } });
        return toApiTeam(updated);
      }

      const pending = await unfinishedMatches(id);
      if (pending > 0) return reply.code(409).send({ error: pendingMessage(team.name, pending) });

      const inTarget = await prisma.team.count({ where: { league: newLeague } });
      if (inTarget < MAX_TEAMS_PER_LEAGUE) {
        const updated = await prisma.team.update({ where: { id }, data: { name, shortName, league: newLeague } });
        return toApiTeam(updated);
      }

      const swapId = Number(b.swapWithId);
      if (!Number.isInteger(swapId)) {
        return reply
          .code(409)
          .send({ error: `${LEAGUE_FROM_DB[newLeague]} ma już ${MAX_TEAMS_PER_LEAGUE} drużyn. Wybierz drużynę do zamiany.` });
      }
      const other = await prisma.team.findUnique({ where: { id: swapId } });
      if (!other || other.league !== newLeague) {
        return reply.code(400).send({ error: "Nieprawidłowa drużyna do zamiany" });
      }
      const otherPending = await unfinishedMatches(swapId);
      if (otherPending > 0) return reply.code(409).send({ error: pendingMessage(other.name, otherPending) });

      const [updated] = await prisma.$transaction([
        prisma.team.update({ where: { id }, data: { name, shortName, league: newLeague } }),
        prisma.team.update({ where: { id: swapId }, data: { league: team.league } }),
      ]);
      return toApiTeam(updated);
    } catch (e) {
      if (isUniqueError(e)) return reply.code(409).send({ error: "Taka drużyna już istnieje" });
      throw e;
    }
  });

  app.post<{ Params: { id: string } }>("/api/admin/teams/:id/logo", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "Nieprawidłowe id" });
    const team = await prisma.team.findUnique({ where: { id } });
    if (!team) return reply.code(404).send({ error: "Nie ma takiej drużyny" });

    let buf: Buffer;
    try {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: "Brak pliku" });
      buf = await file.toBuffer();
    } catch (e: any) {
      if (e?.code === "FST_REQ_FILE_TOO_LARGE") return reply.code(413).send({ error: "Plik jest za duży (maks. 512 KB)" });
      throw e;
    }

    const ext = sniffImage(buf);
    if (!ext) return reply.code(400).send({ error: "Dozwolone formaty: PNG, JPG, WebP, SVG" });

    const url = await saveLogo(id, buf, ext);
    const updated = await prisma.team.update({ where: { id }, data: { logo: url } });
    if (team.logo !== url) await removeLogoFile(team.logo);
    return toApiTeam(updated);
  });

  app.delete<{ Params: { id: string } }>("/api/admin/teams/:id/logo", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "Nieprawidłowe id" });
    const team = await prisma.team.findUnique({ where: { id } });
    if (!team) return reply.code(404).send({ error: "Nie ma takiej drużyny" });

    const updated = await prisma.team.update({ where: { id }, data: { logo: "" } });
    await removeLogoFile(team.logo);
    return toApiTeam(updated);
  });

  app.delete<{ Params: { id: string } }>("/api/admin/teams/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "Nieprawidłowe id" });

    const team = await prisma.team.findUnique({ where: { id } });
    if (!team) return reply.code(404).send({ error: "Nie ma takiej drużyny" });

    const matchCount = await prisma.match.count({ where: { OR: [{ homeTeamId: id }, { awayTeamId: id }] } });
    if (matchCount > 0) {
      return reply.code(409).send({ error: `Drużyna ma ${matchCount} meczów. Najpierw usuń lub zmień te mecze.` });
    }

    await prisma.team.delete({ where: { id } });
    await removeLogoFile(team.logo);
    return { ok: true };
  });
};

export default teamRoutes;