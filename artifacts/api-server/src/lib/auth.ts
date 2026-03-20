import { db, sessionsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";

export async function createSession(userId: string): Promise<string> {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
  await db.insert(sessionsTable).values({ id, userId, expiresAt });
  return id;
}

export async function getSessionUser(sessionId: string) {
  const rows = await db
    .select({ user: usersTable })
    .from(sessionsTable)
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(eq(sessionsTable.id, sessionId))
    .limit(1);

  if (!rows.length) return null;
  const { user } = rows[0];
  if (new Date() > (rows[0] as any).expiresAt) {
    await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
    return null;
  }
  return user;
}

export function getSessionId(req: Request): string | null {
  return req.cookies?.["session_id"] || null;
}

export function setSessionCookie(res: Response, sessionId: string) {
  res.cookie("session_id", sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie("session_id", { path: "/" });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const user = await getSessionUser(sessionId);
  if (!user) {
    clearSessionCookie(res);
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  (req as any).user = user;
  next();
}

export function formatUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    plan: user.plan,
    aiCredits: user.aiCredits,
    createdAt: user.createdAt?.toISOString(),
  };
}
