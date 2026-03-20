import { useState, useEffect, useRef, useCallback } from "react";
import { Phone, PhoneOff, Mic, MicOff, X, Bot, User, Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface DialPadProps {
  isOpen: boolean;
  onClose: () => void;
  agentId: string;
  agentName: string;
  greetingMessage?: string;
}

type CallState = "idle" | "dialing" | "ringing" | "in_call" | "ended" | "failed";

interface TranscriptEntry {
  id: string;
  speaker: "AGENT" | "CALLER";
  text: string;
  interim?: boolean;
}

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const TEST_NUMBER = "+8801817128134";

// ── Web Audio helpers ─────────────────────────────────────────────────────────
function createAudioCtx() {
  return new (window.AudioContext || (window as any).webkitAudioContext)();
}

// DTMF tone for keypad presses
const DTMF: Record<string, [number, number]> = {
  "1": [697, 1209], "2": [697, 1336], "3": [697, 1477],
  "4": [770, 1209], "5": [770, 1336], "6": [770, 1477],
  "7": [852, 1209], "8": [852, 1336], "9": [852, 1477],
  "*": [941, 1209], "0": [941, 1336], "#": [941, 1477],
};

function playDTMF(key: string, ctx: AudioContext) {
  const freqs = DTMF[key];
  if (!freqs) return;
  const [f1, f2] = freqs;
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  gain.connect(ctx.destination);
  [f1, f2].forEach(freq => {
    const osc = ctx.createOscillator();
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.12);
  });
}

// US-standard ringing tone: 440 + 480 Hz, 2s on / 4s off
function startRinging(ctx: AudioContext): () => void {
  let stopped = false;
  const RING_ON = 2.0;
  const RING_OFF = 4.0;

  const ring = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.05);
    gain.gain.setValueAtTime(0.12, now + RING_ON - 0.05);
    gain.gain.linearRampToValueAtTime(0, now + RING_ON);
    gain.connect(ctx.destination);
    [440, 480].forEach(freq => {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + RING_ON);
    });
    setTimeout(() => ring(), (RING_ON + RING_OFF) * 1000);
  };

  ring();
  return () => { stopped = true; };
}

// Short "connected" beep
function playConnectBeep(ctx: AudioContext) {
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.1, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
  gain.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.frequency.value = 880;
  osc.connect(gain);
  osc.start(now);
  osc.stop(now + 0.3);
}

// Short "end call" descending beep
function playEndBeep(ctx: AudioContext) {
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
  gain.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(480, now);
  osc.frequency.linearRampToValueAtTime(320, now + 0.4);
  osc.connect(gain);
  osc.start(now);
  osc.stop(now + 0.4);
}
// ─────────────────────────────────────────────────────────────────────────────

