import { Router } from "express";
import { db, callSessionsTable, transcriptTurnsTable, agentsTable, leadsTable } from "@workspace/db";
import { eq, and, desc, sql, gte, lte } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

async function formatCall(call: any) {
  const [agent] = await db.select({ name: agentsTable.name }).from(agentsTable).where(eq(agentsTable.id, call.agentId)).limit(1);
  let leadName = null;
  let leadPhone = null;
  if (call.leadId) {
    const [lead] = await db.select({ name: leadsTable.name, phone: leadsTable.phone }).from(leadsTable).where(eq(leadsTable.id, call.leadId)).limit(1);
    leadName = lead?.name || null;
    leadPhone = lead?.phone || null;
  }
  const transcript = await db.select().from(transcriptTurnsTable).where(eq(transcriptTurnsTable.callSessionId, call.id)).orderBy(transcriptTurnsTable.timestamp);
  return {
    ...call,
    agentName: agent?.name || null,
    leadName,
    leadPhone,
    transcript: transcript.map(t => ({ ...t, timestamp: t.timestamp.toISOString() })),
    startedAt: call.startedAt?.toISOString() || null,
    endedAt: call.endedAt?.toISOString() || null,
    createdAt: call.createdAt.toISOString(),
  };
}

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const { agentId, campaignId, status, outcome, dateFrom, dateTo, page = "1", limit = "20" } = req.query as Record<string, string>;
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const offset = (pageNum - 1) * limitNum;

  let conditions = [eq(callSessionsTable.userId, user.id)];
  if (agentId) conditions.push(eq(callSessionsTable.agentId, agentId));
  if (campaignId) conditions.push(eq(callSessionsTable.campaignId, campaignId));
  if (status) conditions.push(eq(callSessionsTable.status, status as any));
  if (outcome) conditions.push(eq(callSessionsTable.outcome, outcome));
  if (dateFrom) conditions.push(gte(callSessionsTable.createdAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(callSessionsTable.createdAt, new Date(dateTo)));

  const calls = await db.select().from(callSessionsTable).where(and(...conditions)).orderBy(desc(callSessionsTable.createdAt)).limit(limitNum).offset(offset);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(callSessionsTable).where(and(...conditions));

  const formatted = await Promise.all(calls.map(formatCall));
  res.json({ calls: formatted, total, page: pageNum, limit: limitNum });
});

router.get("/:id", async (req, res) => {
  const user = (req as any).user;
  const [call] = await db.select().from(callSessionsTable).where(and(eq(callSessionsTable.id, req.params.id), eq(callSessionsTable.userId, user.id))).limit(1);
  if (!call) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCall(call));
});

router.post("/:id/notes", async (req, res) => {
  const user = (req as any).user;
  const { notes } = req.body;
  const [call] = await db.update(callSessionsTable).set({ notes }).where(and(eq(callSessionsTable.id, req.params.id), eq(callSessionsTable.userId, user.id))).returning();
  if (!call) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCall(call));
});

export default router;
