import { useState, useEffect, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { AppLayout } from "@/components/layout";
import { Card, Button, Badge } from "@/components/ui-elements";
import { ArrowLeft, Play, Pause, Trash2, Users, Phone, CheckCircle, XCircle, Clock, Activity, PhoneCall, TrendingUp, Zap, Edit } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useGetCampaign, useStartCampaign, usePauseCampaign, useDeleteCampaign } from "@workspace/api-client-react";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

interface LiveCall {
  callId: string;
  leadName: string;
  leadPhone: string;
  status: string;
  duration?: number;
  transcript?: string;
}

export default function CampaignDetail() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const { data: campaign, isLoading, refetch } = useGetCampaign(id!, { request: { credentials: "include" } });

  const startMutation = useStartCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Campaign started — scheduler will begin calling leads every 30s"); refetch(); } } });
  const pauseMutation = usePauseCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Campaign paused"); refetch(); } } });
  const deleteMutation = useDeleteCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Deleted"); setLocation("/app/campaigns"); } } });

  const [liveCalls, setLiveCalls] = useState<LiveCall[]>([]);
  const [progress, setProgress] = useState<{ total: number; called: number } | null>(null);
  const [liveLog, setLiveLog] = useState<string[]>([]);
  const [callTimers, setCallTimers] = useState<Record<string, number>>({});
  const sseRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!id || !campaign) return;
    if (campaign.status !== "RUNNING") return;

    sseRef.current?.close();
    const es = new EventSource(`${BASE_URL}/api/realtime/campaign/${id}`, { withCredentials: true });

    es.addEventListener("progress", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setProgress(data);
    });

    es.addEventListener("call_initiated", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setLiveCalls(prev => {
        const exists = prev.find(c => c.callId === data.callId);
        if (exists) return prev;
        return [...prev, { callId: data.callId, leadName: data.leadName, leadPhone: data.leadPhone, status: "INITIATED" }];
      });
      setLiveLog(prev => [`📞 Calling ${data.leadName || data.leadPhone}...`, ...prev].slice(0, 20));
    });

    es.addEventListener("call_status", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      setLiveCalls(prev => prev.map(c => c.callId === data.callId ? { ...c, status: data.status } : c).filter(c => !["COMPLETED", "FAILED", "NO_ANSWER"].includes(c.status)));
      if (data.status === "COMPLETED") setLiveLog(prev => [`✅ Call completed`, ...prev].slice(0, 20));
      if (data.status === "FAILED") setLiveLog(prev => [`❌ Call failed`, ...prev].slice(0, 20));
    });

    es.addEventListener("status", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      if (data.status === "COMPLETED") { toast.success("Campaign completed!"); refetch(); }
    });

    sseRef.current = es;
    return () => { es.close(); };
  }, [id, campaign?.status]);

  // Tick timers for live calls
  useEffect(() => {
    const interval = setInterval(() => {
      setCallTimers(prev => {
        const next = { ...prev };
        liveCalls.forEach(c => { if (c.status === "IN_PROGRESS") next[c.callId] = (next[c.callId] || 0) + 1; });
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [liveCalls]);

  if (isLoading) return <AppLayout><div className="flex h-96 items-center justify-center text-muted-foreground animate-pulse">Loading campaign...</div></AppLayout>;
  if (!campaign) return <AppLayout><div className="flex h-96 items-center justify-center text-muted-foreground">Campaign not found</div></AppLayout>;

  const total = progress?.total ?? campaign.totalLeads ?? 0;
  const called = progress?.called ?? campaign.calledLeads ?? 0;
  const pct = Math.min(100, (called / Math.max(1, total)) * 100);

  const statusMap: Record<string, "default" | "success" | "warning" | "destructive" | "outline"> = {
    RUNNING: "success", PAUSED: "warning", DRAFT: "outline", COMPLETED: "default", SCHEDULED: "default", CANCELLED: "destructive"
  };

  const formatDur = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
        <div className="flex items-start gap-4">
          <Button variant="outline" size="icon" onClick={() => setLocation("/app/campaigns")} className="flex-shrink-0 mt-1"><ArrowLeft className="w-5 h-5" /></Button>
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-3xl font-bold font-display">{campaign.name}</h1>
              <Badge variant={statusMap[campaign.status] || "outline"}>
                {campaign.status}
                {campaign.status === "RUNNING" && <Activity className="w-3 h-3 ml-1 animate-pulse" />}
              </Badge>
            </div>
            <p className="text-muted-foreground">Agent: {campaign.agentName || "Unknown"} · {campaign.callsPerMinute ?? 1} calls/min · {campaign.maxConcurrentCalls ?? 1} max concurrent</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => setLocation(`/app/campaigns/${id}/edit`)}>
            <Edit className="w-4 h-4 mr-1.5" /> Edit
          </Button>
          {campaign.status === "RUNNING" ? (
            <Button variant="secondary" onClick={() => pauseMutation.mutate({ id: id! })} isLoading={pauseMutation.isPending}>
              <Pause className="w-4 h-4 mr-1.5" /> Pause
            </Button>
          ) : campaign.status !== "COMPLETED" && (
            <Button onClick={() => startMutation.mutate({ id: id! })} isLoading={startMutation.isPending}>
              <Play className="w-4 h-4 mr-1.5" /> Start
            </Button>
          )}
          <Button variant="destructive" size="sm" onClick={() => deleteMutation.mutate({ id: id! })} isLoading={deleteMutation.isPending}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Progress */}
      <Card className="mb-6 p-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-lg">Overall Progress</h3>
          <span className="text-2xl font-bold tabular-nums">{pct.toFixed(1)}%</span>
        </div>
        <div className="w-full h-4 bg-background rounded-full overflow-hidden border border-white/5 mb-3">
          <div
            className={`h-full rounded-full transition-all duration-1000 ${campaign.status === "RUNNING" ? "bg-gradient-to-r from-primary via-violet-500 to-green-500 animate-pulse" : "bg-primary"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex justify-between text-sm text-muted-foreground">
          <span>{called} leads called</span>
          <span>{total} total leads</span>
        </div>
      </Card>

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: "Total Leads", value: total, icon: Users, color: "text-blue-400" },
          { label: "Completed", value: campaign.completedLeads ?? 0, icon: CheckCircle, color: "text-green-400" },
          { label: "Failed / No Answer", value: (campaign.failedLeads ?? 0), icon: XCircle, color: "text-red-400" },
          { label: "In Progress", value: liveCalls.length, icon: PhoneCall, color: "text-amber-400" },
        ].map(s => (
          <Card key={s.label} className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground mb-1">{s.label}</p>
                <p className="text-3xl font-bold tabular-nums">{s.value}</p>
              </div>
              <s.icon className={`w-8 h-8 ${s.color} opacity-60`} />
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Live Calls Panel */}
        <div className="xl:col-span-2">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${campaign.status === "RUNNING" ? "bg-green-400 animate-pulse" : "bg-white/20"}`} />
                Live Calls {liveCalls.length > 0 && <Badge variant="success">{liveCalls.length}</Badge>}
              </h3>
              {campaign.status === "RUNNING" && (
                <p className="text-xs text-muted-foreground">Updates in real-time</p>
              )}
            </div>

            {liveCalls.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Phone className="w-10 h-10 text-muted-foreground mb-3 opacity-30" />
                {campaign.status === "RUNNING" ? (
                  <><p className="text-sm text-muted-foreground">Waiting for calls to be initiated...</p><p className="text-xs text-muted-foreground mt-1">Scheduler runs every 30 seconds</p></>
                ) : (
                  <p className="text-sm text-muted-foreground">No live calls. Start the campaign to begin dialing.</p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {liveCalls.map(call => (
                  <div key={call.callId} className="flex items-center gap-4 p-4 rounded-xl bg-green-500/5 border border-green-500/15">
                    <div className="w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center flex-shrink-0">
                      <PhoneCall className="w-5 h-5 text-green-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{call.leadName}</p>
                      <p className="text-xs text-muted-foreground font-mono">{call.leadPhone}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <Badge variant={call.status === "IN_PROGRESS" ? "success" : "warning"} className="text-xs">{call.status}</Badge>
                      {callTimers[call.callId] && (
                        <p className="text-xs font-mono text-muted-foreground mt-1">{formatDur(callTimers[call.callId])}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Activity Log */}
        <div>
          <Card className="p-6 h-full">
            <h3 className="font-semibold mb-4 flex items-center gap-2"><Zap className="w-4 h-4 text-amber-400" /> Activity Log</h3>
            {liveLog.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">Activity will appear here when campaign is running</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {liveLog.map((entry, i) => (
                  <p key={i} className="text-xs text-muted-foreground flex items-start gap-2">
                    <span className="text-white/20 tabular-nums flex-shrink-0">{String(liveLog.length - i).padStart(2, "0")}</span>
                    {entry}
                  </p>
                ))}
              </div>
            )}

            {campaign.scheduledAt && (
              <div className="mt-4 pt-4 border-t border-white/5">
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  Scheduled: {format(new Date(campaign.scheduledAt), "PPp")}
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
