import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const UPLOADS_DIR = path.resolve(process.env.UPLOADS_DIR ?? "uploads");
export const LOGOS_DIR = path.join(UPLOADS_DIR, "logos");
export const LOGO_URL_PREFIX = "/uploads/logos/";
mkdirSync(LOGOS_DIR, { recursive: true });

export type ImageExt = "png" | "jpg" | "webp" | "svg";

export function sniffImage(buf: Buffer): ImageExt | null {
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  const head = buf.subarray(0, 2048).toString("utf8");
  if (/<svg[\s>]/i.test(head) && !/<script/i.test(buf.toString("utf8"))) return "svg";
  return null;
}

export async function saveLogo(teamId: number, buf: Buffer, ext: ImageExt) {
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 16);
  const name = `team-${teamId}-${hash}.${ext}`;
  await writeFile(path.join(LOGOS_DIR, name), buf);
  return `${LOGO_URL_PREFIX}${name}`;
}

export async function removeLogoFile(url: string) {
  if (!url.startsWith(LOGO_URL_PREFIX)) return;
  await unlink(path.join(LOGOS_DIR, path.basename(url))).catch(() => {});
}