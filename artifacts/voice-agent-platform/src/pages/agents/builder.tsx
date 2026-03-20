import { useState, useEffect, useRef } from "react";
import { useLocation, useParams } from "wouter";
import { AppLayout } from "@/components/layout";
import { Card, Button, Input, Textarea, Select, Badge } from "@/components/ui-elements";
import { useGetAgent, useCreateAgent, useUpdateAgent } from "@workspace/api-client-react";
import { Bot, MessageSquare, Settings2, Book, PhoneForwarded, Play, Save, ArrowLeft, Mic, Volume2, Pause, Loader2, ChevronRight, Zap, CheckCircle, Square, Sliders, Database, Link2, Link2Off, RotateCcw, Radio } from "lucide-react";
import { toast } from "sonner";
import { DialPad } from "@/components/dial-pad";
import { cn } from "@/lib/utils";
import { useDraft } from "@/hooks/useDraft";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

const DEFAULT_PROMPT = `You are a helpful AI assistant representing our company.
Your goal is to answer questions concisely and politely.
Keep responses under 2-3 sentences. Do not use filler words like "um" or "ah".
If you don't know the answer, say "I'm not sure about that, let me connect you with a human."`;

const LANGUAGES = [
  { label: "🇺🇸 English (US)", value: "en-US" },
  { label: "🇬🇧 English (UK)", value: "en-GB" },
  { label: "🇧🇩 Bangla", value: "bn-BD" },
  { label: "🇮🇳 Hindi", value: "hi-IN" },
  { label: "🇸🇦 Arabic", value: "ar-SA" },
  { label: "🇪🇸 Spanish", value: "es-ES" },
  { label: "🇫🇷 French", value: "fr-FR" },
  { label: "🇩🇪 German", value: "de-DE" },
  { label: "🇧🇷 Portuguese", value: "pt-BR" },
  { label: "🇯🇵 Japanese", value: "ja-JP" },
];

interface Voice {
  voice_id: string;
  name: string;
  labels?: { gender?: string; accent?: string; description?: string };
}

