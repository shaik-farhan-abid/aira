import { db, campaignsTable, leadsTable, callSessionsTable, usersTable, agentsTable } from "@workspace/db";
import { eq, and, sql, lte } from "drizzle-orm";
import twilio from "twilio";
import { sseManager } from "./sse.js";

let schedulerRunning = false;

async function processRunningCampaigns() {
  try {
    const running = await db.select().from(campaignsTable).where(eq(campaignsTable.status, "RUNNING"));
    for (const campaign of running) {
      await processCampaign(campaign);
    }
  } catch (err) {
    console.error("[scheduler] Error:", err);
  }
}

async function processCampaign(campaign: typeof campaignsTable.$inferSelect) {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, campaign.userId)).limit(1);
  if (!user || !user.twilioAccountSid || !user.twilioAuthToken || !user.twilioPhoneNumber) return;

  const [{ active }] = await db.select({ active: sql<number>`count(*)::int` })
    .from(callSessionsTable)
    .where(and(eq(callSessionsTable.campaignId, campaign.id), sql`status IN ('INITIATED','RINGING','IN_PROGRESS')`));

  if (active >= campaign.maxConcurrentCalls) return;

  const slots = campaign.maxConcurrentCalls - active;
  const maxRetries = campaign.maxRetries ?? 2;
  const retryDelaySecs = campaign.retryDelaySecs ?? 300;
  const retryAfter = new Date(Date.now() - retryDelaySecs * 1000);

  // Get PENDING leads + FAILED/NO_ANSWER leads eligible for retry
  const pendingLeads = await db.select().from(leadsTable)
    .where(and(
      eq(leadsTable.campaignId, campaign.id),
      eq(leadsTable.status, "PENDING")
    ))
    .limit(slots);

  const retryLeads = pendingLeads.length < slots
    ? await db.select().from(leadsTable)
        .where(and(
          eq(leadsTable.campaignId, campaign.id),
          sql`status IN ('FAILED', 'NO_ANSWER')`,
          sql`retry_count < ${maxRetries}`,
          sql`(last_called_at IS NULL OR last_called_at < ${retryAfter.toISOString()})`
        ))
        .limit(slots - pendingLeads.length)
    : [];

  const toCall = [...pendingLeads, ...retryLeads];

  if (toCall.length === 0) {
    // Check if all leads are done
    const [{ remaining }] = await db.select({ remaining: sql<number>`count(*)::int` })
      .from(leadsTable)
      .where(and(
        eq(leadsTable.campaignId, campaign.id),
        sql`status IN ('PENDING', 'CALLED', 'CALLBACK')`
      ));
    const [{ retryable }] = await db.select({ retryable: sql<number>`count(*)::int` })
      .from(leadsTable)
      .where(and(
        eq(leadsTable.campaignId, campaign.id),
        sql`status IN ('FAILED', 'NO_ANSWER')`,
        sql`retry_count < ${maxRetries}`
      ));

    if (remaining === 0 && retryable === 0 && active === 0) {
      await db.update(campaignsTable).set({ status: "COMPLETED", updatedAt: new Date() }).where(eq(campaignsTable.id, campaign.id));
      sseManager.broadcast(`campaign:${campaign.id}`, "status", { status: "COMPLETED" });
    }
    return;
  }

  const [agent] = await db.select().from(agentsTable).where(eq(agentsTable.id, campaign.agentId)).limit(1);
  if (!agent) return;

  const twilioClient = twilio(user.twilioAccountSid, user.twilioAuthToken);
  const baseUrl = process.env.PUBLIC_URL || `https://${process.env.REPLIT_DEV_DOMAIN}`;

  for (const lead of toCall) {
    try {
      const call = await twilioClient.calls.create({
        to: lead.phone,
        from: user.twilioPhoneNumber,
        url: `${baseUrl}/api/voice/outbound?agentId=${agent.id}&leadId=${lead.id}&userId=${user.id}`,
        statusCallback: `${baseUrl}/api/voice/status`,
        statusCallbackMethod: "POST",
        statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
        record: true,
        recordingStatusCallback: `${baseUrl}/api/voice/recording`,
        machineDetection: "Enable",
      });

      const [session] = await db.insert(callSessionsTable).values({
        userId: user.id,
        agentId: agent.id,
        leadId: lead.id,
        campaignId: campaign.id,
        twilioCallSid: call.sid,
        direction: "OUTBOUND",
        status: "INITIATED",
      }).returning();

      await db.update(leadsTable).set({
        status: "CALLED",
        lastCalledAt: new Date(),
        retryCount: (lead.retryCount || 0) + (lead.status !== "PENDING" ? 1 : 0),
      }).where(eq(leadsTable.id, lead.id));

      sseManager.broadcast(`campaign:${campaign.id}`, "call_initiated", {
        callId: session.id,
        leadName: lead.name,
        leadPhone: lead.phone,
        status: "INITIATED",
        isRetry: lead.status !== "PENDING",
      });

      console.log(`[scheduler] Initiated call to ${lead.phone} for campaign ${campaign.id}${lead.status !== "PENDING" ? " (retry)" : ""}`);
    } catch (err: any) {
      console.error(`[scheduler] Failed to call ${lead.phone}:`, err.message);
      await db.update(leadsTable).set({
        status: "FAILED",
        retryCount: sql`retry_count + 1`,
        lastCalledAt: new Date(),
      }).where(eq(leadsTable.id, lead.id));
    }
  }

  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(leadsTable).where(eq(leadsTable.campaignId, campaign.id));
  const [{ called }] = await db.select({ called: sql<number>`count(*)::int` }).from(leadsTable).where(and(eq(leadsTable.campaignId, campaign.id), sql`status != 'PENDING'`));
  sseManager.broadcast(`campaign:${campaign.id}`, "progress", { total, called });
}

export function startScheduler() {
  if (schedulerRunning) return;
  schedulerRunning = true;
  console.log("[scheduler] Campaign scheduler started (30s interval)");
  setInterval(processRunningCampaigns, 30000);
  setTimeout(processRunningCampaigns, 2000);
}
