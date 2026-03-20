import { Router } from "express";
import { db, campaignsTable, agentsTable, leadsTable } from "@workspace/db";
import { eq, and, desc, sql } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

async function formatCampaign(campaign: any) {
  const [agent] = await db.select({ name: agentsTable.name }).from(agentsTable).where(eq(agentsTable.id, campaign.agentId)).limit(1);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(leadsTable).where(eq(leadsTable.campaignId, campaign.id));
  const [{ called }] = await db.select({ called: sql<number>`count(*)::int` }).from(leadsTable).where(and(eq(leadsTable.campaignId, campaign.id), sql`status != 'PENDING'`));
  return {
    ...campaign,
    agentName: agent?.name || null,
    totalLeads: total || 0,
    calledLeads: called || 0,
    scheduledAt: campaign.scheduledAt?.toISOString() || null,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const campaigns = await db.select().from(campaignsTable).where(eq(campaignsTable.userId, user.id)).orderBy(desc(campaignsTable.createdAt));
  const result = await Promise.all(campaigns.map(formatCampaign));
  res.json(result);
});

router.get("/:id", async (req, res) => {
  const user = (req as any).user;
  const [campaign] = await db.select().from(campaignsTable).where(and(eq(campaignsTable.id, req.params.id), eq(campaignsTable.userId, user.id))).limit(1);
  if (!campaign) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCampaign(campaign));
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  const { agentId, name, description, scheduledAt, timezone, maxConcurrentCalls, callsPerMinute, leadIds } = req.body;
  if (!agentId || !name) { res.status(400).json({ error: "agentId and name required" }); return; }

  const [campaign] = await db.insert(campaignsTable).values({
    userId: user.id, agentId, name, description,
    scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
    timezone: timezone || "UTC",
    maxConcurrentCalls: maxConcurrentCalls || 1,
    callsPerMinute: callsPerMinute || 1,
    status: "DRAFT",
  }).returning();

  if (leadIds?.length) {
    await db.update(leadsTable).set({ campaignId: campaign.id }).where(sql`id = ANY(${leadIds})`);
  }

  res.status(201).json(await formatCampaign(campaign));
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  const { name, description, agentId, scheduledAt, timezone, maxConcurrentCalls, callsPerMinute, status } = req.body;
  const [campaign] = await db.update(campaignsTable)
    .set({ name, description, agentId, scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined, timezone, maxConcurrentCalls, callsPerMinute, status, updatedAt: new Date() })
    .where(and(eq(campaignsTable.id, req.params.id), eq(campaignsTable.userId, user.id)))
    .returning();
  if (!campaign) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCampaign(campaign));
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  await db.delete(campaignsTable).where(and(eq(campaignsTable.id, req.params.id), eq(campaignsTable.userId, user.id)));
  res.status(204).send();
});

router.post("/:id/start", async (req, res) => {
  const user = (req as any).user;
  const [campaign] = await db.update(campaignsTable).set({ status: "RUNNING", updatedAt: new Date() }).where(and(eq(campaignsTable.id, req.params.id), eq(campaignsTable.userId, user.id))).returning();
  if (!campaign) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCampaign(campaign));
});

router.post("/:id/pause", async (req, res) => {
  const user = (req as any).user;
  const [campaign] = await db.update(campaignsTable).set({ status: "PAUSED", updatedAt: new Date() }).where(and(eq(campaignsTable.id, req.params.id), eq(campaignsTable.userId, user.id))).returning();
  if (!campaign) { res.status(404).json({ error: "Not found" }); return; }
  res.json(await formatCampaign(campaign));
});

export default router;
