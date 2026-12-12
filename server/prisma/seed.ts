import { PrismaClient, League } from "@prisma/client";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { mockUsers } from "./seed-data/users";
import { mockBets } from "./seed-data/bets";

const prisma = new PrismaClient();
const dir = path.join(__dirname, "seed-data");
const readJson = <T>(f: string): T =>
  JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));

const leagueMap: Record<string, League> = {
  "PGE Ekstraliga": "PGEE",
  "2 Ekstraliga": "M2E",
};

// Daty w plikach są lokalne (Polska), sezon mieści się w czasie letnim (+02:00)
const toDate = (s: string) => new Date(`${s}+02:00`);

async function main() {
  const teams = readJson<any[]>("teams.json");
  const matches = readJson<any[]>("matches.json");
  const teamByShort = new Map<string, number>(teams.map((t) => [t.shortName, t.id]));

  for (const t of teams) {
    await prisma.team.upsert({
      where: { id: t.id },
      update: { name: t.name, logo: t.logo },
      create: {
        id: t.id,
        shortName: t.shortName,
        name: t.name,
        league: leagueMap[t.league]!,
        logo: t.logo,
      },
    });
  }

  for (const m of matches) {
    const homeTeamId = teamByShort.get(m.homeTeamId);
    const awayTeamId = teamByShort.get(m.awayTeamId);
    if (homeTeamId === undefined || awayTeamId === undefined) {
      throw new Error(`Brak drużyny dla meczu ${m.id}: ${m.homeTeamId} / ${m.awayTeamId}`);
    }
    const data = {
      round: m.round,
      league: leagueMap[m.league]!,
      date: toDate(m.date),
      homeTeamId,
      awayTeamId,
      homeScore: m.homeScore ?? null,
      awayScore: m.awayScore ?? null,
      isFinished: m.isFinished,
    };
    await prisma.match.upsert({
      where: { id: m.id },
      update: data,
      create: { id: m.id, ...data },
    });
  }

  const hash = await bcrypt.hash(process.env.SEED_PASSWORD ?? "zmien-mnie", 12);
  const idMap = new Map<string, string>();
  for (const u of mockUsers) {
    const user = await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: {
        username: u.username,
        name: u.name,
        email: u.email ?? null,
        avatar: u.avatar ?? null,
        passwordHash: hash,
        role: u.role === "admin" ? "ADMIN" : "USER",
      },
    });
    idMap.set(u.id, user.id);
  }

  for (const b of mockBets) {
    const userId = idMap.get(b.userId);
    if (!userId) throw new Error(`Nieznany użytkownik w typie ${b.id}`);
    await prisma.bet.upsert({
      where: { userId_matchId: { userId, matchId: b.matchId } },
      update: {},
      create: {
        userId,
        matchId: b.matchId,
        predictedHome: b.predictedHome,
        predictedAway: b.predictedAway,
        isNitro: b.isNitro ?? false,
      },
    });
  }

  console.log("Seed zakończony");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());