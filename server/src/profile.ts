import bcrypt from "bcryptjs";
import { League } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "./db";
import { requireAuth } from "./auth";
import { calculatePoints } from "./scoring";
import { getStandings } from "./leaderboard";
import { getActiveSeason } from "./season";

const LEAGUE_FROM_DB: Record<League, string> = {
  [League.PGEE]: "PGE Ekstraliga",
  [League.M2E]: "2 Ekstraliga",
};

const validPassword = (p: unknown): p is string => typeof p === "string" && p.length >= 8 && p.length <= 72;

const profileRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/profile", { preHandler: requireAuth }, async (req) => {
    const userId = req.user!.id;
    const season = await getActiveSeason();

    const [standings, bets] = await Promise.all([
      getStandings({ seasonId: season.id }),
      prisma.bet.findMany({
        where: { userId, match: { seasonId: season.id } },
        include: { match: { include: { homeTeam: true, awayTeam: true } } },
      }),
    ]);

    const totalPoints = standings.find((s) => s.id === userId)?.totalPoints ?? 0;
    const rank = 1 + standings.filter((s) => s.totalPoints > totalPoints).length;

    const history = bets
      .map((b) => {
        const m = b.match;
        const finished = m.isFinished && m.homeScore != null && m.awayScore != null;
        return {
          matchId: m.id,
          date: m.date.toISOString(),
          league: LEAGUE_FROM_DB[m.league],
          homeTeam: m.homeTeam?.name ?? m.stage ?? "Do ustalenia",
          awayTeam: m.awayTeam?.name ?? m.stage ?? "Do ustalenia",
          predictedHome: b.predictedHome,
          predictedAway: b.predictedAway,
          isNitro: b.isNitro,
          isFinished: finished,
          homeScore: finished ? m.homeScore : null,
          awayScore: finished ? m.awayScore : null,
          points: finished
            ? calculatePoints(b.predictedHome, b.predictedAway, m.homeScore!, m.awayScore!, b.isNitro).total
            : null,
        };
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return { totalPoints, rank, betsCount: bets.length, history };
  });

  app.post<{ Body: { currentPassword?: unknown; newPassword?: unknown } }>(
    "/api/auth/change-password",
    { preHandler: requireAuth, config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
    async (req, reply) => {
      const { currentPassword, newPassword } = req.body ?? {};
      if (typeof currentPassword !== "string" || !validPassword(newPassword)) {
        return reply.code(400).send({ error: "Nowe hasło: 8–72 znaków" });
      }
      if (newPassword === currentPassword) {
        return reply.code(400).send({ error: "Nowe hasło musi być inne niż obecne" });
      }

      const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
        return reply.code(400).send({ error: "Obecne hasło jest nieprawidłowe" });
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(newPassword, 12) },
      });
      await prisma.session.deleteMany({ where: { userId: user.id } });
      return { ok: true };
    },
  );
};

export default profileRoutes;