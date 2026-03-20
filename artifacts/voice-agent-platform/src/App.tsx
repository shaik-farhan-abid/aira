import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, ProtectedRoute } from "@/hooks/use-auth";
import { ThemeProvider } from "@/hooks/use-theme";

// Pages
import Landing from "@/pages/landing";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Dashboard from "@/pages/dashboard";
import AgentsList from "@/pages/agents/list";
import AgentBuilder from "@/pages/agents/builder";
import TalkToAgent from "@/pages/agents/talk";
import KnowledgeList from "@/pages/knowledge/list";
import LeadsList from "@/pages/leads/list";
import CampaignsList from "@/pages/campaigns/list";
import CampaignBuilder from "@/pages/campaigns/builder";
import CampaignDetail from "@/pages/campaigns/detail";
import CallsList from "@/pages/calls/list";
import LiveCallsPage from "@/pages/calls/live";
import AnalyticsDashboard from "@/pages/analytics/dashboard";
import BillingDashboard from "@/pages/billing/dashboard";
import SettingsDashboard from "@/pages/settings/dashboard";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />

      <Route path="/app/dashboard">
        <ProtectedRoute><Dashboard /></ProtectedRoute>
      </Route>
      <Route path="/app/agents">
        <ProtectedRoute><AgentsList /></ProtectedRoute>
      </Route>
      <Route path="/app/agents/:id/talk">
        <ProtectedRoute><TalkToAgent /></ProtectedRoute>
      </Route>
      <Route path="/app/agents/:id">
        <ProtectedRoute><AgentBuilder /></ProtectedRoute>
      </Route>
      <Route path="/app/knowledge">
        <ProtectedRoute><KnowledgeList /></ProtectedRoute>
      </Route>
      <Route path="/app/leads">
        <ProtectedRoute><LeadsList /></ProtectedRoute>
      </Route>
      <Route path="/app/campaigns">
        <ProtectedRoute><CampaignsList /></ProtectedRoute>
      </Route>
      <Route path="/app/campaigns/new">
        <ProtectedRoute><CampaignBuilder /></ProtectedRoute>
      </Route>
      <Route path="/app/campaigns/:id/edit">
        <ProtectedRoute><CampaignBuilder /></ProtectedRoute>
      </Route>
      <Route path="/app/campaigns/:id">
        <ProtectedRoute><CampaignDetail /></ProtectedRoute>
      </Route>
      <Route path="/app/calls/live">
        <ProtectedRoute><LiveCallsPage /></ProtectedRoute>
      </Route>
      <Route path="/app/calls">
        <ProtectedRoute><CallsList /></ProtectedRoute>
      </Route>
      <Route path="/app/analytics">
        <ProtectedRoute><AnalyticsDashboard /></ProtectedRoute>
      </Route>
      <Route path="/app/billing">
        <ProtectedRoute><BillingDashboard /></ProtectedRoute>
      </Route>
      <Route path="/app/settings">
        <ProtectedRoute><SettingsDashboard /></ProtectedRoute>
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthProvider>
            <Router />
          </AuthProvider>
        </WouterRouter>
        <Toaster position="bottom-right" richColors />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
