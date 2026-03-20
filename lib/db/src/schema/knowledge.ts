import { pgTable, text, timestamp, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const fileStatusEnum = pgEnum("file_status", ["PROCESSING", "READY", "FAILED"]);

export const kbPurposeEnum = pgEnum("kb_purpose", [
  "COLD_CALLING",
  "CUSTOMER_SUPPORT",
  "SALES",
  "INVENTORY",
  "ECOMMERCE",
  "APPOINTMENT_BOOKING",
  "DEBT_COLLECTION",
  "LEAD_QUALIFICATION",
  "GENERAL",
  "CUSTOM",
]);

export const knowledgeSourceEnum = pgEnum("knowledge_source", ["FILE", "URL", "TEXT_PASTE"]);

export const knowledgeBasesTable = pgTable("knowledge_bases", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  purpose: kbPurposeEnum("purpose").notNull().default("GENERAL"),
  agendaPrompt: text("agenda_prompt"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const knowledgeFilesTable = pgTable("knowledge_files", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  knowledgeBaseId: text("knowledge_base_id").notNull().references(() => knowledgeBasesTable.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  fileUrl: text("file_url").notNull(),
  fileType: text("file_type").notNull(),
  fileSize: integer("file_size").notNull().default(0),
  status: fileStatusEnum("status").notNull().default("READY"),
  sourceType: knowledgeSourceEnum("source_type").notNull().default("FILE"),
  sourceUrl: text("source_url"),
  extractedText: text("extracted_text"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertKnowledgeBaseSchema = createInsertSchema(knowledgeBasesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertKnowledgeFileSchema = createInsertSchema(knowledgeFilesTable).omit({ id: true, createdAt: true });
export type InsertKnowledgeBase = z.infer<typeof insertKnowledgeBaseSchema>;
export type InsertKnowledgeFile = z.infer<typeof insertKnowledgeFileSchema>;
export type KnowledgeBase = typeof knowledgeBasesTable.$inferSelect;
export type KnowledgeFile = typeof knowledgeFilesTable.$inferSelect;
