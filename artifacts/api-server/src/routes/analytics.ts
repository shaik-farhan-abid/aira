import { Router } from "express";
import { db, callSessionsTable, agentsTable, campaignsTable, usersTable, creditTransactionsTable } from "@workspace/db";
import { eq, sql, gte, desc, and } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

router.get("/summary", async (req, res) => {
  const user = (req as any).user;
  const [{ totalAgents }] = await db.select({ totalAgents: sql<number>`count(*)::int` }).from(agentsTable).where(eq(agentsTable.userId, user.id));
  const [{ activeCampaigns }] = await db.select({ activeCampaigns: sql<number>`count(*)::int` }).from(campaignsTable).where(and(eq(campaignsTable.userId, user.id), sql`status = 'RUNNING'`));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [{ callsToday }] = await db.select({ callsToday: sql<number>`count(*)::int` }).from(callSessionsTable).where(and(eq(callSessionsTable.userId, user.id), gte(callSessionsTable.createdAt, today)));
  const [usr] = await db.select({ aiCredits: usersTable.aiCredits }).from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [{ totalCallsThisMonth }] = await db.select({ totalCallsThisMonth: sql<number>`count(*)::int` }).from(callSessionsTable).where(and(eq(callSessionsTable.userId, user.id), gte(callSessionsTable.createdAt, monthStart)));
  const [{ avgDuration }] = await db.select({ avgDuration: sql<number>`coalesce(avg(duration_seconds), 0)::int` }).from(callSessionsTable).where(eq(callSessionsTable.userId, user.id));

  res.json({
    totalAgents: totalAgents || 0,
    activeCampaigns: activeCampaigns || 0,
    callsToday: callsToday || 0,
    creditsRemaining: usr?.aiCredits || 0,
    totalCallsThisMonth: totalCallsThisMonth || 0,
    avgCallDuration: avgDuration || 0,
    successRate: 0,
  });
});

router.get("/calls", async (req, res) => {
  const user = (req as any).user;
  const days = parseInt((req.query.days as string) || "30");
  const since = new Date(); since.setDate(since.getDate() - days);

  const dailyData = await db.execute(sql`
    SELECT DATE(created_at) as date, count(*)::int as calls, coalesce(sum(duration_seconds), 0)::int as duration
    FROM call_sessions WHERE user_id = ${user.id} AND created_at >= ${since}
    GROUP BY DATE(created_at) ORDER BY date ASC
  `);

  const outcomes = await db.execute(sql`
    SELECT coalesce(outcome, 'unknown') as outcome, count(*)::int as count
    FROM call_sessions WHERE user_id = ${user.id} AND outcome IS NOT NULL
    GROUP BY outcome
  `);

  const sentimentData = await db.execute(sql`
    SELECT DATE(created_at) as date,
      count(*) filter (where sentiment = 'positive')::int as positive,
      count(*) filter (where sentiment = 'neutral')::int as neutral,
      count(*) filter (where sentiment = 'negative')::int as negative
    FROM call_sessions WHERE user_id = ${user.id} AND created_at >= ${since}
    GROUP BY DATE(created_at) ORDER BY date ASC
  `);

  const agentPerf = await db.execute(sql`
    SELECT a.id as agent_id, a.name as agent_name, count(c.id)::int as total_calls,
      coalesce(avg(c.duration_seconds), 0)::int as avg_duration
    FROM agents a LEFT JOIN call_sessions c ON c.agent_id = a.id AND c.user_id = ${user.id}
    WHERE a.user_id = ${user.id} GROUP BY a.id, a.name
  `);

  const totalOutcomes = (outcomes.rows as any[]).reduce((sum, r) => sum + (r.count || 0), 0);

  res.json({
    dailyCalls: (dailyData.rows as any[]).map(r => ({ date: r.date, calls: r.calls, duration: r.duration })),
    outcomeDistribution: (outcomes.rows as any[]).map(r => ({ outcome: r.outcome, count: r.count, percentage: totalOutcomes ? Math.round((r.count / totalOutcomes) * 100) : 0 })),
    sentimentBreakdown: (sentimentData.rows as any[]).map(r => ({ date: r.date, positive: r.positive, neutral: r.neutral, negative: r.negative })),
    agentPerformance: (agentPerf.rows as any[]).map(r => ({ agentId: r.agent_id, agentName: r.agent_name, totalCalls: r.total_calls, successRate: 0, avgDuration: r.avg_duration })),
  });
});

router.get("/credits", async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select({ aiCredits: usersTable.aiCredits }).from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [{ consumed }] = await db.select({ consumed: sql<number>`coalesce(sum(amount), 0)::float` }).from(creditTransactionsTable).where(and(eq(creditTransactionsTable.userId, user.id), sql`type = 'USAGE'`, gte(creditTransactionsTable.createdAt, monthStart)));

  const dailyUsage = await db.execute(sql`
    SELECT DATE(created_at) as date, sum(amount)::float as credits
    FROM credit_transactions WHERE user_id = ${user.id} AND type = 'USAGE'
    AND created_at >= NOW() - INTERVAL '30 days'
    GROUP BY DATE(created_at) ORDER BY date ASC
  `);

  res.json({
    balance: usr?.aiCredits || 0,
    consumed: consumed || 0,
    dailyUsage: (dailyUsage.rows as any[]).map(r => ({ date: r.date, credits: parseFloat(r.credits) })),
  });
});

export default router;
