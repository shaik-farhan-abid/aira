import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import { useGetAgent } from "@workspace/api-client-react";
import { ArrowLeft, Mic, MicOff, Square, Download, Trash2, Radio, Cpu, Volume2 } from "lucide-react";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

// ─── Types ─────────────────────────────────────────────────────────────────
type SessionState = "idle" | "connecting" | "active" | "ended";
type AgentState = "idle" | "thinking" | "speaking";
type UserState = "idle" | "speaking";
type PipelineStage = "idle" | "ready" | "active" | "complete";

interface PipelineStageState {
  state: PipelineStage;
  latency: number | null;
  text: string;
}

interface TranscriptEntry {
  id: string;
  speaker: "user" | "agent";
  text: string;
  isFinal: boolean;
  sessionTime: number;
}

interface SessionStats {
  turns: number;
  duration: number;
  latencies: number[];
}

// ─── Audio Frequency Visualizer ───────────────────────────────────────────
function FrequencyBars({
  data,
  color,
  barCount = 32,
  animate = false,
  animationType = "idle",
}: {
  data: number[];
  color: string;
  barCount?: number;
  animate?: boolean;
  animationType?: "idle" | "thinking" | "scanning";
}) {
  const frameRef = useRef(0);
  const [animBars, setAnimBars] = useState<number[]>(new Array(barCount).fill(0));

  useEffect(() => {
    if (!animate) {
      setAnimBars(new Array(barCount).fill(0));
      return;
    }
    let frame: number;
    const loop = () => {
      frameRef.current += 0.08;
      const t = frameRef.current;
      if (animationType === "thinking") {
        setAnimBars(
          Array.from({ length: barCount }, (_, i) =>
            Math.max(4, 30 + 25 * Math.sin(t + i * 0.4) * Math.cos(t * 0.5 + i * 0.2))
          )
        );
      } else if (animationType === "scanning") {
        const pos = (t * 3) % barCount;
        setAnimBars(
          Array.from({ length: barCount }, (_, i) => {
            const dist = Math.min(Math.abs(i - pos), barCount - Math.abs(i - pos));
            return Math.max(4, 80 * Math.exp(-dist * 0.5));
          })
        );
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [animate, animationType, barCount]);

  const bars = animate ? animBars : data;

  return (
    <div className="flex items-end gap-[2px] h-16 w-full">
      {Array.from({ length: barCount }, (_, i) => {
        const val = bars[Math.floor((i * bars.length) / barCount)] ?? 0;
        const heightPct = Math.max(4, (val / 255) * 100);
        return (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${heightPct}%`,
              backgroundColor: color,
              borderRadius: 2,
              transition: animate ? "none" : "height 60ms ease-out",
              opacity: 0.85 + 0.15 * (heightPct / 100),
            }}
          />
        );
      })}
    </div>
  );
}

// ─── Pipeline Stage Card ─────────────────────────────────────────────────
function PipelineCard({
  icon,
  label,
  model,
  stageState,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  model: string;
  stageState: PipelineStageState;
  color: string;
}) {
  const { state, latency, text } = stageState;

  const barColor =
    state === "active" || state === "complete"
      ? color
      : "#374151";

  const stateLabel = {
    idle: "Waiting...",
    ready: "Ready",
    active: "Processing...",
    complete: "Done",
  }[state];

  return (
    <div className="bg-gray-900/60 border border-white/5 rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">{icon}</span>
          <span className="text-sm font-semibold text-white">{label}</span>
          <span className="text-xs text-gray-500">— {model}</span>
        </div>
        {latency !== null && state === "complete" && (
          <span className="text-xs text-green-400 font-mono">{latency}ms ✓</span>
        )}
      </div>

      <div className="relative h-2 rounded-full overflow-hidden bg-gray-800">
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: barColor,
            borderRadius: 9999,
            width: state === "complete" ? "100%" : state === "active" ? "60%" : "0%",
            transition: "width 0.4s ease, background-color 0.3s ease",
          }}
        />
        {state === "active" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(90deg, transparent, ${color}88, transparent)`,
              animation: "scanner 1.2s linear infinite",
            }}
          />
        )}
      </div>

      <div className="text-xs text-gray-400 min-h-[16px] truncate">
        {text ? (
          <span className="text-gray-300">{text.slice(0, 80)}{text.length > 80 ? "…" : ""}</span>
        ) : (
          <span className="text-gray-600">{stateLabel}</span>
        )}
      </div>
    </div>
  );
}

// ─── Transcript Bubble ───────────────────────────────────────────────────
function TranscriptBubble({
  entry,
  agentName,
  formatTime,
}: {
  entry: TranscriptEntry;
  agentName: string;
  formatTime: (s: number) => string;
}) {
  const isUser = entry.speaker === "user";
  return (
    <div className={`flex flex-col ${isUser ? "items-start" : "items-end"} gap-1`}>
      <div className="flex items-center gap-2 px-1">
        <span className="text-xs text-gray-500 font-medium">
          {isUser ? "You" : agentName}
        </span>
        <span className="text-xs text-gray-600 font-mono">
          [{formatTime(entry.sessionTime)}]
        </span>
      </div>
      <div
        className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
          isUser
            ? "bg-teal-900/50 border border-teal-700/30 text-teal-100 rounded-bl-sm"
            : "bg-violet-900/50 border border-violet-700/30 text-violet-100 rounded-br-sm"
        } ${!entry.isFinal ? "italic opacity-70" : ""}`}
      >
        {entry.text}
        {!entry.isFinal && entry.speaker === "agent" && (
          <span className="inline-block w-0.5 h-3.5 bg-violet-400 ml-0.5 animate-pulse align-middle" />
        )}
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────
export default function TalkToAgent() {
  const { id } = useParams();
  const [, setLocation] = useLocation();

  const { data: agent } = useGetAgent(
    { id: id! },
    { request: { credentials: "include" } }
  );

  const [sessionState, setSessionState] = useState<SessionState>("idle");
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [userState, setUserState] = useState<UserState>("idle");
  const [micFrequency, setMicFrequency] = useState<number[]>(new Array(32).fill(0));
  const [agentFrequency, setAgentFrequency] = useState<number[]>(new Array(32).fill(0));
  const [pipelineState, setPipelineState] = useState<{
    stt: PipelineStageState;
    llm: PipelineStageState;
    tts: PipelineStageState;
  }>({
    stt: { state: "idle", latency: null, text: "" },
    llm: { state: "idle", latency: null, text: "" },
    tts: { state: "idle", latency: null, text: "" },
  });
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [sessionStats, setSessionStats] = useState<SessionStats>({
    turns: 0,
    duration: 0,
    latencies: [],
  });
  const [vadMode, setVadMode] = useState<"auto" | "push">("auto");
  const [vadSensitivity, setVadSensitivity] = useState(0.015);
  const [error, setError] = useState<string | null>(null);
  const [agentInfo, setAgentInfo] = useState<{
    llmModel: string;
    sttModel: string;
    ttsModel: string;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const agentAnalyserRef = useRef<AnalyserNode | null>(null);
  const agentAudioQueueRef = useRef<ArrayBuffer[]>([]);
  const isPlayingRef = useRef(false);
  const currentAgentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const vadActiveRef = useRef(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vizFrameRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const isPushHeldRef = useRef(false);
  const micStreamRef = useRef<MediaStream | null>(null);

  const SILENCE_DELAY = 800;

  const formatTime = (seconds: number) =>
    `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  // Session timer
  useEffect(() => {
    if (sessionState === "active") {
      sessionTimerRef.current = setInterval(() => {
        setSessionStats((s) => ({ ...s, duration: s.duration + 1 }));
      }, 1000);
    } else {
      if (sessionTimerRef.current) clearInterval(sessionTimerRef.current);
    }
    return () => {
      if (sessionTimerRef.current) clearInterval(sessionTimerRef.current);
    };
  }, [sessionState]);

  // Push-to-talk keyboard
  useEffect(() => {
    if (vadMode !== "push" || sessionState !== "active") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isPushHeldRef.current) {
        e.preventDefault();
        isPushHeldRef.current = true;
        setUserState("speaking");
        vadActiveRef.current = true;
        wsRef.current?.send(JSON.stringify({ type: "vad_speech_start" }));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && isPushHeldRef.current) {
        e.preventDefault();
        isPushHeldRef.current = false;
        setUserState("idle");
        vadActiveRef.current = false;
        wsRef.current?.send(JSON.stringify({ type: "vad_speech_end" }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [vadMode, sessionState]);

  const stopVisualization = useCallback(() => {
    if (vizFrameRef.current !== null) {
      cancelAnimationFrame(vizFrameRef.current);
      vizFrameRef.current = null;
    }
  }, []);

  const startVisualization = useCallback(() => {
    const loop = () => {
      if (micAnalyserRef.current) {
        const data = new Uint8Array(micAnalyserRef.current.frequencyBinCount);
        micAnalyserRef.current.getByteFrequencyData(data);
        setMicFrequency(Array.from(data));
      }
      if (agentAnalyserRef.current) {
        const data = new Uint8Array(agentAnalyserRef.current.frequencyBinCount);
        agentAnalyserRef.current.getByteFrequencyData(data);
        setAgentFrequency(Array.from(data));
      }
      vizFrameRef.current = requestAnimationFrame(loop);
    };
    vizFrameRef.current = requestAnimationFrame(loop);
  }, []);

  const stopAgentAudio = useCallback(() => {
    try { currentAgentSourceRef.current?.stop(); } catch {}
    currentAgentSourceRef.current = null;
    agentAudioQueueRef.current = [];
    isPlayingRef.current = false;
    agentAnalyserRef.current = null;
    setAgentFrequency(new Array(32).fill(0));
    setAgentState("idle");
  }, []);

  const playNextChunk = useCallback(async () => {
    if (!audioCtxRef.current || agentAudioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      if (agentAudioQueueRef.current.length === 0) {
        agentAnalyserRef.current = null;
        setAgentFrequency(new Array(32).fill(0));
      }
      return;
    }

    isPlayingRef.current = true;
    const chunk = agentAudioQueueRef.current.shift()!;

    try {
      const audioBuffer = await audioCtxRef.current.decodeAudioData(chunk);
      if (!audioCtxRef.current) return;

      const source = audioCtxRef.current.createBufferSource();
      const analyser = audioCtxRef.current.createAnalyser();
      analyser.fftSize = 64;

      source.buffer = audioBuffer;
      source.connect(analyser);
      analyser.connect(audioCtxRef.current.destination);

      agentAnalyserRef.current = analyser;
      currentAgentSourceRef.current = source;
      setAgentState("speaking");

      source.onended = () => {
        if (agentAudioQueueRef.current.length > 0) {
          playNextChunk();
        } else {
          isPlayingRef.current = false;
          agentAnalyserRef.current = null;
          setAgentFrequency(new Array(32).fill(0));
          setAgentState("idle");
        }
      };

      source.start();
    } catch {
      isPlayingRef.current = false;
      playNextChunk();
    }
  }, []);

  const queueAgentAudio = useCallback(
    (base64: string) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      agentAudioQueueRef.current.push(bytes.buffer);
      if (!isPlayingRef.current) playNextChunk();
    },
    [playNextChunk]
  );

  const handleVAD = useCallback(
    (rms: number, pcmData: Float32Array, ws: WebSocket) => {
      if (vadMode !== "auto") return;

      if (rms > vadSensitivity) {
        if (!vadActiveRef.current) {
          vadActiveRef.current = true;
          setUserState("speaking");
          ws.send(JSON.stringify({ type: "vad_speech_start" }));

          if (isPlayingRef.current) {
            stopAgentAudio();
            ws.send(JSON.stringify({ type: "barge_in" }));
          }
        }
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);

        const int16 = new Int16Array(pcmData.length);
        for (let i = 0; i < pcmData.length; i++) {
          int16[i] = Math.max(-32768, Math.min(32767, pcmData[i] * 32768));
        }
        const base64 = btoa(
          String.fromCharCode(...new Uint8Array(int16.buffer))
        );
        ws.send(JSON.stringify({ type: "audio_chunk", audio: base64 }));
      } else if (vadActiveRef.current) {
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(() => {
          vadActiveRef.current = false;
          setUserState("idle");
          ws.send(JSON.stringify({ type: "vad_speech_end" }));
        }, SILENCE_DELAY);
      }
    },
    [vadMode, vadSensitivity, stopAgentAudio]
  );

  const handleServerMessage = useCallback(
    (msg: any) => {
      switch (msg.type) {
        case "session_ready":
          setAgentInfo({
            llmModel: msg.llmModel,
            sttModel: msg.sttModel,
            ttsModel: msg.ttsModel,
          });
          if (!msg.hasDeepgram) setError("Deepgram API key missing. Add it in Settings → API Keys.");
          else if (!msg.hasOpenAI) setError("OpenAI API key missing. Add it in Settings → API Keys.");
          else if (!msg.hasElevenLabs) setError("ElevenLabs API key missing. Add it in Settings → API Keys.");
          break;

        case "audio_chunk":
          queueAgentAudio(msg.audio);
          break;

        case "stop_agent_audio":
          stopAgentAudio();
          break;

        case "transcript":
          setTranscript((prev) => {
            const entry: TranscriptEntry = {
              id: msg.isGreeting ? "greeting" : `${msg.speaker}-${msg.timestamp || Date.now()}`,
              speaker: msg.speaker,
              text: msg.text,
              isFinal: msg.isFinal,
              sessionTime: sessionStats.duration,
            };

            if (!msg.isFinal) {
              const lastIdx = prev.findLastIndex(
                (e) => e.speaker === msg.speaker && !e.isFinal
              );
              if (lastIdx >= 0) {
                const next = [...prev];
                next[lastIdx] = { ...next[lastIdx], text: msg.text };
                return next;
              }
              return [...prev, entry];
            }

            const lastInterimIdx = prev.findLastIndex(
              (e) => e.speaker === msg.speaker && !e.isFinal
            );
            if (lastInterimIdx >= 0) {
              const next = [...prev];
              next[lastInterimIdx] = { ...entry };
              return next;
            }
            return [...prev, entry];
          });
          break;

        case "llm_token":
          setAgentState("thinking");
          setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.speaker === "agent" && !last.isFinal) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: msg.accumulated },
              ];
            }
            return [
              ...prev,
              {
                id: `agent-streaming-${Date.now()}`,
                speaker: "agent" as const,
                text: msg.accumulated,
                isFinal: false,
                sessionTime: sessionStats.duration,
              },
            ];
          });
          break;

        case "pipeline_event":
          setPipelineState((prev) => ({
            ...prev,
            [msg.stage]: {
              state: msg.state as PipelineStage,
              latency: msg.latencyMs ?? prev[msg.stage as keyof typeof prev].latency,
              text: msg.text ?? prev[msg.stage as keyof typeof prev].text,
            },
          }));
          if (msg.stage === "llm" && msg.state === "active") setAgentState("thinking");
          if (msg.stage === "tts" && msg.state === "active") setAgentState("speaking");
          if (msg.stage === "tts" && msg.state === "complete") {
            setAgentState("idle");
            if (msg.latencyMs) {
              setSessionStats((s) => ({
                ...s,
                turns: s.turns + 1,
                latencies: [...s.latencies, msg.latencyMs],
              }));
            }
          }
          break;

        case "error":
          setError(msg.message);
          break;
      }
    },
    [queueAgentAudio, stopAgentAudio, sessionStats.duration]
  );

  const startSession = useCallback(async () => {
    setSessionState("connecting");
    setError(null);
    setTranscript([]);
    setSessionStats({ turns: 0, duration: 0, latencies: [] });
    setPipelineState({
      stt: { state: "idle", latency: null, text: "" },
      llm: { state: "idle", latency: null, text: "" },
      tts: { state: "idle", latency: null, text: "" },
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000,
        },
      });
      micStreamRef.current = stream;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;

      const micSource = audioCtx.createMediaStreamSource(stream);
      const micAnalyser = audioCtx.createAnalyser();
      micAnalyser.fftSize = 64;
      micSource.connect(micAnalyser);
      micAnalyserRef.current = micAnalyser;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/api/voice/browser-conversation?agentId=${id}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        ws.send(JSON.stringify({ type: "start_session" }));

        // Add audio worklet for PCM capture
        try {
          await audioCtx.audioWorklet.addModule(`${BASE_URL}/audio-processor.js`);
          const processor = new AudioWorkletNode(audioCtx, "audio-processor");
          micSource.connect(processor);

          processor.port.onmessage = (e) => {
            const { pcmData, rms } = e.data;
            if (ws.readyState === WebSocket.OPEN) {
              handleVAD(rms, pcmData, ws);
            }
          };
        } catch (err) {
          console.error("AudioWorklet failed:", err);
          setError("Microphone capture error. Please use a modern browser.");
        }

        startVisualization();
        setSessionState("active");
      };

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          handleServerMessage(msg);
        } catch {}
      };

      ws.onerror = () => {
        setError("WebSocket connection failed. Is the API server running?");
        setSessionState("idle");
      };

      ws.onclose = () => {
        if (sessionState === "active") setSessionState("ended");
        stopVisualization();
        stopAgentAudio();
      };
    } catch (err: any) {
      setError(
        err.name === "NotAllowedError"
          ? "Microphone access denied. Please allow microphone access and try again."
          : `Failed to start: ${err.message}`
      );
      setSessionState("idle");
    }
  }, [id, handleServerMessage, handleVAD, startVisualization, stopVisualization, stopAgentAudio]);

  const endSession = useCallback(() => {
    wsRef.current?.send(JSON.stringify({ type: "end_session" }));
    wsRef.current?.close();
    wsRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
    stopVisualization();
    stopAgentAudio();
    setSessionState("ended");
    setUserState("idle");
    setAgentState("idle");
  }, [stopVisualization, stopAgentAudio]);

  const exportTranscript = useCallback(() => {
    const agentName = agent?.name || "Agent";
    const lines = transcript
      .filter((t) => t.isFinal)
      .map(
        (t) =>
          `[${formatTime(t.sessionTime)}] ${t.speaker === "agent" ? agentName : "You"}: ${t.text}`
      )
      .join("\n");
    const blob = new Blob([lines], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `conversation-${agentName}-${new Date().toISOString().split("T")[0]}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [transcript, agent?.name]);

  const avgLatency =
    sessionStats.latencies.length > 0
      ? Math.round(
          sessionStats.latencies.reduce((a, b) => a + b, 0) /
            sessionStats.latencies.length
        )
      : null;

  const agentDotColor = {
    idle: "#6b7280",
    thinking: "#f59e0b",
    speaking: "#22c55e",
  }[agentState];

  const agentStatusLabel = {
    idle: "◎ LISTENING",
    thinking: "⟳ THINKING...",
    speaking: "◉ SPEAKING",
  }[agentState];

  const userDotColor = userState === "speaking" ? "#0d9488" : "#6b7280";
  const userStatusLabel = userState === "speaking" ? "● SPEAKING" : "○ LISTENING";

  return (
    <div
      style={{
        height: "100vh",
        display: "grid",
        gridTemplateRows: "56px 1fr 260px",
        background: "#09090b",
        color: "#f0f0f0",
        fontFamily: "inherit",
        overflow: "hidden",
      }}
    >
      {/* ── Keyframe styles ── */}
      <style>{`
        @keyframes scanner {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(200%); }
        }
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 20px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          background: "rgba(9,9,11,0.95)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={() => setLocation(`/app/agents/${id}`)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              color: "#9ca3af",
              cursor: "pointer",
              padding: "6px 12px",
              fontSize: 13,
            }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#fff" }}>
            {agent?.name || "Agent"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {agentInfo ? (
            <>
              <span style={{ fontSize: 12, color: "#6b7280", background: "rgba(255,255,255,0.04)", padding: "4px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.06)" }}>
                {agentInfo.llmModel}
              </span>
              <span style={{ color: "#374151", fontSize: 12 }}>·</span>
              <span style={{ fontSize: 12, color: "#6b7280", background: "rgba(255,255,255,0.04)", padding: "4px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.06)" }}>
                ElevenLabs
              </span>
              <span style={{ color: "#374151", fontSize: 12 }}>·</span>
              <span style={{ fontSize: 12, color: "#6b7280", background: "rgba(255,255,255,0.04)", padding: "4px 10px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.06)" }}>
                Nova-2
              </span>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "#374151" }}>Voice AI Platform</span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: sessionState === "active" ? "#22c55e" : sessionState === "connecting" ? "#f59e0b" : "#374151",
              animation: sessionState === "active" ? "pulse-dot 2s ease-in-out infinite" : "none",
            }}
          />
          <span style={{ fontSize: 12, color: "#6b7280" }}>
            {sessionState === "idle" ? "Idle" : sessionState === "connecting" ? "Connecting..." : sessionState === "active" ? "Live" : "Ended"}
          </span>
        </div>
      </header>

      {/* ── Main Area ──────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", overflow: "hidden" }}>

        {/* Left: Audio Visualization */}
        <div
          style={{
            borderRight: "1px solid rgba(255,255,255,0.05)",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            overflow: "hidden",
          }}
        >
          {/* Agent viz */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#6b7280", marginBottom: 8 }}>
              AGENT
            </div>
            <div
              style={{
                background: "rgba(124,58,237,0.06)",
                border: "1px solid rgba(124,58,237,0.15)",
                borderRadius: 12,
                padding: "12px 16px",
                height: "calc(100% - 28px)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <div
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: agentDotColor,
                    animation: agentState === "speaking" ? "pulse-dot 0.8s ease-in-out infinite" : "none",
                  }}
                />
                <span style={{ fontSize: 11, fontWeight: 600, color: agentDotColor, letterSpacing: "0.05em" }}>
                  {agentStatusLabel}
                </span>
              </div>
              <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
                {agentState === "speaking" ? (
                  <FrequencyBars data={agentFrequency} color="#7c3aed" />
                ) : agentState === "thinking" ? (
                  <FrequencyBars data={[]} color="#f59e0b" animate animationType="thinking" />
                ) : (
                  <FrequencyBars data={new Array(32).fill(0)} color="#374151" />
                )}
              </div>
            </div>
          </div>

          {/* User viz */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#6b7280", marginBottom: 8 }}>
              YOU
            </div>
            <div
              style={{
                background: "rgba(13,148,136,0.06)",
                border: "1px solid rgba(13,148,136,0.15)",
                borderRadius: 12,
                padding: "12px 16px",
                height: "calc(100% - 28px)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <div
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: userDotColor,
                    animation: userState === "speaking" ? "pulse-dot 0.6s ease-in-out infinite" : "none",
                  }}
                />
                <span style={{ fontSize: 11, fontWeight: 600, color: userDotColor, letterSpacing: "0.05em" }}>
                  {userStatusLabel}
                </span>
              </div>
              <div style={{ flex: 1, display: "flex", alignItems: "center" }}>
                <FrequencyBars data={micFrequency} color="#0d9488" />
              </div>
            </div>
          </div>

          {/* Mode controls */}
          <div
            style={{
              background: "rgba(255,255,255,0.02)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 12,
              padding: "12px",
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: "#4b5563", marginBottom: 10 }}>
              DETECTION MODE
            </div>
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              {(["auto", "push"] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setVadMode(mode)}
                  style={{
                    flex: 1,
                    padding: "6px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 500,
                    border: "none",
                    cursor: "pointer",
                    background: vadMode === mode ? "#7c3aed" : "rgba(255,255,255,0.04)",
                    color: vadMode === mode ? "#fff" : "#6b7280",
                    transition: "all 0.15s",
                  }}
                  disabled={sessionState !== "active"}
                >
                  {mode === "auto" ? "Auto-detect" : "Push-to-talk"}
                </button>
              ))}
            </div>
            {vadMode === "auto" ? (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 11, color: "#6b7280" }}>Sensitivity</span>
                  <span style={{ fontSize: 11, color: "#9ca3af", fontFamily: "monospace" }}>
                    {Math.round(vadSensitivity * 1000) / 10}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={50}
                  value={Math.round(vadSensitivity * 1000)}
                  onChange={(e) => setVadSensitivity(Number(e.target.value) / 1000)}
                  style={{ width: "100%", accentColor: "#7c3aed" }}
                />
              </div>
            ) : (
              <p style={{ fontSize: 11, color: "#4b5563", textAlign: "center" }}>
                Hold <kbd style={{ background: "rgba(255,255,255,0.08)", borderRadius: 4, padding: "1px 5px" }}>Space</kbd> or hold button to speak
              </p>
            )}

            {vadMode === "push" && sessionState === "active" && (
              <button
                onPointerDown={() => {
                  isPushHeldRef.current = true;
                  vadActiveRef.current = true;
                  setUserState("speaking");
                  wsRef.current?.send(JSON.stringify({ type: "vad_speech_start" }));
                }}
                onPointerUp={() => {
                  isPushHeldRef.current = false;
                  vadActiveRef.current = false;
                  setUserState("idle");
                  wsRef.current?.send(JSON.stringify({ type: "vad_speech_end" }));
                }}
                style={{
                  width: "100%",
                  marginTop: 8,
                  padding: "10px",
                  borderRadius: 10,
                  border: "none",
                  background: userState === "speaking" ? "#0d9488" : "rgba(13,148,136,0.15)",
                  color: userState === "speaking" ? "#fff" : "#0d9488",
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  userSelect: "none",
                }}
              >
                <Mic size={16} />
                {userState === "speaking" ? "Recording..." : "Hold to Speak"}
              </button>
            )}
          </div>
        </div>

        {/* Right: Pipeline */}
        <div
          style={{
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            overflow: "auto",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#6b7280", marginBottom: 4 }}>
            PIPELINE
          </div>

          {error && (
            <div
              style={{
                background: "rgba(239,68,68,0.1)",
                border: "1px solid rgba(239,68,68,0.2)",
                borderRadius: 10,
                padding: "10px 14px",
                color: "#fca5a5",
                fontSize: 13,
              }}
            >
              ⚠️ {error}
            </div>
          )}

          <PipelineCard
            icon={<Mic size={16} />}
            label="STT"
            model="Deepgram Nova-2"
            stageState={pipelineState.stt}
            color="#3b82f6"
          />

          <PipelineCard
            icon={<Cpu size={16} />}
            label="LLM"
            model={agentInfo?.llmModel || agent?.llmModel || "GPT-4o-mini"}
            stageState={pipelineState.llm}
            color="#f59e0b"
          />

          <PipelineCard
            icon={<Volume2 size={16} />}
            label="TTS"
            model="ElevenLabs Turbo v2"
            stageState={pipelineState.tts}
            color="#7c3aed"
          />

          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 12, color: "#4b5563" }}>Total E2E:</span>
            <span style={{ fontSize: 12, color: avgLatency ? "#22c55e" : "#374151", fontFamily: "monospace", fontWeight: 600 }}>
              {avgLatency ? `${avgLatency}ms` : "—"}
            </span>
          </div>

          {/* Session stats */}
          <div
            style={{
              background: "rgba(255,255,255,0.02)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 12,
              padding: "14px 16px",
              marginTop: "auto",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#4b5563", marginBottom: 10 }}>
              SESSION STATS
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[
                { label: "Turns", value: sessionStats.turns },
                { label: "Duration", value: formatTime(sessionStats.duration) },
                { label: "Avg Latency", value: avgLatency ? `${avgLatency}ms` : "—" },
                { label: "Model", value: agentInfo?.llmModel?.replace("gpt-", "GPT-") || "—" },
              ].map(({ label, value }) => (
                <div key={label}>
                  <div style={{ fontSize: 10, color: "#4b5563", marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#e5e7eb", fontFamily: "monospace" }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Bottom: Transcript ─────────────────────────────────────────── */}
      <div
        style={{
          borderTop: "1px solid rgba(255,255,255,0.05)",
          display: "grid",
          gridTemplateRows: "40px 1fr 48px",
          overflow: "hidden",
        }}
      >
        {/* Transcript header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 16px",
            borderBottom: "1px solid rgba(255,255,255,0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Radio size={13} style={{ color: "#6b7280" }} />
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#6b7280" }}>
              LIVE TRANSCRIPT
            </span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={() => {
                if (confirm("Clear the transcript?")) setTranscript([]);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 12,
                color: "#6b7280",
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 6,
                padding: "3px 10px",
                cursor: "pointer",
              }}
            >
              <Trash2 size={12} /> Clear
            </button>
            <button
              onClick={exportTranscript}
              disabled={transcript.length === 0}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 12,
                color: "#6b7280",
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 6,
                padding: "3px 10px",
                cursor: "pointer",
                opacity: transcript.length === 0 ? 0.4 : 1,
              }}
            >
              <Download size={12} /> Export
            </button>
          </div>
        </div>

        {/* Transcript scroll area */}
        <div
          style={{
            overflowY: "auto",
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {transcript.length === 0 && (
            <div style={{ textAlign: "center", color: "#374151", fontSize: 13, paddingTop: 16 }}>
              {sessionState === "idle" || sessionState === "ended"
                ? "Start a conversation to see the transcript here."
                : "Waiting for conversation to begin..."}
            </div>
          )}
          {transcript.map((entry) => (
            <TranscriptBubble
              key={entry.id}
              entry={entry}
              agentName={agent?.name || "Agent"}
              formatTime={formatTime}
            />
          ))}
          <div ref={transcriptEndRef} />
        </div>

        {/* Bottom action bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 16px",
            borderTop: "1px solid rgba(255,255,255,0.04)",
            gap: 12,
          }}
        >
          <div style={{ flex: 1 }}>
            {sessionState === "idle" && (
              <button
                onClick={startSession}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "#7c3aed",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 24px",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "background 0.15s",
                }}
              >
                <Mic size={16} /> Start Conversation
              </button>
            )}
            {sessionState === "connecting" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#f59e0b", fontSize: 13 }}>
                <div
                  style={{
                    width: 14,
                    height: 14,
                    border: "2px solid #f59e0b",
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "spin 0.8s linear infinite",
                  }}
                />
                Connecting...
              </div>
            )}
            {sessionState === "active" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#22c55e", fontSize: 13, fontWeight: 500 }}>
                <div
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#22c55e",
                    animation: "pulse-dot 1.5s ease-in-out infinite",
                  }}
                />
                Conversation active
              </div>
            )}
            {sessionState === "ended" && (
              <button
                onClick={() => {
                  setSessionState("idle");
                  setAgentState("idle");
                  setUserState("idle");
                  setMicFrequency(new Array(32).fill(0));
                  setAgentFrequency(new Array(32).fill(0));
                  setPipelineState({
                    stt: { state: "idle", latency: null, text: "" },
                    llm: { state: "idle", latency: null, text: "" },
                    tts: { state: "idle", latency: null, text: "" },
                  });
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "#7c3aed",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 24px",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Mic size={16} /> New Conversation
              </button>
            )}
          </div>

          {sessionState === "active" && (
            <button
              onClick={endSession}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "rgba(239,68,68,0.1)",
                color: "#f87171",
                border: "1px solid rgba(239,68,68,0.2)",
                borderRadius: 10,
                padding: "10px 20px",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Square size={14} /> End Session
            </button>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
