import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { AppLayout } from "@/components/layout";
import { Card, Button, Input, Select, Badge } from "@/components/ui-elements";
import { useCreateCampaign, useListAgents, useListLeads } from "@workspace/api-client-react";
import { ArrowLeft, ArrowRight, Check, Rocket, Users, Calendar, Settings2, Bot, RotateCcw, Clock, Zap, Phone, List, AlertTriangle, Wallet, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useDraft } from "@/hooks/useDraft";
import { useAuth } from "@/hooks/use-auth";

const STEPS = [
  { id: 1, label: "Setup", icon: Settings2 },
  { id: 2, label: "Leads", icon: Users },
  { id: 3, label: "Schedule", icon: Calendar },
  { id: 4, label: "Launch", icon: Rocket },
];

const TIMEZONES = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
  "America/Toronto", "Europe/London", "Europe/Paris", "Europe/Berlin",
  "Asia/Dhaka", "Asia/Kolkata", "Asia/Dubai", "Asia/Tokyo", "Australia/Sydney",
];

const CAMPAIGN_DEFAULTS = {
  name: "",
  agentId: "",
  maxConcurrentCalls: 3,
  callsPerMinute: 10,
  maxRetries: 2,
  retryDelaySecs: 300,
  timezone: "America/New_York",
  scheduledAt: "",
  startNow: true,
  avgCallDurationMin: 2,
  _step: 1,
  _selectedLeadIds: [] as string[],
  _selectedListId: "",
};

type LeadList = {
  id: string;
  name: string;
  color: string;
  contactCount: number;
  description?: string | null;
};

