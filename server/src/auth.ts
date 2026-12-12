import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { prisma } from "./db";

const COOKIE = "ekstrabet_session";
const TTL_MS = 1000 * 60 * 60 * 24 * 30;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  email: string | null;
  avatar: string | null;
  role: "user" | "admin";
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

const toDto = (u: { id: string; username: string; name: string; email: string | null; avatar: string | null; role: "ADMIN" | "USER" }): AuthUser => ({
  id: u.id,
  username: u.username,
  name: u.name,
  email: u.email,
  avatar: u.avatar,
  role: u.role === "ADMIN" ? "admin" : "user",
});

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[COOKIE];
  if (!token) return reply.code(401).send({ error: "Brak sesji" });
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) {
    return reply.code(401).send({ error: "Sesja wygasła" });
  }
  req.user = toDto(session.user);
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  await requireAuth(req, reply);
  if (reply.sent) return;
  if (req.user?.role !== "admin") return reply.code(403).send({ error: "Brak uprawnień" });
}

const authRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: { username?: string; password?: string } }>(
    "/api/auth/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { username, password } = req.body ?? {};
      if (!username || !password) {
        return reply.code(400).send({ error: "Podaj login i hasło" });
      }
      const user = await prisma.user.findUnique({ where: { username } });
      const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !ok) {
        return reply.code(401).send({ error: "Nieprawidłowy login lub hasło" });
      }

      const token = crypto.randomBytes(32).toString("hex");
      await prisma.session.create({
        data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + TTL_MS) },
      });

      reply.setCookie(COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: TTL_MS / 1000,
      });
      return { user: toDto(user) };
    },
  );

  app.get("/api/auth/me", { preHandler: requireAuth }, async (req) => ({ user: req.user }));

  app.post("/api/auth/logout", async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true };
  });
};

export default authRoutes;