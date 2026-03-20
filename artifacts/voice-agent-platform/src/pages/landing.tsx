import { Link } from "wouter";
import { Button } from "@/components/ui-elements";
import { Bot, Zap, Globe, Shield, ArrowRight } from "lucide-react";

export default function Landing() {
  return (
    <div className="min-h-screen bg-background flex flex-col font-sans selection:bg-primary/30">
      <nav className="flex items-center justify-between p-6 max-w-7xl mx-auto w-full absolute top-0 left-0 right-0 z-50">
        <div className="flex items-center gap-2">
          <span className="font-display font-bold text-xl text-foreground">Bhasha AI</span>
          <span className="text-xs text-muted-foreground hidden sm:block">powered by CareOps Ltd.</span>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/login" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Sign In</Link>
          <Link href="/register">
            <Button size="sm" className="rounded-full shadow-[0_0_15px_rgba(99,102,241,0.4)]">Get Started</Button>
          </Link>
        </div>
      </nav>

      <main className="flex-1 flex flex-col items-center justify-center relative overflow-hidden px-4">
        {/* Background Image & Overlay */}
        <div className="absolute inset-0 z-0">
          <img src={`${import.meta.env.BASE_URL}images/hero-bg.png`} alt="Hero Background" className="w-full h-full object-cover opacity-40 mix-blend-screen" />
          <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/80 to-background" />
        </div>

        <div className="relative z-10 text-center max-w-4xl mx-auto mt-20">
          <div className="inline-flex items-center px-3 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary text-xs font-medium mb-8 animate-fade-in-up">
            <span className="flex w-2 h-2 rounded-full bg-primary mr-2 animate-pulse" />
            Bhasha AI v2.0 is now live
          </div>
          
          <h1 className="text-5xl md:text-7xl font-display font-extrabold text-foreground tracking-tight mb-6 animate-fade-in-up stagger-1 leading-tight">
            Build AI Voice Agents <br/>
            <span className="text-gradient">That Actually Convert.</span>
          </h1>
          
          <p className="text-lg md:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto animate-fade-in-up stagger-2 leading-relaxed">
            Deploy hyper-realistic, low-latency AI agents for outbound sales, inbound support, and appointment setting. Connect your knowledge base and start calling in minutes.
          </p>
          
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 animate-fade-in-up stagger-3">
            <Link href="/register">
              <Button size="lg" className="rounded-full w-full sm:w-auto text-lg shadow-[0_0_30px_rgba(99,102,241,0.3)]">
                Start Building Free
                <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
            </Link>
            <Button size="lg" variant="glass" className="rounded-full w-full sm:w-auto text-lg">
              Book a Demo
            </Button>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto mt-32 mb-20 w-full animate-fade-in-up stagger-3">
          {[
            { icon: Zap, title: "Sub-500ms Latency", desc: "Powered by optimized streaming pipelines for natural, interruption-aware conversations." },
            { icon: Bot, title: "Custom Knowledge", desc: "Upload PDFs or link your website. Your agents stick to the script and know your business." },
            { icon: Globe, title: "Massive Scale", desc: "Run campaigns with hundreds of concurrent calls. Scale your outreach instantly." }
          ].map((feat, i) => (
            <div key={i} className="glass-card p-8 rounded-3xl">
              <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center mb-6 text-primary border border-primary/20">
                <feat.icon className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-semibold mb-3 text-foreground">{feat.title}</h3>
              <p className="text-muted-foreground leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
