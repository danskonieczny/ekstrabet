import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import type { League } from "@prisma/client";
import { prisma } from "./db";
import authRoutes, { requireAuth } from "./auth";
import betRoutes from "./bets";
import leaderboardRoutes from "./leaderboard";
import adminRoutes from "./admin";
import profileRoutes from "./profile";
import teamRoutes from "./teams";
import { getActiveSeason } from "./season";
import { UPLOADS_DIR } from "./uploads";
import scheduleImportRoutes from "./scheduleImport";

const app = Fastify({ logger: true, trustProxy: true });

const tbdTeam = (league: League) => ({
    id: 0,
    shortName: "TBD",
    name: "Do ustalenia",
    league: leagueLabel[league],
    logo: "",
  });

app.register(scheduleImportRoutes);
app.register(cookie);
app.register(rateLimit, { global: false });
app.register(multipart, { limits: { fileSize: 512 * 1024, files: 1 } });
app.register(fastifyStatic, {
    root: UPLOADS_DIR,
    prefix: "/uploads/",
    decorateReply: false,
    maxAge: "7d",
    immutable: true,
  });
  
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.url.startsWith("/uploads/")) {
      reply.header("X-Content-Type-Options", "nosniff");
      reply.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    return payload;
  });
app.register(authRoutes);
app.register(betRoutes);
app.register(leaderboardRoutes);
app.register(adminRoutes);
app.register(profileRoutes);
app.register(teamRoutes);

const leagueLabel: Record<League, string> = {
  PGEE: "PGE Ekstraliga",
  M2E: "2 Ekstraliga",
};

const teamDto = (t: { id: number; shortName: string; name: string; league: League; logo: string }) => ({
  ...t,
  league: leagueLabel[t.league],
});

app.get("/api/health", async () => ({ ok: true }));

app.get<{ Querystring: { season?: string } }>("/api/matches", { preHandler: requireAuth }, async (req) => {
  let seasonId = (await getActiveSeason()).id;
  if (req.query.season && String(req.user!.role).toLowerCase() === "admin") {
    const id = Number(req.query.season);
    if (Number.isInteger(id)) seasonId = id;
  }

  const matches = await prisma.match.findMany({
    where: { seasonId },
    include: { homeTeam: true, awayTeam: true },
    orderBy: [{ date: "asc" }],
  });
  return matches.map((m) => ({
    id: m.id,
    round: m.round,
    league: leagueLabel[m.league],
    date: m.date.toISOString(),
    timeConfirmed: m.timeConfirmed,
    stage: m.stage,
    teamsKnown: m.homeTeam !== null && m.awayTeam !== null,
    homeTeam: m.homeTeam ? teamDto(m.homeTeam) : tbdTeam(m.league),
    awayTeam: m.awayTeam ? teamDto(m.awayTeam) : tbdTeam(m.league),
    isFinished: m.isFinished,
    ...(m.homeScore !== null && { homeScore: m.homeScore }),
    ...(m.awayScore !== null && { awayScore: m.awayScore }),
  }));
});

const port = Number(process.env.PORT ?? 3001);
app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);