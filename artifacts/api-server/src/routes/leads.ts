import { Router } from "express";
import { db, leadsTable, campaignsTable, callSessionsTable, agentsTable, usersTable, leadListsTable } from "@workspace/db";
import { eq, and, ilike, desc, inArray, sql, isNull } from "drizzle-orm";
import twilio from "twilio";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const { status, campaignId, listId, search, page = "1", limit = "100" } = req.query as Record<string, string>;
  const pageNum = Math.max(1, parseInt(page));
  const limitNum = Math.min(500, Math.max(1, parseInt(limit)));
  const offset = (pageNum - 1) * limitNum;

  const conditions: any[] = [eq(leadsTable.userId, user.id)];
  if (status) conditions.push(eq(leadsTable.status, status as any));
  if (campaignId) conditions.push(eq(leadsTable.campaignId, campaignId));
  if (listId === "unassigned") {
    conditions.push(isNull(leadsTable.listId));
  } else if (listId) {
    conditions.push(eq(leadsTable.listId, listId));
  }
  if (search) conditions.push(ilike(leadsTable.name, `%${search}%`));

  const [leadsResult, countResult] = await Promise.all([
    db.select().from(leadsTable).where(and(...conditions)).orderBy(desc(leadsTable.createdAt)).limit(limitNum).offset(offset),
    db.select({ total: sql<number>`count(*)::int` }).from(leadsTable).where(and(...conditions)),
  ]);

  const total = countResult[0]?.total ?? 0;

  res.json({
    leads: leadsResult.map((l: any) => ({ ...l, createdAt: l.createdAt.toISOString() })),
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.ceil(total / limitNum),
  });
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  const { name, phone, email, campaignId, listId, metadata } = req.body;
  if (!name || !phone) { res.status(400).json({ error: "Name and phone required" }); return; }
  const [lead] = await db.insert(leadsTable).values({ userId: user.id, name, phone, email, campaignId, listId: listId || null, metadata, status: "PENDING" }).returning();
  res.status(201).json({ ...lead, createdAt: lead.createdAt.toISOString() });
});

router.post("/import", async (req, res) => {
  const user = (req as any).user;
  const { leads, campaignId, listId } = req.body;
  if (!leads || !Array.isArray(leads)) { res.status(400).json({ error: "Leads array required" }); return; }

  const values = leads
    .filter((lead: any) => lead.name && lead.phone)
    .map((lead: any) => ({
      userId: user.id,
      name: lead.name,
      phone: lead.phone,
      email: lead.email || null,
      campaignId: campaignId || lead.campaignId || null,
      listId: listId || lead.listId || null,
      metadata: lead.metadata || null,
      status: "PENDING" as const,
    }));

  let imported = 0;
  let failed = 0;

  if (values.length > 0) {
    const batchSize = 100;
    for (let i = 0; i < values.length; i += batchSize) {
      try {
        await db.insert(leadsTable).values(values.slice(i, i + batchSize));
        imported += Math.min(batchSize, values.length - i);
      } catch {
        failed += Math.min(batchSize, values.length - i);
      }
    }
  }

  res.json({ imported, failed, total: leads.length });
});

router.post("/bulk", async (req, res) => {
  const user = (req as any).user;
  const { ids, action, campaignId, listId } = req.body;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: "ids array required" }); return;
  }
  if (!action) { res.status(400).json({ error: "action required (delete|assign|dnc|reset|move-list)" }); return; }

  const ownedLeads = await db.select({ id: leadsTable.id }).from(leadsTable).where(and(inArray(leadsTable.id, ids), eq(leadsTable.userId, user.id)));
  const ownedIds = ownedLeads.map(l => l.id);
  if (ownedIds.length === 0) { res.status(403).json({ error: "No owned leads found" }); return; }

  switch (action) {
    case "delete":
      await db.delete(leadsTable).where(inArray(leadsTable.id, ownedIds));
      res.json({ affected: ownedIds.length, action: "delete" });
      break;
    case "assign":
      if (!campaignId) { res.status(400).json({ error: "campaignId required for assign" }); return; }
      const [campaign] = await db.select().from(campaignsTable).where(and(eq(campaignsTable.id, campaignId), eq(campaignsTable.userId, user.id))).limit(1);
      if (!campaign) { res.status(404).json({ error: "Campaign not found" }); return; }
      await db.update(leadsTable).set({ campaignId, status: "PENDING" }).where(inArray(leadsTable.id, ownedIds));
      res.json({ affected: ownedIds.length, action: "assign", campaignId });
      break;
    case "dnc":
      await db.update(leadsTable).set({ status: "DNC" }).where(inArray(leadsTable.id, ownedIds));
      res.json({ affected: ownedIds.length, action: "dnc" });
      break;
    case "reset":
      await db.update(leadsTable).set({ status: "PENDING" }).where(inArray(leadsTable.id, ownedIds));
      res.json({ affected: ownedIds.length, action: "reset" });
      break;
    case "move-list":
      await db.update(leadsTable).set({ listId: listId || null }).where(inArray(leadsTable.id, ownedIds));
      res.json({ affected: ownedIds.length, action: "move-list", listId });
      break;
    default:
      res.status(400).json({ error: `Unknown action: ${action}` });
  }
});

