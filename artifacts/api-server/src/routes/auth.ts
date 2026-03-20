import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createSession, setSessionCookie, clearSessionCookie, getSessionId, getSessionUser, requireAuth, formatUser } from "../lib/auth.js";

const router = Router();

router.get("/me", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const user = await getSessionUser(sessionId);
  if (!user) { res.status(401).json({ error: "Unauthorized" }); return; }
  res.json(formatUser(user));
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) { res.status(400).json({ error: "Email and password required" }); return; }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase())).limit(1);
  if (!user || !user.passwordHash) { res.status(401).json({ error: "Invalid credentials" }); return; }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) { res.status(401).json({ error: "Invalid credentials" }); return; }

  const sessionId = await createSession(user.id);
  setSessionCookie(res, sessionId);
  res.json({ user: formatUser(user), token: sessionId });
});

router.post("/register", async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password || !name) { res.status(400).json({ error: "All fields required" }); return; }

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase())).limit(1);
  if (existing.length) { res.status(409).json({ error: "Email already exists" }); return; }

  const passwordHash = await bcrypt.hash(password, 12);
  const [user] = await db.insert(usersTable).values({
    email: email.toLowerCase(),
    name,
    passwordHash,
    aiCredits: 100,
  }).returning();

  const sessionId = await createSession(user.id);
  setSessionCookie(res, sessionId);
  res.status(201).json({ user: formatUser(user), token: sessionId });
});

router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
