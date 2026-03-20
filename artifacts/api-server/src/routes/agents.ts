import { Router } from "express";
import { db, agentsTable, callSessionsTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const agents = await db.select().from(agentsTable).where(eq(agentsTable.userId, user.id)).orderBy(desc(agentsTable.createdAt));

  const agentsWithStats = await Promise.all(agents.map(async (agent) => {
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(callSessionsTable).where(eq(callSessionsTable.agentId, agent.id));
    const [lastCall] = await db.select({ createdAt: callSessionsTable.createdAt }).from(callSessionsTable).where(eq(callSessionsTable.agentId, agent.id)).orderBy(desc(callSessionsTable.createdAt)).limit(1);
    return {
      ...agent,
      callCount: count || 0,
      lastUsed: lastCall?.createdAt?.toISOString() || null,
      createdAt: agent.createdAt.toISOString(),
      updatedAt: agent.updatedAt.toISOString(),
    };
  }));

  res.json(agentsWithStats);
});

router.get("/:id", async (req, res) => {
  const user = (req as any).user;
  const [agent] = await db.select().from(agentsTable).where(and(eq(agentsTable.id, req.params.id), eq(agentsTable.userId, user.id))).limit(1);
  if (!agent) { res.status(404).json({ error: "Not found" }); return; }

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(callSessionsTable).where(eq(callSessionsTable.agentId, agent.id));
  res.json({ ...agent, callCount: count || 0, lastUsed: null, createdAt: agent.createdAt.toISOString(), updatedAt: agent.updatedAt.toISOString() });
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  const { name, description, systemPrompt, voice, language, sttProvider, llmModel, ttsProvider, greetingMessage, maxCallDuration, transferNumber, transferKeywords, knowledgeBaseId, isActive } = req.body;

  const [agent] = await db.insert(agentsTable).values({
    userId: user.id,
    name,
    description,
    systemPrompt: systemPrompt || "",
    voice: voice || "rachel",
    language: language || "en",
    sttProvider: sttProvider || "deepgram",
    llmModel: llmModel || "gpt-4o",
    ttsProvider: ttsProvider || "elevenlabs",
    greetingMessage: greetingMessage || "Hello, how can I help you?",
    maxCallDuration: maxCallDuration || 300,
    transferNumber,
    transferKeywords: transferKeywords || null,
    knowledgeBaseId: knowledgeBaseId || null,
    isActive: isActive !== undefined ? isActive : true,
  }).returning();

  res.status(201).json({ ...agent, callCount: 0, lastUsed: null, createdAt: agent.createdAt.toISOString(), updatedAt: agent.updatedAt.toISOString() });
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  const { name, description, systemPrompt, voice, language, sttProvider, llmModel, ttsProvider, greetingMessage, maxCallDuration, transferNumber, transferKeywords, knowledgeBaseId, isActive } = req.body;

  const [agent] = await db.update(agentsTable)
    .set({ name, description, systemPrompt, voice, language, sttProvider, llmModel, ttsProvider, greetingMessage, maxCallDuration, transferNumber, transferKeywords: transferKeywords ?? null, knowledgeBaseId: knowledgeBaseId ?? null, isActive, updatedAt: new Date() })
    .where(and(eq(agentsTable.id, req.params.id), eq(agentsTable.userId, user.id)))
    .returning();

  if (!agent) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ ...agent, callCount: 0, lastUsed: null, createdAt: agent.createdAt.toISOString(), updatedAt: agent.updatedAt.toISOString() });
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  await db.delete(agentsTable).where(and(eq(agentsTable.id, req.params.id), eq(agentsTable.userId, user.id)));
  res.status(204).send();
});

export default router;
