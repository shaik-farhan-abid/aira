import { pgTable, text, timestamp, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { agentsTable } from "./agents";

export const campaignStatusEnum = pgEnum("campaign_status", ["DRAFT", "SCHEDULED", "RUNNING", "PAUSED", "COMPLETED"]);

export const campaignsTable = pgTable("campaigns", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  agentId: text("agent_id").notNull().references(() => agentsTable.id),
  name: text("name").notNull(),
  description: text("description"),
  status: campaignStatusEnum("status").notNull().default("DRAFT"),
  scheduledAt: timestamp("scheduled_at"),
  timezone: text("timezone").notNull().default("UTC"),
  maxConcurrentCalls: integer("max_concurrent_calls").notNull().default(1),
  callsPerMinute: integer("calls_per_minute").notNull().default(1),
  maxRetries: integer("max_retries").notNull().default(2),
  retryDelaySecs: integer("retry_delay_secs").notNull().default(300),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertCampaignSchema = createInsertSchema(campaignsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertCampaign = z.infer<typeof insertCampaignSchema>;
export type Campaign = typeof campaignsTable.$inferSelect;
