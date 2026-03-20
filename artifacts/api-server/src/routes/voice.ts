import { Router } from "express";
import twilio from "twilio";
import axios from "axios";
import { db, callSessionsTable, agentsTable, usersTable, leadsTable, transcriptTurnsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";
import { sseManager } from "../lib/sse.js";
import { AccessToken } from "livekit-server-sdk";

const VoiceResponse = twilio.twiml.VoiceResponse;

const router = Router();

// Generate Twilio access token for browser calls
router.post("/token", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);

  if (!usr?.twilioAccountSid || !usr?.twilioAuthToken) {
    res.status(400).json({ error: "Twilio credentials not configured. Go to Settings → API Keys." });
    return;
  }

  // Need Twilio API key + secret for AccessToken (different from Account SID)
  // For now, return a mock token structure with instructions
  const { agentId } = req.body;
  res.json({
    configured: true,
    accountSid: usr.twilioAccountSid,
    agentId,
    message: "Twilio credentials found. Token generation requires a Twilio API Key (separate from Account SID). Add TWILIO_API_KEY and TWILIO_API_SECRET to your env.",
  });
});

// Twilio webhook — called when outbound call is answered
router.post("/outbound", async (req, res) => {
  const { agentId, leadId, userId } = req.query as Record<string, string>;
  const callSid = req.body?.CallSid || "";
  const twiml = new VoiceResponse();

  console.log(`[voice/outbound] callSid=${callSid} agentId=${agentId} userId=${userId}`);

  const connect = twiml.connect();
  connect.stream({
    url: `wss://${process.env.REPLIT_DEV_DOMAIN}/api/voice/stream?agentId=${agentId}&userId=${userId}&leadId=${leadId || ""}&callSid=${callSid}`,
  });

  res.type("text/xml");
  res.send(twiml.toString());
});

// Twilio call status callback
router.post("/status", async (req, res) => {
  const { CallSid, CallStatus, CallDuration } = req.body;

  try {
    const sessions = await db.select().from(callSessionsTable).where(eq(callSessionsTable.twilioCallSid, CallSid)).limit(1);
    if (sessions.length) {
      const session = sessions[0];
      // DB-safe statuses (must match callStatusEnum)
      const dbStatusMap: Record<string, string> = {
        initiated: "INITIATED",
        ringing: "RINGING",
        "in-progress": "IN_PROGRESS",
        completed: "COMPLETED",
        failed: "FAILED",
        busy: "FAILED",
        "no-answer": "NO_ANSWER",
      };
      // SSE statuses (richer, used for frontend UI only)
      const sseStatusMap: Record<string, string> = {
        initiated: "INITIATED",
        ringing: "RINGING",
        "in-progress": "IN_PROGRESS",
        completed: "COMPLETED",
        failed: "FAILED",
        busy: "BUSY",
        "no-answer": "NO_ANSWER",
      };

      const newDbStatus = dbStatusMap[CallStatus] || session.status;
      const newSseStatus = sseStatusMap[CallStatus] || newDbStatus;

      await db.update(callSessionsTable).set({
        status: newDbStatus as any,
        durationSeconds: CallDuration ? parseInt(CallDuration) : undefined,
        endedAt: ["completed", "failed", "busy", "no-answer"].includes(CallStatus) ? new Date() : undefined,
      }).where(eq(callSessionsTable.id, session.id));

      sseManager.broadcast(`call:${CallSid}`, "status_update", { status: newSseStatus, duration: CallDuration });
      if (session.campaignId) {
        sseManager.broadcast(`campaign:${session.campaignId}`, "call_status", { callId: session.id, status: newDbStatus });
      }
    }
  } catch (err) {
    console.error("[voice/status]", err);
  }

  res.status(200).send("OK");
});

