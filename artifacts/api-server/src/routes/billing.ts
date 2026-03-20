import { Router } from "express";
import { db, usersTable, creditTransactionsTable, callSessionsTable } from "@workspace/db";
import { eq, gte, sql, desc, and } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

router.get("/usage", async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [{ calls }] = await db.select({ calls: sql<number>`count(*)::int` }).from(callSessionsTable).where(and(eq(callSessionsTable.userId, user.id), gte(callSessionsTable.createdAt, monthStart)));
  const [{ minutes }] = await db.select({ minutes: sql<number>`coalesce(sum(duration_seconds) / 60.0, 0)::float` }).from(callSessionsTable).where(and(eq(callSessionsTable.userId, user.id), gte(callSessionsTable.createdAt, monthStart)));
  const [{ consumed }] = await db.select({ consumed: sql<number>`coalesce(sum(amount), 0)::float` }).from(creditTransactionsTable).where(and(eq(creditTransactionsTable.userId, user.id), sql`type = 'USAGE'`, gte(creditTransactionsTable.createdAt, monthStart)));

  res.json({
    plan: usr?.plan || "FREE",
    creditsBalance: usr?.aiCredits || 0,
    creditsUsedThisMonth: consumed || 0,
    callsThisMonth: calls || 0,
    minutesThisMonth: minutes || 0,
  });
});

router.get("/transactions", async (req, res) => {
  const user = (req as any).user;
  const txns = await db.select().from(creditTransactionsTable).where(eq(creditTransactionsTable.userId, user.id)).orderBy(desc(creditTransactionsTable.createdAt)).limit(50);
  res.json(txns.map(t => ({ ...t, createdAt: t.createdAt.toISOString() })));
});

export default router;
