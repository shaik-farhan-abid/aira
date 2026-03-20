import { pgTable, text, timestamp, integer, real, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { agentsTable } from "./agents";

export const callDirectionEnum = pgEnum("call_direction", ["INBOUND", "OUTBOUND"]);
export const callStatusEnum = pgEnum("call_status", ["INITIATED", "RINGING", "IN_PROGRESS", "COMPLETED", "FAILED", "NO_ANSWER"]);
export const speakerEnum = pgEnum("speaker", ["AGENT", "CALLER"]);
export const transactionTypeEnum = pgEnum("transaction_type", ["PURCHASE", "USAGE", "REFUND", "BONUS"]);

export const callSessionsTable = pgTable("call_sessions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  agentId: text("agent_id").notNull().references(() => agentsTable.id),
  leadId: text("lead_id"),
  campaignId: text("campaign_id"),
  twilioCallSid: text("twilio_call_sid"),
  direction: callDirectionEnum("direction").notNull().default("OUTBOUND"),
  status: callStatusEnum("status").notNull().default("INITIATED"),
  startedAt: timestamp("started_at"),
  endedAt: timestamp("ended_at"),
  durationSeconds: integer("duration_seconds"),
  creditsUsed: real("credits_used"),
  recordingUrl: text("recording_url"),
  recordingDuration: integer("recording_duration"),
  sentiment: text("sentiment"),
  sentimentScore: real("sentiment_score"),
  outcome: text("outcome"),
  summary: text("summary"),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const transcriptTurnsTable = pgTable("transcript_turns", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  callSessionId: text("call_session_id").notNull().references(() => callSessionsTable.id, { onDelete: "cascade" }),
  speaker: speakerEnum("speaker").notNull(),
  text: text("text").notNull(),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
  confidence: real("confidence"),
});

export const creditTransactionsTable = pgTable("credit_transactions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  type: transactionTypeEnum("type").notNull(),
  amount: real("amount").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertCallSessionSchema = createInsertSchema(callSessionsTable).omit({ id: true, createdAt: true });
export const insertTranscriptTurnSchema = createInsertSchema(transcriptTurnsTable).omit({ id: true });
export const insertCreditTransactionSchema = createInsertSchema(creditTransactionsTable).omit({ id: true, createdAt: true });

export type InsertCallSession = z.infer<typeof insertCallSessionSchema>;
export type InsertTranscriptTurn = z.infer<typeof insertTranscriptTurnSchema>;
export type InsertCreditTransaction = z.infer<typeof insertCreditTransactionSchema>;
export type CallSession = typeof callSessionsTable.$inferSelect;
export type TranscriptTurn = typeof transcriptTurnsTable.$inferSelect;
export type CreditTransaction = typeof creditTransactionsTable.$inferSelect;