// Hang up an active call via Twilio REST
router.post("/hangup", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const { callSid } = req.body;
  if (!callSid) { res.status(400).json({ error: "callSid required" }); return; }
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr?.twilioAccountSid || !usr?.twilioAuthToken) {
    res.status(400).json({ error: "Twilio not configured" }); return;
  }
  try {
    const client = twilio(usr.twilioAccountSid, usr.twilioAuthToken);
    await client.calls(callSid).update({ status: "completed" });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Transfer an active call to a human agent
router.post("/transfer", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const { callSid, transferTo } = req.body;
  if (!callSid || !transferTo) { res.status(400).json({ error: "callSid and transferTo required" }); return; }
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr?.twilioAccountSid || !usr?.twilioAuthToken) {
    res.status(400).json({ error: "Twilio not configured" }); return;
  }
  try {
    const client = twilio(usr.twilioAccountSid, usr.twilioAuthToken);
    const twiml = new VoiceResponse();
    const dial = twiml.dial();
    dial.number(transferTo);
    await client.calls(callSid).update({ twiml: twiml.toString() });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Initiate an outbound call (from API)
router.post("/initiate", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const { agentId, phone, leadId } = req.body;

  if (!phone || !agentId) { res.status(400).json({ error: "phone and agentId required" }); return; }

  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr?.twilioAccountSid || !usr?.twilioAuthToken || !usr?.twilioPhoneNumber) {
    res.status(400).json({ error: "Twilio credentials not configured in Settings" });
    return;
  }

  const twilioClient = twilio(usr.twilioAccountSid, usr.twilioAuthToken);
  const baseUrl = process.env.PUBLIC_URL || `https://${process.env.REPLIT_DEV_DOMAIN}`;

  try {
    const call = await twilioClient.calls.create({
      to: phone,
      from: usr.twilioPhoneNumber,
      url: `${baseUrl}/api/voice/outbound?agentId=${agentId}&userId=${user.id}${leadId ? `&leadId=${leadId}` : ""}`,
      statusCallback: `${baseUrl}/api/voice/status`,
      statusCallbackMethod: "POST",
      timeout: 90,
    });

    const [session] = await db.insert(callSessionsTable).values({
      userId: user.id,
      agentId,
      leadId: leadId || null,
      twilioCallSid: call.sid,
      direction: "OUTBOUND",
      status: "INITIATED",
      startedAt: new Date(),
    }).returning();

    res.json({ callSid: call.sid, sessionId: session.id, status: "INITIATED" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Simulate a test call (no Twilio required, for demo)
router.post("/simulate", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const { agentId, phone } = req.body;
  if (!agentId) { res.status(400).json({ error: "agentId required" }); return; }

  const [agent] = await db.select().from(agentsTable).where(and(eq(agentsTable.id, agentId), eq(agentsTable.userId, user.id))).limit(1);
  if (!agent) { res.status(404).json({ error: "Agent not found" }); return; }

  const [session] = await db.insert(callSessionsTable).values({
    userId: user.id,
    agentId,
    twilioCallSid: `sim_${Date.now()}`,
    direction: "OUTBOUND",
    status: "IN_PROGRESS",
    startedAt: new Date(),
  }).returning();

  // Simulate a conversation
  const turns = [
    { speaker: "AGENT" as const, text: agent.greetingMessage || "Hello, how can I help you?" },
    { speaker: "CALLER" as const, text: phone ? `This is a test call to ${phone}` : "Hi there, I am testing this agent." },
    { speaker: "AGENT" as const, text: "Thank you for calling. I can see you're testing this agent. Everything looks great! Is there anything specific you'd like to know?" },
    { speaker: "CALLER" as const, text: "No, just testing. Sounds good!" },
    { speaker: "AGENT" as const, text: "Wonderful! Have a great day. Goodbye!" },
  ];

  // Insert transcript turns with delays
  const insertTurns = async () => {
    for (let i = 0; i < turns.length; i++) {
      await new Promise(r => setTimeout(r, 1500 * i));
      const turn = await db.insert(transcriptTurnsTable).values({
        callSessionId: session.id,
        speaker: turns[i].speaker,
        text: turns[i].text,
        timestamp: new Date(),
      }).returning();

      sseManager.broadcast(`call:${session.twilioCallSid}`, "transcript", {
        speaker: turns[i].speaker,
        text: turns[i].text,
        id: turn[0].id,
      });
    }
    // Complete the call
    await db.update(callSessionsTable).set({
      status: "COMPLETED",
      endedAt: new Date(),
      durationSeconds: turns.length * 2,
      outcome: "interested",
      sentiment: "positive",
    }).where(eq(callSessionsTable.id, session.id));

    sseManager.broadcast(`call:${session.twilioCallSid}`, "call_ended", { status: "COMPLETED" });
  };

  // Run async, don't await
  insertTurns().catch(console.error);

  res.json({
    callSid: session.twilioCallSid,
    sessionId: session.id,
    status: "IN_PROGRESS",
    simulated: true,
  });
});

// ElevenLabs voices list (proxy if key configured, else return defaults)
router.get("/voices", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);

  if (usr?.elevenLabsApiKey) {
    try {
      const r = await axios.get("https://api.elevenlabs.io/v1/voices", {
        headers: { "xi-api-key": usr.elevenLabsApiKey },
      });
      res.json({ voices: r.data.voices, source: "elevenlabs" });
      return;
    } catch { /* fall through to defaults */ }
  }

  res.json({ voices: DEFAULT_VOICES, source: "default" });
});

// TTS preview stream
router.post("/preview", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const { voiceId, text = "Hello! I'm your AI voice assistant. How can I help you today?" } = req.body;
  if (!voiceId) { res.status(400).json({ error: "voiceId required" }); return; }

  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  if (!usr?.elevenLabsApiKey) {
    res.status(400).json({ error: "ElevenLabs API key not configured in Settings" });
    return;
  }

  try {
    const response = await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`,
      { text: text.slice(0, 200), model_id: "eleven_turbo_v2" },
      { headers: { "xi-api-key": usr.elevenLabsApiKey, "Content-Type": "application/json", Accept: "audio/mpeg" }, responseType: "stream" }
    );
    res.setHeader("Content-Type", "audio/mpeg");
    response.data.pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: err.response?.data?.detail?.message || "TTS preview failed" });
  }
});

// Twilio recording status callback — stores recording URL on call session
router.post("/recording", async (req, res) => {
  const { CallSid, RecordingUrl, RecordingDuration } = req.body;
  if (CallSid && RecordingUrl) {
    try {
      const mp3Url = RecordingUrl.endsWith(".mp3") ? RecordingUrl : RecordingUrl + ".mp3";
      await db.update(callSessionsTable)
        .set({ recordingUrl: mp3Url, recordingDuration: RecordingDuration ? parseInt(RecordingDuration) : undefined })
        .where(eq(callSessionsTable.twilioCallSid, CallSid));
    } catch (err) { console.error("[voice/recording]", err); }
  }
  res.status(200).send("OK");
});

// LiveKit room token generator
router.post("/livekit-token", requireAuth as any, async (req, res) => {
  const user = (req as any).user;
  const [usr] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);

  if (!usr?.livekitApiKey || !usr?.livekitApiSecret || !usr?.livekitUrl) {
    res.status(400).json({ error: "LiveKit credentials not configured in Settings → API Keys" });
    return;
  }

  const { roomName, participantName, agentId } = req.body;
  if (!roomName) { res.status(400).json({ error: "roomName required" }); return; }

  try {
    const at = new AccessToken(usr.livekitApiKey, usr.livekitApiSecret, {
      identity: participantName || user.email,
      ttl: 3600,
    });
    at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
    const token = await at.toJwt();
    res.json({ token, url: usr.livekitUrl, roomName, agentId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const DEFAULT_VOICES = [
  { voice_id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", labels: { gender: "female", accent: "american", description: "Calm, professional" } },
  { voice_id: "EXAVITQu4vr4xnSDxMaL", name: "Bella", labels: { gender: "female", accent: "american", description: "Soft, young" } },
  { voice_id: "ErXwobaYiN019PkySvjV", name: "Antoni", labels: { gender: "male", accent: "american", description: "Well-rounded" } },
  { voice_id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", labels: { gender: "male", accent: "american", description: "Deep, authoritative" } },
  { voice_id: "MF3mGyEYCl7XYWbV9V6O", name: "Elli", labels: { gender: "female", accent: "american", description: "Emotional, expressive" } },
  { voice_id: "AZnzlk1XvdvUeBnXmlld", name: "Domi", labels: { gender: "female", accent: "american", description: "Strong, confident" } },
  { voice_id: "yoZ06aMxZJJ28mfd3POQ", name: "Sam", labels: { gender: "male", accent: "american", description: "Raspy, honest" } },
  { voice_id: "pNInz6obpgDQGcFmaJgB", name: "Adam", labels: { gender: "male", accent: "american", description: "Narration, deep" } },
  { voice_id: "jBpfuIE2acCO8z3wKNLl", name: "Gigi", labels: { gender: "female", accent: "american", description: "Childish, fun" } },
  { voice_id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", labels: { gender: "male", accent: "british", description: "Authoritative, news" } },
  { voice_id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum", labels: { gender: "male", accent: "american", description: "Intense, hoarse" } },
  { voice_id: "XrExE9yKIg1WjnnlVkGX", name: "Lily", labels: { gender: "female", accent: "british", description: "Warm, natural" } },
];

export default router;
