import type { League } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "./db";
import { requireAuth } from "./auth";
import { calculatePoints } from "./scoring";
import { getActiveSeason } from "./season";

export async function getStandings(opts: { seasonId: number; leagues?: League[]; userIds?: string[] }) {
  const users = await prisma.user.findMany({
    where: opts.userIds ? { id: { in: opts.userIds } } : undefined,
    include: {
      bets: {
        where: {
          match: {
            seasonId: opts.seasonId,
            ...(opts.leagues && { league: { in: opts.leagues } }),
          },
        },
        include: { match: true },
      },
    },
  });

  const rows = users.map((u) => {
    let totalPoints = 0;
    let nitroCount = 0;
    for (const b of u.bets) {
      if (b.isNitro) nitroCount++;
      const m = b.match;
      if (!m.isFinished || m.homeScore == null || m.awayScore == null) continue;
      totalPoints += calculatePoints(b.predictedHome, b.predictedAway, m.homeScore, m.awayScore, b.isNitro).total;
    }
    return { id: u.id, name: u.name, username: u.username, totalPoints, nitroCount };
  });

  return rows.sort((a, b) => b.totalPoints - a.totalPoints);
}

const leaderboardRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/leaderboard", { preHandler: requireAuth }, async () => {
    const season = await getActiveSeason();
    return getStandings({ seasonId: season.id });
  });
};

export default leaderboardRoutes;