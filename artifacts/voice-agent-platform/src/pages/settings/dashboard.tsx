import { useState, useEffect, useRef } from "react";
import { useGetProfile, useUpdateProfile, useGetApiKeys, useUpdateApiKeys } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, Button, Input, Tabs, Badge } from "@/components/ui-elements";
import { toast } from "sonner";
import { User, Key, Save, CheckCircle, XCircle, Loader2, Webhook, Cloud, Camera, Trash2, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDraft } from "@/hooks/useDraft";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

type TestState = "idle" | "testing" | "ok" | "fail";

function TestBtn({ service, label }: { service: string; label: string }) {
  const [state, setState] = useState<TestState>("idle");
  const [msg, setMsg] = useState("");
  const handleTest = async () => {
    setState("testing");
    try {
      const r = await fetch(`${BASE_URL}/api/settings/test-key`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service }),
      });
      const d = await r.json();
      setState(d.ok ? "ok" : "fail");
      setMsg(d.message || "");
    } catch { setState("fail"); setMsg("Network error"); }
  };
  return (
    <div className="flex items-center gap-2 mt-1.5">
      <button onClick={handleTest} disabled={state === "testing"}
        className="text-xs px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-all disabled:opacity-50 flex items-center gap-1.5">
        {state === "testing" ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
        Test {label}
      </button>
      {state === "ok" && <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle className="w-3 h-3" />{msg}</span>}
      {state === "fail" && <span className="flex items-center gap-1 text-xs text-red-400"><XCircle className="w-3 h-3" />{msg}</span>}
    </div>
  );
}

const KEYS_DEFAULTS = {
  deepgramApiKey: "", openaiApiKey: "", elevenLabsApiKey: "",
  twilioAccountSid: "", twilioAuthToken: "", twilioPhoneNumber: "",
  livekitUrl: "", livekitApiKey: "", livekitApiSecret: "",
  r2AccountId: "", r2AccessKeyId: "", r2SecretAccessKey: "", r2BucketName: "",
  webhookUrl: "", webhookSecret: "", webhookEvents: "call.completed,campaign.completed",
  _activeTab: "profile",
};

