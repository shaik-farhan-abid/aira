import { useState, useEffect, useRef } from "react";
import { useListCalls, useGetCall, type CallSession } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, DataTable, Badge, Drawer, Button } from "@/components/ui-elements";
import { Phone, PhoneIncoming, PhoneOutgoing, Clock, AlignLeft, Download, FileText, Mic, MicOff } from "lucide-react";
import { format } from "date-fns";
import WaveSurfer from "wavesurfer.js";
import { cn } from "@/lib/utils";

function sentimentColor(s: string | null | undefined) {
  if (s === "positive") return "text-green-400";
  if (s === "negative") return "text-red-400";
  return "text-yellow-400";
}

function AudioPlayer({ url, transcript }: { url: string; transcript?: { text: string; timestamp: string; speaker: string }[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    if (!containerRef.current) return;
    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: "rgba(139, 92, 246, 0.4)",
      progressColor: "rgba(139, 92, 246, 0.9)",
      cursorColor: "#8b5cf6",
      height: 64,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      backend: "WebAudio",
    });
    ws.load(url);
    ws.on("ready", () => setDuration(ws.getDuration()));
    ws.on("audioprocess", () => setCurrentTime(ws.getCurrentTime()));
    ws.on("play", () => setIsPlaying(true));
    ws.on("pause", () => setIsPlaying(false));
    ws.on("finish", () => setIsPlaying(false));
    wsRef.current = ws;
    return () => { ws.destroy(); wsRef.current = null; };
  }, [url]);

  const seekToTranscript = (ts: string) => {
    if (!wsRef.current || !duration) return;
    const t = new Date(ts).getTime();
    const start = transcript?.[0] ? new Date(transcript[0].timestamp).getTime() : 0;
    const relSec = Math.max(0, (t - start) / 1000);
    wsRef.current.seekTo(Math.min(1, relSec / duration));
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

  const exportTxt = () => {
    const text = transcript?.map(t => `[${t.speaker}] ${t.text}`).join("\n") || "";
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "transcript.txt"; a.click();
  };

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-xl bg-black/30 border border-white/10">
        <div ref={containerRef} className="w-full" />
        <div className="flex items-center justify-between mt-2">
          <button onClick={() => wsRef.current?.playPause()}
            className="w-8 h-8 rounded-full bg-primary/20 hover:bg-primary/30 flex items-center justify-center transition-all">
            {isPlaying ? <MicOff className="w-3.5 h-3.5 text-primary" /> : <Mic className="w-3.5 h-3.5 text-primary" />}
          </button>
          <span className="text-xs text-muted-foreground font-mono">{fmt(currentTime)} / {fmt(duration)}</span>
        </div>
      </div>
      {transcript && transcript.length > 0 && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={exportTxt}>
            <Download className="w-3.5 h-3.5 mr-1.5" /> Export TXT
          </Button>
        </div>
      )}
      {transcript && transcript.length > 0 && (
        <div className="space-y-2 max-h-72 overflow-y-auto">
          <p className="text-xs text-muted-foreground">Click a line to seek to that moment</p>
          {transcript.map((turn, i) => (
            <div key={i} onClick={() => seekToTranscript(turn.timestamp)}
              className={cn("flex flex-col cursor-pointer rounded-xl transition-all hover:opacity-80", turn.speaker === "AGENT" ? "items-start" : "items-end")}>
              <span className="text-[10px] text-muted-foreground mb-1 mx-1">{turn.speaker}</span>
              <div className={cn("p-3 rounded-2xl max-w-[85%] text-sm shadow-md", turn.speaker === "AGENT"
                ? "bg-card border border-white/10 rounded-tl-sm" : "bg-primary text-primary-foreground rounded-tr-sm")}>
                {turn.text}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CallsList() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useListCalls({ page, limit: 20 }, { request: { credentials: "include" } });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: callDetail, isLoading: isLoadingDetail } = useGetCall(selectedId || "", {
    query: { enabled: !!selectedId },
    request: { credentials: "include" },
  });

  const columns = [
    { header: "Dir", accessor: (row: CallSession) => row.direction === "OUTBOUND" ? <PhoneOutgoing className="w-4 h-4 text-blue-400" /> : <PhoneIncoming className="w-4 h-4 text-emerald-400" /> },
    { header: "Lead / Number", accessor: (row: CallSession) => <span className="font-medium">{(row as any).leadName || (row as any).leadPhone || "Unknown"}</span> },
    { header: "Agent", accessor: (row: CallSession) => <span className="text-muted-foreground">{(row as any).agentName}</span> },
    { header: "Status", accessor: (row: CallSession) => <Badge variant={row.status === "COMPLETED" ? "success" : "outline"}>{row.status}</Badge> },
    { header: "Sentiment", accessor: (row: CallSession) => <span className={cn("capitalize text-sm", sentimentColor(row.sentiment))}>{row.sentiment || "—"}</span> },
    { header: "Duration", accessor: (row: CallSession) => <span className="text-muted-foreground">{row.durationSeconds ? `${row.durationSeconds}s` : "—"}</span> },
    { header: "Date", accessor: (row: CallSession) => <span className="text-muted-foreground">{format(new Date(row.createdAt), "MMM d, HH:mm")}</span> },
    { header: "", accessor: (row: CallSession) => (
      <button onClick={() => setSelectedId(row.id)} className="text-primary text-sm hover:underline flex items-center gap-1">
        View <AlignLeft className="w-3 h-3" />
      </button>
    )},
  ];

  return (
    <AppLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold font-display">Call Logs</h1>
        <p className="text-muted-foreground mt-1">Review recordings, transcripts, sentiment, and AI summaries.</p>
      </div>

      <DataTable columns={columns} data={data?.calls || []} isLoading={isLoading} />

      <Drawer isOpen={!!selectedId} onClose={() => setSelectedId(null)} title="Call Details">
        {isLoadingDetail ? (
          <div className="flex flex-col items-center justify-center h-64 text-muted-foreground animate-pulse">
            <Phone className="w-8 h-8 mb-4 opacity-50" /> Loading...
          </div>
        ) : callDetail ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 bg-background/50 p-4 rounded-xl border border-white/5">
              <div><p className="text-xs text-muted-foreground">Phone</p><p className="font-medium">{(callDetail as any).leadPhone || "N/A"}</p></div>
              <div><p className="text-xs text-muted-foreground">Duration</p><p className="font-medium flex items-center gap-1"><Clock className="w-3 h-3" />{callDetail.durationSeconds || 0}s</p></div>
              <div><p className="text-xs text-muted-foreground">Outcome</p><Badge variant={(callDetail as any).outcome === "interested" ? "success" : "default"} className="mt-1">{(callDetail as any).outcome || "—"}</Badge></div>
              <div><p className="text-xs text-muted-foreground">Sentiment</p><p className={cn("font-medium capitalize", sentimentColor(callDetail.sentiment))}>{callDetail.sentiment || "neutral"}</p></div>
            </div>

            {(callDetail as any).summary && (
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20">
                <div className="flex items-center gap-2 mb-2">
                  <FileText className="w-4 h-4 text-primary" />
                  <span className="text-sm font-semibold">AI Summary</span>
                </div>
                <p className="text-sm text-foreground/80">{(callDetail as any).summary}</p>
              </div>
            )}

            {(callDetail as any).recordingUrl && (
              <div>
                <h4 className="font-semibold border-b border-border pb-2 mb-4 flex items-center gap-2">
                  <Mic className="w-4 h-4 text-primary" /> Recording + Transcript
                </h4>
                <AudioPlayer
                  url={(callDetail as any).recordingUrl}
                  transcript={(callDetail as any).transcript?.map((t: any) => ({ ...t, timestamp: t.timestamp || new Date().toISOString() }))}
                />
              </div>
            )}

            {!(callDetail as any).recordingUrl && (callDetail as any).transcript?.length > 0 && (
              <div>
                <h4 className="font-semibold border-b border-border pb-2 mb-4">Transcript</h4>
                <div className="space-y-4">
                  {(callDetail as any).transcript.map((turn: any) => (
                    <div key={turn.id} className={`flex flex-col ${turn.speaker === "AGENT" ? "items-start" : "items-end"}`}>
                      <span className="text-[10px] text-muted-foreground mb-1 mx-1">{turn.speaker}</span>
                      <div className={cn("p-3 rounded-2xl max-w-[85%] text-sm shadow-md", turn.speaker === "AGENT"
                        ? "bg-card border border-white/10 rounded-tl-sm" : "bg-primary text-primary-foreground rounded-tr-sm")}>
                        {turn.text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>
    </AppLayout>
  );
}
