import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import { Button } from "./ui-elements";
import logo from "@assets/logo_(1)_1773951679565.png";
import {
  LayoutDashboard, Bot, BookOpen, Users, Megaphone,
  PhoneCall, Radio, BarChart3, CreditCard, Settings,
  LogOut, Menu, X, Sun, Moon,
} from "lucide-react";
import { useState } from "react";
import { cn, formatNumber } from "@/lib/utils";

const navItems = [
  { href: "/app/dashboard",  label: "Dashboard",     icon: LayoutDashboard },
  { href: "/app/agents",     label: "AI Agents",      icon: Bot },
  { href: "/app/knowledge",  label: "Knowledge Base", icon: BookOpen },
  { href: "/app/leads",      label: "Lead Lists",     icon: Users },
  { href: "/app/campaigns",  label: "Campaigns",      icon: Megaphone },
  { href: "/app/calls/live", label: "Live Calls",     icon: Radio },
  { href: "/app/calls",      label: "Call Logs",      icon: PhoneCall },
  { href: "/app/analytics",  label: "Analytics",      icon: BarChart3 },
  { href: "/app/billing",    label: "Billing",        icon: CreditCard },
  { href: "/app/settings",   label: "Settings",       icon: Settings },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [location] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row font-sans transition-colors duration-300">

      {/* ── Mobile Header ──────────────────────────────────── */}
      <div className="md:hidden flex items-center justify-between px-5 py-3 border-b border-border sticky top-0 z-40 bg-card/95 backdrop-blur-xl shadow-sm">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="Bhasha AI" className="w-10 h-10 rounded-lg object-cover" />
          <span className="font-display font-bold text-lg text-foreground">Bhasha AI</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ── Sidebar Overlay ────────────────────────────────── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar ────────────────────────────────────────── */}
      <aside className={cn(
        "fixed md:sticky top-0 left-0 h-screen w-64 flex flex-col z-50 transition-transform duration-300 ease-in-out",
        "border-r border-border bg-card",
        isLight ? "shadow-[1px_0_0_0_hsl(214_28%_88%)]" : "",
        sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
      )}>

        {/* Logo */}
        <div className="px-5 py-4 flex items-center justify-between border-b border-border">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Bhasha AI" className="w-11 h-11 rounded-xl object-cover flex-shrink-0" />
            <div>
              <span className="font-display font-bold text-[15px] text-foreground tracking-tight">Bhasha AI</span>
              <p className="text-[10px] text-muted-foreground leading-none mt-0.5">by CareOps Ltd.</p>
            </div>
          </div>
          <button
            className="md:hidden p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* User Card */}
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-xl p-3 flex items-center gap-3 bg-secondary border border-border">
            <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-primary/30 to-violet-500/20 text-primary flex items-center justify-center font-bold border border-primary/20 flex-shrink-0 text-sm">
              {(user as any)?.image
                ? <img src={(user as any).image} alt={user?.name} className="w-full h-full object-cover" />
                : <span>{user?.name?.charAt(0)?.toUpperCase() || "U"}</span>
              }
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{user?.name}</p>
              <p className="text-xs text-muted-foreground truncate capitalize">{user?.plan || "Free"} Plan</p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const isActive =
              location === item.href ||
              (item.href !== "/app/calls" && location.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group border",
                  isActive
                    ? "bg-primary/10 text-primary border-primary/20"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary border-transparent"
                )}
              >
                <item.icon
                  className={cn(
                    "flex-shrink-0 transition-colors",
                    isActive ? "text-primary" : "group-hover:text-foreground"
                  )}
                  style={{ width: "17px", height: "17px" }}
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="px-3 py-4 border-t border-border space-y-1">
          {/* Credits bar */}
          <div className="px-2 pb-2">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-muted-foreground font-medium">AI Credits</span>
              <span className="font-bold text-foreground">{formatNumber(user?.aiCredits || 0)}</span>
            </div>
            <div className="h-1.5 w-full bg-secondary border border-border rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-primary to-violet-500 rounded-full" style={{ width: "65%" }} />
            </div>
          </div>

          {/* Theme Toggle */}
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            {isLight ? "Switch to Dark" : "Switch to Light"}
          </button>

          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 text-muted-foreground hover:text-destructive hover:bg-destructive/8"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* ── Main Content ───────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
        <div className="flex-1 p-4 md:p-7 lg:p-9 max-w-screen-2xl mx-auto w-full">
          {children}
        </div>
      </main>
    </div>
  );
}
