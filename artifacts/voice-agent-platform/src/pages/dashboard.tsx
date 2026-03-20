import { useGetAnalyticsSummary, useListAgents, useListCampaigns } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, Button, Badge } from "@/components/ui-elements";
import { Bot, PhoneCall, Megaphone, TrendingUp, ArrowRight, Play, Pause } from "lucide-react";
import { formatNumber } from "@/lib/utils";
import { Link } from "wouter";

export default function Dashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useGetAnalyticsSummary({ request: { credentials: "include" } });
  const { data: agents, isLoading: isLoadingAgents } = useListAgents({ request: { credentials: "include" } });
  const { data: campaigns, isLoading: isLoadingCampaigns } = useListCampaigns({ request: { credentials: "include" } });

  const activeCampaigns = campaigns?.filter(c => c.status === 'RUNNING') || [];

  return (
    <AppLayout>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold font-display">Overview</h1>
          <p className="text-muted-foreground mt-1">Here's what's happening with your voice agents today.</p>
        </div>
        <div className="flex gap-3">
          <Link href="/app/campaigns/new">
            <Button variant="outline" className="w-full md:w-auto"><Megaphone className="w-4 h-4 mr-2" /> New Campaign</Button>
          </Link>
          <Link href="/app/agents/new">
            <Button className="w-full md:w-auto"><Bot className="w-4 h-4 mr-2" /> Create Agent</Button>
          </Link>
        </div>
      </div>

      {/* STATS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {[
          { label: "Total Calls Today", value: summary?.callsToday || 0, icon: PhoneCall, color: "text-primary", bg: "bg-primary/10" },
          { label: "Success Rate", value: `${summary?.successRate || 0}%`, icon: TrendingUp, color: "text-emerald-400", bg: "bg-emerald-500/10" },
          { label: "Active Campaigns", value: summary?.activeCampaigns || 0, icon: Megaphone, color: "text-amber-400", bg: "bg-amber-500/10" },
          { label: "Credits Remaining", value: formatNumber(summary?.creditsRemaining || 0), icon: Bot, color: "text-indigo-400", bg: "bg-indigo-500/10" },
        ].map((stat, i) => (
          <Card key={i} className="flex items-center gap-4 p-5 hover:border-primary/30 transition-colors">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${stat.bg} ${stat.color}`}>
              <stat.icon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">{stat.label}</p>
              <p className="text-2xl font-bold text-foreground">
                {isLoadingSummary ? <span className="animate-pulse bg-white/10 text-transparent rounded w-16 inline-block">000</span> : stat.value}
              </p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* ACTIVE CAMPAIGNS */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold font-display">Active Campaigns</h2>
            <Link href="/app/campaigns" className="text-sm text-primary hover:underline flex items-center">
              View All <ArrowRight className="w-4 h-4 ml-1" />
            </Link>
          </div>
          
          {isLoadingCampaigns ? (
            <Card className="h-48 flex items-center justify-center"><span className="animate-pulse text-muted-foreground">Loading campaigns...</span></Card>
          ) : activeCampaigns.length > 0 ? (
            <div className="space-y-4">
              {activeCampaigns.map(camp => (
                <Card key={camp.id} hover className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-l-emerald-500">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="font-semibold text-lg">{camp.name}</h3>
                      <Badge variant="success" className="animate-pulse">RUNNING</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">Agent: {camp.agentName || 'Unknown'} • {camp.callsPerMinute} calls/min</p>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <p className="text-sm font-medium text-foreground">{camp.calledLeads} / {camp.totalLeads}</p>
                      <p className="text-xs text-muted-foreground">Leads Contacted</p>
                    </div>
                    <div className="w-24 h-2 bg-white/5 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-emerald-500" 
                        style={{ width: `${Math.min(100, (camp.calledLeads / Math.max(1, camp.totalLeads)) * 100)}%` }}
                      />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="h-48 flex flex-col items-center justify-center text-center border-dashed border-2 border-white/10 bg-transparent">
              <Megaphone className="w-10 h-10 text-muted-foreground mb-3 opacity-50" />
              <p className="text-muted-foreground mb-4">No active campaigns running.</p>
              <Link href="/app/campaigns/new">
                <Button variant="secondary" size="sm">Start a Campaign</Button>
              </Link>
            </Card>
          )}
        </div>

        {/* RECENT AGENTS */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold font-display">Your Agents</h2>
          </div>
          
          <Card className="p-0 overflow-hidden border-white/5">
            {isLoadingAgents ? (
              <div className="p-6 text-center text-muted-foreground animate-pulse">Loading agents...</div>
            ) : agents && agents.length > 0 ? (
              <div className="divide-y divide-white/5">
                {agents.slice(0, 4).map(agent => (
                  <div key={agent.id} className="p-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                        <Bot className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{agent.name}</p>
                        <p className="text-xs text-muted-foreground">{agent.voice}</p>
                      </div>
                    </div>
                    <Link href={`/app/agents/${agent.id}`}>
                      <Button variant="ghost" size="sm" className="h-8">Edit</Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center">
                <Bot className="w-8 h-8 text-muted-foreground mx-auto mb-3 opacity-50" />
                <p className="text-sm text-muted-foreground mb-4">You haven't created any agents yet.</p>
                <Link href="/app/agents/new">
                  <Button variant="outline" size="sm" className="w-full">Create First Agent</Button>
                </Link>
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
