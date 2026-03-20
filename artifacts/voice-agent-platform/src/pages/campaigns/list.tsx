import { useEffect, useRef, useState } from "react";
import { useListCampaigns, useStartCampaign, usePauseCampaign, useDeleteCampaign } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, Button, Badge } from "@/components/ui-elements";
import { Megaphone, Plus, Play, Pause, Trash2, Clock, Zap, Activity, ChevronRight } from "lucide-react";
import { Link, useLocation } from "wouter";
import { format } from "date-fns";
import { toast } from "sonner";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

interface CampaignProgress {
  [id: string]: { total: number; called: number; status?: string; liveEvents: string[] };
}

export default function CampaignsList() {
  const [, setLocation] = useLocation();
  const { data: campaigns, isLoading, refetch } = useListCampaigns({ request: { credentials: "include" } });
  const [progress, setProgress] = useState<CampaignProgress>({});
  const sseRefs = useRef<Map<string, EventSource>>(new Map());

  const startMutation = useStartCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Campaign started — scheduler will begin calling leads."); refetch(); } } });
  const pauseMutation = usePauseCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Campaign paused"); refetch(); } } });
  const deleteMutation = useDeleteCampaign({ request: { credentials: "include" }, mutation: { onSuccess: () => { toast.success("Deleted"); refetch(); } } });

  // Subscribe to SSE for each running campaign
  useEffect(() => {
    if (!campaigns) return;
    const running = campaigns.filter(c => c.status === "RUNNING");
    const currentIds = new Set(running.map(c => c.id));

    // Close SSE for campaigns no longer running
    for (const [id, es] of sseRefs.current) {
      if (!currentIds.has(id)) { es.close(); sseRefs.current.delete(id); }
    }

    // Open SSE for newly running campaigns
    for (const camp of running) {
      if (sseRefs.current.has(camp.id)) continue;
      const es = new EventSource(`${BASE_URL}/api/realtime/campaign/${camp.id}`, { withCredentials: true });

      es.addEventListener("progress", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        setProgress(prev => ({ ...prev, [camp.id]: { ...prev[camp.id], total: data.total, called: data.called, liveEvents: prev[camp.id]?.liveEvents || [] } }));
      });

      es.addEventListener("call_initiated", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        setProgress(prev => {
          const prev_events = prev[camp.id]?.liveEvents || [];
          return {
            ...prev,
            [camp.id]: {
              ...prev[camp.id],
              liveEvents: [`📞 Calling ${data.leadName || data.leadPhone}...`, ...prev_events].slice(0, 5),
            }
          };
        });
      });

      es.addEventListener("call_status", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        if (data.status === "COMPLETED") refetch();
      });

      es.addEventListener("status", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        if (data.status === "COMPLETED") { toast.success(`Campaign "${camp.name}" completed!`); refetch(); }
        setProgress(prev => ({ ...prev, [camp.id]: { ...prev[camp.id], status: data.status, liveEvents: prev[camp.id]?.liveEvents || [] } }));
      });

      sseRefs.current.set(camp.id, es);
    }

    return () => {};
  }, [campaigns]);

  useEffect(() => {
    return () => { sseRefs.current.forEach(es => es.close()); };
  }, []);

  const getStatusBadge = (status: string) => {
    const map: Record<string, "default" | "success" | "warning" | "destructive" | "outline"> = {
      RUNNING: "success", PAUSED: "warning", DRAFT: "outline", COMPLETED: "default", SCHEDULED: "default"
    };
    return <Badge variant={map[status] || "outline"}>{status}</Badge>;
  };

  const getCampProgress = (camp: any) => {
    const live = progress[camp.id];
    if (!live) return { total: camp.totalLeads, called: camp.calledLeads };
    return { total: live.total ?? camp.totalLeads, called: live.called ?? camp.calledLeads };
  };

  return (
    <AppLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold font-display">Campaigns</h1>
          <p className="text-muted-foreground mt-1">Automate outbound call sequences at scale.</p>
        </div>
        <Link href="/app/campaigns/new">
          <Button><Plus className="w-4 h-4 mr-2" /> New Campaign</Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="space-y-4">{[1, 2].map(i => <Card key={i} className="h-32 animate-pulse bg-card/50" />)}</div>
      ) : campaigns?.length === 0 ? (
        <Card className="p-16 flex flex-col items-center justify-center text-center border-dashed border-2 border-white/10 bg-transparent">
          <Megaphone className="w-16 h-16 text-muted-foreground mb-4 opacity-50" />
          <h2 className="text-xl font-bold mb-2">No Campaigns Yet</h2>
          <p className="text-muted-foreground mb-6">Select an agent, attach leads, and start making automated calls.</p>
          <Link href="/app/campaigns/new"><Button size="lg">Create Campaign</Button></Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {campaigns?.map(camp => {
            const { total, called } = getCampProgress(camp);
            const pct = Math.min(100, (called / Math.max(1, total)) * 100);
            const liveEvents = progress[camp.id]?.liveEvents || [];

            return (
              <Card key={camp.id} className="p-6">
                <div className="flex justify-between items-start border-b border-border pb-4 mb-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="text-xl font-bold">{camp.name}</h3>
                      {getStatusBadge(camp.status)}
                      {camp.status === "RUNNING" && (
                        <span className="flex items-center gap-1 text-xs text-green-400">
                          <Activity className="w-3 h-3 animate-pulse" /> Live
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">Agent: {camp.agentName || "Unknown"} · {camp.callsPerMinute ?? 1} calls/min</p>
                  </div>
                  <div className="flex gap-2">
                    {camp.status === "RUNNING" ? (
                      <Button variant="secondary" size="icon" onClick={() => pauseMutation.mutate({ id: camp.id })}><Pause className="w-4 h-4" /></Button>
                    ) : camp.status !== "COMPLETED" ? (
                      <Button variant="secondary" size="icon" onClick={() => startMutation.mutate({ id: camp.id })} title="Start campaign — scheduler picks up leads every 30s">
                        <Play className="w-4 h-4" />
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10" onClick={() => deleteMutation.mutate({ id: camp.id })}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-medium">{called} / {total} Leads</span>
                  </div>
                  <div className="w-full h-2.5 bg-background rounded-full overflow-hidden border border-white/5">
                    <div
                      className={`h-full transition-all duration-500 ${camp.status === "RUNNING" ? "bg-gradient-to-r from-primary to-green-500" : "bg-primary"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">{pct.toFixed(1)}% complete</p>

                  {/* Live events feed */}
                  {camp.status === "RUNNING" && liveEvents.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {liveEvents.map((ev, i) => (
                        <p key={i} className="text-xs text-muted-foreground flex items-center gap-1">
                          <Zap className="w-3 h-3 text-green-400 flex-shrink-0" />
                          {ev}
                        </p>
                      ))}
                    </div>
                  )}

                  {camp.scheduledAt && (
                    <div className="flex items-center text-xs text-muted-foreground mt-2 bg-background/50 p-2 rounded inline-flex">
                      <Clock className="w-3 h-3 mr-1.5" />
                      Scheduled: {format(new Date(camp.scheduledAt), "PPp")}
                    </div>
                  )}

                  <div className="pt-3 mt-3 border-t border-white/5 flex justify-end">
                    <button onClick={() => setLocation(`/app/campaigns/${camp.id}`)}
                      className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors font-medium">
                      View Details <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}
