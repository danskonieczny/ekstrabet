import { PrismaClient } from "@prisma/client";
import { saveLogo, sniffImage } from "../src/uploads";

const prisma = new PrismaClient();

async function main() {
  const teams = await prisma.team.findMany({ where: { logo: { startsWith: "data:" } } });
  let done = 0;

  for (const t of teams) {
    const comma = t.logo.indexOf(",");
    if (comma < 0) {
      console.warn(`Pomijam ${t.shortName}: nieznany format`);
      continue;
    }
    const meta = t.logo.slice(5, comma);
    const payload = t.logo.slice(comma + 1);
    const buf = meta.includes(";base64") ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");

    const ext = sniffImage(buf);
    if (!ext) {
      console.warn(`Pomijam ${t.shortName}: nie rozpoznano obrazu (${meta})`);
      continue;
    }

    const url = await saveLogo(t.id, buf, ext);
    await prisma.team.update({ where: { id: t.id }, data: { logo: url } });
    done++;
    console.log(`${t.shortName} -> ${url}`);
  }

  console.log(`Przeniesiono ${done} z ${teams.length} logotypów`);
}

main().finally(() => prisma.$disconnect());