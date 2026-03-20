import { useGetAnalyticsSummary, useGetCallsAnalytics } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card } from "@/components/ui-elements";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid } from 'recharts';

export default function AnalyticsDashboard() {
  const { data: analytics, isLoading } = useGetCallsAnalytics({ days: 30 }, { request: { credentials: "include" } });

  const COLORS = ['hsl(252, 83%, 65%)', 'hsl(199, 89%, 48%)', 'hsl(326, 100%, 74%)', 'hsl(43, 100%, 64%)'];

  return (
    <AppLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold font-display">Analytics</h1>
        <p className="text-muted-foreground mt-1">Deep dive into performance metrics.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="h-80 animate-pulse bg-card/50" />
          <Card className="h-80 animate-pulse bg-card/50" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Calls Volume */}
            <Card className="p-6 border-white/5">
              <h3 className="font-semibold mb-6">Call Volume (Last 30 Days)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.dailyCalls}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} tickFormatter={str => str.substring(5)} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px' }}
                      itemStyle={{ color: 'hsl(var(--foreground))' }}
                    />
                    <Bar dataKey="calls" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Outcomes Pie */}
            <Card className="p-6 border-white/5">
              <h3 className="font-semibold mb-6">Call Outcomes</h3>
              <div className="h-64 w-full flex items-center justify-center">
                {analytics?.outcomeDistribution && analytics.outcomeDistribution.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.outcomeDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="count"
                        nameKey="outcome"
                      >
                        {analytics.outcomeDistribution.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))' }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                   <p className="text-muted-foreground text-sm">Not enough data</p>
                )}
              </div>
            </Card>
          </div>

          {/* Sentiment Line */}
          <Card className="p-6 border-white/5">
            <h3 className="font-semibold mb-6">Sentiment Trends</h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics?.sentimentBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} tickFormatter={str => str.substring(5)}/>
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))' }} />
                  <Line type="monotone" dataKey="positive" stroke="hsl(160, 84%, 39%)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="negative" stroke="hsl(0, 84%, 60%)" strokeWidth={3} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
    </AppLayout>
  );
}
