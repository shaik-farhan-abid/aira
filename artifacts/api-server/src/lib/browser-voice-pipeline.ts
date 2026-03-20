import WebSocket from "ws";
import { db, agentsTable, usersTable, knowledgeFilesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getSessionUser } from "./auth.js";
import OpenAI from "openai";

function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  cookieHeader.split(";").forEach((part) => {
    const [key, ...vals] = part.trim().split("=");
    if (key) cookies[key.trim()] = vals.join("=").trim();
  });
  return cookies;
}

function log(tag: string, id: string, msg: string, data?: any) {
  const prefix = `[browser-voice][${tag}][${id.slice(0, 8)}]`;
  if (data !== undefined) console.log(prefix, msg, data);
  else console.log(prefix, msg);
}

function logError(tag: string, id: string, msg: string, err?: any) {
  const prefix = `[browser-voice][${tag}][${id.slice(0, 8)}]`;
  console.error(prefix, msg, err?.message || err || "");
}

function send(ws: WebSocket, data: object) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

export async function handleBrowserConversation(ws: WebSocket, req: any) {
  const sessionId = Date.now().toString(36);
  log("init", sessionId, "New browser conversation connection");

  // Authenticate via session cookie
  const cookieHeader = req.headers?.cookie || "";
  const cookies = parseCookies(cookieHeader);
  const cookieSessionId = cookies["session_id"];

  if (!cookieSessionId) {
    log("auth", sessionId, "No session_id cookie — rejecting");
    ws.close(1008, "Unauthorized");
    return;
  }

  const user = await getSessionUser(cookieSessionId);
  if (!user) {
    log("auth", sessionId, "Invalid session — rejecting");
    ws.close(1008, "Unauthorized");
    return;
  }

  const urlParams = new URL(req.url, `http://${req.headers.host}`).searchParams;
  const agentId = urlParams.get("agentId") || "";

  if (!agentId) {
    log("init", sessionId, "No agentId — rejecting");
    ws.close(1008, "Bad Request");
    return;
  }

  const [agent] = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.id, agentId))
    .limit(1);

  if (!agent || agent.userId !== user.id) {
    log("init", sessionId, `Agent not found or unauthorized: ${agentId}`);
    ws.close(1008, "Not Found");
    return;
  }

  log("init", sessionId, `Agent: "${agent.name}" | User: ${user.email}`);

  const deepgramKey = user.deepgramApiKey;
  const openaiKey = user.openaiApiKey;
  const elevenLabsKey = user.elevenLabsApiKey;

  // Build knowledge context
  let knowledgeContext = "";
  if (agent.knowledgeBaseId) {
    try {
      const files = await db
        .select({ extractedText: knowledgeFilesTable.extractedText })
        .from(knowledgeFilesTable)
        .where(eq(knowledgeFilesTable.knowledgeBaseId, agent.knowledgeBaseId));
      const combined = files
        .map((f) => f.extractedText || "")
        .join("\n\n---\n\n")
        .slice(0, 8000);
      if (combined) knowledgeContext = `\n\n## Knowledge Base\n${combined}`;
    } catch (e) {
      logError("kb", sessionId, "Failed to load knowledge base", e);
    }
  }

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const systemPrompt =
    (agent.systemPrompt || "You are a helpful AI voice assistant.")
      .replace(/\{agent_name\}/g, agent.name)
      .replace(/\{date\}/g, today) + knowledgeContext;

  const conversationHistory: Array<{
    role: "user" | "assistant" | "system";
    content: string;
  }> = [{ role: "system", content: systemPrompt }];

  let dgSocket: WebSocket | null = null;
  let isAgentSpeaking = false;
  let abortTTSController: AbortController | null = null;
  let speechStartTime = Date.now();
  let isProcessingTurn = false;
  let closed = false;

  // Notify client of config and ready state
  send(ws, {
    type: "session_ready",
    agentName: agent.name,
    llmModel: agent.llmModel || "gpt-4o-mini",
    sttModel: "nova-2",
    ttsModel: "eleven_turbo_v2",
    hasDeepgram: !!deepgramKey,
    hasOpenAI: !!openaiKey,
    hasElevenLabs: !!elevenLabsKey,
  });

  // --- DEEPGRAM SETUP ---
  if (deepgramKey) {
    try {
      const lang = (agent.language || "en-US").split("-")[0];
      const dgUrl = `wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=16000&channels=1&model=nova-2&language=${lang}&endpointing=500&interim_results=true&punctuate=true&utterance_end_ms=1000`;
      dgSocket = new WebSocket(dgUrl, {
        headers: { Authorization: `Token ${deepgramKey}` },
      });

      dgSocket.on("open", () => {
        log("deepgram", sessionId, "Connected ✓");
        send(ws, { type: "pipeline_event", stage: "stt", state: "ready" });
      });

      dgSocket.on("error", (e) => {
        logError("deepgram", sessionId, "WebSocket error", e);
        send(ws, {
          type: "error",
          message: "Deepgram connection error. Check your API key.",
        });
      });

      dgSocket.on("close", (code) => {
        log("deepgram", sessionId, `Closed (${code})`);
      });

      dgSocket.on("message", async (data: Buffer) => {
        if (closed) return;
        try {
          const msg = JSON.parse(data.toString());
          if (msg.type === "Results") {
            const transcript =
              msg.channel?.alternatives?.[0]?.transcript || "";
            const isFinal = msg.is_final;
            const speechFinal = msg.speech_final;

            if (!transcript) return;

            // Send interim transcript
            if (!isFinal) {
              send(ws, {
                type: "transcript",
                speaker: "user",
                text: transcript,
                isFinal: false,
              });
            }

            if (speechFinal && transcript.trim() && !isProcessingTurn) {
              isProcessingTurn = true;
              const sttLatency = Date.now() - speechStartTime;

              send(ws, {
                type: "transcript",
                speaker: "user",
                text: transcript,
                isFinal: true,
                timestamp: Date.now(),
              });

              send(ws, {
                type: "pipeline_event",
                stage: "stt",
                state: "complete",
                latencyMs: sttLatency,
                text: transcript,
              });

              try {
                await processUserTurn(transcript);
              } finally {
                isProcessingTurn = false;
              }
            }
          } else if (msg.type === "Error") {
            logError("deepgram", sessionId, "Deepgram error event", msg);
          }
        } catch (e) {
          logError("deepgram", sessionId, "Failed to parse message", e);
        }
      });
    } catch (e) {
      logError("deepgram", sessionId, "Failed to init Deepgram", e);
    }
  } else {
    send(ws, {
      type: "error",
      message:
        "Deepgram API key not configured. Go to Settings → API Keys to add it.",
    });
  }

  // --- PROCESS TURN ---
  async function processUserTurn(userText: string) {
    if (!openaiKey) {
      send(ws, {
        type: "error",
        message:
          "OpenAI API key not configured. Go to Settings → API Keys to add it.",
      });
      return;
    }

    conversationHistory.push({ role: "user", content: userText });

    const llmStart = Date.now();
    send(ws, { type: "pipeline_event", stage: "llm", state: "active" });

    let fullResponse = "";
    let ttsBuffer = "";

    try {
      const openai = new OpenAI({ apiKey: openaiKey });
      const stream = await openai.chat.completions.create({
        model: agent.llmModel || "gpt-4o-mini",
        messages: conversationHistory as any,
        max_tokens: 300,
        temperature: 0.7,
        stream: true,
      });

      // Signal TTS to start pipeline display
      let ttsStarted = false;

      for await (const chunk of stream) {
        if (closed) break;
        const token = chunk.choices[0]?.delta?.content || "";
        if (!token) continue;

        fullResponse += token;
        ttsBuffer += token;

        send(ws, {
          type: "llm_token",
          token,
          accumulated: fullResponse,
        });

        // Sentence-level streaming to TTS for low latency
        if (
          /[.!?]/.test(ttsBuffer) &&
          ttsBuffer.trim().length > 15
        ) {
          const sentence = ttsBuffer.trim();
          ttsBuffer = "";
          if (!ttsStarted) {
            ttsStarted = true;
          }
          await streamTTSChunk(sentence);
        }
      }

      // Send remaining buffer
      if (ttsBuffer.trim() && !closed) {
        await streamTTSChunk(ttsBuffer.trim());
      }

      const llmLatency = Date.now() - llmStart;
      send(ws, {
        type: "pipeline_event",
        stage: "llm",
        state: "complete",
        latencyMs: llmLatency,
        text: fullResponse,
      });

      conversationHistory.push({ role: "assistant", content: fullResponse });

      send(ws, {
        type: "transcript",
        speaker: "agent",
        text: fullResponse,
        isFinal: true,
        timestamp: Date.now(),
      });

      send(ws, {
        type: "pipeline_event",
        stage: "tts",
        state: "complete",
        latencyMs: Date.now() - llmStart,
      });

      isAgentSpeaking = false;
    } catch (err: any) {
      logError("llm", sessionId, "OpenAI error", err);
      send(ws, {
        type: "error",
        message: `LLM error: ${err.message}`,
      });
      isAgentSpeaking = false;
    }
  }

  // --- TTS STREAMING ---
  async function streamTTSChunk(text: string) {
    if (!elevenLabsKey || closed) return;

    const ttsStart = Date.now();
    send(ws, {
      type: "pipeline_event",
      stage: "tts",
      state: "active",
      text,
    });

    isAgentSpeaking = true;
    abortTTSController = new AbortController();

    try {
      const voiceId = agent.voice || "21m00Tcm4TlvDq8ikWAM";
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream`,
        {
          method: "POST",
          signal: abortTTSController.signal,
          headers: {
            "xi-api-key": elevenLabsKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_turbo_v2",
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.75,
              speed: 1.0,
            },
            output_format: "mp3_44100_128",
          }),
        }
      );

      if (!response.ok) {
        throw new Error(`ElevenLabs error: ${response.status}`);
      }

      const reader = response.body!.getReader();
      let firstChunk = true;

      while (true) {
        if (closed) { reader.cancel(); break; }
        const { done, value } = await reader.read();
        if (done) break;

        const base64 = Buffer.from(value).toString("base64");
        send(ws, {
          type: "audio_chunk",
          audio: base64,
          mimeType: "audio/mpeg",
          isFirst: firstChunk,
        });
        firstChunk = false;
      }

      log(
        "tts",
        sessionId,
        `TTS chunk complete — latency: ${Date.now() - ttsStart}ms`
      );
    } catch (err: any) {
      if (err.name === "AbortError") {
        log("tts", sessionId, "TTS aborted (barge-in)");
      } else {
        logError("tts", sessionId, "TTS error", err);
        send(ws, {
          type: "error",
          message: `ElevenLabs TTS error: ${err.message}`,
        });
      }
      isAgentSpeaking = false;
    }
  }

  // --- SEND GREETING ---
  async function sendGreeting() {
    const greeting =
      agent.greetingMessage || "Hello! How can I help you today?";
    conversationHistory.push({ role: "assistant", content: greeting });

    send(ws, {
      type: "transcript",
      speaker: "agent",
      text: greeting,
      isFinal: true,
      timestamp: Date.now(),
      isGreeting: true,
    });

    await streamTTSChunk(greeting);

    send(ws, {
      type: "pipeline_event",
      stage: "tts",
      state: "complete",
      latencyMs: 0,
    });
    isAgentSpeaking = false;
  }

  // --- INCOMING MESSAGES ---
  ws.on("message", async (data: Buffer) => {
    if (closed) return;
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.type) {
        case "start_session":
          speechStartTime = Date.now();
          await sendGreeting();
          break;

        case "audio_chunk":
          if (
            dgSocket?.readyState === WebSocket.OPEN &&
            msg.audio
          ) {
            speechStartTime = Date.now();
            const audioBuffer = Buffer.from(msg.audio, "base64");
            dgSocket.send(audioBuffer);
          }
          break;

        case "vad_speech_start":
          send(ws, {
            type: "pipeline_event",
            stage: "stt",
            state: "active",
          });
          break;

        case "vad_speech_end":
          break;

        case "barge_in":
          if (isAgentSpeaking) {
            abortTTSController?.abort();
            isAgentSpeaking = false;
            send(ws, { type: "stop_agent_audio" });
          }
          break;

        case "end_session":
          closed = true;
          dgSocket?.close();
          ws.close(1000, "Session ended");
          break;
      }
    } catch (e) {
      logError("ws", sessionId, "Failed to parse message", e);
    }
  });

  ws.on("close", () => {
    closed = true;
    log("ws", sessionId, "Connection closed");
    dgSocket?.close();
    abortTTSController?.abort();
  });

  ws.on("error", (err) => {
    logError("ws", sessionId, "WebSocket error", err);
  });
}
