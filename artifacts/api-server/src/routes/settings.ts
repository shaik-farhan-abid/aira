import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, formatUser } from "../lib/auth.js";
import axios from "axios";

const router = Router();
router.use(requireAuth as any);

function maskKey(key: string | null | undefined): string | null {
  if (!key) return null;
  if (key.length <= 8) return "****";
  return key.slice(0, 4) + "****" + key.slice(-4);
}

router.get("/profile", async (req, res) => {
  const user = (req as any).user;
  res.json(formatUser(user));
});

router.put("/profile", async (req, res) => {
  const user = (req as any).user;
  const { name, email, image } = req.body;
  const updateData: Record<string, any> = { name, email };
  if (image !== undefined) updateData.image = image;
  const [updated] = await db.update(usersTable).set(updateData).where(eq(usersTable.id, user.id)).returning();
  res.json(formatUser(updated));
});

router.get("/api-keys", async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  res.json({
    deepgramApiKey: maskKey(usr?.deepgramApiKey),
    openaiApiKey: maskKey(usr?.openaiApiKey),
    elevenLabsApiKey: maskKey(usr?.elevenLabsApiKey),
    twilioAccountSid: maskKey(usr?.twilioAccountSid),
    twilioAuthToken: maskKey(usr?.twilioAuthToken),
    twilioPhoneNumber: usr?.twilioPhoneNumber || null,
    livekitUrl: usr?.livekitUrl || null,
    livekitApiKey: maskKey(usr?.livekitApiKey),
    livekitApiSecret: maskKey(usr?.livekitApiSecret),
    r2AccountId: usr?.r2AccountId || null,
    r2AccessKeyId: maskKey(usr?.r2AccessKeyId),
    r2SecretAccessKey: maskKey(usr?.r2SecretAccessKey),
    r2BucketName: usr?.r2BucketName || null,
    webhookUrl: usr?.webhookUrl || null,
    webhookSecret: usr?.webhookSecret || null,
    webhookEvents: usr?.webhookEvents || "call.completed,campaign.completed",
  });
});

router.put("/api-keys", async (req, res) => {
  const user = (req as any).user;
  const allowed = [
    "deepgramApiKey","openaiApiKey","elevenLabsApiKey",
    "twilioAccountSid","twilioAuthToken","twilioPhoneNumber",
    "livekitUrl","livekitApiKey","livekitApiSecret",
    "r2AccountId","r2AccessKeyId","r2SecretAccessKey","r2BucketName",
    "webhookUrl","webhookSecret","webhookEvents",
  ];
  const updates: Record<string, any> = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      const val = typeof req.body[key] === "string" ? req.body[key].trim() : req.body[key];
      // Skip masked values (e.g. "AC12****5678") — they are display-only and must not overwrite real keys
      if (typeof val === "string" && val.includes("****")) continue;
      // Skip empty strings for sensitive key fields to avoid wiping them accidentally
      const sensitiveKeys = ["deepgramApiKey","openaiApiKey","elevenLabsApiKey","twilioAccountSid","twilioAuthToken","livekitApiKey","livekitApiSecret","r2AccessKeyId","r2SecretAccessKey","webhookSecret"];
      if (sensitiveKeys.includes(key) && val === "") continue;
      updates[key] = val;
    }
  }
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, user.id)).returning();
  res.json({
    deepgramApiKey: maskKey(updated?.deepgramApiKey),
    openaiApiKey: maskKey(updated?.openaiApiKey),
    elevenLabsApiKey: maskKey(updated?.elevenLabsApiKey),
    twilioAccountSid: maskKey(updated?.twilioAccountSid),
    twilioAuthToken: maskKey(updated?.twilioAuthToken),
    twilioPhoneNumber: updated?.twilioPhoneNumber || null,
    livekitUrl: updated?.livekitUrl || null,
    livekitApiKey: maskKey(updated?.livekitApiKey),
    livekitApiSecret: maskKey(updated?.livekitApiSecret),
    r2AccountId: updated?.r2AccountId || null,
    r2AccessKeyId: maskKey(updated?.r2AccessKeyId),
    r2SecretAccessKey: maskKey(updated?.r2SecretAccessKey),
    r2BucketName: updated?.r2BucketName || null,
    webhookUrl: updated?.webhookUrl || null,
    webhookSecret: updated?.webhookSecret || null,
    webhookEvents: updated?.webhookEvents || "call.completed,campaign.completed",
  });
});

