import { pgTable, text, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const leadListsTable = pgTable("lead_lists", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").default("#6366f1"),
  contactCount: integer("contact_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertLeadListSchema = createInsertSchema(leadListsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertLeadList = z.infer<typeof insertLeadListSchema>;
export type LeadList = typeof leadListsTable.$inferSelect;
