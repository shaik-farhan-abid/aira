import { AppLayout } from "@/components/layout";
import { Button, Input, Modal } from "@/components/ui-elements";
import {
  Book, Plus, FileText, Trash2, Upload, CheckCircle, AlertCircle,
  Loader2, X, Globe, ClipboardPaste, ChevronRight, Pencil, Save,
  Phone, Headphones, ShoppingCart, Package, Calendar, CreditCard,
  UserCheck, Zap, Info, ExternalLink,
} from "lucide-react";
import { useState, useRef, useCallback } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

// ─── Purpose config ───────────────────────────────────────────────────────────
const PURPOSE_OPTIONS = [
  { value: "COLD_CALLING",       label: "Cold Calling",         icon: Phone,        color: "text-blue-400",   bg: "bg-blue-500/10",   border: "border-blue-500/30",   desc: "Agent knows why it's calling — product pitch, script, objections" },
  { value: "CUSTOMER_SUPPORT",   label: "Customer Support",     icon: Headphones,   color: "text-green-400",  bg: "bg-green-500/10",  border: "border-green-500/30",  desc: "FAQs, policies, troubleshooting guides, escalation paths" },
  { value: "SALES",              label: "Sales",                icon: Zap,          color: "text-yellow-400", bg: "bg-yellow-500/10", border: "border-yellow-500/30", desc: "Pricing, features, comparison, upsell & cross-sell context" },
  { value: "ECOMMERCE",          label: "E-Commerce",           icon: ShoppingCart, color: "text-pink-400",   bg: "bg-pink-500/10",   border: "border-pink-500/30",   desc: "Product catalogue, stock levels, orders, returns" },
  { value: "INVENTORY",          label: "Inventory Management", icon: Package,      color: "text-orange-400", bg: "bg-orange-500/10", border: "border-orange-500/30", desc: "SKUs, quantities, warehouse info, reorder triggers" },
  { value: "APPOINTMENT_BOOKING",label: "Appointment Booking",  icon: Calendar,     color: "text-cyan-400",   bg: "bg-cyan-500/10",   border: "border-cyan-500/30",   desc: "Availability, services, booking rules, reminders" },
  { value: "DEBT_COLLECTION",    label: "Debt Collection",      icon: CreditCard,   color: "text-red-400",    bg: "bg-red-500/10",    border: "border-red-500/30",    desc: "Account details, payment plans, compliance scripts" },
  { value: "LEAD_QUALIFICATION", label: "Lead Qualification",   icon: UserCheck,    color: "text-violet-400", bg: "bg-violet-500/10", border: "border-violet-500/30", desc: "Qualifying questions, ICP criteria, CRM field mapping" },
  { value: "GENERAL",            label: "General",              icon: Book,         color: "text-slate-400",  bg: "bg-slate-500/10",  border: "border-slate-500/30",  desc: "General-purpose knowledge — no specific use case focus" },
  { value: "CUSTOM",             label: "Custom",               icon: Pencil,       color: "text-indigo-400", bg: "bg-indigo-500/10", border: "border-indigo-500/30", desc: "Define your own agenda from scratch using the prompt field" },
] as const;

type PurposeValue = typeof PURPOSE_OPTIONS[number]["value"];