// API key test endpoints
router.post("/test-key", async (req, res) => {
  const user = (req as any).user;
  const { service } = req.body;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr) { res.status(404).json({ error: "User not found" }); return; }

  try {
    if (service === "deepgram") {
      if (!usr.deepgramApiKey) { res.json({ ok: false, message: "No Deepgram API key configured" }); return; }
      const r = await axios.get("https://api.deepgram.com/v1/projects", { headers: { Authorization: `Token ${usr.deepgramApiKey}` }, timeout: 5000 });
      res.json({ ok: r.status === 200, message: r.status === 200 ? "Deepgram connected ✓" : "Invalid key" });
    } else if (service === "openai") {
      if (!usr.openaiApiKey) { res.json({ ok: false, message: "No OpenAI API key configured" }); return; }
      const r = await axios.get("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${usr.openaiApiKey}` }, timeout: 5000 });
      res.json({ ok: r.status === 200, message: r.status === 200 ? "OpenAI connected ✓" : "Invalid key" });
    } else if (service === "elevenlabs") {
      if (!usr.elevenLabsApiKey) { res.json({ ok: false, message: "No ElevenLabs API key configured" }); return; }
      const r = await axios.get("https://api.elevenlabs.io/v1/user", { headers: { "xi-api-key": usr.elevenLabsApiKey }, timeout: 5000 });
      res.json({ ok: r.status === 200, message: r.status === 200 ? "ElevenLabs connected ✓" : "Invalid key" });
    } else if (service === "twilio") {
      if (!usr.twilioAccountSid || !usr.twilioAuthToken) { res.json({ ok: false, message: "Twilio credentials missing" }); return; }
      const r = await axios.get(`https://api.twilio.com/2010-04-01/Accounts/${usr.twilioAccountSid}.json`,
        { auth: { username: usr.twilioAccountSid, password: usr.twilioAuthToken }, timeout: 5000 });
      res.json({ ok: r.status === 200, message: r.status === 200 ? "Twilio connected ✓" : "Invalid credentials" });
    } else if (service === "livekit") {
      if (!usr.livekitUrl || !usr.livekitApiKey) { res.json({ ok: false, message: "LiveKit URL or API key missing" }); return; }
      res.json({ ok: true, message: "LiveKit credentials saved (connectivity test requires WebSocket)" });
    } else if (service === "r2") {
      if (!usr.r2AccountId || !usr.r2AccessKeyId || !usr.r2SecretAccessKey || !usr.r2BucketName) {
        res.json({ ok: false, message: "All R2 fields are required" }); return;
      }
      const { S3Client, HeadBucketCommand } = await import("@aws-sdk/client-s3");
      const client = new S3Client({
        region: "auto",
        endpoint: `https://${usr.r2AccountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: usr.r2AccessKeyId, secretAccessKey: usr.r2SecretAccessKey },
      });
      try {
        await client.send(new HeadBucketCommand({ Bucket: usr.r2BucketName }));
        res.json({ ok: true, message: "Cloudflare R2 connected ✓" });
      } catch (e: any) {
        res.json({ ok: false, message: `R2 error: ${e.message}` });
      }
    } else if (service === "webhook") {
      if (!usr.webhookUrl) { res.json({ ok: false, message: "No webhook URL configured" }); return; }
      const r = await axios.post(usr.webhookUrl, { event: "test", message: "Webhook test from Voice AI Platform" },
        { timeout: 5000, headers: { "Content-Type": "application/json", ...(usr.webhookSecret ? { "X-Webhook-Secret": usr.webhookSecret } : {}) } });
      res.json({ ok: r.status < 300, message: r.status < 300 ? `Webhook responded ${r.status} ✓` : `Webhook returned ${r.status}` });
    } else {
      res.status(400).json({ error: "Unknown service" });
    }
  } catch (err: any) {
    res.json({ ok: false, message: err.response?.data?.message || err.message || "Connection failed" });
  }
});

export default router;
