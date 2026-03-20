import WebSocket from "ws";
import { db, agentsTable, usersTable, callSessionsTable, transcriptTurnsTable, knowledgeFilesTable, creditTransactionsTable, leadsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { sseManager } from "./sse.js";
import OpenAI from "openai";
import axios from "axios";

interface PipelineContext {
  callSid: string;
  agentId: string;
  userId: string;
  callSessionId?: string;
  conversationHistory: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  dgSocket?: WebSocket;
  streamSid?: string;
  startTime: number;
  totalChars: number;
}

function log(tag: string, callSid: string, msg: string, data?: any) {
  const prefix = `[${tag}][${callSid.slice(0, 12)}]`;
  if (data !== undefined) console.log(prefix, msg, data);
  else console.log(prefix, msg);
}

function logError(tag: string, callSid: string, msg: string, err?: any) {
  const prefix = `[${tag}][${callSid.slice(0, 12)}]`;
  console.error(prefix, msg, err?.message || err || "");
}

export async function handleMediaStream(twilioWs: WebSocket, agentId: string, userId: string, callSid: string) {
  log("pipeline", callSid, `Starting for agentId=${agentId} userId=${userId}`);

  const [agent] = await db.select().from(agentsTable).where(eq(agentsTable.id, agentId)).limit(1);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);

  if (!agent) {
    logError("pipeline", callSid, `Agent not found: ${agentId}`);
    twilioWs.close();
    return;
  }
  if (!user) {
    logError("pipeline", callSid, `User not found: ${userId}`);
    twilioWs.close();
    return;
  }

  log("pipeline", callSid, `Agent: "${agent.name}" | User: ${user.email}`);

  if ((user.aiCredits ?? 0) <= 0) {
    logError("pipeline", callSid, `No credits for user ${userId}, rejecting call`);
    sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: "No AI credits remaining. Please top up your account." });
    twilioWs.close();
    return;
  }

  const deepgramKey = user.deepgramApiKey;
  const openaiKey = user.openaiApiKey;
  const elevenLabsKey = user.elevenLabsApiKey;

  log("pipeline", callSid, `API keys — Deepgram:${!!deepgramKey} OpenAI:${!!openaiKey} ElevenLabs:${!!elevenLabsKey}`);

  if (!deepgramKey) {
    logError("pipeline", callSid, "Deepgram API key missing — speech-to-text disabled");
    sseManager.broadcast(`call:${callSid}`, "pipeline_warning", { message: "Deepgram key not configured — caller speech won't be transcribed." });
  }
  if (!openaiKey) {
    logError("pipeline", callSid, "OpenAI API key missing — LLM responses disabled");
    sseManager.broadcast(`call:${callSid}`, "pipeline_warning", { message: "OpenAI key not configured — AI responses disabled." });
  }
  if (!elevenLabsKey) {
    logError("pipeline", callSid, "ElevenLabs API key missing — TTS disabled");
    sseManager.broadcast(`call:${callSid}`, "pipeline_warning", { message: "ElevenLabs key not configured — agent voice disabled." });
  }

  // Build knowledge context
  let knowledgeContext = "";
  if (agent.knowledgeBaseId) {
    try {
      const files = await db.select({ extractedText: knowledgeFilesTable.extractedText })
        .from(knowledgeFilesTable)
        .where(eq(knowledgeFilesTable.knowledgeBaseId, agent.knowledgeBaseId));
      const combined = files.map(f => f.extractedText || "").join("\n\n---\n\n").slice(0, 8000);
      if (combined) knowledgeContext = `\n\n## Knowledge Base\n${combined}`;
      log("pipeline", callSid, `Loaded knowledge base (${combined.length} chars)`);
    } catch (e) {
      logError("pipeline", callSid, "Failed to load knowledge base", e);
    }
  }

  const transferKeywords: string[] = agent.transferKeywords
    ? agent.transferKeywords.split(",").map((k: string) => k.trim().toLowerCase()).filter(Boolean)
    : [];

  // Resolve lead info
  let leadName = "Unknown Caller";
  let leadPhone = "";
  const sessions = await db.select().from(callSessionsTable).where(eq(callSessionsTable.twilioCallSid, callSid)).limit(1);
  if (sessions.length && sessions[0].leadId) {
    const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, sessions[0].leadId)).limit(1);
    if (lead) { leadName = lead.name || leadName; leadPhone = lead.phone; }
  }

  const today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const resolvedPrompt = (agent.systemPrompt || "You are a helpful AI voice assistant.")
    .replace(/\{lead_name\}/g, leadName)
    .replace(/\{lead_phone\}/g, leadPhone)
    .replace(/\{agent_name\}/g, agent.name)
    .replace(/\{date\}/g, today)
    + knowledgeContext;

  const ctx: PipelineContext = {
    callSid,
    agentId,
    userId,
    conversationHistory: [{ role: "system", content: resolvedPrompt }],
    startTime: Date.now(),
    totalChars: 0,
  };

  if (sessions.length) {
    ctx.callSessionId = sessions[0].id;
    await db.update(callSessionsTable)
      .set({ status: "IN_PROGRESS", startedAt: new Date() })
      .where(eq(callSessionsTable.id, sessions[0].id));

    sseManager.broadcast(`call:${callSid}`, "status_update", { status: "IN_PROGRESS" });
    sseManager.broadcastAll("call_started", {
      id: sessions[0].id, callSid, agentName: agent.name,
      leadName, leadPhone, transferNumber: agent.transferNumber || "", status: "IN_PROGRESS",
    });
    log("pipeline", callSid, `Session ${sessions[0].id} → IN_PROGRESS`);
  } else {
    logError("pipeline", callSid, "No call session found in DB — real-time updates may not work. Was the call initiated via /api/voice/initiate?");
  }

  let dgSocket: WebSocket | null = null;
  let isSpeaking = false;
  let callEnded = false;

  // ── Deepgram STT ──────────────────────────────────────────────────────────
  if (deepgramKey) {
    const lang = (agent.language || "en").split("-")[0];
    const dgUrl = `wss://api.deepgram.com/v1/listen?encoding=mulaw&sample_rate=8000&channels=1&model=nova-2&language=${lang}&endpointing=500&interim_results=true&punctuate=true`;
    dgSocket = new WebSocket(dgUrl, { headers: { Authorization: `Token ${deepgramKey}` } });

    dgSocket.on("open", () => log("deepgram", callSid, "Connected ✓"));
    dgSocket.on("error", (e) => logError("deepgram", callSid, "WebSocket error", e));
    dgSocket.on("close", (code, reason) => log("deepgram", callSid, `Closed (${code}) ${reason}`));

    dgSocket.on("message", async (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === "Results") {
          const transcript = msg.channel?.alternatives?.[0]?.transcript || "";
          if (transcript) {
            if (msg.is_final && transcript.length > 1) {
              log("deepgram", callSid, `Final transcript: "${transcript}"`);
              if (ctx.callSessionId) {
                sseManager.broadcast(`call:${callSid}`, "transcript", { speaker: "CALLER", text: transcript, callSid, final: true });
                sseManager.broadcastAll("transcript", { callSid, speaker: "CALLER", text: transcript });
              }
              await handleUserSpeech(transcript, ctx, twilioWs, openaiKey, elevenLabsKey, agent, user, transferKeywords);
            } else if (!msg.is_final) {
              sseManager.broadcast(`call:${callSid}`, "transcript_interim", { speaker: "CALLER", text: transcript, callSid });
            }
          }
        } else if (msg.type === "Error") {
          logError("deepgram", callSid, "Deepgram error event", msg);
          sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: `Deepgram error: ${msg.description || msg.message}` });
        }
      } catch (e) {
        logError("deepgram", callSid, "Failed to parse Deepgram message", e);
      }
    });

    ctx.dgSocket = dgSocket;
  }

  // ── Twilio WebSocket events ───────────────────────────────────────────────
  twilioWs.on("message", (data: Buffer) => {
    try {
      const msg = JSON.parse(data.toString());
      switch (msg.event) {
        case "connected":
          log("twilio-ws", callSid, "Media stream handshake complete");
          break;

        case "start":
          ctx.streamSid = msg.start?.streamSid;
          log("twilio-ws", callSid, `Stream started — streamSid=${ctx.streamSid}`);
          sendAgentGreeting(ctx, twilioWs, elevenLabsKey, agent);
          break;

        case "media": {
          const audioBuffer = Buffer.from(msg.media.payload, "base64");
          const amplitude = computeAmplitude(audioBuffer);
          if (ctx.callSessionId && amplitude > 5) {
            sseManager.broadcast(`call:${callSid}`, "amplitude", { speaker: "CALLER", value: amplitude });
            sseManager.broadcastAll("amplitude", { callSid, speaker: "CALLER", value: amplitude });
          }
          if (dgSocket?.readyState === WebSocket.OPEN && !isSpeaking) {
            dgSocket.send(audioBuffer);
          }
          break;
        }

        case "stop":
          log("twilio-ws", callSid, "Stream stopped by Twilio");
          dgSocket?.close();
          if (!callEnded) { callEnded = true; onCallEnd(ctx, agent, user, openaiKey); }
          break;

        default:
          log("twilio-ws", callSid, `Unknown event: ${msg.event}`);
      }
    } catch (e) {
      logError("twilio-ws", callSid, "Failed to parse Twilio message", e);
    }
  });

  twilioWs.on("close", (code, reason) => {
    log("twilio-ws", callSid, `WebSocket closed (${code}) ${reason}`);
    dgSocket?.close();
    if (!callEnded) { callEnded = true; onCallEnd(ctx, agent, user, openaiKey); }
  });

  twilioWs.on("error", (err) => {
    logError("twilio-ws", callSid, "WebSocket error", err);
  });

  // ── LLM + TTS ─────────────────────────────────────────────────────────────
  async function handleUserSpeech(
    text: string, ctx: PipelineContext, ws: WebSocket,
    openaiKey: string | null | undefined, elevenKey: string | null | undefined,
    agent: any, user: any, keywords: string[]
  ) {
    if (!openaiKey) {
      logError("llm", callSid, "OpenAI key missing — cannot respond");
      sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: "OpenAI API key not configured in Settings → API Keys." });
      return;
    }

    const lowerText = text.toLowerCase();
    if (keywords.length > 0 && keywords.some(k => lowerText.includes(k))) {
      if (agent.transferNumber && user.twilioAccountSid && user.twilioAuthToken) {
        log("pipeline", callSid, `Transfer keyword detected → ${agent.transferNumber}`);
        const transferMsg = "Let me connect you with a human agent right away.";
        await saveTranscriptTurn(ctx, "AGENT", transferMsg);
        await sendTTS(transferMsg, ctx, ws, elevenKey, agent);
        sseManager.broadcast(`call:${callSid}`, "transfer", { phone: agent.transferNumber });
        sseManager.broadcastAll("call_transfer", { callSid, transferNumber: agent.transferNumber });
        try {
          const twiml = `<Response><Dial>${agent.transferNumber}</Dial></Response>`;
          const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${user.twilioAccountSid}/Calls/${callSid}`;
          const authHeader = "Basic " + Buffer.from(`${user.twilioAccountSid}:${user.twilioAuthToken}`).toString("base64");
          await fetch(twilioUrl, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: authHeader },
            body: new URLSearchParams({ Twiml: twiml }).toString(),
          });
          log("pipeline", callSid, `Transferred call to ${agent.transferNumber}`);
        } catch (err) {
          logError("pipeline", callSid, "Twilio transfer API error", err);
        }
      }
      return;
    }

    if (ctx.callSessionId) await saveTranscriptTurn(ctx, "CALLER", text);
    ctx.conversationHistory.push({ role: "user", content: text });

    try {
      log("llm", callSid, `Sending to OpenAI (${ctx.conversationHistory.length} messages)...`);
      const openai = new OpenAI({ apiKey: openaiKey });
      let agentText = "";

      const stream = await openai.chat.completions.create({
        model: agent.llmModel || "gpt-4o",
        messages: ctx.conversationHistory as any,
        max_tokens: 200,
        temperature: 0.7,
        stream: true,
      });

      for await (const chunk of stream) {
        agentText += chunk.choices[0]?.delta?.content || "";
      }

      if (!agentText) { log("llm", callSid, "Empty response from OpenAI"); return; }

      log("llm", callSid, `OpenAI response: "${agentText.slice(0, 80)}..."`);
      ctx.conversationHistory.push({ role: "assistant", content: agentText });
      ctx.totalChars += agentText.length;

      if (ctx.callSessionId) {
        await saveTranscriptTurn(ctx, "AGENT", agentText);
        sseManager.broadcast(`call:${callSid}`, "transcript", { speaker: "AGENT", text: agentText, callSid, final: true });
        sseManager.broadcastAll("transcript", { callSid, speaker: "AGENT", text: agentText });
      }

      await sendTTS(agentText, ctx, ws, elevenKey, agent);
    } catch (err: any) {
      logError("llm", callSid, "OpenAI error", err);
      sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: `LLM error: ${err.message}` });
    }
  }

  async function sendAgentGreeting(ctx: PipelineContext, ws: WebSocket, elevenKey: string | null | undefined, agent: any) {
    const greeting = agent.greetingMessage || "Hello, how can I help you today?";
    log("pipeline", callSid, `Sending greeting: "${greeting}"`);

    if (ctx.callSessionId) await saveTranscriptTurn(ctx, "AGENT", greeting);
    ctx.conversationHistory.push({ role: "assistant", content: greeting });
    sseManager.broadcast(`call:${callSid}`, "transcript", { speaker: "AGENT", text: greeting, callSid, final: true });
    sseManager.broadcastAll("transcript", { callSid, speaker: "AGENT", text: greeting });

    if (!elevenKey) {
      logError("elevenlabs", callSid, "No ElevenLabs key — greeting will be silent on call. Add key in Settings → API Keys.");
      sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: "ElevenLabs API key not configured — agent cannot speak. Add it in Settings → API Keys." });
      return;
    }
    await sendTTS(greeting, ctx, ws, elevenKey, agent);
  }

  async function sendTTS(text: string, ctx: PipelineContext, ws: WebSocket, elevenKey: string | null | undefined, agent: any) {
    if (!elevenKey) { logError("elevenlabs", callSid, "TTS skipped — no ElevenLabs key"); return; }
    if (!ctx.streamSid) { logError("elevenlabs", callSid, "TTS skipped — no streamSid yet"); return; }

    isSpeaking = true;
    try {
      log("elevenlabs", callSid, `TTS request for: "${text.slice(0, 60)}..."`);
      const response = await axios.post(
        `https://api.elevenlabs.io/v1/text-to-speech/${agent.voice || "21m00Tcm4TlvDq8ikWAM"}/stream`,
        { text, model_id: "eleven_turbo_v2", output_format: "ulaw_8000" },
        { headers: { "xi-api-key": elevenKey, "Content-Type": "application/json" }, responseType: "arraybuffer", timeout: 15000 }
      );

      const audioBuffer = Buffer.from(response.data);
      log("elevenlabs", callSid, `TTS received ${audioBuffer.length} bytes, streaming to Twilio...`);

      const CHUNK_SIZE = 640;
      for (let i = 0; i < audioBuffer.length; i += CHUNK_SIZE) {
        const chunk = audioBuffer.slice(i, i + CHUNK_SIZE);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: "media", streamSid: ctx.streamSid, media: { payload: chunk.toString("base64") } }));
          const amp = computeAmplitude(chunk);
          sseManager.broadcast(`call:${callSid}`, "amplitude", { speaker: "AGENT", value: amp });
          sseManager.broadcastAll("amplitude", { callSid, speaker: "AGENT", value: amp });
        }
        await new Promise(r => setTimeout(r, 20));
      }
      log("elevenlabs", callSid, "TTS stream complete ✓");
    } catch (err: any) {
      logError("elevenlabs", callSid, "TTS error", err);
      sseManager.broadcast(`call:${callSid}`, "pipeline_error", { message: `ElevenLabs TTS error: ${err.response?.data ? Buffer.from(err.response.data).toString() : err.message}` });
    } finally {
      isSpeaking = false;
    }
  }

  async function saveTranscriptTurn(ctx: PipelineContext, speaker: "AGENT" | "CALLER", text: string) {
    if (!ctx.callSessionId) return;
    try {
      await db.insert(transcriptTurnsTable).values({ callSessionId: ctx.callSessionId, speaker, text, timestamp: new Date() });
    } catch (e) {
      logError("db", callSid, "Failed to save transcript turn", e);
    }
  }

  async function onCallEnd(ctx: PipelineContext, agent: any, user: any, openaiKey: string | null | undefined) {
    const durationSecs = Math.floor((Date.now() - ctx.startTime) / 1000);
    log("pipeline", callSid, `Call ended — duration=${durationSecs}s chars=${ctx.totalChars}`);

    if (!ctx.callSessionId) {
      log("pipeline", callSid, "No session ID — skipping DB update");
      sseManager.broadcast(`call:${callSid}`, "call_ended", { callSid, durationSecs });
      return;
    }

    try {
      const creditsUsed = Math.max(1, Math.floor(durationSecs / 60) + (ctx.totalChars > 0 ? Math.ceil(ctx.totalChars / 500) : 0));
      let summary: string | null = null;
      let sentiment = "neutral";
      let sentimentScore = 0.5;
      let aiOutcome: string | null = null;

      if (openaiKey && ctx.conversationHistory.length > 2) {
        try {
          log("pipeline", callSid, "Generating AI call summary...");
          const openai = new OpenAI({ apiKey: openaiKey });
          const transcriptText = ctx.conversationHistory
            .filter(m => m.role !== "system")
            .map(m => `${m.role === "user" ? "Caller" : "Agent"}: ${m.content}`)
            .join("\n");

          const analysis = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{
              role: "user",
              content: `Analyze this call transcript and return JSON with:
- "summary": 2-3 sentence summary
- "sentiment": "positive", "neutral", or "negative"
- "sentimentScore": number 0-1
- "outcome": one of "interested", "not_interested", "callback", "no_answer", "transferred", "completed"

Transcript:
${transcriptText.slice(0, 3000)}

Return only valid JSON.`,
            }],
            max_tokens: 300,
            response_format: { type: "json_object" },
          });

          const parsed = JSON.parse(analysis.choices[0]?.message?.content || "{}");
          summary = parsed.summary || null;
          sentiment = parsed.sentiment || "neutral";
          sentimentScore = parsed.sentimentScore ?? 0.5;
          aiOutcome = parsed.outcome || null;
          log("pipeline", callSid, `AI summary: ${sentiment} / ${aiOutcome}`);

          if (aiOutcome) {
            await db.update(callSessionsTable).set({ outcome: aiOutcome }).where(eq(callSessionsTable.id, ctx.callSessionId));
          }
        } catch (e: any) {
          logError("pipeline", callSid, "AI analysis error", e);
        }
      }

      await db.update(callSessionsTable).set({
        status: "COMPLETED", endedAt: new Date(), durationSeconds: durationSecs,
        creditsUsed, sentiment, sentimentScore, summary,
      }).where(eq(callSessionsTable.id, ctx.callSessionId));

      const [session] = await db.select().from(callSessionsTable).where(eq(callSessionsTable.id, ctx.callSessionId)).limit(1);
      if (session?.leadId) {
        let leadStatus: "COMPLETED" | "NO_ANSWER" | "CALLBACK" = "COMPLETED";
        if (durationSecs < 5) leadStatus = "NO_ANSWER";
        else if (aiOutcome === "callback") leadStatus = "CALLBACK";

        await db.update(leadsTable).set({ status: leadStatus, lastCalledAt: new Date() }).where(eq(leadsTable.id, session.leadId));
        log("pipeline", callSid, `Lead ${session.leadId} → ${leadStatus}`);

        if (session.campaignId) {
          sseManager.broadcast(`campaign:${session.campaignId}`, "lead_completed", {
            leadId: session.leadId, status: leadStatus, durationSecs, sentiment, summary,
          });
        }
      }

      if (creditsUsed > 0) {
        await db.insert(creditTransactionsTable).values({
          userId: user.id, type: "USAGE", amount: -creditsUsed,
          description: `Call via agent ${agent.name} (${durationSecs}s)`,
        });
      }

      sseManager.broadcast(`call:${callSid}`, "call_ended", { callSid, durationSecs, summary, sentiment });
      sseManager.broadcastAll("call_ended", { callSid });
      log("pipeline", callSid, "Session closed ✓");

      if (user.webhookUrl && (user.webhookEvents || "").includes("call.completed")) {
        try {
          await axios.post(user.webhookUrl, { event: "call.completed", callSid, duration: durationSecs, sentiment, summary, agentId: ctx.agentId },
            { timeout: 5000, headers: user.webhookSecret ? { "X-Webhook-Secret": user.webhookSecret } : {} });
        } catch {}
      }
    } catch (err) {
      logError("pipeline", callSid, "onCallEnd error", err);
    }
  }
}

function computeAmplitude(buffer: Buffer): number {
  if (!buffer || buffer.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    const sample = buffer[i] - 128;
    sum += sample * sample;
  }
  return Math.round(Math.sqrt(sum / buffer.length));
}
