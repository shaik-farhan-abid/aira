import { pgTable, text, timestamp, real, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const planEnum = pgEnum("plan", ["FREE", "STARTER", "GROWTH", "ENTERPRISE"]);

export const usersTable = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  image: text("image"),
  passwordHash: text("password_hash"),
  plan: planEnum("plan").notNull().default("FREE"),
  aiCredits: real("ai_credits").notNull().default(100),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  deepgramApiKey: text("deepgram_api_key"),
  openaiApiKey: text("openai_api_key"),
  elevenLabsApiKey: text("eleven_labs_api_key"),
  twilioAccountSid: text("twilio_account_sid"),
  twilioAuthToken: text("twilio_auth_token"),
  twilioPhoneNumber: text("twilio_phone_number"),
  livekitUrl: text("livekit_url"),
  livekitApiKey: text("livekit_api_key"),
  livekitApiSecret: text("livekit_api_secret"),
  r2AccountId: text("r2_account_id"),
  r2AccessKeyId: text("r2_access_key_id"),
  r2SecretAccessKey: text("r2_secret_access_key"),
  r2BucketName: text("r2_bucket_name"),
  webhookUrl: text("webhook_url"),
  webhookSecret: text("webhook_secret"),
  webhookEvents: text("webhook_events"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
