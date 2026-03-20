import { pgTable, text, timestamp, integer, pgEnum, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { leadListsTable } from "./lead-lists";

export const leadStatusEnum = pgEnum("lead_status", ["PENDING", "CALLED", "COMPLETED", "FAILED", "DNC", "NO_ANSWER", "CALLBACK"]);

export const leadsTable = pgTable("leads", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  listId: text("list_id").references(() => leadListsTable.id, { onDelete: "set null" }),
  campaignId: text("campaign_id"),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  metadata: jsonb("metadata"),
  status: leadStatusEnum("status").notNull().default("PENDING"),
  retryCount: integer("retry_count").notNull().default(0),
  lastCalledAt: timestamp("last_called_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertLeadSchema = createInsertSchema(leadsTable).omit({ id: true, createdAt: true });
export type InsertLead = z.infer<typeof insertLeadSchema>;
export type Lead = typeof leadsTable.$inferSelect;