export default function CampaignBuilder() {
  const [, setLocation] = useLocation();
  const [leadLists, setLeadLists] = useState<LeadList[]>([]);

  const { value: draft, setValue: setDraft, clearDraft, hasDraft, draftSavedAt } = useDraft("bhasha:draft:campaign:new", CAMPAIGN_DEFAULTS);

  const step = draft._step;
  const setStep = (s: number) => setDraft(prev => ({ ...prev, _step: s }));

  const selectedLeadIds = new Set(draft._selectedLeadIds);
  const setSelectedLeadIds = (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => {
    if (typeof updater === "function") {
      setDraft(prev => ({ ...prev, _selectedLeadIds: Array.from(updater(new Set(prev._selectedLeadIds))) }));
    } else {
      setDraft(prev => ({ ...prev, _selectedLeadIds: Array.from(updater) }));
    }
  };

  const form = draft;
  const setForm = (v: typeof draft | ((p: typeof draft) => typeof draft)) => setDraft(v as any);

  const { user } = useAuth();
  const availableCredits = user?.aiCredits ?? 0;

  const { data: agents } = useListAgents({ request: { credentials: "include" } });

  const leadsParams = {
    page: 1,
    limit: 500,
    status: "PENDING",
    ...(form._selectedListId && form._selectedListId !== "__all__" ? { listId: form._selectedListId } : {}),
  } as any;

  const { data: leadsData } = useListLeads(leadsParams, { request: { credentials: "include" } });

  const createMutation = useCreateCampaign({
    request: { credentials: "include" },
    mutation: {
      onSuccess: () => { clearDraft(); toast.success("Campaign created! Starting shortly..."); setLocation("/app/campaigns"); },
      onError: (e: any) => toast.error(e?.message || "Failed to create campaign"),
    },
  });

  const [allPendingCount, setAllPendingCount] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/lead-lists", { credentials: "include" })
      .then(r => r.json())
      .then(setLeadLists)
      .catch(() => {});
    fetch("/api/leads?status=PENDING&limit=1", { credentials: "include" })
      .then(r => r.json())
      .then(d => setAllPendingCount(d?.total ?? null))
      .catch(() => {});
  }, []);

  const leads = leadsData?.leads || [];
  const selectedAgent = agents?.find(a => a.id === form.agentId);

  const toggleLead = (id: string) => {
    setSelectedLeadIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedLeadIds.size === leads.length) {
      setSelectedLeadIds(new Set());
    } else {
      setSelectedLeadIds(new Set(leads.map(l => l.id)));
    }
  };

  const canNext = () => {
    if (step === 1) return form.name.trim() && form.agentId;
    if (step === 2) return true;
    if (step === 3) return true;
    return false;
  };

  const handleLaunch = () => {
    if (!form.agentId) { toast.error("Select an agent"); return; }
    createMutation.mutate({
      data: {
        name: form.name,
        agentId: form.agentId,
        maxConcurrentCalls: form.maxConcurrentCalls,
        callsPerMinute: form.callsPerMinute,
        maxRetries: form.maxRetries,
        retryDelaySecs: form.retryDelaySecs,
        timezone: form.timezone,
        scheduledAt: (!form.startNow && form.scheduledAt) ? form.scheduledAt : undefined,
        status: form.startNow ? "RUNNING" : "SCHEDULED",
      } as any,
    });
  };

  const handleDiscardDraft = () => {
    clearDraft();
    setDraft({ ...CAMPAIGN_DEFAULTS });
    toast.info("Draft discarded");
  };

  // ─── Time & Credit Estimation ───────────────────────────────────────────────
  const totalContacts = selectedLeadIds.size > 0 ? selectedLeadIds.size : leads.length;
  const avgDur = Math.max(1, form.avgCallDurationMin || 2);
  const cpm = Math.max(1, form.callsPerMinute || 10);
  const maxConc = Math.max(1, form.maxConcurrentCalls || 3);
  const retries = Math.max(0, form.maxRetries || 0);
  const totalCallAttempts = totalContacts * (1 + retries);

  // Wall time: time to dial all + last call finishing
  const dialTimeMin = totalCallAttempts / cpm;
  // With concurrency: calls overlap, so wall time is max of dial time and (attempts * avgDur / concurrent)
  const concurrentTimeMin = (totalCallAttempts * avgDur) / maxConc;
  const wallTimeMin = Math.ceil(Math.max(dialTimeMin, concurrentTimeMin) + avgDur);

  const totalCallMinutes = totalCallAttempts * avgDur;
  const estimatedCredits = Math.ceil(totalCallMinutes);
  const creditShortfall = Math.max(0, estimatedCredits - availableCredits);
  const hasEnoughCredits = creditShortfall === 0;

  const formatDuration = (mins: number) => {
    if (mins < 60) return `~${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `~${h}h ${m}m` : `~${h}h`;
  };

  return (
    <AppLayout>
      <div className="flex items-center gap-4 mb-8">
        <Button variant="outline" size="icon" onClick={() => setLocation("/app/campaigns")}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold font-display">New Campaign</h1>
          <p className="text-muted-foreground mt-1">Set up automated outreach in 4 steps</p>
        </div>
      </div>

      {hasDraft && (
        <div className="mb-6 flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
          <RotateCcw className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">
            <span className="font-semibold">Draft restored</span>
            {draftSavedAt && <span className="text-amber-400/70 ml-2">· Last edited {new Date(draftSavedAt).toLocaleString()}</span>}
            {" — your campaign progress is back. Continue from where you left off."}
          </span>
          <button onClick={handleDiscardDraft}
            className="text-xs px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 transition-all font-medium whitespace-nowrap">
            Discard draft
          </button>
        </div>
      )}

      {/* Step indicator */}
      <div className="flex items-center justify-center gap-0 mb-10 max-w-2xl mx-auto">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center">
              <div className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all",
                step > s.id ? "bg-primary border-primary text-white" :
                step === s.id ? "border-primary bg-primary/10 text-primary" :
                "border-white/10 text-muted-foreground"
              )}>
                {step > s.id ? <Check className="w-5 h-5" /> : <s.icon className="w-5 h-5" />}
              </div>
              <span className={cn("text-xs mt-1.5 font-medium", step >= s.id ? "text-foreground" : "text-muted-foreground")}>{s.label}</span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={cn("flex-1 h-0.5 mx-2 mt-[-14px]", step > s.id ? "bg-primary" : "bg-white/10")} />
            )}
          </div>
        ))}
      </div>

      <div className="max-w-2xl mx-auto">
        <Card className="p-8 border-white/10 shadow-2xl glass-panel">

          {/* STEP 1: Setup */}
          {step === 1 && (
            <div className="space-y-6 animate-fade-in-up">
              <h2 className="text-xl font-bold border-b border-border pb-4">Campaign Setup</h2>
              <div>
                <label className="block text-sm font-medium mb-2">Campaign Name</label>
                <Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="e.g. Q3 SaaS Outreach" required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">Select AI Agent</label>
                <Select
                  value={form.agentId}
                  onChange={v => setForm({...form, agentId: v})}
                  options={[
                    { label: "Choose an agent...", value: "" },
                    ...(agents?.map(a => ({ label: a.name, value: a.id })) || []),
                  ]}
                />
                {selectedAgent && (
                  <div className="mt-3 p-3 rounded-xl bg-primary/5 border border-primary/20 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
                      <Bot className="w-4 h-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{selectedAgent.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{selectedAgent.description || selectedAgent.llmModel}</p>
                    </div>
                    <Badge variant={selectedAgent.isActive ? "success" : "outline"}>{selectedAgent.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Select Leads */}
          {step === 2 && (
            <div className="space-y-4 animate-fade-in-up">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <h2 className="text-xl font-bold">Select Leads</h2>
                <span className="text-sm text-muted-foreground">{selectedLeadIds.size} selected</span>
              </div>

              {/* Group / List filter */}
              <div>
                <label className="block text-sm font-medium mb-2 flex items-center gap-2">
                  <List className="w-3.5 h-3.5 text-muted-foreground" />
                  Filter by Group
                </label>
                <Select
                  value={form._selectedListId || "__all__"}
                  onChange={v => {
                    setForm({ ...form, _selectedListId: v === "__all__" ? "" : v });
                    setSelectedLeadIds(new Set());
                  }}
                  options={[
                    {
                      label: allPendingCount !== null
                        ? `All pending contacts (${allPendingCount.toLocaleString()})`
                        : "All pending contacts",
                      value: "__all__",
                    },
                    { label: "Unassigned (no group)", value: "unassigned" },
                    ...leadLists.map(l => ({
                      label: `${l.name} · ${l.contactCount.toLocaleString()} contacts`,
                      value: l.id,
                    })),
                  ]}
                />
                {leadLists.length === 0 && (
                  <p className="text-xs text-muted-foreground mt-1.5">No groups found — create groups in the Leads section to organize contacts.</p>
                )}
              </div>

              {leads.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No PENDING leads found. Import leads first or all leads will be auto-included.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 pb-2">
                    <input type="checkbox" checked={selectedLeadIds.size === leads.length && leads.length > 0} onChange={toggleAll} className="w-4 h-4 accent-primary" />
                    <span className="text-sm text-muted-foreground">Select all ({leads.length} pending leads shown)</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {leads.map(lead => (
                      <div key={lead.id} onClick={() => toggleLead(lead.id)}
                        className={cn("flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all",
                          selectedLeadIds.has(lead.id) ? "border-primary/50 bg-primary/5" : "border-white/5 hover:border-white/15 hover:bg-white/3"
                        )}>
                        <input type="checkbox" checked={selectedLeadIds.has(lead.id)} onChange={() => toggleLead(lead.id)} onClick={e => e.stopPropagation()} className="w-4 h-4 accent-primary flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{lead.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">{lead.phone}</p>
                        </div>
                        {lead.email && <span className="text-xs text-muted-foreground truncate max-w-[120px]">{lead.email}</span>}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground pt-2">
                    {selectedLeadIds.size === 0
                      ? "No specific leads selected — campaign will auto-include all PENDING leads."
                      : `${selectedLeadIds.size} of ${leads.length} leads selected for this campaign.`}
                  </p>
                </>
              )}
            </div>
          )}

          {/* STEP 3: Schedule */}
          {step === 3 && (
            <div className="space-y-6 animate-fade-in-up">
              <h2 className="text-xl font-bold border-b border-border pb-4">Schedule & Rate Controls</h2>

              <div className="flex gap-4">
                <button
                  onClick={() => setForm({...form, startNow: true})}
                  className={cn("flex-1 p-4 rounded-xl border-2 text-left transition-all", form.startNow ? "border-primary bg-primary/5" : "border-white/10 hover:border-white/20")}
                >
                  <div className="font-semibold text-sm mb-1">Start Immediately</div>
                  <div className="text-xs text-muted-foreground">Campaign launches as soon as you hit Launch</div>
                </button>
                <button
                  onClick={() => setForm({...form, startNow: false})}
                  className={cn("flex-1 p-4 rounded-xl border-2 text-left transition-all", !form.startNow ? "border-primary bg-primary/5" : "border-white/10 hover:border-white/20")}
                >
                  <div className="font-semibold text-sm mb-1">Schedule for Later</div>
                  <div className="text-xs text-muted-foreground">Pick a specific date and time</div>
                </button>
              </div>

              {!form.startNow && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">Date & Time</label>
                    <Input type="datetime-local" value={form.scheduledAt} onChange={e => setForm({...form, scheduledAt: e.target.value})} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">Timezone</label>
                    <Select value={form.timezone} onChange={v => setForm({...form, timezone: v})}
                      options={TIMEZONES.map(tz => ({ label: tz, value: tz }))} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
                <div>
                  <label className="block text-sm font-medium mb-1">Max Concurrent Calls</label>
                  <Input type="number" min="1" max="100" value={form.maxConcurrentCalls} onChange={e => setForm({...form, maxConcurrentCalls: parseInt(e.target.value) || 1})} />
                  <p className="text-xs text-muted-foreground mt-1">Simultaneous active lines</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Calls Per Minute</label>
                  <Input type="number" min="1" max="60" value={form.callsPerMinute} onChange={e => setForm({...form, callsPerMinute: parseInt(e.target.value) || 1})} />
                  <p className="text-xs text-muted-foreground mt-1">Dial rate throttle</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Max Retries</label>
                  <Input type="number" min="0" max="5" value={form.maxRetries} onChange={e => setForm({...form, maxRetries: parseInt(e.target.value) || 0})} />
                  <p className="text-xs text-muted-foreground mt-1">For failed / no-answer leads</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Retry Delay (seconds)</label>
                  <Input type="number" min="60" max="86400" value={form.retryDelaySecs} onChange={e => setForm({...form, retryDelaySecs: parseInt(e.target.value) || 60})} />
                  <p className="text-xs text-muted-foreground mt-1">Wait before retrying ({Math.round(form.retryDelaySecs / 60)}m)</p>
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium mb-1">Avg. Call Duration (minutes)</label>
                  <Input type="number" min="1" max="30" value={form.avgCallDurationMin} onChange={e => setForm({...form, avgCallDurationMin: parseInt(e.target.value) || 2})} />
                  <p className="text-xs text-muted-foreground mt-1">Your estimated average call length — used to calculate time & credit projections below</p>
                </div>
              </div>

              {/* ── Live Estimate Panel ── */}
              <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-border bg-secondary/40 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-primary" />
                  <span className="text-sm font-semibold text-foreground">Campaign Projection</span>
                  <span className="ml-auto text-xs text-muted-foreground">based on current settings</span>
                </div>

                {/* Stat grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-border">
                  <div className="px-4 py-4 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Users className="w-3.5 h-3.5" />
                      <span className="text-xs">Contacts</span>
                    </div>
                    <p className="text-2xl font-bold tabular-nums">{totalContacts.toLocaleString()}</p>
                    {retries > 0 && <p className="text-xs text-muted-foreground">{totalCallAttempts.toLocaleString()} total attempts</p>}
                  </div>
                  <div className="px-4 py-4 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="w-3.5 h-3.5" />
                      <span className="text-xs">Est. Duration</span>
                    </div>
                    <p className="text-2xl font-bold tabular-nums">{formatDuration(wallTimeMin)}</p>
                    <p className="text-xs text-muted-foreground">wall clock time</p>
                  </div>
                  <div className="px-4 py-4 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Phone className="w-3.5 h-3.5" />
                      <span className="text-xs">Call Minutes</span>
                    </div>
                    <p className="text-2xl font-bold tabular-nums">{Math.ceil(totalCallMinutes).toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">at {avgDur}m avg/call</p>
                  </div>
                  <div className="px-4 py-4 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Zap className="w-3.5 h-3.5" />
                      <span className="text-xs">Est. Credits</span>
                    </div>
                    <p className={cn("text-2xl font-bold tabular-nums", hasEnoughCredits ? "text-primary" : "text-destructive")}>
                      {estimatedCredits.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">1 credit per min</p>
                  </div>
                </div>

                {/* Credit balance row */}
                <div className="px-4 py-3 border-t border-border bg-secondary/20 flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">Your balance:</span>
                    <span className={cn("text-xs font-bold tabular-nums", hasEnoughCredits ? "text-emerald-600" : "text-destructive")}>
                      {availableCredits.toLocaleString()} credits
                    </span>
                  </div>
                  {hasEnoughCredits ? (
                    <Badge variant="success" className="text-[10px]">
                      ✓ Sufficient balance
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="text-[10px]">
                      {creditShortfall.toLocaleString()} credits short
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground ml-auto hidden sm:block">
                    With {cpm} calls/min · {maxConc} concurrent lines
                  </span>
                </div>

                {/* Insufficient credits warning */}
                {!hasEnoughCredits && (
                  <div className="px-4 py-4 border-t border-destructive/20 bg-destructive/5 flex items-start gap-3">
                    <AlertTriangle className="w-4 h-4 text-destructive flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-destructive mb-0.5">Not enough credits to run this campaign</p>
                      <p className="text-xs text-muted-foreground">
                        You need <span className="font-bold text-foreground">{estimatedCredits.toLocaleString()}</span> credits but only have{" "}
                        <span className="font-bold text-foreground">{availableCredits.toLocaleString()}</span>.
                        Top up <span className="font-bold text-foreground">{creditShortfall.toLocaleString()} more credits</span> to proceed.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setLocation(`/app/billing?buy=${creditShortfall}`)}
                      className="flex-shrink-0 bg-destructive text-white hover:bg-destructive/90 border-0"
                    >
                      <ShoppingCart className="w-3.5 h-3.5 mr-1.5" />
                      Buy {creditShortfall.toLocaleString()} Credits
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Review & Launch */}
          {step === 4 && (
            <div className="space-y-6 animate-fade-in-up">
              <h2 className="text-xl font-bold border-b border-border pb-4">Review & Launch</h2>
              <div className="space-y-3">
                {[
                  { label: "Campaign Name", value: form.name },
                  { label: "Agent", value: selectedAgent?.name || form.agentId },
                  {
                    label: "Leads",
                    value: selectedLeadIds.size > 0
                      ? `${selectedLeadIds.size} selected`
                      : form._selectedListId && form._selectedListId !== "__all__"
                        ? `All in "${leadLists.find(l => l.id === form._selectedListId)?.name || "group"}"`
                        : "All PENDING leads"
                  },
                  { label: "Start", value: form.startNow ? "Immediately" : form.scheduledAt || "Scheduled" },
                  { label: "Timezone", value: form.timezone },
                  { label: "Max Concurrent", value: `${form.maxConcurrentCalls} lines` },
                  { label: "Rate", value: `${form.callsPerMinute} calls/min` },
                  { label: "Auto Retry", value: `${form.maxRetries}x (delay: ${form.retryDelaySecs}s)` },
                  { label: "Est. Duration", value: formatDuration(wallTimeMin) },
                  { label: "Est. Credits needed", value: `${estimatedCredits.toLocaleString()} credits` },
                  { label: "Your balance", value: `${availableCredits.toLocaleString()} credits` },
                ].map(row => (
                  <div key={row.label} className="flex justify-between py-2 border-b border-border">
                    <span className="text-sm text-muted-foreground">{row.label}</span>
                    <span className={cn("text-sm font-medium", row.label === "Your balance" && !hasEnoughCredits ? "text-destructive" : "")}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* Credit status banner */}
              {hasEnoughCredits ? (
                <div className="p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-start gap-3">
                  <Zap className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-emerald-700">Sufficient credits available</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {availableCredits.toLocaleString()} credits available · {estimatedCredits.toLocaleString()} needed · {(availableCredits - estimatedCredits).toLocaleString()} remaining after campaign
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-destructive/8 border border-destructive/25 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-destructive">Insufficient credits</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      You need <strong>{estimatedCredits.toLocaleString()}</strong> credits but only have <strong>{availableCredits.toLocaleString()}</strong>. Purchase <strong>{creditShortfall.toLocaleString()}</strong> more to launch this campaign.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setLocation(`/app/billing?buy=${creditShortfall}`)}
                    className="flex-shrink-0 bg-destructive text-white hover:bg-destructive/90 border-0"
                  >
                    <ShoppingCart className="w-3.5 h-3.5 mr-1.5" />
                    Buy {creditShortfall.toLocaleString()}
                  </Button>
                </div>
              )}

              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 flex items-start gap-3">
                <Rocket className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <p className="text-sm text-foreground/80">
                  {form.startNow
                    ? "The campaign will begin calling leads immediately after launch."
                    : `The campaign will start on ${form.scheduledAt} (${form.timezone}).`}
                </p>
              </div>
            </div>
          )}

          <div className="pt-6 border-t border-border mt-6 flex justify-between">
            <Button variant="outline" onClick={() => step > 1 ? setStep(step - 1) : setLocation("/app/campaigns")} disabled={createMutation.isPending}>
              <ArrowLeft className="w-4 h-4 mr-2" /> {step === 1 ? "Cancel" : "Back"}
            </Button>
            {step < 4 ? (
              <Button onClick={() => setStep(step + 1)} disabled={!canNext()}>
                Next <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            ) : !hasEnoughCredits ? (
              <Button
                size="lg"
                onClick={() => setLocation(`/app/billing?buy=${creditShortfall}`)}
                className="bg-destructive text-white hover:bg-destructive/90 border-0 shadow-md"
              >
                <ShoppingCart className="w-5 h-5 mr-2" /> Buy {creditShortfall.toLocaleString()} Credits
              </Button>
            ) : (
              <Button onClick={handleLaunch} size="lg" isLoading={createMutation.isPending}>
                <Rocket className="w-5 h-5 mr-2" /> Launch Campaign
              </Button>
            )}
          </div>
        </Card>
      </div>
    </AppLayout>
  );
}
