import bcrypt from "bcryptjs";
import { ContestScope, League, Prisma, Role as DbRole } from "@prisma/client";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "./db";
import { requireAuth } from "./auth";
import { getActiveSeason, makeInviteCode, joinSystemContests } from "./season";

export const LEAGUES = ["PGE Ekstraliga", "2 Ekstraliga"] as const;
export type LeagueName = (typeof LEAGUES)[number];
const PREFIX: Record<LeagueName, string> = { "PGE Ekstraliga": "PGE", "2 Ekstraliga": "M2E" };
export const LEAGUE_TO_DB: Record<LeagueName, League> = {
  "PGE Ekstraliga": League.PGEE,
  "2 Ekstraliga": League.M2E,
};

const ROLES = ["user", "admin"] as const;
type Role = (typeof ROLES)[number];
const ROLE_TO_DB: Record<Role, DbRole> = { user: DbRole.USER, admin: DbRole.ADMIN };
const roleFromDb = (r: DbRole): Role => (r === DbRole.ADMIN ? "admin" : "user");

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const userSelect = { id: true, username: true, name: true, role: true } as const;
const toApiUser = (u: { id: string; username: string; name: string; role: DbRole }) => ({ ...u, role: roleFromDb(u.role) });

const isUniqueError = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const isScore = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 90;
const validPassword = (p: unknown): p is string => typeof p === "string" && p.length >= 8 && p.length <= 72;

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  await requireAuth(req, reply);
  if (reply.sent) return reply;
  if (String(req.user?.role).toLowerCase() !== "admin") return reply.code(403).send({ error: "Brak uprawnień" });
}

function parseMatch(b: any) {
  if (!b || typeof b !== "object") return { error: "Brak danych" };
  if (!LEAGUES.includes(b.league)) return { error: "Nieprawidłowa liga" };
  if (!Number.isInteger(b.round) || b.round < 1) return { error: "Nieprawidłowa runda" };
  const date = new Date(b.date);
  if (Number.isNaN(date.getTime())) return { error: "Nieprawidłowa data" };
  const noTeams = b.homeTeam === "" && b.awayTeam === "";
  if (!noTeams && (typeof b.homeTeam !== "string" || typeof b.awayTeam !== "string" || b.homeTeam === b.awayTeam))
    return { error: "Nieprawidłowe drużyny" };
  const isFinished = b.isFinished === true;
  if (isFinished && (!isScore(b.homeScore) || !isScore(b.awayScore))) return { error: "Nieprawidłowy wynik" };
  return {
    data: {
      league: b.league as LeagueName,
      round: b.round as number,
      date,
      timeConfirmed: b.timeConfirmed !== false,
      homeTeam: noTeams ? null : (b.homeTeam as string),
        awayTeam: noTeams ? null : (b.awayTeam as string),
      isFinished,
      homeScore: isFinished ? (b.homeScore as number) : null,
      awayScore: isFinished ? (b.awayScore as number) : null,
    },
  };
}

