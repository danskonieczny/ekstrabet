import { PrismaClient, ContestScope } from "@prisma/client";
import { randomInt } from "node:crypto";

const prisma = new PrismaClient();
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

async function main() {
  const season = await prisma.season.upsert({
    where: { name: "2026" },
    update: {},
    create: { name: "2026", isActive: true },
  });

  const moved = await prisma.match.updateMany({ where: { seasonId: null }, data: { seasonId: season.id } });

  let contest = await prisma.contest.findFirst({ where: { seasonId: season.id, isSystem: true } });
  if (!contest) {
    contest = await prisma.contest.create({
      data: {
        name: "Wszyscy",
        scope: ContestScope.BOTH,
        inviteCode: makeCode(),
        isOpen: false,
        isSystem: true,
        seasonId: season.id,
      },
    });
  }

  const users = await prisma.user.findMany({ select: { id: true } });
  const members = await prisma.contestMember.createMany({
    data: users.map((u) => ({ contestId: contest!.id, userId: u.id })),
    skipDuplicates: true,
  });

  console.log(`Sezon ${season.name}: przeniesiono ${moved.count} meczów, dodano ${members.count} członków do "${contest.name}"`);
}

main().finally(() => prisma.$disconnect());