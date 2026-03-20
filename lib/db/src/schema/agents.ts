import { pgTable, text, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const agentsTable = pgTable("agents", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  systemPrompt: text("system_prompt").notNull().default(""),
  voice: text("voice").notNull().default("rachel"),
  language: text("language").notNull().default("en"),
  sttProvider: text("stt_provider").notNull().default("deepgram"),
  llmModel: text("llm_model").notNull().default("gpt-4o"),
  ttsProvider: text("tts_provider").notNull().default("elevenlabs"),
  greetingMessage: text("greeting_message").notNull().default("Hello, how can I help you today?"),
  maxCallDuration: integer("max_call_duration").notNull().default(300),
  transferNumber: text("transfer_number"),
  transferKeywords: text("transfer_keywords"),
  knowledgeBaseId: text("knowledge_base_id"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertAgentSchema = createInsertSchema(agentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agentsTable.$inferSelect;