const adminRoutes: FastifyPluginAsync = async (app) => {
  // ───────────── SEZONY ─────────────
  app.get("/api/admin/seasons", { preHandler: requireAdmin }, async () =>
    prisma.season.findMany({ orderBy: { id: "desc" } }),
  );

  app.post("/api/admin/seasons", { preHandler: requireAdmin }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (!/^[A-Za-z0-9_-]{2,20}$/.test(name))
      return reply.code(400).send({ error: "Nazwa sezonu: 2–20 znaków (np. 2027)" });
    const activate = b.activate === true;

    try {
      const season = await prisma.$transaction(async (tx) => {
        if (activate) await tx.season.updateMany({ data: { isActive: false } });
        const s = await tx.season.create({ data: { name, isActive: activate } });
        const users = await tx.user.findMany({ select: { id: true } });
        const c = await tx.contest.create({
          data: {
            name: "Wszyscy",
            scope: ContestScope.BOTH,
            inviteCode: makeInviteCode(),
            isOpen: false,
            isSystem: true,
            seasonId: s.id,
          },
        });
        await tx.contestMember.createMany({ data: users.map((u) => ({ contestId: c.id, userId: u.id })) });
        return s;
      });
      return reply.code(201).send(season);
    } catch (e) {
      if (isUniqueError(e)) return reply.code(409).send({ error: "Taki sezon już istnieje" });
      throw e;
    }
  });

  app.patch<{ Params: { id: string } }>("/api/admin/seasons/:id/activate", { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "Nieprawidłowe id" });
    const exists = await prisma.season.findUnique({ where: { id } });
    if (!exists) return reply.code(404).send({ error: "Nie ma takiego sezonu" });
    await prisma.$transaction([
      prisma.season.updateMany({ data: { isActive: false } }),
      prisma.season.update({ where: { id }, data: { isActive: true } }),
    ]);
    return { ok: true };
  });

  // ───────────── MECZE ─────────────
  const findTeams = async (league: LeagueName, home: string, away: string) => {
    const dbLeague = LEAGUE_TO_DB[league];
    const [h, a] = await Promise.all([
      prisma.team.findFirst({ where: { shortName: home, league: dbLeague } }),
      prisma.team.findFirst({ where: { shortName: away, league: dbLeague } }),
    ]);
    return h && a ? { h, a } : null;
  };

  app.post("/api/admin/matches", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = parseMatch(req.body);
    if (!parsed.data) return reply.code(400).send({ error: parsed.error });
    const d = parsed.data;

    if (!d.homeTeam || !d.awayTeam) return reply.code(400).send({ error: "Wybierz drużyny" });

    const teams = await findTeams(d.league, d.homeTeam, d.awayTeam);
    if (!teams) return reply.code(400).send({ error: "Nie znaleziono drużyn w tej lidze" });

    const rawSeason = (req.body as any)?.seasonId;
    const season =
      rawSeason !== undefined ? await prisma.season.findUnique({ where: { id: Number(rawSeason) } }) : await getActiveSeason();
    if (!season) return reply.code(400).send({ error: "Nie ma takiego sezonu" });

    const prefix = `${season.name}-${PREFIX[d.league]}-R${String(d.round).padStart(2, "0")}-M`;
    const existing = await prisma.match.findMany({
      where: { seasonId: season.id, league: LEAGUE_TO_DB[d.league], round: d.round },
      select: { id: true },
    });
    const max = existing.reduce((m, x) => Math.max(m, Number(x.id.slice(prefix.length)) || 0), 0);

    const match = await prisma.match.create({
      data: {
        id: `${prefix}${max + 1}`,
        seasonId: season.id,
        league: LEAGUE_TO_DB[d.league],
        round: d.round,
        date: d.date,
        timeConfirmed: d.timeConfirmed,
        isFinished: d.isFinished,
        homeScore: d.homeScore,
        awayScore: d.awayScore,
        homeTeamId: teams.h.id,
        awayTeamId: teams.a.id,
      },
    });
    return reply.code(201).send({ id: match.id });
  });

  app.patch<{ Params: { id: string } }>("/api/admin/matches/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = parseMatch(req.body);
    if (!parsed.data) return reply.code(400).send({ error: parsed.error });
    const d = parsed.data;

    const exists = await prisma.match.findUnique({ where: { id: req.params.id } });
    if (!exists) return reply.code(404).send({ error: "Nie ma takiego meczu" });

    let teamIds: { homeTeamId: number | null; awayTeamId: number | null } = { homeTeamId: null, awayTeamId: null };
    if (d.homeTeam && d.awayTeam) {
      const teams = await findTeams(d.league, d.homeTeam, d.awayTeam);
      if (!teams) return reply.code(400).send({ error: "Nie znaleziono drużyn w tej lidze" });
      teamIds = { homeTeamId: teams.h.id, awayTeamId: teams.a.id };
    } else if (!exists.stage) {
      return reply.code(400).send({ error: "Wybierz drużyny" });
    }
    
    await prisma.match.update({
      where: { id: req.params.id },
      data: {
        league: LEAGUE_TO_DB[d.league],
        round: d.round,
        date: d.date,
        timeConfirmed: d.timeConfirmed,
        isFinished: d.isFinished,
        homeScore: d.homeScore,
        awayScore: d.awayScore,
        ...teamIds,
      },
    });
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/admin/matches/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params;
    const exists = await prisma.match.findUnique({ where: { id } });
    if (!exists) return reply.code(404).send({ error: "Nie ma takiego meczu" });
    await prisma.$transaction([prisma.bet.deleteMany({ where: { matchId: id } }), prisma.match.delete({ where: { id } })]);
    return { ok: true };
  });

  // ───────────── UŻYTKOWNICY ─────────────
  app.get("/api/admin/users", { preHandler: requireAdmin }, async () => {
    const users = await prisma.user.findMany({ select: userSelect, orderBy: { name: "asc" } });
    return users.map(toApiUser);
  });

  app.post("/api/admin/users", { preHandler: requireAdmin }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof b.username === "string" ? b.username.trim().toLowerCase() : "";
    const name = typeof b.name === "string" ? b.name.trim() : "";

    if (!USERNAME_RE.test(username))
      return reply.code(400).send({ error: "Login: 3–32 znaków (małe litery, cyfry, . _ -)" });
    if (!name || name.length > 60) return reply.code(400).send({ error: "Nieprawidłowe imię" });
    if (!ROLES.includes(b.role as Role)) return reply.code(400).send({ error: "Nieprawidłowa rola" });
    if (!validPassword(b.password)) return reply.code(400).send({ error: "Hasło: 8–72 znaków" });

    try {
      const user = await prisma.user.create({
        data: {
          username,
          name,
          role: ROLE_TO_DB[b.role as Role],
          passwordHash: await bcrypt.hash(b.password, 12),
        },
        select: userSelect,
      });
      await joinSystemContests(user.id);
      return reply.code(201).send(toApiUser(user));
    } catch (e) {
      if (isUniqueError(e)) return reply.code(409).send({ error: "Taki login już istnieje" });
      throw e;
    }
  });

  app.patch<{ Params: { id: string } }>("/api/admin/users/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params;
    const b = (req.body ?? {}) as Record<string, unknown>;
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: "Nie ma takiego użytkownika" });

    const data: { username?: string; name?: string; role?: DbRole; passwordHash?: string } = {};

    if (b.username !== undefined) {
      const u = typeof b.username === "string" ? b.username.trim().toLowerCase() : "";
      if (!USERNAME_RE.test(u)) return reply.code(400).send({ error: "Login: 3–32 znaków (małe litery, cyfry, . _ -)" });
      data.username = u;
    }
    if (b.name !== undefined) {
      const n = typeof b.name === "string" ? b.name.trim() : "";
      if (!n || n.length > 60) return reply.code(400).send({ error: "Nieprawidłowe imię" });
      data.name = n;
    }
    if (b.role !== undefined) {
      if (!ROLES.includes(b.role as Role)) return reply.code(400).send({ error: "Nieprawidłowa rola" });
      const newRole = ROLE_TO_DB[b.role as Role];
      if (newRole !== target.role) {
        if (target.id === req.user!.id) return reply.code(400).send({ error: "Nie możesz zmienić własnej roli" });
        if (target.role === DbRole.ADMIN) {
          const admins = await prisma.user.count({ where: { role: DbRole.ADMIN } });
          if (admins <= 1) return reply.code(400).send({ error: "Musi zostać co najmniej jeden admin" });
        }
        data.role = newRole;
      }
    }
    if (b.password !== undefined) {
      if (!validPassword(b.password)) return reply.code(400).send({ error: "Hasło: 8–72 znaków" });
      data.passwordHash = await bcrypt.hash(b.password, 12);
    }

    try {
      const user = await prisma.user.update({ where: { id }, data, select: userSelect });
      if (data.passwordHash) await prisma.session.deleteMany({ where: { userId: id } });
      return toApiUser(user);
    } catch (e) {
      if (isUniqueError(e)) return reply.code(409).send({ error: "Taki login już istnieje" });
      throw e;
    }
  });

  app.delete<{ Params: { id: string } }>("/api/admin/users/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params;
    if (id === req.user!.id) return reply.code(400).send({ error: "Nie możesz usunąć własnego konta" });

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: "Nie ma takiego użytkownika" });
    if (target.role === DbRole.ADMIN) {
      const admins = await prisma.user.count({ where: { role: DbRole.ADMIN } });
      if (admins <= 1) return reply.code(400).send({ error: "Musi zostać co najmniej jeden admin" });
    }

    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: id } }),
      prisma.bet.deleteMany({ where: { userId: id } }),
      prisma.user.delete({ where: { id } }),
    ]);
    return { ok: true };
  });
};

export default adminRoutes;