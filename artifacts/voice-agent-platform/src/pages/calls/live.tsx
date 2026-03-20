import { useState, useEffect, useRef } from "react";
import { AppLayout } from "@/components/layout";
import { Card, Badge } from "@/components/ui-elements";
import { cn } from "@/lib/utils";
import {
  PhoneCall, Phone, User, Bot, Wifi, X, PhoneOff,
  UserCog, AlertCircle, ChevronRight,
} from "lucide-react";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

interface TranscriptTurn {
  id: string;
  speaker: "AGENT" | "CALLER";
  text: string;
  ts: number;
}

interface LiveCall {
  id: string;
  callSid: string;
  agentName: string;
  leadName: string;
  leadPhone: string;
  status: string;
  transferNumber: string;
  agentAmplitudes: number[];
  callerAmplitudes: number[];
  transcript: TranscriptTurn[];
}

const BARS = 28;
const MAX_HISTORY = BARS;

function formatDur(s: number) {
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

// ── Live Call Monitor Drawer ─────────────────────────────────────────────────
function LiveCallMonitor({
  call,
  timer,
  onClose,
}: {
  call: LiveCall;
  timer: number;
  onClose: () => void;
}) {
  const [interimText, setInterimText] = useState("");
  const [interimSpeaker, setInterimSpeaker] = useState<"AGENT" | "CALLER" | null>(null);
  const [transferTo, setTransferTo] = useState(call.transferNumber || "");
  const [isEndingCall, setIsEndingCall] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [actionError, setActionError] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const agentSpeaking = (call.agentAmplitudes[call.agentAmplitudes.length - 1] ?? 0) > 15;
  const callerSpeaking = (call.callerAmplitudes[call.callerAmplitudes.length - 1] ?? 0) > 15;
  const credits = (timer / 60).toFixed(2);

  // Per-call SSE for interim transcripts
  useEffect(() => {
    const es = new EventSource(`${BASE_URL}/api/realtime/call/${call.callSid}`, { withCredentials: true });
    es.addEventListener("transcript_interim", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setInterimText(data.text);
      setInterimSpeaker(data.speaker);
    });
    es.addEventListener("transcript", () => {
      setInterimText("");
      setInterimSpeaker(null);
    });
    return () => es.close();
  }, [call.callSid]);

  // Auto-scroll on new transcript content
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [call.transcript.length, interimText]);

  const handleEndCall = async () => {
    setIsEndingCall(true);
    setActionError("");
    try {
      const r = await fetch(`${BASE_URL}/api/voice/hangup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ callSid: call.callSid }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error || "Failed"); }
      onClose();
    } catch (e: any) {
      setActionError(e.message);
      setIsEndingCall(false);
    }
  };

  const handleTransfer = async () => {
    if (!transferTo.trim()) return;
    setIsTransferring(true);
    setActionError("");
    try {
      const r = await fetch(`${BASE_URL}/api/voice/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ callSid: call.callSid, transferTo: transferTo.trim() }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error || "Failed"); }
      onClose();
    } catch (e: any) {
      setActionError(e.message);
      setIsTransferring(false);
    }
  };

  const agentBars = call.agentAmplitudes.length < BARS
    ? [...new Array(BARS - call.agentAmplitudes.length).fill(0), ...call.agentAmplitudes]
    : call.agentAmplitudes;

  const callerBars = call.callerAmplitudes.length < BARS
    ? [...new Array(BARS - call.callerAmplitudes.length).fill(0), ...call.callerAmplitudes]
    : call.callerAmplitudes;

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer — slides in from right */}
      <div className="w-full max-w-5xl flex flex-col bg-background border-l border-white/10 shadow-2xl overflow-hidden">

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-card/60 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center">
                <PhoneCall className="w-6 h-6 text-green-400" />
              </div>
              <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-green-500 border-2 border-background animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold">{call.leadName || "Unknown Caller"}</h2>
                <Badge variant="success" className="animate-pulse text-xs">Live</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {call.leadPhone && <span className="font-mono mr-2">{call.leadPhone}</span>}
                Agent: <span className="text-foreground/80">{call.agentName}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <div className="text-right">
              <p className="text-2xl font-bold font-mono text-green-400">{formatDur(timer)}</p>
              <p className="text-xs text-muted-foreground">{credits} credits used</p>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ── Body ── */}
        <div className="flex-1 flex overflow-hidden min-h-0">

          {/* Left: Waveform panels + controls */}
          <div className="w-72 flex-shrink-0 flex flex-col gap-4 p-5 border-r border-white/10 bg-card/20 overflow-y-auto">

            {/* Agent waveform */}
            <div className={cn(
              "flex flex-col rounded-2xl p-4 border-2 transition-all duration-300",
              agentSpeaking ? "border-violet-500/60 bg-violet-500/10" : "border-white/5 bg-white/2"
            )}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-violet-400" />
                  <span className="text-sm font-semibold text-violet-300 truncate max-w-[120px]">{call.agentName}</span>
                </div>
                <span className={cn(
                  "text-xs font-semibold px-2 py-0.5 rounded-full transition-all",
                  agentSpeaking ? "bg-violet-500/30 text-violet-300" : "bg-white/5 text-muted-foreground"
                )}>
                  {agentSpeaking ? "Speaking" : "Listening"}
                </span>
              </div>
              <div className="flex items-end gap-0.5 h-16">
                {agentBars.map((v, i) => (
                  <div
                    key={i}
                    className={cn("flex-1 rounded-full transition-all duration-100", agentSpeaking ? "bg-violet-500" : "bg-violet-500/30")}
                    style={{ height: `${Math.max(5, v)}%` }}
                  />
                ))}
              </div>
            </div>

            {/* Caller waveform */}
            <div className={cn(
              "flex flex-col rounded-2xl p-4 border-2 transition-all duration-300",
              callerSpeaking ? "border-teal-500/60 bg-teal-500/10" : "border-white/5 bg-white/2"
            )}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-teal-400" />
                  <span className="text-sm font-semibold text-teal-300">Caller</span>
                </div>
                <span className={cn(
                  "text-xs font-semibold px-2 py-0.5 rounded-full transition-all",
                  callerSpeaking ? "bg-teal-500/30 text-teal-300" : "bg-white/5 text-muted-foreground"
                )}>
                  {callerSpeaking ? "Speaking" : "Listening"}
                </span>
              </div>
              <div className="flex items-end gap-0.5 h-16">
                {callerBars.map((v, i) => (
                  <div
                    key={i}
                    className={cn("flex-1 rounded-full transition-all duration-100", callerSpeaking ? "bg-teal-500" : "bg-teal-500/30")}
                    style={{ height: `${Math.max(5, v)}%` }}
                  />
                ))}
              </div>
            </div>

            <div className="flex-1" />

            {/* Error message */}
            {actionError && (
              <div className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 px-3 py-2.5 rounded-lg border border-red-500/20">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                {actionError}
              </div>
            )}

            {/* Transfer section */}
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Transfer to Human</label>
              <input
                type="tel"
                value={transferTo}
                onChange={e => setTransferTo(e.target.value)}
                placeholder="+1 555 000 0000"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary/50 focus:bg-white/8 transition-all"
              />
              <button
                onClick={handleTransfer}
                disabled={isTransferring || !transferTo.trim()}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-sm transition-all"
              >
                <UserCog className="w-4 h-4" />
                {isTransferring ? "Transferring..." : "Transfer to Human"}
              </button>
            </div>

            {/* End Call */}
            <button
              onClick={handleEndCall}
              disabled={isEndingCall}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm transition-all"
            >
              <PhoneOff className="w-4 h-4" />
              {isEndingCall ? "Ending Call..." : "End Call"}
            </button>
          </div>

          {/* Right: Transcript */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0">
            <div className="px-5 py-3 border-b border-white/10 text-xs text-muted-foreground font-semibold uppercase tracking-wider flex-shrink-0 bg-card/10">
              Live Transcript
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {call.transcript.length === 0 && !interimText ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
                  <Phone className="w-8 h-8 opacity-20" />
                  <p className="text-sm">Transcript will appear here as the call progresses…</p>
                </div>
              ) : null}

              {call.transcript.map((turn) => (
                <div
                  key={turn.id}
                  className={cn(
                    "flex flex-col animate-bubble-in",
                    turn.speaker === "AGENT" ? "items-end" : "items-start"
                  )}
                >
                  <span className="text-xs text-muted-foreground mb-1 px-1 font-medium">
                    {turn.speaker === "AGENT" ? call.agentName : (call.leadName || "Caller")}
                  </span>
                  <div className={cn(
                    "max-w-[88%] px-4 py-2.5 rounded-2xl text-sm border leading-relaxed",
                    turn.speaker === "AGENT"
                      ? "bg-violet-500/20 border-violet-500/30 text-violet-100 rounded-br-sm"
                      : "bg-white/5 border-white/10 text-foreground/90 rounded-bl-sm"
                  )}>
                    {turn.text}
                  </div>
                </div>
              ))}

              {/* Interim bubble — italic, dimmed */}
              {interimText && interimSpeaker && (
                <div className={cn(
                  "flex flex-col",
                  interimSpeaker === "AGENT" ? "items-end" : "items-start"
                )}>
                  <span className="text-xs text-muted-foreground mb-1 px-1 font-medium opacity-60">
                    {interimSpeaker === "AGENT" ? call.agentName : (call.leadName || "Caller")}
                  </span>
                  <div className={cn(
                    "max-w-[88%] px-4 py-2.5 rounded-2xl text-sm border leading-relaxed italic opacity-50",
                    interimSpeaker === "AGENT"
                      ? "bg-violet-500/10 border-violet-500/15 text-violet-200 rounded-br-sm"
                      : "bg-white/3 border-white/5 text-foreground/70 rounded-bl-sm"
                  )}>
                    {interimText}
                  </div>
                </div>
              )}

              <div ref={transcriptEndRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function LiveCallsPage() {
  const [calls, setCalls] = useState<LiveCall[]>([]);
  const [timers, setTimers] = useState<Record<string, number>>({});
  const [isConnected, setIsConnected] = useState(false);
  const [monitorCallSid, setMonitorCallSid] = useState<string | null>(null);

  // Global SSE feed
  useEffect(() => {
    const es = new EventSource(`${BASE_URL}/api/realtime/feed`, { withCredentials: true });
    es.addEventListener("open" as any, () => setIsConnected(true));
    es.addEventListener("error" as any, () => setIsConnected(false));

    es.addEventListener("call_started", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setCalls(prev => [...prev.filter(c => c.callSid !== data.callSid), {
        id: data.id,
        callSid: data.callSid,
        agentName: data.agentName,
        leadName: data.leadName,
        leadPhone: data.leadPhone || "",
        status: "IN_PROGRESS",
        transferNumber: data.transferNumber || "",
        agentAmplitudes: new Array(BARS).fill(0),
        callerAmplitudes: new Array(BARS).fill(0),
        transcript: [],
      }]);
    });

    es.addEventListener("transcript", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setCalls(prev => prev.map(c => {
        if (c.callSid !== data.callSid) return c;
        const newTurn: TranscriptTurn = {
          id: crypto.randomUUID(),
          speaker: data.speaker,
          text: data.text,
          ts: Date.now(),
        };
        return { ...c, transcript: [...c.transcript, newTurn] };
      }));
    });

    es.addEventListener("amplitude", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setCalls(prev => prev.map(c => {
        if (c.callSid !== data.callSid) return c;
        const val = Math.min(100, Math.max(0, data.value * 2));
        if (data.speaker === "AGENT") {
          return { ...c, agentAmplitudes: [...c.agentAmplitudes.slice(-(MAX_HISTORY - 1)), val] };
        } else {
          return { ...c, callerAmplitudes: [...c.callerAmplitudes.slice(-(MAX_HISTORY - 1)), val] };
        }
      }));
    });

    es.addEventListener("call_ended", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setCalls(prev => prev.filter(c => c.callSid !== data.callSid));
      setMonitorCallSid(prev => prev === data.callSid ? null : prev);
    });

    return () => { es.close(); setIsConnected(false); };
  }, []);

  // Per-second timer tick for each active call
  useEffect(() => {
    const interval = setInterval(() => {
      setTimers(prev => {
        const next = { ...prev };
        calls.forEach(c => { next[c.callSid] = (next[c.callSid] || 0) + 1; });
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [calls]);

  const monitoredCall = monitorCallSid ? calls.find(c => c.callSid === monitorCallSid) ?? null : null;

  return (
    <AppLayout>
      {/* Page header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold font-display flex items-center gap-3">
            Live Calls
            {calls.length > 0 && (
              <Badge variant="success" className="animate-pulse">{calls.length} active</Badge>
            )}
          </h1>
          <p className="text-muted-foreground mt-1">
            Real-time view of active calls. Click a card to open the live monitor.
          </p>
        </div>
        <div className={cn("flex items-center gap-2 text-sm", isConnected ? "text-green-400" : "text-red-400")}>
          <Wifi className={cn("w-4 h-4", !isConnected && "opacity-40")} />
          {isConnected ? "Connected" : "Disconnected"}
        </div>
      </div>

      {/* Empty state */}
      {calls.length === 0 ? (
        <Card className="p-20 flex flex-col items-center justify-center text-center border-dashed border-2 border-white/10 bg-transparent">
          <div className="relative mb-6">
            <Phone className="w-16 h-16 text-muted-foreground opacity-30" />
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-green-500/30 border border-green-500/50 animate-pulse" />
          </div>
          <h2 className="text-xl font-bold mb-2">No Active Calls</h2>
          <p className="text-muted-foreground max-w-md">
            Live call cards appear here as soon as a call connects. Start a campaign or make a test call to see it appear.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {calls.map(call => {
            const isMonitored = monitorCallSid === call.callSid;
            const agentSpeaking = (call.agentAmplitudes[call.agentAmplitudes.length - 1] ?? 0) > 15;
            const callerSpeaking = (call.callerAmplitudes[call.callerAmplitudes.length - 1] ?? 0) > 15;

            return (
              <Card
                key={call.callSid}
                onClick={() => setMonitorCallSid(call.callSid)}
                className={cn(
                  "p-5 cursor-pointer transition-all hover:border-green-500/30 hover:shadow-lg hover:shadow-green-500/5 group",
                  "bg-gradient-to-b from-green-500/5 to-transparent",
                  isMonitored
                    ? "border-green-500/50 ring-1 ring-green-500/20 shadow-green-500/10 shadow-lg"
                    : "border-green-500/10"
                )}
              >
                {/* Call header */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center">
                      <PhoneCall className="w-5 h-5 text-green-400" />
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{call.leadName || "Unknown Caller"}</p>
                      <p className="text-xs text-muted-foreground font-mono">{call.leadPhone || call.agentName}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold font-mono text-green-400">{formatDur(timers[call.callSid] || 0)}</p>
                    <Badge variant="success" className="text-xs">Live</Badge>
                  </div>
                </div>

                {/* Waveforms */}
                <div className="space-y-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Bot className={cn("w-3.5 h-3.5 flex-shrink-0 transition-colors", agentSpeaking ? "text-violet-400" : "text-muted-foreground/50")} />
                    <div className="flex-1 flex items-end gap-0.5 h-6 bg-violet-500/5 rounded px-1">
                      {(call.agentAmplitudes.length < BARS
                        ? [...new Array(BARS - call.agentAmplitudes.length).fill(0), ...call.agentAmplitudes]
                        : call.agentAmplitudes
                      ).map((v, i) => (
                        <div key={i}
                          className={cn("flex-1 rounded-full transition-all duration-100", agentSpeaking ? "bg-violet-500/80" : "bg-violet-500/25")}
                          style={{ height: `${Math.max(4, v)}%` }} />
                      ))}
                    </div>
                    <span className={cn("text-xs w-16 text-right transition-colors", agentSpeaking ? "text-violet-400" : "text-muted-foreground/40")}>
                      {agentSpeaking ? "Speaking" : "Listening"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <User className={cn("w-3.5 h-3.5 flex-shrink-0 transition-colors", callerSpeaking ? "text-teal-400" : "text-muted-foreground/50")} />
                    <div className="flex-1 flex items-end gap-0.5 h-6 bg-teal-500/5 rounded px-1">
                      {(call.callerAmplitudes.length < BARS
                        ? [...new Array(BARS - call.callerAmplitudes.length).fill(0), ...call.callerAmplitudes]
                        : call.callerAmplitudes
                      ).map((v, i) => (
                        <div key={i}
                          className={cn("flex-1 rounded-full transition-all duration-100", callerSpeaking ? "bg-teal-500/80" : "bg-teal-500/25")}
                          style={{ height: `${Math.max(4, v)}%` }} />
                      ))}
                    </div>
                    <span className={cn("text-xs w-16 text-right transition-colors", callerSpeaking ? "text-teal-400" : "text-muted-foreground/40")}>
                      {callerSpeaking ? "Speaking" : "Listening"}
                    </span>
                  </div>
                </div>

                {/* Latest transcript snippet */}
                {call.transcript.length > 0 && (() => {
                  const last = call.transcript[call.transcript.length - 1];
                  return (
                    <div className={cn(
                      "p-3 rounded-xl text-xs border",
                      last.speaker === "AGENT"
                        ? "bg-violet-500/10 border-violet-500/20"
                        : "bg-white/5 border-white/5"
                    )}>
                      <div className="flex items-center gap-1.5 mb-1 text-muted-foreground">
                        {last.speaker === "AGENT" ? <Bot className="w-3 h-3" /> : <User className="w-3 h-3" />}
                        <span className="font-medium">{last.speaker === "AGENT" ? call.agentName : "Caller"}</span>
                      </div>
                      <p className="text-foreground/80 line-clamp-2">"{last.text}"</p>
                    </div>
                  );
                })()}

                {/* Open monitor hint */}
                <div className={cn(
                  "flex items-center justify-center gap-1.5 mt-3 text-xs transition-all",
                  isMonitored ? "text-green-400" : "text-muted-foreground/40 group-hover:text-muted-foreground/70"
                )}>
                  {isMonitored ? (
                    <><span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" /> Monitoring</>
                  ) : (
                    <><ChevronRight className="w-3 h-3" /> Click to open live monitor</>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full-screen monitor drawer */}
      {monitoredCall && (
        <LiveCallMonitor
          call={monitoredCall}
          timer={timers[monitoredCall.callSid] || 0}
          onClose={() => setMonitorCallSid(null)}
        />
      )}
    </AppLayout>
  );
}