export default function SettingsDashboard() {
  const { value: settingsDraft, setValue: setSettingsDraft, overwrite: overwriteKeys, clearDraft: clearKeysDraft, hasDraft: hasKeysDraft, draftSavedAt: keysDraftSavedAt } = useDraft("bhasha:draft:settings", KEYS_DEFAULTS);

  const activeTab = settingsDraft._activeTab;
  const setActiveTab = (tab: string) => setSettingsDraft(prev => ({ ...prev, _activeTab: tab }));

  const keys = settingsDraft;
  const setKeys = (updater: typeof settingsDraft | ((prev: typeof settingsDraft) => typeof settingsDraft)) => setSettingsDraft(updater as any);

  const { data: profile } = useGetProfile({ request: { credentials: "include" } });
  const updateProfileMutation = useUpdateProfile({ request: { credentials: "include" } });
  const [profileData, setProfileData] = useState({ name: "", email: "", image: "" });
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { data: apiKeys } = useGetApiKeys({ request: { credentials: "include" } });
  const updateKeysMutation = useUpdateApiKeys({ request: { credentials: "include" } });

  useEffect(() => {
    if (profile) setProfileData({ name: profile.name, email: profile.email, image: (profile as any).image || "" });
  }, [profile]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5 MB"); return; }
    setIsUploadingAvatar(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result as string;
      setProfileData(p => ({ ...p, image: dataUrl }));
      try {
        await updateProfileMutation.mutateAsync({ data: { name: profileData.name, email: profileData.email, image: dataUrl } as any });
        toast.success("Profile picture updated");
      } catch { toast.error("Failed to save avatar"); }
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setProfileData(p => ({ ...p, image: "" }));
    updateProfileMutation.mutate({ data: { name: profileData.name, email: profileData.email, image: "" } as any },
      { onSuccess: () => toast.success("Profile picture removed") });
  };
  // Helper: masked values like "AB12****5678" must NOT be put into form fields —
  // they are display-only. Treat them as empty so the user must re-enter to change.
  const unmasked = (val: string | null | undefined) => {
    if (!val || val.includes("****")) return "";
    return val;
  };

  useEffect(() => {
    if (apiKeys && !hasKeysDraft) {
      overwriteKeys({
        deepgramApiKey: unmasked(apiKeys.deepgramApiKey),
        openaiApiKey: unmasked(apiKeys.openaiApiKey),
        elevenLabsApiKey: unmasked(apiKeys.elevenLabsApiKey),
        twilioAccountSid: unmasked(apiKeys.twilioAccountSid),
        twilioAuthToken: unmasked(apiKeys.twilioAuthToken),
        twilioPhoneNumber: apiKeys.twilioPhoneNumber || "",
        livekitUrl: (apiKeys as any).livekitUrl || "",
        livekitApiKey: unmasked((apiKeys as any).livekitApiKey),
        livekitApiSecret: unmasked((apiKeys as any).livekitApiSecret),
        r2AccountId: (apiKeys as any).r2AccountId || "",
        r2AccessKeyId: unmasked((apiKeys as any).r2AccessKeyId),
        r2SecretAccessKey: unmasked((apiKeys as any).r2SecretAccessKey),
        r2BucketName: (apiKeys as any).r2BucketName || "",
        webhookUrl: (apiKeys as any).webhookUrl || "",
        webhookSecret: unmasked((apiKeys as any).webhookSecret),
        webhookEvents: (apiKeys as any).webhookEvents || "call.completed,campaign.completed",
        _activeTab: settingsDraft._activeTab,
      });
    }
  }, [apiKeys]);

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfileMutation.mutate({ data: profileData }, { onSuccess: () => toast.success("Profile updated") });
  };

  const handleKeysSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: any = { ...keys };
    delete payload._activeTab;
    updateKeysMutation.mutate({ data: payload }, { onSuccess: () => { clearKeysDraft(); toast.success("Settings saved"); } });
  };

  const section = (title: string, desc: string, icon: React.ReactNode) => (
    <div className="flex items-start gap-3 pb-5 mb-5 border-b border-border">
      <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">{icon}</div>
      <div><h4 className="text-base font-semibold">{title}</h4><p className="text-xs text-muted-foreground mt-0.5">{desc}</p></div>
    </div>
  );

  const isConfigured = (key: keyof typeof keys) => {
    const raw = (apiKeys as any)?.[key];
    return typeof raw === "string" && raw.length > 0;
  };

  const field = (label: string, key: keyof typeof keys, opts?: { type?: string; placeholder?: string; mono?: boolean }) => (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="block text-sm font-medium">{label}</label>
        {isConfigured(key) && !keys[key] && (
          <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="w-3 h-3" />Configured — leave blank to keep</span>
        )}
      </div>
      <Input
        type={opts?.type || "text"}
        value={keys[key]}
        onChange={e => setKeys(k => ({ ...k, [key]: e.target.value }))}
        placeholder={isConfigured(key) && !keys[key] ? "Enter new value to replace..." : opts?.placeholder}
        className={cn(opts?.mono && "font-mono text-sm")}
      />
    </div>
  );

  return (
    <AppLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold font-display">Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your account, integrations, and webhooks.</p>
      </div>

      {hasKeysDraft && activeTab !== "profile" && (
        <div className="mb-6 max-w-3xl flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm">
          <RotateCcw className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">
            <span className="font-semibold">Unsaved changes restored</span>
            {keysDraftSavedAt && <span className="text-amber-400/70 ml-2">· Last edited {new Date(keysDraftSavedAt).toLocaleString()}</span>}
            {" — your unsaved API key changes are back. Save to apply them."}
          </span>
          <button
            onClick={() => {
              clearKeysDraft();
              if (apiKeys) {
                overwriteKeys({ deepgramApiKey: unmasked(apiKeys.deepgramApiKey), openaiApiKey: unmasked(apiKeys.openaiApiKey), elevenLabsApiKey: unmasked(apiKeys.elevenLabsApiKey), twilioAccountSid: unmasked(apiKeys.twilioAccountSid), twilioAuthToken: unmasked(apiKeys.twilioAuthToken), twilioPhoneNumber: apiKeys.twilioPhoneNumber || "", livekitUrl: (apiKeys as any).livekitUrl || "", livekitApiKey: unmasked((apiKeys as any).livekitApiKey), livekitApiSecret: unmasked((apiKeys as any).livekitApiSecret), r2AccountId: (apiKeys as any).r2AccountId || "", r2AccessKeyId: unmasked((apiKeys as any).r2AccessKeyId), r2SecretAccessKey: unmasked((apiKeys as any).r2SecretAccessKey), r2BucketName: (apiKeys as any).r2BucketName || "", webhookUrl: (apiKeys as any).webhookUrl || "", webhookSecret: unmasked((apiKeys as any).webhookSecret), webhookEvents: (apiKeys as any).webhookEvents || "call.completed,campaign.completed", _activeTab: activeTab });
              }
              toast.info("Changes discarded");
            }}
            className="text-xs px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 transition-all font-medium whitespace-nowrap"
          >
            Discard changes
          </button>
        </div>
      )}

      <div className="max-w-3xl">
        <Tabs activeId={activeTab} onChange={setActiveTab} tabs={[
          { id: "profile", label: "Profile", icon: <User className="w-4 h-4" /> },
          { id: "voice", label: "Voice Pipeline", icon: <Key className="w-4 h-4" /> },
          { id: "infra", label: "Infrastructure", icon: <Cloud className="w-4 h-4" /> },
          { id: "webhook", label: "Webhooks", icon: <Webhook className="w-4 h-4" /> },
        ]} />

        <div className="mt-6">
          {activeTab === "profile" && (
            <Card className="p-8">
              <form onSubmit={handleProfileSave} className="space-y-6">

                {/* Avatar upload */}
                <div className="flex items-center gap-6 pb-6 border-b border-border">
                  <div className="relative group">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-20 h-20 rounded-full overflow-hidden border-2 border-white/10 group-hover:border-primary/50 transition-all block focus:outline-none focus:ring-2 focus:ring-primary/50"
                    >
                      {profileData.image ? (
                        <img src={profileData.image} alt="Avatar" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full bg-primary/20 flex items-center justify-center text-primary font-bold text-2xl">
                          {profileData.name?.charAt(0)?.toUpperCase() || "U"}
                        </div>
                      )}
                      <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        {isUploadingAvatar
                          ? <Loader2 className="w-6 h-6 text-white animate-spin" />
                          : <Camera className="w-6 h-6 text-white" />
                        }
                      </div>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      className="hidden"
                      onChange={handleAvatarChange}
                    />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Profile Picture</p>
                    <p className="text-xs text-muted-foreground mt-1">JPG, PNG or WebP · max 5 MB</p>
                    <div className="flex items-center gap-3 mt-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploadingAvatar}
                        className="text-xs px-3 py-1.5 rounded-lg bg-primary/15 text-primary border border-primary/25 hover:bg-primary/25 disabled:opacity-50 transition-all font-medium"
                      >
                        {isUploadingAvatar ? "Uploading..." : profileData.image ? "Change Photo" : "Upload Photo"}
                      </button>
                      {profileData.image && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          className="text-xs px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-all font-medium flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Full Name</label>
                  <Input value={profileData.name} onChange={e => setProfileData({ ...profileData, name: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Email Address</label>
                  <Input type="email" value={profileData.email} onChange={e => setProfileData({ ...profileData, email: e.target.value })} />
                </div>
                <div className="pt-4 border-t border-border flex justify-end">
                  <Button type="submit" isLoading={updateProfileMutation.isPending}><Save className="w-4 h-4 mr-2" />Save Profile</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === "voice" && (
            <Card className="p-8">
              <form onSubmit={handleKeysSave} className="space-y-8">
                {section("OpenAI", "Powers the AI brain (GPT-4o / fine-tuned models)", <span className="text-sm font-bold text-green-400">GPT</span>)}
                <div className="grid gap-4 -mt-2">
                  {field("OpenAI API Key", "openaiApiKey", { type: "password", placeholder: "sk-...", mono: true })}
                  <TestBtn service="openai" label="OpenAI" />
                </div>

                {section("ElevenLabs", "Text-to-speech, voice cloning, multilingual", <span className="text-xs font-bold text-violet-400">E11</span>)}
                <div className="grid gap-4 -mt-2">
                  {field("ElevenLabs API Key", "elevenLabsApiKey", { type: "password", mono: true })}
                  <TestBtn service="elevenlabs" label="ElevenLabs" />
                </div>

                {section("Deepgram", "Streaming speech-to-text (STT)", <span className="text-xs font-bold text-blue-400">DG</span>)}
                <div className="grid gap-4 -mt-2">
                  {field("Deepgram API Key", "deepgramApiKey", { type: "password", mono: true })}
                  <TestBtn service="deepgram" label="Deepgram" />
                </div>

                {section("Twilio", "Phone calls, SIP, call recording", <span className="text-xs font-bold text-red-400">TWL</span>)}
                <div className="grid grid-cols-2 gap-4 -mt-2">
                  {field("Account SID", "twilioAccountSid", { type: "password", placeholder: "ACxxx", mono: true })}
                  {field("Auth Token", "twilioAuthToken", { type: "password", mono: true })}
                  {field("Phone Number", "twilioPhoneNumber", { placeholder: "+8801XXXXXXXXX (E.164 format)" })}
                </div>
                <TestBtn service="twilio" label="Twilio" />

                <div className="pt-4 border-t border-border flex justify-end">
                  <Button type="submit" isLoading={updateKeysMutation.isPending}><Save className="w-4 h-4 mr-2" />Save Keys</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === "infra" && (
            <Card className="p-8">
              <form onSubmit={handleKeysSave} className="space-y-8">
                {section("LiveKit", "WebRTC media infrastructure for real-time voice (replaces Twilio Media Streams)", <span className="text-xs font-bold text-teal-400">LK</span>)}
                <div className="grid gap-4 -mt-2">
                  {field("LiveKit Server URL", "livekitUrl", { placeholder: "wss://your-project.livekit.cloud", mono: true })}
                  <div className="grid grid-cols-2 gap-4">
                    {field("API Key", "livekitApiKey", { type: "password", mono: true })}
                    {field("API Secret", "livekitApiSecret", { type: "password", mono: true })}
                  </div>
                  <TestBtn service="livekit" label="LiveKit" />
                  <p className="text-xs text-muted-foreground">Get credentials at <a href="https://cloud.livekit.io" target="_blank" className="text-primary underline">cloud.livekit.io</a>. LiveKit provides Krisp noise cancellation, WebRTC media handling, and SIP trunk support.</p>
                </div>

                {section("Cloudflare R2", "Durable, cheap storage for call recordings and knowledge base files", <Cloud className="w-4 h-4 text-orange-400" />)}
                <div className="grid gap-4 -mt-2">
                  {field("Account ID", "r2AccountId", { placeholder: "abc123...", mono: true })}
                  <div className="grid grid-cols-2 gap-4">
                    {field("Access Key ID", "r2AccessKeyId", { type: "password", mono: true })}
                    {field("Secret Access Key", "r2SecretAccessKey", { type: "password", mono: true })}
                  </div>
                  {field("Bucket Name", "r2BucketName", { placeholder: "my-voice-platform" })}
                  <TestBtn service="r2" label="R2 Bucket" />
                  <p className="text-xs text-muted-foreground">Create a bucket at <a href="https://dash.cloudflare.com" target="_blank" className="text-primary underline">dash.cloudflare.com</a> → R2. Enable CORS and public access for playback.</p>
                </div>

                <div className="pt-4 border-t border-border flex justify-end">
                  <Button type="submit" isLoading={updateKeysMutation.isPending}><Save className="w-4 h-4 mr-2" />Save Infrastructure Keys</Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === "webhook" && (
            <Card className="p-8">
              <form onSubmit={handleKeysSave} className="space-y-6">
                {section("Outbound Webhooks", "Receive real-time events when calls and campaigns complete", <Webhook className="w-4 h-4 text-primary" />)}
                <div className="grid gap-4 -mt-2">
                  {field("Webhook URL", "webhookUrl", { placeholder: "https://yourapp.com/webhook" })}
                  {field("Signing Secret", "webhookSecret", { type: "password", placeholder: "Optional — sent as X-Webhook-Secret header" })}
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Events (comma-separated)</label>
                    <Input value={keys.webhookEvents} onChange={e => setKeys(k => ({ ...k, webhookEvents: e.target.value }))} placeholder="call.completed,campaign.completed" className="font-mono text-sm" />
                    <p className="text-xs text-muted-foreground mt-1">Available: <code className="bg-white/5 px-1 rounded">call.completed</code> <code className="bg-white/5 px-1 rounded">campaign.completed</code></p>
                  </div>
                  <TestBtn service="webhook" label="Webhook" />
                </div>
                <div className="pt-4 border-t border-border flex justify-end">
                  <Button type="submit" isLoading={updateKeysMutation.isPending}><Save className="w-4 h-4 mr-2" />Save Webhook Config</Button>
                </div>
              </form>
            </Card>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
