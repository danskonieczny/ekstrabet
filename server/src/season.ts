import { randomInt } from "node:crypto";
import { prisma } from "./db";

export async function getActiveSeason() {
  const season = await prisma.season.findFirst({ where: { isActive: true } });
  if (!season) throw new Error("Brak aktywnego sezonu");
  return season;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const makeInviteCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

function warsawOffsetMs(at: Date) {
    const f = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Warsaw",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = f.formatToParts(at);
    const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((x) => x.type === type)?.value ?? 0);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - at.getTime();
  }

function warsawStartOfDay(d: Date) {
  const ymd = d.toLocaleDateString("en-CA", { timeZone: "Europe/Warsaw" });
  const guess = new Date(`${ymd}T00:00:00Z`);
  return new Date(guess.getTime() - warsawOffsetMs(guess));
}

// Gdy godzina nie jest potwierdzona, typowanie zamyka się o północy w dniu meczu.
export const bettingDeadline = (m: { date: Date; timeConfirmed: boolean }) =>
  m.timeConfirmed ? m.date : warsawStartOfDay(m.date);

export async function joinSystemContests(userId: string) {
  const season = await prisma.season.findFirst({ where: { isActive: true } });
  if (!season) return;
  const contests = await prisma.contest.findMany({ where: { seasonId: season.id, isSystem: true }, select: { id: true } });
  await prisma.contestMember.createMany({
    data: contests.map((c) => ({ contestId: c.id, userId })),
    skipDuplicates: true,
  });
}

export function warsawDate(y: number, m: number, d: number, h = 12, min = 0) {
    const guess = Date.UTC(y, m - 1, d, h, min);
    let t = guess - warsawOffsetMs(new Date(guess));
    t = guess - warsawOffsetMs(new Date(t));
    return new Date(t);
}
  