function getPurpose(v: string) {
  return PURPOSE_OPTIONS.find(p => p.value === v) ?? PURPOSE_OPTIONS.find(p => p.value === "GENERAL")!;
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface KbFile {
  id: string;
  knowledgeBaseId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  status: "PROCESSING" | "READY" | "FAILED";
  sourceType: "FILE" | "URL" | "TEXT_PASTE";
  sourceUrl?: string | null;
  extractedText?: string | null;
  createdAt: string;
}

interface KnowledgeBase {
  id: string;
  name: string;
  description?: string | null;
  purpose: string;
  agendaPrompt?: string | null;
  createdAt: string;
  updatedAt: string;
  files: KbFile[];
}

// ─── Utility ──────────────────────────────────────────────────────────────────
function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Source type icons/labels ─────────────────────────────────────────────────
function SourceBadge({ type }: { type: string }) {
  if (type === "URL") return (
    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
      <Globe className="w-2.5 h-2.5" /> URL
    </span>
  );
  if (type === "TEXT_PASTE") return (
    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-400 border border-violet-500/20">
      <ClipboardPaste className="w-2.5 h-2.5" /> Paste
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-500/10 text-slate-400 border border-slate-500/20">
      <FileText className="w-2.5 h-2.5" /> File
    </span>
  );
}

// ─── Default agenda prompts ───────────────────────────────────────────────────
const DEFAULT_PROMPTS: Partial<Record<PurposeValue, string>> = {
  COLD_CALLING: "You are calling to introduce our product/service. Be concise, confident, and respectful of the prospect's time. Handle objections smoothly and aim to schedule a follow-up or close a lead during this call.",
  CUSTOMER_SUPPORT: "You are a support agent. Use the provided knowledge to resolve the customer's issue quickly and accurately. Escalate to a human agent if the issue is outside your knowledge or requires account-level action.",
  SALES: "You are a sales agent. Use the knowledge to highlight benefits, answer pricing questions, and guide the prospect toward a purchase decision. Focus on value, not just features.",
  ECOMMERCE: "You are a shopping assistant. Help customers find products, check availability, and understand return or shipping policies using the provided catalogue and FAQ data.",
  INVENTORY: "You are an inventory assistant. Accurately report stock levels, SKU details, and reorder status based on the knowledge provided. Do not guess — if unsure, say so.",
  APPOINTMENT_BOOKING: "You are a booking assistant. Help customers schedule, reschedule, or cancel appointments based on available time slots and service rules in the knowledge base.",
  DEBT_COLLECTION: "You are a collections agent. Professionally discuss outstanding balances, payment options, and compliance requirements. Always maintain a respectful, regulatory-compliant tone.",
  LEAD_QUALIFICATION: "You are a qualification agent. Ask the defined questions to determine whether the prospect fits the ideal customer profile. Record their answers and flag qualified leads.",
};

// ─── Tabs ─────────────────────────────────────────────────────────────────────
type SourceTab = "files" | "urls" | "text";

// ─── Main page ────────────────────────────────────────────────────────────────
export default function KnowledgeList() {
  const { isLight } = useTheme();
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selected, setSelected] = useState<KnowledgeBase | null>(null);
  const [activeTab, setActiveTab] = useState<SourceTab>("files");

  // Create KB modal
  const [createOpen, setCreateOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formPurpose, setFormPurpose] = useState<PurposeValue>("GENERAL");
  const [formAgenda, setFormAgenda] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit mode (inline in detail panel)
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPurpose, setEditPurpose] = useState<PurposeValue>("GENERAL");
  const [editAgenda, setEditAgenda] = useState("");
  const [saving, setSaving] = useState(false);

  // Upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingFiles, setUploadingFiles] = useState<{ id: string; name: string; size: number; progress: "uploading" | "done" | "error"; error?: string }[]>([]);

  // URL import
  const [urlInput, setUrlInput] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);

  // Text paste
  const [pasteLabel, setPasteLabel] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [savingPaste, setSavingPaste] = useState(false);

  // Load KBs
  const loadKbs = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_URL}/api/knowledge`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load");
      const data: KnowledgeBase[] = await res.json();
      setKbs(data);
      if (selected) {
        const updated = data.find(k => k.id === selected.id);
        if (updated) setSelected(updated);
      }
    } catch { toast.error("Failed to load knowledge bases"); }
    finally { setIsLoading(false); }
  }, [selected?.id]);

  useState(() => { loadKbs(); });

  const selectKb = (kb: KnowledgeBase) => {
    setSelected(kb);
    setEditing(false);
    setActiveTab("files");
    setUrlInput("");
    setPasteLabel("");
    setPasteText("");
    setUploadingFiles([]);
  };

  // ── Create KB ──────────────────────────────────────────────────────────────
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(`${BASE_URL}/api/knowledge`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: formName.trim(), description: formDesc.trim() || null, purpose: formPurpose, agendaPrompt: formAgenda.trim() || DEFAULT_PROMPTS[formPurpose] || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed");
      const kb: KnowledgeBase = await res.json();
      toast.success("Knowledge base created");
      setCreateOpen(false);
      setFormName(""); setFormDesc(""); setFormPurpose("GENERAL"); setFormAgenda("");
      await loadKbs();
      selectKb(kb);
    } catch (e: any) { toast.error(e.message); }
    finally { setCreating(false); }
  };

  // ── Save edits ─────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!selected || !editName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${BASE_URL}/api/knowledge/${selected.id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName.trim(), description: editDesc.trim() || null, purpose: editPurpose, agendaPrompt: editAgenda.trim() || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed");
      const updated: KnowledgeBase = await res.json();
      toast.success("Saved");
      setEditing(false);
      await loadKbs();
      setSelected(updated);
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const startEditing = () => {
    if (!selected) return;
    setEditName(selected.name);
    setEditDesc(selected.description || "");
    setEditPurpose(selected.purpose as PurposeValue);
    setEditAgenda(selected.agendaPrompt || "");
    setEditing(true);
  };

  // ── Delete KB ──────────────────────────────────────────────────────────────
  const handleDelete = async (kb: KnowledgeBase) => {
    if (!confirm(`Delete "${kb.name}" and all its content?`)) return;
    try {
      await fetch(`${BASE_URL}/api/knowledge/${kb.id}`, { method: "DELETE", credentials: "include" });
      toast.success("Deleted");
      if (selected?.id === kb.id) setSelected(null);
      await loadKbs();
    } catch { toast.error("Delete failed"); }
  };

  // ── Delete file ────────────────────────────────────────────────────────────
  const handleDeleteFile = async (fileId: string) => {
    if (!selected) return;
    try {
      await fetch(`${BASE_URL}/api/knowledge/${selected.id}/files/${fileId}`, { method: "DELETE", credentials: "include" });
      toast.success("Removed");
      await loadKbs();
    } catch { toast.error("Failed to remove"); }
  };

  // ── File upload ────────────────────────────────────────────────────────────
  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !selected) return;

    const newUploads = files.map(f => ({ id: crypto.randomUUID(), name: f.name, size: f.size, progress: "uploading" as const }));
    setUploadingFiles(newUploads);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const uid = newUploads[i].id;
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${BASE_URL}/api/knowledge/${selected.id}/upload`, { method: "POST", credentials: "include", body: fd });
        if (!res.ok) { const err = await res.json(); throw new Error(err.error || "Upload failed"); }
        setUploadingFiles(prev => prev.map(u => u.id === uid ? { ...u, progress: "done" } : u));
      } catch (err: any) {
        setUploadingFiles(prev => prev.map(u => u.id === uid ? { ...u, progress: "error", error: err.message } : u));
      }
    }
    await loadKbs();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── URL import ─────────────────────────────────────────────────────────────
  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || !selected) return;
    setFetchingUrl(true);
    try {
      const res = await fetch(`${BASE_URL}/api/knowledge/${selected.id}/url`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || "Failed"); }
      toast.success("Website content imported");
      setUrlInput("");
      await loadKbs();
    } catch (e: any) { toast.error(e.message); }
    finally { setFetchingUrl(false); }
  };

  // ── Text paste ─────────────────────────────────────────────────────────────
  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim() || !selected) return;
    setSavingPaste(true);
    try {
      const res = await fetch(`${BASE_URL}/api/knowledge/${selected.id}/text`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pasteText.trim(), label: pasteLabel.trim() || undefined }),
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || "Failed"); }
      toast.success("Text saved");
      setPasteLabel(""); setPasteText("");
      await loadKbs();
    } catch (e: any) { toast.error(e.message); }
    finally { setSavingPaste(false); }
  };

  // ─────────────────────────────────────────────────────────────────────────
  const panelBg = isLight ? "bg-white border border-slate-200" : "bg-card/80 border border-white/5";
  const inputCls = isLight
    ? "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
    : "w-full px-3 py-2 text-sm rounded-lg border border-white/10 bg-white/5 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500/50 text-foreground";
  const textareaCls = inputCls + " resize-none leading-relaxed";

  // ─────────────────────────────────────────────────────────────────────────
  const selectedFiles = selected?.files ?? [];
  const filesByType = {
    files: selectedFiles.filter(f => f.sourceType === "FILE"),
    urls: selectedFiles.filter(f => f.sourceType === "URL"),
    text: selectedFiles.filter(f => f.sourceType === "TEXT_PASTE"),
  };

  const purposeInfo = selected ? getPurpose(selected.purpose) : null;

  return (
    <AppLayout>
      <input ref={fileInputRef} type="file" className="hidden" multiple
        accept=".txt,.csv,.md,.json,.pdf,.docx,.doc,.xlsx,.xls"
        onChange={handleUploadFiles}
      />

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold font-display">Knowledge Bases</h1>
          <p className="text-muted-foreground mt-1 text-sm">Feed your agents with URLs, documents, and text — per use case.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-2" /> New Knowledge Base</Button>
      </div>

      {/* ── Layout: list + detail ── */}
      <div className={cn("flex gap-4", selected ? "flex-col lg:flex-row" : "")}>

        {/* Left: KB list */}
        <div className={cn("flex-shrink-0", selected ? "lg:w-80 xl:w-96" : "w-full")}>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-24 rounded-xl animate-pulse bg-card/50" />)}
            </div>
          ) : kbs.length === 0 ? (
            <div className={cn("rounded-xl p-12 flex flex-col items-center justify-center text-center border-2 border-dashed", isLight ? "border-slate-200" : "border-white/10")}>
              <Book className="w-14 h-14 text-muted-foreground mb-4 opacity-40" />
              <h2 className="text-lg font-bold mb-1">No Knowledge Bases</h2>
              <p className="text-muted-foreground text-sm mb-5">Create one and add URLs, documents, or pasted text to power your agents.</p>
              <Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-2" /> Create First KB</Button>
            </div>
          ) : (
            <div className="space-y-2">
              {kbs.map(kb => {
                const p = getPurpose(kb.purpose);
                const PIcon = p.icon;
                const isSelected = selected?.id === kb.id;
                return (
                  <button key={kb.id} onClick={() => selectKb(kb)}
                    className={cn(
                      "w-full text-left rounded-xl px-4 py-3.5 border transition-all group flex items-center gap-3",
                      isSelected
                        ? isLight ? "border-indigo-300 bg-indigo-50 shadow-sm" : "border-indigo-500/40 bg-indigo-500/10"
                        : isLight ? "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50" : "border-white/5 bg-card/40 hover:bg-card/70 hover:border-white/10"
                    )}>
                    <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0", p.bg)}>
                      <PIcon className={cn("w-4 h-4", p.color)} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm truncate">{kb.name}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded", p.bg, p.color)}>{p.label}</span>
                        <span className="text-[10px] text-muted-foreground">{kb.files.length} source{kb.files.length !== 1 ? "s" : ""}</span>
                      </div>
                    </div>
                    <ChevronRight className={cn("w-4 h-4 flex-shrink-0 transition-transform", isSelected ? "rotate-90 text-indigo-400" : "text-muted-foreground/40 group-hover:text-muted-foreground")} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Detail panel */}
        {selected && (
          <div className={cn("flex-1 min-w-0 rounded-xl", panelBg)}>

            {/* Detail header */}
            <div className={cn("flex items-start justify-between gap-4 px-5 py-4 border-b", isLight ? "border-slate-100" : "border-white/5")}>
              <div className="flex items-center gap-3 min-w-0">
                {purposeInfo && (
                  <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0", purposeInfo.bg)}>
                    <purposeInfo.icon className={cn("w-5 h-5", purposeInfo.color)} />
                  </div>
                )}
                <div className="min-w-0">
                  {editing ? (
                    <input value={editName} onChange={e => setEditName(e.target.value)}
                      className={cn(inputCls, "text-base font-bold py-1")} placeholder="KB Name" />
                  ) : (
                    <h2 className="text-lg font-bold truncate">{selected.name}</h2>
                  )}
                  <p className="text-xs text-muted-foreground">Updated {format(new Date(selected.updatedAt), "MMM d, yyyy")}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {editing ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
                    <Button size="sm" onClick={handleSave} isLoading={saving}><Save className="w-3.5 h-3.5 mr-1" /> Save</Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={startEditing}><Pencil className="w-3.5 h-3.5 mr-1" /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(selected)} className="text-destructive hover:bg-destructive/10">
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Agenda / purpose section */}
            <div className={cn("px-5 py-4 border-b", isLight ? "border-slate-100" : "border-white/5")}>
              {editing ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-2 text-muted-foreground uppercase tracking-wider">Purpose / Use Case</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PURPOSE_OPTIONS.map(p => {
                        const PIcon = p.icon;
                        const isActive = editPurpose === p.value;
                        return (
                          <button key={p.value} type="button"
                            onClick={() => {
                              setEditPurpose(p.value as PurposeValue);
                              if (!editAgenda) setEditAgenda(DEFAULT_PROMPTS[p.value as PurposeValue] || "");
                            }}
                            className={cn(
                              "flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left",
                              isActive ? cn(p.bg, p.border, p.color) : isLight ? "border-slate-200 hover:border-slate-300" : "border-white/10 hover:border-white/20"
                            )}>
                            <PIcon className={cn("w-3.5 h-3.5 flex-shrink-0", isActive ? p.color : "text-muted-foreground")} />
                            <span className="truncate">{p.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-2 text-muted-foreground uppercase tracking-wider">
                      Description <span className="normal-case font-normal">(optional)</span>
                    </label>
                    <input value={editDesc} onChange={e => setEditDesc(e.target.value)}
                      className={inputCls} placeholder="Brief description of this KB..." />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-muted-foreground uppercase tracking-wider">Agent Agenda Prompt</label>
                    <p className="text-[11px] text-muted-foreground mb-2">This text is injected into the agent's system prompt — it tells the agent exactly why it's talking to the person.</p>
                    <textarea value={editAgenda} onChange={e => setEditAgenda(e.target.value)}
                      rows={4} className={textareaCls} placeholder={DEFAULT_PROMPTS[editPurpose] || "Describe the agent's agenda and purpose for this conversation..."} />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Purpose badge + description */}
                  <div className="flex items-start gap-3">
                    {purposeInfo && (
                      <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border", purposeInfo.bg, purposeInfo.color, purposeInfo.border)}>
                        <purposeInfo.icon className="w-3.5 h-3.5" />
                        {purposeInfo.label}
                      </span>
                    )}
                    {selected.description && <p className="text-sm text-muted-foreground mt-0.5">{selected.description}</p>}
                  </div>
                  {/* Agenda prompt */}
                  {selected.agendaPrompt ? (
                    <div className={cn("rounded-lg px-3 py-2.5 border-l-2", isLight ? "bg-indigo-50 border-indigo-400" : "bg-indigo-500/5 border-indigo-500/50")}>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Info className="w-3 h-3 text-indigo-400" />
                        <span className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wider">Agent Agenda</span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{selected.agendaPrompt}</p>
                    </div>
                  ) : (
                    <button onClick={startEditing} className={cn("w-full text-left rounded-lg px-3 py-2.5 border border-dashed text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2", isLight ? "border-slate-200 hover:border-slate-300" : "border-white/10 hover:border-white/20")}>
                      <Info className="w-3.5 h-3.5" />
                      No agent agenda set — click Edit to add an agenda prompt for your agents
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Source tabs */}
            <div className={cn("px-5 pt-4 border-b flex gap-1", isLight ? "border-slate-100" : "border-white/5")}>
              {(["files", "urls", "text"] as SourceTab[]).map(tab => {
                const count = filesByType[tab].length;
                const labels = { files: "Documents", urls: "Websites", text: "Text Pastes" };
                const icons = { files: FileText, urls: Globe, text: ClipboardPaste };
                const TabIcon = icons[tab];
                return (
                  <button key={tab} onClick={() => setActiveTab(tab)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 -mb-px transition-colors",
                      activeTab === tab
                        ? "border-indigo-500 text-indigo-400"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}>
                    <TabIcon className="w-3.5 h-3.5" />
                    {labels[tab]}
                    {count > 0 && <span className="ml-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400">{count}</span>}
                  </button>
                );
              })}
            </div>

            {/* Tab content */}
            <div className="px-5 py-4 space-y-4">

              {/* ── Files tab ── */}
              {activeTab === "files" && (
                <>
                  {/* Upload progress */}
                  {uploadingFiles.length > 0 && (
                    <div className={cn("rounded-lg p-3 border", isLight ? "bg-slate-50 border-slate-200" : "bg-white/5 border-white/10")}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold">Uploading</span>
                        <button onClick={() => setUploadingFiles([])}><X className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" /></button>
                      </div>
                      <div className="space-y-1.5">
                        {uploadingFiles.map(f => (
                          <div key={f.id} className="flex items-center gap-2 text-xs">
                            {f.progress === "uploading" && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary flex-shrink-0" />}
                            {f.progress === "done" && <CheckCircle className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />}
                            {f.progress === "error" && <AlertCircle className="w-3.5 h-3.5 text-destructive flex-shrink-0" />}
                            <span className="truncate flex-1">{f.name}</span>
                            <span className="text-muted-foreground">{formatBytes(f.size)}</span>
                            {f.error && <span className="text-destructive text-[10px]">{f.error}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Upload zone */}
                  <button onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      "w-full rounded-xl border-2 border-dashed p-6 text-center transition-all hover:border-indigo-400/50 hover:bg-indigo-500/5",
                      isLight ? "border-slate-200" : "border-white/10"
                    )}>
                    <Upload className="w-8 h-8 mx-auto mb-2 text-muted-foreground opacity-60" />
                    <p className="text-sm font-medium mb-0.5">Click to upload documents</p>
                    <p className="text-xs text-muted-foreground">PDF, DOCX, TXT, CSV, MD, JSON, <strong>XLSX</strong> — up to 50 MB</p>
                  </button>

                  {/* File list */}
                  {filesByType.files.length > 0 && (
                    <div className="space-y-1.5">
                      {filesByType.files.map(file => (
                        <div key={file.id} className={cn("flex items-center gap-3 px-3 py-2.5 rounded-lg border text-sm", isLight ? "bg-slate-50 border-slate-200" : "bg-white/3 border-white/5")}>
                          <FileText className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                          <span className="flex-1 truncate font-medium text-xs">{file.fileName}</span>
                          <span className="text-xs text-muted-foreground flex-shrink-0">{formatBytes(file.fileSize)}</span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0", file.status === "READY" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400")}>
                            {file.status}
                          </span>
                          <button onClick={() => handleDeleteFile(file.id)} className="flex-shrink-0 text-muted-foreground hover:text-destructive transition-colors">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* ── URLs tab ── */}
              {activeTab === "urls" && (
                <>
                  <form onSubmit={handleUrlImport} className="flex gap-2">
                    <div className="flex-1">
                      <input value={urlInput} onChange={e => setUrlInput(e.target.value)}
                        className={inputCls} placeholder="https://example.com/product-page" type="url" />
                    </div>
                    <Button type="submit" isLoading={fetchingUrl} disabled={!urlInput.trim()}>
                      <Globe className="w-3.5 h-3.5 mr-1.5" />
                      {fetchingUrl ? "Scraping…" : "Import"}
                    </Button>
                  </form>
                  <p className="text-xs text-muted-foreground -mt-2">We fetch and extract all readable text from the page — no scripts or nav.</p>

                  {filesByType.urls.length > 0 && (
                    <div className="space-y-1.5">
                      {filesByType.urls.map(file => (
                        <div key={file.id} className={cn("flex items-center gap-3 px-3 py-2.5 rounded-lg border text-sm", isLight ? "bg-slate-50 border-slate-200" : "bg-white/3 border-white/5")}>
                          <Globe className="w-4 h-4 text-blue-400 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium truncate">{file.fileName}</p>
                            {file.sourceUrl && (
                              <a href={file.sourceUrl} target="_blank" rel="noreferrer" className="text-[10px] text-blue-400 hover:underline flex items-center gap-0.5 truncate">
                                {file.sourceUrl} <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground flex-shrink-0">{formatBytes(file.fileSize)}</span>
                          <button onClick={() => handleDeleteFile(file.id)} className="flex-shrink-0 text-muted-foreground hover:text-destructive transition-colors">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {filesByType.urls.length === 0 && (
                    <div className={cn("rounded-xl border-2 border-dashed p-8 text-center", isLight ? "border-slate-200" : "border-white/10")}>
                      <Globe className="w-8 h-8 mx-auto mb-2 text-muted-foreground opacity-40" />
                      <p className="text-sm text-muted-foreground">No websites imported yet</p>
                      <p className="text-xs text-muted-foreground mt-1">Paste a URL above to scrape page content</p>
                    </div>
                  )}
                </>
              )}

              {/* ── Text Paste tab ── */}
              {activeTab === "text" && (
                <>
                  <form onSubmit={handlePasteSubmit} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium mb-1.5 text-muted-foreground">Label <span className="text-muted-foreground/60">(optional)</span></label>
                      <input value={pasteLabel} onChange={e => setPasteLabel(e.target.value)}
                        className={inputCls} placeholder="e.g. Cold Call Script Q1 2026" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1.5 text-muted-foreground">Content <span className="text-destructive">*</span></label>
                      <textarea value={pasteText} onChange={e => setPasteText(e.target.value)}
                        rows={7} className={textareaCls}
                        placeholder="Paste your script, policy, product details, FAQ, or any structured text here…" />
                      <p className="text-[11px] text-muted-foreground mt-1">{pasteText.length.toLocaleString()} chars — max 500,000</p>
                    </div>
                    <Button type="submit" isLoading={savingPaste} disabled={!pasteText.trim()}>
                      <ClipboardPaste className="w-3.5 h-3.5 mr-1.5" /> Save Text
                    </Button>
                  </form>

                  {filesByType.text.length > 0 && (
                    <div className="space-y-1.5 mt-2">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Saved Pastes</p>
                      {filesByType.text.map(file => (
                        <div key={file.id} className={cn("flex items-center gap-3 px-3 py-2.5 rounded-lg border text-sm", isLight ? "bg-slate-50 border-slate-200" : "bg-white/3 border-white/5")}>
                          <ClipboardPaste className="w-4 h-4 text-violet-400 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium truncate">{file.fileName.replace(/\.txt$/, "")}</p>
                            <p className="text-[10px] text-muted-foreground">{formatBytes(file.fileSize)} · {format(new Date(file.createdAt), "MMM d, yyyy")}</p>
                          </div>
                          <button onClick={() => handleDeleteFile(file.id)} className="flex-shrink-0 text-muted-foreground hover:text-destructive transition-colors">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Create KB Modal ── */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="New Knowledge Base">
        <form onSubmit={handleCreate} className="space-y-5">

          {/* Name */}
          <div>
            <label className="block text-sm font-medium mb-1.5">Name <span className="text-destructive">*</span></label>
            <Input value={formName} onChange={e => setFormName(e.target.value)} required placeholder="e.g. Q1 Cold Call Scripts" />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium mb-1.5">Description <span className="text-xs text-muted-foreground">(optional)</span></label>
            <Input value={formDesc} onChange={e => setFormDesc(e.target.value)} placeholder="Short summary of what's in here" />
          </div>

          {/* Purpose picker */}
          <div>
            <label className="block text-sm font-medium mb-2">Purpose / Use Case <span className="text-destructive">*</span></label>
            <div className="grid grid-cols-2 gap-2">
              {PURPOSE_OPTIONS.map(p => {
                const PIcon = p.icon;
                const isActive = formPurpose === p.value;
                return (
                  <button key={p.value} type="button"
                    onClick={() => {
                      setFormPurpose(p.value as PurposeValue);
                      if (!formAgenda) setFormAgenda(DEFAULT_PROMPTS[p.value as PurposeValue] || "");
                    }}
                    title={p.desc}
                    className={cn(
                      "flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left",
                      isActive ? cn(p.bg, p.border, p.color) : "border-border hover:border-primary/30 hover:bg-primary/5"
                    )}>
                    <PIcon className={cn("w-4 h-4 flex-shrink-0", isActive ? p.color : "text-muted-foreground")} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
            {formPurpose && (
              <p className="text-xs text-muted-foreground mt-2">
                {PURPOSE_OPTIONS.find(p => p.value === formPurpose)?.desc}
              </p>
            )}
          </div>

          {/* Agenda prompt */}
          <div>
            <label className="block text-sm font-medium mb-1">Agent Agenda Prompt</label>
            <p className="text-xs text-muted-foreground mb-2">Injected into the agent's system prompt — tells it why it's in this conversation.</p>
            <textarea
              value={formAgenda}
              onChange={e => setFormAgenda(e.target.value)}
              rows={4}
              className={textareaCls}
              placeholder={DEFAULT_PROMPTS[formPurpose] || "Describe the agent's goal for conversations using this knowledge base…"}
            />
          </div>

          <div className="pt-3 flex justify-end gap-3 border-t border-border">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={creating}>Create Knowledge Base</Button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
