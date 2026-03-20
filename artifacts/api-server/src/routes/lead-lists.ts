import { Router } from "express";
import { db, leadListsTable, leadsTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";

const router = Router();
router.use(requireAuth as any);

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const lists = await db
    .select({
      id: leadListsTable.id,
      name: leadListsTable.name,
      description: leadListsTable.description,
      color: leadListsTable.color,
      createdAt: leadListsTable.createdAt,
      updatedAt: leadListsTable.updatedAt,
      contactCount: sql<number>`(SELECT COUNT(*)::int FROM leads WHERE leads.list_id = lead_lists.id)`,
    })
    .from(leadListsTable)
    .where(eq(leadListsTable.userId, user.id))
    .orderBy(desc(leadListsTable.createdAt));

  res.json(lists.map(l => ({ ...l, createdAt: l.createdAt.toISOString(), updatedAt: l.updatedAt.toISOString() })));
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  const { name, description, color } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Name is required" }); return; }

  const [list] = await db.insert(leadListsTable).values({
    userId: user.id,
    name: name.trim(),
    description: description?.trim() || null,
    color: color || "#6366f1",
  }).returning();

  res.status(201).json({ ...list, createdAt: list.createdAt.toISOString(), updatedAt: list.updatedAt.toISOString() });
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  const { name, description, color } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Name is required" }); return; }

  const [list] = await db.update(leadListsTable)
    .set({ name: name.trim(), description: description?.trim() || null, color: color || "#6366f1", updatedAt: new Date() })
    .where(and(eq(leadListsTable.id, req.params.id), eq(leadListsTable.userId, user.id)))
    .returning();

  if (!list) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ ...list, createdAt: list.createdAt.toISOString(), updatedAt: list.updatedAt.toISOString() });
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  await db.delete(leadListsTable).where(and(eq(leadListsTable.id, req.params.id), eq(leadListsTable.userId, user.id)));
  res.status(204).send();
});

export default router;
