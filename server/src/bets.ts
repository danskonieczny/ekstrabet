import type { FastifyPluginAsync } from "fastify";
import { prisma } from "./db";
import { requireAuth } from "./auth";
import { getActiveSeason, bettingDeadline } from "./season";

const isScore = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 90;

const betRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/bets/me", { preHandler: requireAuth }, async (req) => {
    const season = await getActiveSeason();
    const bets = await prisma.bet.findMany({
      where: { userId: req.user!.id, match: { seasonId: season.id } },
    });
    return bets.map((b) => ({
      matchId: b.matchId,
      predictedHome: b.predictedHome,
      predictedAway: b.predictedAway,
      isNitro: b.isNitro,
    }));
  });

  app.put<{
    Params: { matchId: string };
    Body: { home?: unknown; away?: unknown; isNitro?: unknown };
  }>("/api/bets/:matchId", { preHandler: requireAuth }, async (req, reply) => {
    const { matchId } = req.params;
    const { home, away, isNitro } = req.body ?? {};

    if (!isScore(home) || !isScore(away) || typeof isNitro !== "boolean") {
      return reply.code(400).send({ error: "Nieprawidłowy typ" });
    }

    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return reply.code(404).send({ error: "Nie ma takiego meczu" });

    if (match.homeTeamId === null || match.awayTeamId === null) {
        return reply.code(409).send({ error: "Drużyny w tym meczu nie są jeszcze znane" });
      }

    const season = await getActiveSeason();
    if (match.seasonId !== season.id) {
      return reply.code(409).send({ error: "Ten mecz nie należy do aktywnego sezonu" });
    }
    if (match.isFinished || bettingDeadline(match) <= new Date()) {
      return reply.code(409).send({ error: "Typowanie tego meczu jest zamknięte" });
    }

    const userId = req.user!.id;

    if (isNitro) {
      const clash = await prisma.bet.findFirst({
        where: {
          userId,
          isNitro: true,
          matchId: { not: matchId },
          match: { seasonId: match.seasonId, round: match.round, league: match.league },
        },
      });
      if (clash) {
        return reply.code(409).send({ error: "Nitro w tej rundzie i lidze zostało już wykorzystane" });
      }
    }

    const bet = await prisma.bet.upsert({
      where: { userId_matchId: { userId, matchId } },
      update: { predictedHome: home, predictedAway: away, isNitro },
      create: { userId, matchId, predictedHome: home, predictedAway: away, isNitro },
    });
    return {
      matchId: bet.matchId,
      predictedHome: bet.predictedHome,
      predictedAway: bet.predictedAway,
      isNitro: bet.isNitro,
    };
  });

  app.delete<{ Params: { matchId: string } }>("/api/bets/:matchId", { preHandler: requireAuth }, async (req, reply) => {
    const { matchId } = req.params;
  
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return reply.code(404).send({ error: "Nie ma takiego meczu" });
  
    const season = await getActiveSeason();
    if (match.seasonId !== season.id) {
      return reply.code(409).send({ error: "Ten mecz nie należy do aktywnego sezonu" });
    }
    if (match.isFinished || bettingDeadline(match) <= new Date()) {
      return reply.code(409).send({ error: "Typowanie tego meczu jest zamknięte" });
    }
  
    await prisma.bet.deleteMany({ where: { userId: req.user!.id, matchId } });
    return { ok: true };
  });
};

export default betRoutes;