router.get("/:id", async (req, res) => {
  const user = (req as any).user;
  const [lead] = await db.select().from(leadsTable).where(and(eq(leadsTable.id, req.params.id), eq(leadsTable.userId, user.id))).limit(1);
  if (!lead) { res.status(404).json({ error: "Not found" }); return; }

  const calls = await db.select({
    id: callSessionsTable.id,
    status: callSessionsTable.status,
    direction: callSessionsTable.direction,
    durationSeconds: callSessionsTable.durationSeconds,
    outcome: callSessionsTable.outcome,
    sentiment: callSessionsTable.sentiment,
    summary: callSessionsTable.summary,
    recordingUrl: callSessionsTable.recordingUrl,
    createdAt: callSessionsTable.createdAt,
    agentId: callSessionsTable.agentId,
  }).from(callSessionsTable)
    .where(eq(callSessionsTable.leadId, lead.id))
    .orderBy(desc(callSessionsTable.createdAt))
    .limit(50);

  res.json({
    ...lead,
    createdAt: lead.createdAt.toISOString(),
    calls: calls.map(c => ({ ...c, createdAt: c.createdAt.toISOString() })),
  });
});

router.post("/:id/call", async (req, res) => {
  const user = (req as any).user;
  const { agentId } = req.body;
  if (!agentId) { res.status(400).json({ error: "agentId required" }); return; }

  const [lead] = await db.select().from(leadsTable).where(and(eq(leadsTable.id, req.params.id), eq(leadsTable.userId, user.id))).limit(1);
  if (!lead) { res.status(404).json({ error: "Lead not found" }); return; }

  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr?.twilioAccountSid || !usr?.twilioAuthToken || !usr?.twilioPhoneNumber) {
    res.status(400).json({ error: "Twilio credentials not configured in Settings" }); return;
  }

  const [agent] = await db.select().from(agentsTable).where(and(eq(agentsTable.id, agentId), eq(agentsTable.userId, user.id))).limit(1);
  if (!agent) { res.status(404).json({ error: "Agent not found" }); return; }

  const twilioClient = twilio(usr.twilioAccountSid, usr.twilioAuthToken);
  const baseUrl = process.env.PUBLIC_URL || `https://${process.env.REPLIT_DEV_DOMAIN}`;

  try {
    const call = await twilioClient.calls.create({
      to: lead.phone,
      from: usr.twilioPhoneNumber,
      url: `${baseUrl}/api/voice/outbound?agentId=${agent.id}&leadId=${lead.id}&userId=${user.id}`,
      statusCallback: `${baseUrl}/api/voice/status`,
      statusCallbackMethod: "POST",
      record: true,
      recordingStatusCallback: `${baseUrl}/api/voice/recording`,
    });

    const [session] = await db.insert(callSessionsTable).values({
      userId: user.id,
      agentId: agent.id,
      leadId: lead.id,
      twilioCallSid: call.sid,
      direction: "OUTBOUND",
      status: "INITIATED",
      startedAt: new Date(),
    }).returning();

    await db.update(leadsTable).set({ status: "CALLED", lastCalledAt: new Date() }).where(eq(leadsTable.id, lead.id));
    res.json({ callSid: call.sid, sessionId: session.id, status: "INITIATED" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  const { name, phone, email, campaignId, listId, status, metadata } = req.body;
  const [lead] = await db.update(leadsTable).set({ name, phone, email, campaignId, listId: listId || null, status, metadata }).where(and(eq(leadsTable.id, req.params.id), eq(leadsTable.userId, user.id))).returning();
  if (!lead) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ ...lead, createdAt: lead.createdAt.toISOString() });
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  await db.delete(leadsTable).where(and(eq(leadsTable.id, req.params.id), eq(leadsTable.userId, user.id)));
  res.status(204).send();
});

export default router;
