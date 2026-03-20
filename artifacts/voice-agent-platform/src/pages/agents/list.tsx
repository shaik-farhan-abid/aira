import { useListAgents, useDeleteAgent } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, Button, Badge } from "@/components/ui-elements";
import { Bot, Plus, Settings, Trash2, Activity, Radio } from "lucide-react";
import { Link } from "wouter";
import { useState } from "react";
import { toast } from "sonner";

export default function AgentsList() {
  const { data: agents, isLoading, refetch } = useListAgents({ request: { credentials: "include" } });
  const deleteMutation = useDeleteAgent({
    request: { credentials: "include" },
    mutation: {
      onSuccess: () => {
        toast.success("Agent deleted");
        refetch();
      }
    }
  });

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this agent? This cannot be undone.")) {
      deleteMutation.mutate({ id });
    }
  };

  return (
    <AppLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold font-display">AI Agents</h1>
          <p className="text-muted-foreground mt-1">Manage your voice assistants and their behaviors.</p>
        </div>
        <Link href="/app/agents/new">
          <Button><Plus className="w-4 h-4 mr-2" /> Create Agent</Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1,2,3].map(i => <Card key={i} className="h-64 animate-pulse bg-card/50" />)}
        </div>
      ) : agents?.length === 0 ? (
        <Card className="p-16 flex flex-col items-center justify-center text-center border-dashed border-2 border-white/10 bg-transparent">
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mb-6">
            <Bot className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-2xl font-bold mb-2">No agents found</h2>
          <p className="text-muted-foreground max-w-md mb-8">Create your first AI voice agent to start making automated calls. You can customize its voice, prompt, and knowledge.</p>
          <Link href="/app/agents/new">
            <Button size="lg"><Plus className="w-5 h-5 mr-2" /> Build First Agent</Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {agents?.map(agent => (
            <Card key={agent.id} hover className="flex flex-col h-full relative group overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-bl-full -mr-16 -mt-16 blur-2xl transition-transform group-hover:scale-150" />
              
              <div className="flex justify-between items-start mb-6 relative z-10">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-card to-background border border-white/10 flex items-center justify-center shadow-lg">
                  <Bot className="w-7 h-7 text-primary" />
                </div>
                <Badge variant={agent.isActive ? "success" : "outline"}>
                  {agent.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>

              <div className="mb-6 flex-1 relative z-10">
                <h3 className="text-xl font-bold mb-1 line-clamp-1 text-foreground">{agent.name}</h3>
                <p className="text-sm text-muted-foreground line-clamp-2 min-h-[40px]">
                  {agent.description || "No description provided. Click edit to configure this agent."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6 relative z-10 p-4 rounded-xl bg-background/50 border border-white/5">
                <div>
                  <p className="text-xs text-muted-foreground mb-1 flex items-center"><Activity className="w-3 h-3 mr-1" /> Total Calls</p>
                  <p className="font-semibold text-foreground">{agent.callCount}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1 flex items-center"><Settings className="w-3 h-3 mr-1" /> Model</p>
                  <p className="font-semibold text-foreground truncate">{agent.llmModel}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 relative z-10 pt-4 border-t border-border">
                <Link href={`/app/agents/${agent.id}`} className="flex-1">
                  <Button variant="secondary" className="w-full">
                    <Settings className="w-3.5 h-3.5 mr-1.5" /> Configure
                  </Button>
                </Link>
                <Link href={`/app/agents/${agent.id}/talk`}>
                  <Button variant="secondary" className="bg-violet-600/10 border-violet-500/30 hover:bg-violet-600/20 text-violet-300 hover:text-violet-200 px-3">
                    <Radio className="w-3.5 h-3.5 mr-1" /> Talk
                  </Button>
                </Link>
                <Button variant="destructive" size="icon" onClick={() => handleDelete(agent.id)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppLayout>
  );
}