export default function AgentBuilder() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const isNew = !id || id === "new";
  const draftKey = `bhasha:draft:agent:${isNew ? "new" : id}`;
  const FORM_DEFAULTS = {
    name: "",
    description: "",
    language: "en-US",
    voice: "21m00Tcm4TlvDq8ikWAM",
    systemPrompt: DEFAULT_PROMPT,
    greetingMessage: "Hello, how can I help you today?",
    sttProvider: "deepgram",
    llmModel: "gpt-4o-mini",
    ttsProvider: "elevenlabs",
    maxCallDuration: 600,
    transferNumber: "",
    transferKeywords: "",
    knowledgeBaseId: "",
    customModelId: "",
    isActive: true,
    _activeTab: "identity",
  };

  const { value: draftForm, setValue: setDraftForm, overwrite: overwriteForm, clearDraft, hasDraft, draftSavedAt } = useDraft(draftKey, FORM_DEFAULTS);

  const activeTab = draftForm._activeTab;
  const setActiveTab = (tab: string) => setDraftForm(prev => ({ ...prev, _activeTab: tab }));
  const formData = draftForm;
  const setFormData = (v: typeof draftForm | ((p: typeof draftForm) => typeof draftForm)) => setDraftForm(v as any);

  const [isDialPadOpen, setIsDialPadOpen] = useState(false);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [isLoadingVoices, setIsLoadingVoices] = useState(false);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [waveformBars, setWaveformBars] = useState<number[]>(new Array(20).fill(0));
  const [knowledgeBases, setKnowledgeBases] = useState<Array<{ id: string; name: string; description?: string; files?: any[] }>>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const { data: existingAgent, isLoading: isLoadingExisting } = useGetAgent(id || "", {
    query: { enabled: !isNew },
    request: { credentials: "include" }
  });

  const createMutation = useCreateAgent({ request: { credentials: "include" } });
  const updateMutation = useUpdateAgent({ request: { credentials: "include" } });

  useEffect(() => {
    if (existingAgent && !hasDraft) {
      overwriteForm({
        name: existingAgent.name,
        description: existingAgent.description || "",
        language: existingAgent.language,
        voice: existingAgent.voice,
        systemPrompt: existingAgent.systemPrompt,
        greetingMessage: existingAgent.greetingMessage,
        sttProvider: existingAgent.sttProvider,
        llmModel: existingAgent.llmModel,
        ttsProvider: existingAgent.ttsProvider,
        maxCallDuration: existingAgent.maxCallDuration,
        transferNumber: existingAgent.transferNumber || "",
        transferKeywords: (existingAgent as any).transferKeywords || "",
        knowledgeBaseId: (existingAgent as any).knowledgeBaseId || "",
        customModelId: "",
        isActive: existingAgent.isActive,
        _activeTab: draftForm._activeTab,
      });
    }
  }, [existingAgent]);

  // Cleanup audio resources on unmount
  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      audioRef.current?.pause();
      try { audioCtxRef.current?.close(); } catch {}
    };
  }, []);

  // Load voices when Voice tab opens
  useEffect(() => {
    if (activeTab === "voice" && voices.length === 0) {
      setIsLoadingVoices(true);
      fetch(`${BASE_URL}/api/voice/voices`, { credentials: "include" })
        .then(r => r.json())
        .then(d => { setVoices(d.voices || []); setIsLoadingVoices(false); })
        .catch(() => setIsLoadingVoices(false));
    }
  }, [activeTab]);

  // Load knowledge bases when knowledge tab opens
  useEffect(() => {
    if (activeTab === "knowledge" && knowledgeBases.length === 0) {
      fetch(`${BASE_URL}/api/knowledge`, { credentials: "include" })
        .then(r => r.json())
        .then(d => { if (Array.isArray(d)) setKnowledgeBases(d); })
        .catch(() => {});
    }
  }, [activeTab]);

  const stopWaveformLoop = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setWaveformBars(new Array(20).fill(0));
  };

  const startWaveformLoop = (audio: HTMLAudioElement) => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;

    // Only create a new source node if the audio element changed
    if (!sourceRef.current || sourceRef.current.mediaElement !== audio) {
      try { sourceRef.current?.disconnect(); } catch {}
      sourceRef.current = ctx.createMediaElementSource(audio);
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.7;
    analyserRef.current = analyser;

    sourceRef.current.connect(analyser);
    analyser.connect(ctx.destination);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const NUM_BARS = 20;

    const tick = () => {
      analyser.getByteFrequencyData(data);
      const step = Math.floor(data.length / NUM_BARS);
      const bars = Array.from({ length: NUM_BARS }, (_, i) => {
        const slice = data.slice(i * step, (i + 1) * step);
        const avg = slice.reduce((s, v) => s + v, 0) / slice.length;
        return Math.round((avg / 255) * 100);
      });
      setWaveformBars(bars);
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
  };

  const handlePreviewVoice = async (voiceId: string) => {
    if (playingVoice === voiceId) {
      audioRef.current?.pause();
      stopWaveformLoop();
      setPlayingVoice(null);
      return;
    }
    stopWaveformLoop();
    if (audioRef.current) { audioRef.current.pause(); }
    setPlayingVoice(voiceId);
    try {
      const res = await fetch(`${BASE_URL}/api/voice/preview`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId, text: "Hello! I'm your AI voice assistant. How can I help you today?" }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Preview failed");
        setPlayingVoice(null);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => { stopWaveformLoop(); setPlayingVoice(null); };
      await audio.play();
      startWaveformLoop(audio);
    } catch {
      toast.error("Failed to preview voice");
      stopWaveformLoop();
      setPlayingVoice(null);
    }
  };

  const handleSave = () => {
    if (!formData.name) return toast.error("Agent name is required");
    const payload: any = {
      ...formData,
      llmModel: formData.llmModel === "custom" && formData.customModelId ? formData.customModelId : formData.llmModel,
      transferKeywords: formData.transferKeywords || null,
      knowledgeBaseId: formData.knowledgeBaseId || null,
    };
    delete payload.customModelId;
    delete payload._activeTab;
    if (isNew) {
      createMutation.mutate({ data: payload }, {
        onSuccess: (res) => { clearDraft(); toast.success("Agent created!"); setLocation(`/app/agents/${res.id}`); },
        onError: () => toast.error("Failed to create agent")
      });
    } else {
      updateMutation.mutate({ id, data: payload }, {
        onSuccess: () => { clearDraft(); toast.success("Agent saved!"); },
        onError: () => toast.error("Failed to save agent")
      });
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const TABS = [
    { id: "identity", label: "Identity", icon: Bot },
    { id: "voice", label: "Voice", icon: Volume2 },
    { id: "behavior", label: "Behavior", icon: MessageSquare },
    { id: "pipeline", label: "AI Models", icon: Settings2 },
    { id: "knowledge", label: "Knowledge", icon: Book },
    { id: "handoff", label: "Call Handling", icon: PhoneForwarded },
    { id: "test", label: "Test", icon: Play },
  ];

  if (!isNew && isLoadingExisting) {
    return <AppLayout><div className="flex h-96 items-center justify-center animate-pulse text-muted-foreground">Loading agent...</div></AppLayout>;
  }

  return (
    <AppLayout>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={() => setLocation("/app/agents")}><ArrowLeft className="w-5 h-5" /></Button>
          <div>
            <h1 className="text-3xl font-bold font-display">{isNew ? "Create Agent" : "Agent Builder"}</h1>
            <p className="text-muted-foreground mt-1">{formData.name || "Unnamed Agent"}</p>
          </div>
        </div>
        <div className="flex gap-3">
          {!isNew && (
            <Button variant="secondary" onClick={() => setLocation(`/app/agents/${id}/talk`)}
              className="bg-violet-600/10 border-violet-500/30 hover:bg-violet-600/20 text-violet-300 hover:text-violet-200">
              <Radio className="w-4 h-4 mr-2" /> Talk to Agent
            </Button>
          )}
          {!isNew && (
            <Button variant="secondary" onClick={() => setIsDialPadOpen(true)}>
              <Play className="w-4 h-4 mr-2" /> Test Call
            </Button>
          )}
          <Button onClick={handleSave} isLoading={isSaving}>
            <Save className="w-4 h-4 mr-2" /> Save Agent
          </Button>
        </div>
      </div>

      {/* Draft restored banner */}
      {hasDraft && (
        <div className="mb-6 flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
          <RotateCcw className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">
            <span className="font-semibold">Draft restored</span>
            {draftSavedAt && <span className="text-amber-400/70 ml-2">· Last edited {new Date(draftSavedAt).toLocaleString()}</span>}
            {" — your unsaved changes are back. Save to keep them or discard to start fresh."}
          </span>
          <button
            onClick={() => {
              clearDraft();
              if (existingAgent) {
                overwriteForm({ name: existingAgent.name, description: existingAgent.description || "", language: existingAgent.language, voice: existingAgent.voice, systemPrompt: existingAgent.systemPrompt, greetingMessage: existingAgent.greetingMessage, sttProvider: existingAgent.sttProvider, llmModel: existingAgent.llmModel, ttsProvider: existingAgent.ttsProvider, maxCallDuration: existingAgent.maxCallDuration, transferNumber: existingAgent.transferNumber || "", transferKeywords: (existingAgent as any).transferKeywords || "", knowledgeBaseId: (existingAgent as any).knowledgeBaseId || "", customModelId: "", isActive: existingAgent.isActive, _activeTab: "identity" });
              } else {
                overwriteForm({ ...FORM_DEFAULTS });
              }
              toast.info("Draft discarded");
            }}
            className="text-xs px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 transition-all font-medium whitespace-nowrap"
          >
            Discard draft
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Left nav */}
        <div className="lg:col-span-1">
          <Card className="p-2 sticky top-24">
            <div className="flex flex-col space-y-1">
              {TABS.map(tab => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                    activeTab === tab.id ? "bg-primary/10 text-primary border border-primary/20" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
                  }`}>
                  <tab.icon className="w-4 h-4 flex-shrink-0" />
                  {tab.label}
                  {activeTab === tab.id && <ChevronRight className="w-3 h-3 ml-auto" />}
                </button>
              ))}
            </div>
          </Card>
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          <Card className="min-h-[500px]">

            {/* IDENTITY TAB */}
            {activeTab === "identity" && (
              <div className="space-y-6 animate-fade-in-up">
                <h3 className="text-xl font-semibold border-b border-border pb-4">Identity & Language</h3>
                <div className="grid grid-cols-1 gap-6">
                  <div>
                    <label className="block text-sm font-medium mb-2">Agent Name <span className="text-destructive">*</span></label>
                    <Input value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} placeholder="e.g. Sales Assistant Sarah" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">Description</label>
                    <Input value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="What does this agent do?" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium mb-2">Language</label>
                      <Select value={formData.language} onChange={v => setFormData({ ...formData, language: v })} options={LANGUAGES} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-2">Status</label>
                      <button onClick={() => setFormData({ ...formData, isActive: !formData.isActive })}
                        className={`flex items-center gap-3 px-4 py-3 rounded-xl border-2 w-full transition-all ${formData.isActive ? "border-green-500/30 bg-green-500/5 text-green-400" : "border-white/10 bg-white/5 text-muted-foreground"}`}>
                        <span className={`w-3 h-3 rounded-full ${formData.isActive ? "bg-green-400" : "bg-white/20"}`} />
                        {formData.isActive ? "Active — accepts calls" : "Inactive — paused"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* VOICE TAB */}
            {activeTab === "voice" && (
              <div className="space-y-6 animate-fade-in-up">
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <h3 className="text-xl font-semibold">Voice Selection</h3>
                  {voices.length > 0 && (
                    <Badge variant="outline" className="text-xs">{voices.length} voices available</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground -mt-2">Click a voice to select it. Press <Mic className="w-3 h-3 inline-block mx-0.5" /> to hear a preview. Requires ElevenLabs API key in Settings.</p>

                {isLoadingVoices ? (
                  <div className="flex items-center justify-center py-16 text-muted-foreground">
                    <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading voices...
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[480px] overflow-y-auto pr-1 -mr-1">
                    {voices.map(v => {
                      const isSelected = formData.voice === v.voice_id;
                      const isPlaying = playingVoice === v.voice_id;
                      return (
                        <div key={v.voice_id} onClick={() => setFormData({ ...formData, voice: v.voice_id })}
                          className={cn(
                            "flex flex-col gap-2 p-4 rounded-xl border-2 cursor-pointer transition-all group",
                            isPlaying ? "border-primary bg-primary/10" : isSelected ? "border-primary bg-primary/5" : "border-white/5 bg-white/2 hover:border-white/20 hover:bg-white/5"
                          )}>
                          {/* Top row: icon + name + preview button */}
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all",
                              isPlaying ? "bg-primary/30 text-primary" : isSelected ? "bg-primary/20 text-primary" : "bg-white/5 text-muted-foreground group-hover:bg-white/10"
                            )}>
                              {isPlaying ? <Volume2 className="w-4 h-4" /> : isSelected ? <CheckCircle className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-sm leading-tight">{v.name}</p>
                              {!isPlaying && (
                                <div className="flex gap-1.5 mt-0.5 flex-wrap">
                                  {v.labels?.gender && <span className="text-xs px-1.5 py-0.5 rounded bg-white/5 text-muted-foreground capitalize">{v.labels.gender}</span>}
                                  {v.labels?.accent && <span className="text-xs px-1.5 py-0.5 rounded bg-white/5 text-muted-foreground capitalize">{v.labels.accent}</span>}
                                </div>
                              )}
                              {isPlaying && (
                                <p className="text-xs text-primary/70 mt-0.5">Playing preview...</p>
                              )}
                            </div>
                            <button
                              onClick={e => { e.stopPropagation(); handlePreviewVoice(v.voice_id); }}
                              className={cn(
                                "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all",
                                isPlaying ? "bg-primary text-white shadow-lg shadow-primary/30" : "bg-white/5 text-muted-foreground hover:bg-white/15 hover:text-foreground"
                              )}>
                              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 translate-x-0.5" />}
                            </button>
                          </div>

                          {/* Live waveform — shown only when this voice is playing */}
                          {isPlaying && (
                            <div className="flex items-end gap-0.5 h-8 px-1 pt-1">
                              {waveformBars.map((height, i) => (
                                <div
                                  key={i}
                                  className="flex-1 rounded-full bg-primary transition-all duration-75"
                                  style={{ height: `${Math.max(8, height)}%` }}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-4 border-t border-border">
                  <label className="block text-sm font-medium mb-2">Custom Voice ID (ElevenLabs cloned voice)</label>
                  <Input value={formData.voice} onChange={e => setFormData({ ...formData, voice: e.target.value })} placeholder="Enter ElevenLabs voice ID..." className="font-mono text-sm" />
                  <p className="text-xs text-muted-foreground mt-1">Current: <code className="bg-white/5 px-1 rounded">{formData.voice}</code></p>
                </div>
              </div>
            )}

            {/* BEHAVIOR TAB */}
            {activeTab === "behavior" && (
              <div className="space-y-6 animate-fade-in-up">
                <h3 className="text-xl font-semibold border-b border-border pb-4">Behavior & Prompts</h3>
                <div>
                  <label className="block text-sm font-medium mb-2">Greeting Message</label>
                  <p className="text-xs text-muted-foreground mb-2">The very first thing the agent says when the call connects.</p>
                  <Input value={formData.greetingMessage} onChange={e => setFormData({ ...formData, greetingMessage: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">System Prompt</label>
                  <p className="text-xs text-muted-foreground mb-2">Variables: <code className="bg-white/5 px-1 rounded text-xs">{"{lead_name}"}</code> <code className="bg-white/5 px-1 rounded text-xs">{"{lead_phone}"}</code> <code className="bg-white/5 px-1 rounded text-xs">{"{agent_name}"}</code> <code className="bg-white/5 px-1 rounded text-xs">{"{date}"}</code></p>
                  <Textarea className="font-mono text-sm min-h-[280px]" value={formData.systemPrompt} onChange={e => setFormData({ ...formData, systemPrompt: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Max Call Duration</label>
                  <div className="flex items-center gap-4">
                    <input type="range" min={60} max={1800} step={30} value={formData.maxCallDuration}
                      onChange={e => setFormData({ ...formData, maxCallDuration: parseInt(e.target.value) })}
                      className="flex-1 accent-primary" />
                    <span className="text-sm font-mono w-20 text-right">{Math.floor(formData.maxCallDuration / 60)} min {formData.maxCallDuration % 60}s</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Auto hang-up after limit to prevent runaway costs.</p>
                </div>
              </div>
            )}

            {/* PIPELINE TAB */}
            {activeTab === "pipeline" && (
              <div className="space-y-6 animate-fade-in-up">
                <h3 className="text-xl font-semibold border-b border-border pb-4">AI Voice Pipeline</h3>

                <div className="grid grid-cols-3 gap-3 mb-6 text-center">
                  {[
                    { label: "Speech-to-Text", sublabel: "Deepgram Nova-2", icon: "🎙️", color: "from-blue-500/10 to-cyan-500/10 border-blue-500/20" },
                    { label: "LLM Brain", sublabel: "GPT-4o Mini", icon: "🧠", color: "from-violet-500/10 to-purple-500/10 border-violet-500/20" },
                    { label: "Text-to-Speech", sublabel: "ElevenLabs Turbo", icon: "🔊", color: "from-pink-500/10 to-rose-500/10 border-pink-500/20" },
                  ].map((p, i) => (
                    <div key={i} className={`p-4 rounded-xl border bg-gradient-to-b ${p.color}`}>
                      <div className="text-2xl mb-2">{p.icon}</div>
                      <p className="text-xs font-semibold">{p.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{p.sublabel}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium mb-2">Speech Recognition (STT)</label>
                    <Select value={formData.sttProvider} onChange={v => setFormData({ ...formData, sttProvider: v })} options={[
                      { label: "Deepgram Nova-2 (Fastest, <300ms)", value: "deepgram" },
                      { label: "OpenAI Whisper (Most accurate)", value: "whisper" },
                    ]} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">Language Model (LLM)</label>
                    <Select value={formData.llmModel} onChange={v => setFormData({ ...formData, llmModel: v })} options={[
                      { label: "GPT-4o Mini (Fastest, ~500ms)", value: "gpt-4o-mini" },
                      { label: "GPT-4o (Smartest, ~800ms)", value: "gpt-4o" },
                      { label: "Claude 3 Haiku (Fast, balanced)", value: "claude-3-haiku" },
                      { label: "Custom / Fine-tuned (enter ID below)", value: "custom" },
                    ]} />
                    {formData.llmModel === "custom" && (
                      <div className="mt-2">
                        <Input
                          value={formData.customModelId}
                          onChange={e => setFormData({ ...formData, customModelId: e.target.value })}
                          placeholder="ft:gpt-4o-mini:org:model-name:abc123"
                          className="font-mono text-sm"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Fine-tuned model ID from OpenAI platform</p>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">Voice Synthesis (TTS)</label>
                    <Select value={formData.ttsProvider} onChange={v => setFormData({ ...formData, ttsProvider: v })} options={[
                      { label: "ElevenLabs Turbo v2 (Premium)", value: "elevenlabs" },
                      { label: "OpenAI TTS (Standard)", value: "openai" },
                    ]} />
                  </div>
                  <div className="flex flex-col justify-center">
                    <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20">
                      <p className="text-xs text-amber-400 font-semibold flex items-center gap-1.5"><Zap className="w-3.5 h-3.5" /> End-to-End Latency</p>
                      <p className="text-xs text-muted-foreground mt-1">Deepgram + GPT-4o-mini + ElevenLabs Turbo</p>
                      <p className="text-lg font-bold mt-1">~900ms <span className="text-xs font-normal text-muted-foreground">average</span></p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* KNOWLEDGE TAB */}
            {activeTab === "knowledge" && (
              <div className="space-y-6 animate-fade-in-up">
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <h3 className="text-xl font-semibold">Attach Knowledge Base</h3>
                  <Button variant="outline" size="sm" onClick={() => setLocation("/app/knowledge")}>
                    <Database className="w-4 h-4 mr-2" /> Manage Bases
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground">Select a knowledge base to give this agent context about your business. The agent will use its contents to answer questions.</p>

                {knowledgeBases.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed border-white/10 rounded-xl">
                    <Book className="w-10 h-10 text-muted-foreground opacity-30 mb-3" />
                    <p className="text-muted-foreground mb-4">No knowledge bases yet. Create one first.</p>
                    <Button variant="secondary" onClick={() => setLocation("/app/knowledge")}>Create Knowledge Base</Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* None option */}
                    <div
                      onClick={() => setFormData({ ...formData, knowledgeBaseId: "" })}
                      className={cn(
                        "flex items-center gap-4 p-4 rounded-xl border-2 cursor-pointer transition-all",
                        !formData.knowledgeBaseId ? "border-primary bg-primary/5" : "border-white/5 hover:border-white/20 hover:bg-white/5"
                      )}
                    >
                      <div className={cn("w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0", !formData.knowledgeBaseId ? "bg-primary/20 text-primary" : "bg-white/5 text-muted-foreground")}>
                        <Link2Off className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-sm">No Knowledge Base</p>
                        <p className="text-xs text-muted-foreground">Agent relies solely on its system prompt</p>
                      </div>
                      {!formData.knowledgeBaseId && <CheckCircle className="w-4 h-4 text-primary ml-auto" />}
                    </div>

                    {knowledgeBases.map(kb => (
                      <div
                        key={kb.id}
                        onClick={() => setFormData({ ...formData, knowledgeBaseId: kb.id })}
                        className={cn(
                          "flex items-center gap-4 p-4 rounded-xl border-2 cursor-pointer transition-all",
                          formData.knowledgeBaseId === kb.id ? "border-primary bg-primary/5" : "border-white/5 hover:border-white/20 hover:bg-white/5"
                        )}
                      >
                        <div className={cn("w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0", formData.knowledgeBaseId === kb.id ? "bg-primary/20 text-primary" : "bg-white/5 text-muted-foreground")}>
                          <Book className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm">{kb.name}</p>
                          <p className="text-xs text-muted-foreground">{kb.description || "No description"} · {kb.files?.length ?? 0} file{(kb.files?.length ?? 0) !== 1 ? "s" : ""}</p>
                        </div>
                        {formData.knowledgeBaseId === kb.id && <CheckCircle className="w-4 h-4 text-primary flex-shrink-0" />}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* HANDOFF TAB */}
            {activeTab === "handoff" && (
              <div className="space-y-6 animate-fade-in-up">
                <h3 className="text-xl font-semibold border-b border-border pb-4">Call Handling</h3>
                <div>
                  <label className="block text-sm font-medium mb-2">Human Transfer Number</label>
                  <p className="text-xs text-muted-foreground mb-2">When the agent detects escalation keywords, it will transfer the call to this number.</p>
                  <Input type="tel" placeholder="+1 (555) 123-4567" value={formData.transferNumber} onChange={e => setFormData({ ...formData, transferNumber: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Escalation Keywords</label>
                  <p className="text-xs text-muted-foreground mb-2">Comma-separated words/phrases. When the caller says any of these, the call is immediately transferred to the number above.</p>
                  <Input
                    value={formData.transferKeywords}
                    onChange={e => setFormData({ ...formData, transferKeywords: e.target.value })}
                    placeholder="human, manager, supervisor, speak to someone, real person"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {["human", "manager", "supervisor", "speak to someone", "real person", "cancel"].map(kw => (
                      <button key={kw} type="button"
                        onClick={() => {
                          const current = (formData.transferKeywords || "").split(",").map((k: string) => k.trim()).filter(Boolean);
                          if (!current.includes(kw)) {
                            setFormData({ ...formData, transferKeywords: [...current, kw].join(", ") });
                          }
                        }}
                        className="text-xs px-2 py-0.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-all text-muted-foreground hover:text-foreground">
                        + {kw}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border">
                  <div className="p-4 rounded-xl bg-green-500/5 border border-green-500/20">
                    <p className="text-sm font-semibold text-green-400 mb-1">✓ DNC Auto-Detection</p>
                    <p className="text-xs text-muted-foreground">Agent automatically detects "do not call" phrases and logs the lead as DNC to comply with regulations.</p>
                  </div>
                  <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/20">
                    <p className="text-sm font-semibold text-blue-400 mb-1">✓ Voicemail Detection</p>
                    <p className="text-xs text-muted-foreground">Twilio AMD (Answering Machine Detection) skips voicemail and retries the lead at a later time.</p>
                  </div>
                </div>
              </div>
            )}

            {/* TEST TAB */}
            {activeTab === "test" && (
              <div className="space-y-6 animate-fade-in-up">
                <h3 className="text-xl font-semibold border-b border-border pb-4">Test Your Agent</h3>
                <div className="flex flex-col items-center py-8 text-center space-y-6">
                  <div className="w-20 h-20 rounded-full bg-gradient-to-br from-violet-500/20 to-primary/20 border border-primary/20 flex items-center justify-center">
                    <Bot className="w-10 h-10 text-primary" />
                  </div>
                  <div>
                    <h4 className="text-lg font-bold mb-1">{formData.name || "Your Agent"}</h4>
                    <p className="text-sm text-muted-foreground">Ready to test? Open the dial pad to simulate a call with this agent and hear it respond in real-time.</p>
                  </div>
                  {isNew ? (
                    <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 max-w-sm">
                      <p className="text-sm text-amber-400">Save the agent first before testing.</p>
                    </div>
                  ) : (
                    <Button size="lg" onClick={() => setIsDialPadOpen(true)}>
                      <Play className="w-5 h-5 mr-2" /> Open Dial Pad & Test Call
                    </Button>
                  )}
                  <div className="grid grid-cols-3 gap-4 w-full max-w-md">
                    {[
                      { label: "Greeting", value: formData.greetingMessage.slice(0, 40) + (formData.greetingMessage.length > 40 ? "…" : ""), icon: "💬" },
                      { label: "LLM", value: formData.llmModel, icon: "🧠" },
                      { label: "Voice", value: formData.ttsProvider, icon: "🔊" },
                    ].map(item => (
                      <div key={item.label} className="p-3 rounded-xl bg-white/5 border border-white/5 text-center">
                        <div className="text-lg mb-1">{item.icon}</div>
                        <p className="text-xs text-muted-foreground mb-1">{item.label}</p>
                        <p className="text-xs font-medium truncate">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

          </Card>
        </div>
      </div>

      {!isNew && id && (
        <DialPad isOpen={isDialPadOpen} onClose={() => setIsDialPadOpen(false)} agentId={id} agentName={formData.name || "AI Agent"} greetingMessage={formData.greetingMessage} />
      )}
    </AppLayout>
  );
}