export function DialPad({ isOpen, onClose, agentId, agentName }: DialPadProps) {
  const [phoneNumber, setPhoneNumber] = useState(TEST_NUMBER);
  const [callState, setCallState] = useState<CallState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [interimText, setInterimText] = useState<string>("");
  const [callDuration, setCallDuration] = useState(0);
  const [callSid, setCallSid] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [pipelineErrors, setPipelineErrors] = useState<string[]>([]);
  const [hasTwilio, setHasTwilio] = useState<boolean | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopRingingRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const getAudio = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = createAudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  useEffect(() => {
    if (isOpen && hasTwilio === null) {
      fetch(`${BASE_URL}/api/voice/token`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId }),
      }).then(r => setHasTwilio(r.ok)).catch(() => setHasTwilio(false));
    }
  }, [isOpen, agentId, hasTwilio]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const stopRinging = useCallback(() => {
    if (stopRingingRef.current) { stopRingingRef.current(); stopRingingRef.current = null; }
  }, []);

  const startTimer = useCallback(() => {
    timerRef.current = setInterval(() => setCallDuration(d => d + 1), 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  const connectSSE = useCallback((sid: string) => {
    sseRef.current?.close();
    const es = new EventSource(`${BASE_URL}/api/realtime/call/${encodeURIComponent(sid)}`, { withCredentials: true });

    es.addEventListener("transcript", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setInterimText("");
      setTranscript(prev => {
        const filtered = prev.filter(t => !t.interim);
        return [...filtered, { id: crypto.randomUUID(), speaker: data.speaker, text: data.text, interim: false }];
      });
    });

    es.addEventListener("transcript_interim", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      if (data.speaker === "CALLER") setInterimText(data.text);
    });

    es.addEventListener("status_update", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      const s = data.status as string;
      if (s === "RINGING") {
        setCallState("ringing");
        setStatusMsg("Ringing...");
      } else if (s === "IN_PROGRESS") {
        stopRinging();
        setCallState("in_call");
        setStatusMsg("");
        startTimer();
        try { playConnectBeep(getAudio()); } catch {}
      } else if (s === "COMPLETED") {
        stopRinging();
        stopTimer();
        setCallState("ended");
        setStatusMsg("Call ended");
        try { playEndBeep(getAudio()); } catch {}
      } else if (s === "FAILED" || s === "BUSY" || s === "NO_ANSWER") {
        stopRinging();
        stopTimer();
        setCallState("failed");
        const msgs: Record<string, string> = { FAILED: "Call failed", BUSY: "Line busy", NO_ANSWER: "No answer" };
        setStatusMsg(msgs[s] || "Call failed");
      }
    });

    es.addEventListener("call_ended", () => {
      stopRinging();
      stopTimer();
      setInterimText("");
      setCallState(prev => prev === "failed" ? prev : "ended");
      setStatusMsg("Call ended");
      try { playEndBeep(getAudio()); } catch {}
    });

    es.addEventListener("pipeline_error", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        if (data?.message) {
          setPipelineErrors(prev => [...prev.slice(-4), data.message]);
          toast.error(data.message, { duration: 6000 });
        }
      } catch {}
    });

    es.addEventListener("pipeline_warning", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        if (data?.message) {
          toast.warning(data.message, { duration: 8000 });
        }
      } catch {}
    });

    sseRef.current = es;
  }, [stopRinging, startTimer, stopTimer, getAudio]);

  const handleKeyPress = (key: string) => {
    if (callState === "idle" || callState === "ended" || callState === "failed") {
      setPhoneNumber(prev => prev + key);
    }
    try { playDTMF(key, getAudio()); } catch {}
  };

  const handleBackspace = () => setPhoneNumber(prev => prev.slice(0, -1));
  const handleClear = () => setPhoneNumber("");

  const handleRealCall = async () => {
    if (!phoneNumber) { toast.error("Enter a phone number first"); return; }
    setCallState("dialing");
    setStatusMsg("Dialing...");
    setTranscript([]);
    setCallDuration(0);

    try {
      const res = await fetch(`${BASE_URL}/api/voice/initiate`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, phone: phoneNumber }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to call");
      }
      const data = await res.json();
      setCallSid(data.callSid);
      setCallState("ringing");
      setStatusMsg("Ringing...");

      // Start ringing sound
      stopRingingRef.current = startRinging(getAudio());

      connectSSE(data.callSid);
    } catch (err: any) {
      setCallState("failed");
      setStatusMsg(err.message || "Call failed");
      toast.error(err.message || "Failed to initiate call");
    }
  };

  const handleSimulate = async () => {
    setCallState("dialing");
    setStatusMsg("Connecting...");
    setTranscript([]);
    setCallDuration(0);

    try {
      const res = await fetch(`${BASE_URL}/api/voice/simulate`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, phone: phoneNumber }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setCallSid(data.callSid);

      // Short fake ringing for simulation
      const ctx = getAudio();
      const stop = startRinging(ctx);
      stopRingingRef.current = stop;
      setTimeout(() => {
        stop();
        stopRingingRef.current = null;
        setCallState("in_call");
        setStatusMsg("");
        playConnectBeep(ctx);
        startTimer();
        connectSSE(data.callSid);
      }, 2500);
    } catch (err: any) {
      toast.error(err.message || "Failed to initiate call");
      setCallState("idle");
      setStatusMsg("");
    }
  };

  const handleHangup = async () => {
    stopRinging();
    stopTimer();
    playEndBeep(getAudio());
    setCallState("ended");
    setStatusMsg("Call ended");
    sseRef.current?.close();

    if (callSid && !callSid.startsWith("sim_")) {
      try {
        await fetch(`${BASE_URL}/api/voice/hangup`, {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callSid }),
        });
      } catch {}
    }
  };

  const handleReset = () => {
    sseRef.current?.close();
    stopRinging();
    stopTimer();
    setCallState("idle");
    setPhoneNumber(TEST_NUMBER);
    setTranscript([]);
    setInterimText("");
    setPipelineErrors([]);
    setCallDuration(0);
    setCallSid(null);
    setStatusMsg("");
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${m}:${sec}`;
  };

  const isActive = callState === "dialing" || callState === "ringing" || callState === "in_call";
  const isDone = callState === "ended" || callState === "failed";
  const canDial = callState === "idle" || callState === "ended" || callState === "failed";

  const keys = [
    ["1", "2", "3"],
    ["4", "5", "6"],
    ["7", "8", "9"],
    ["*", "0", "#"],
  ];

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-md"
      onClick={e => e.target === e.currentTarget && handleClose()}
    >
      <div className="bg-[#0d0d1a] border border-white/10 rounded-3xl shadow-2xl shadow-violet-900/30 w-full max-w-sm mx-4 overflow-hidden">

        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="relative bg-gradient-to-b from-violet-950/60 to-transparent px-6 pt-6 pb-4 text-center">
          <button onClick={handleClose} className="absolute top-4 right-4 text-white/30 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>

          {/* Agent avatar with pulsing ring during call */}
          <div className={cn(
            "w-16 h-16 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center mx-auto mb-3 shadow-lg shadow-violet-500/30 transition-all",
            callState === "ringing" && "animate-pulse ring-4 ring-violet-400/40",
            callState === "in_call" && "ring-4 ring-green-400/40",
          )}>
            <Bot className="w-8 h-8 text-white" />
          </div>

          <h3 className="font-bold text-white text-lg">{agentName}</h3>
          <p className="text-white/40 text-xs mt-0.5">AI Voice Agent</p>

          {/* Status line */}
          <div className="mt-3 min-h-[28px] flex items-center justify-center gap-2">
            {callState === "dialing" && (
              <>
                <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
                <span className="text-yellow-300 text-sm font-medium">Dialing...</span>
              </>
            )}
            {callState === "ringing" && (
              <>
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-[pulse_1s_ease-in-out_infinite]" />
                <span className="text-blue-300 text-sm font-medium">Ringing...</span>
              </>
            )}
            {callState === "in_call" && (
              <>
                <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                <span className="text-green-400 text-sm font-mono font-semibold">{formatDuration(callDuration)}</span>
              </>
            )}
            {callState === "ended" && (
              <span className="text-white/40 text-sm">Call ended · {formatDuration(callDuration)}</span>
            )}
            {callState === "failed" && (
              <span className="text-red-400 text-sm font-medium">{statusMsg || "Call failed"}</span>
            )}
          </div>
        </div>

        {/* ── Transcript ──────────────────────────────────────────── */}
        {(callState === "in_call" || isDone) && (transcript.length > 0 || interimText || pipelineErrors.length > 0) && (
          <div className="mx-4 mb-3 h-36 overflow-y-auto rounded-xl bg-white/5 border border-white/5 p-3 space-y-2 text-xs">
            {transcript.length === 0 && !interimText && (
              <p className="text-white/25 text-center py-2 italic">Waiting for voice activity...</p>
            )}
            {transcript.map(t => (
              <div key={t.id} className={cn("flex gap-2", t.speaker === "AGENT" ? "flex-row" : "flex-row-reverse")}>
                <div className={cn("w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center",
                  t.speaker === "AGENT" ? "bg-violet-500/30" : "bg-indigo-500/30")}>
                  {t.speaker === "AGENT"
                    ? <Bot className="w-3 h-3 text-violet-300" />
                    : <User className="w-3 h-3 text-indigo-300" />}
                </div>
                <div className={cn("rounded-xl px-2.5 py-1.5 max-w-[75%]",
                  t.speaker === "AGENT" ? "bg-violet-500/15 text-violet-100" : "bg-indigo-500/15 text-indigo-100")}>
                  {t.text}
                </div>
              </div>
            ))}
            {interimText && (
              <div className="flex gap-2 flex-row-reverse">
                <div className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center bg-indigo-500/20">
                  <User className="w-3 h-3 text-indigo-400" />
                </div>
                <div className="rounded-xl px-2.5 py-1.5 max-w-[75%] bg-indigo-500/8 text-indigo-300/60 italic">
                  {interimText}…
                </div>
              </div>
            )}
            {pipelineErrors.map((err, i) => (
              <div key={i} className="rounded-lg px-2.5 py-1.5 bg-red-500/10 border border-red-500/20 text-red-300 text-[10px]">
                ⚠ {err}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}

        {/* ── Phone number display ──────────────────────────────── */}
        {canDial && (
          <div className="mx-4 mb-3">
            <div className="bg-white/5 rounded-2xl px-4 py-3 flex items-center border border-white/8">
              <span className={cn("text-xl font-mono tracking-wider flex-1 text-center", phoneNumber ? "text-white" : "text-white/25")}>
                {phoneNumber || "+880 __________"}
              </span>
              {phoneNumber.length > 0 && (
                <div className="flex items-center gap-1 ml-2">
                  <button onClick={handleBackspace} className="text-white/30 hover:text-white/70 p-1 transition-colors">
                    <Delete className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
            {phoneNumber === TEST_NUMBER && (
              <p className="text-center text-xs text-violet-400/60 mt-1.5">Test number pre-filled</p>
            )}
          </div>
        )}

        {/* ── Keypad ───────────────────────────────────────────── */}
        {canDial && (
          <div className="px-5 pb-2">
            <div className="grid grid-cols-3 gap-2.5">
              {keys.flat().map(key => (
                <button
                  key={key}
                  onClick={() => handleKeyPress(key)}
                  className="h-13 rounded-2xl bg-white/6 border border-white/6 text-white text-xl font-medium hover:bg-white/12 hover:border-white/10 active:scale-95 transition-all py-3"
                >
                  {key}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── Call Controls ────────────────────────────────────── */}
        <div className="px-5 py-5">
          {canDial ? (
            <div className="space-y-2.5">
              {/* Real call button */}
              {hasTwilio && (
                <button
                  onClick={handleRealCall}
                  disabled={!phoneNumber}
                  className="w-full h-14 rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 text-white font-semibold text-base flex items-center justify-center gap-2.5 hover:opacity-90 active:scale-[0.98] transition-all shadow-lg shadow-green-500/25 disabled:opacity-30 disabled:pointer-events-none"
                >
                  <Phone className="w-5 h-5" />
                  Call {phoneNumber || "..."}
                </button>
              )}

              {/* Simulate button */}
              <button
                onClick={handleSimulate}
                className="w-full h-11 rounded-2xl bg-white/6 border border-white/10 text-white/60 text-sm flex items-center justify-center gap-2 hover:bg-white/10 hover:text-white/80 transition-all"
              >
                <Bot className="w-4 h-4" />
                Simulate Test Call
              </button>

              {hasTwilio === false && (
                <p className="text-center text-xs text-white/25 pt-1">
                  Configure Twilio in Settings → Voice Pipeline for real calls
                </p>
              )}

              {isDone && (
                <button onClick={handleReset} className="w-full text-xs text-white/30 hover:text-white/50 py-1 transition-colors">
                  New call
                </button>
              )}
            </div>
          ) : isActive ? (
            <div className="flex items-center justify-around">
              {callState === "in_call" ? (
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className={cn(
                    "w-14 h-14 rounded-full flex items-center justify-center transition-all border",
                    isMuted
                      ? "bg-red-500/20 text-red-400 border-red-500/30"
                      : "bg-white/8 text-white/60 border-white/10 hover:bg-white/15"
                  )}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              ) : (
                <div className="w-14 h-14" />
              )}

              {/* Big red hang up */}
              <button
                onClick={handleHangup}
                className="w-18 h-18 rounded-full bg-red-500 text-white flex items-center justify-center shadow-xl shadow-red-500/40 hover:bg-red-600 active:scale-95 transition-all w-16 h-16"
              >
                <PhoneOff className="w-7 h-7" />
              </button>

              <div className="w-14 h-14" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
