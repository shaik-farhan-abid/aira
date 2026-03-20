import { useState, useRef, useEffect, useCallback } from "react";
import { useListLeads, useCreateLead, useDeleteLead, useImportLeads, useListCampaigns, useListAgents } from "@workspace/api-client-react";
import { useDraft } from "@/hooks/useDraft";
import { useTheme } from "@/hooks/use-theme";
import { AppLayout } from "@/components/layout";
import { Card, Button, Input, Badge, Modal, Select, Drawer } from "@/components/ui-elements";
import {
  Users, Search, Plus, Upload, Trash2, Phone, Ban, RefreshCw, Megaphone, PhoneCall,
  Clock, ArrowRight, FileSpreadsheet, ChevronLeft, ChevronRight, FolderOpen,
  MoreHorizontal, Edit2, Palette, AlertCircle, CheckCircle2, ListFilter,
  UserCheck, PlusCircle, X, FolderKanban, MoveRight, Globe,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const PAGE_SIZE = 100;

const LIST_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#f97316", "#14b8a6",
  "#22c55e", "#3b82f6", "#eab308", "#ef4444", "#06b6d4",
];

const STATUS_BADGE: Record<string, any> = {
  PENDING: "outline",
  CALLED: "default",
  COMPLETED: "success",
  FAILED: "destructive",
  DNC: "destructive",
  NO_ANSWER: "warning",
  CALLBACK: "warning",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  CALLED: "Called",
  COMPLETED: "Completed",
  FAILED: "Failed",
  DNC: "Do Not Call",
  NO_ANSWER: "No Answer",
  CALLBACK: "Callback",
};

/* ========================================================================
   COLUMN MAPPING STEP
   ======================================================================== */
function ColumnMappingStep({ headers, mappings, onChange }: {
  headers: string[];
  mappings: Record<string, string>;
  onChange: (m: Record<string, string>) => void;
}) {
  const TARGET_FIELDS = [
    { key: "name", label: "Full Name *" },
    { key: "phone", label: "Phone *" },
    { key: "email", label: "Email" },
    { key: "skip", label: "— Skip —" },
  ];
  return (
    <div className="space-y-2.5">
      <p className="text-sm text-muted-foreground">Map each column to the correct field:</p>
      <div className="grid gap-2">
        {headers.map(header => (
          <div key={header} className="grid grid-cols-[1fr,auto,1fr] items-center gap-2">
            <div className="text-sm font-mono bg-secondary border border-border px-3 py-2 rounded-lg truncate text-foreground">{header}</div>
            <ArrowRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <Select value={mappings[header] || "skip"} onChange={v => onChange({ ...mappings, [header]: v })}
              options={TARGET_FIELDS.map(f => ({ label: f.label, value: f.key }))} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ========================================================================
   LEAD DETAIL DRAWER
   ======================================================================== */
function LeadDetailDrawer({ leadId, agents, onClose }: { leadId: string; agents: any[]; onClose: () => void }) {
  const [lead, setLead] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState("");
  const [isCalling, setIsCalling] = useState(false);

  const fetchLead = async () => {
    setIsLoading(true);
    try {
      const r = await fetch(`${BASE_URL}/api/leads/${leadId}`, { credentials: "include" });
      setLead(await r.json());
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => { fetchLead(); }, [leadId]);

  const handleCallNow = async () => {
    if (!selectedAgent) { toast.error("Select an agent first"); return; }
    setIsCalling(true);
    try {
      const r = await fetch(`${BASE_URL}/api/leads/${leadId}/call`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: selectedAgent }),
      });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      toast.success(`Call initiated — SID: ${d.callSid}`);
      fetchLead();
    } catch (e: any) { toast.error(e.message); }
    setIsCalling(false);
  };

  const sentimentColor = (s: string) =>
    s === "positive" ? "text-emerald-500" : s === "negative" ? "text-red-500" : "text-amber-500";

  if (!lead && !isLoading) return null;

  return (
    <div className="space-y-5">
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 rounded-xl bg-secondary animate-pulse" />
          ))}
        </div>
      ) : lead ? (
        <>
          <div className="p-5 rounded-xl bg-secondary border border-border space-y-3">
            <div className="flex items-start justify-between">
              <h4 className="text-xl font-bold text-foreground">{lead.name}</h4>
              <Badge variant={STATUS_BADGE[lead.status] || "outline"}>{STATUS_LABELS[lead.status] || lead.status}</Badge>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Phone</p>
                <p className="font-semibold font-mono text-sm text-foreground">{lead.phone}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Email</p>
                <p className="font-medium text-sm text-foreground truncate">{lead.email || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Total Calls</p>
                <p className="font-bold text-foreground">{lead.calls?.length || 0}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Added</p>
                <p className="text-sm text-foreground">{format(new Date(lead.createdAt), "MMM d, yyyy")}</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-primary/5 border border-primary/15 space-y-3">
            <p className="text-sm font-semibold flex items-center gap-2 text-primary">
              <PhoneCall className="w-4 h-4" /> Initiate Call
            </p>
            <Select value={selectedAgent} onChange={setSelectedAgent} options={[
              { label: "Select agent...", value: "" },
              ...(agents?.map(a => ({ label: a.name, value: a.id })) || []),
            ]} />
            <Button className="w-full" isLoading={isCalling} onClick={handleCallNow} disabled={!selectedAgent}>
              <PhoneCall className="w-4 h-4 mr-2" /> Dial {lead.phone}
            </Button>
          </div>

          <div>
            <h4 className="font-semibold text-foreground border-b border-border pb-2.5 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-muted-foreground" />
              Call History <span className="text-muted-foreground font-normal text-sm">({lead.calls?.length || 0})</span>
            </h4>
            {!lead.calls?.length ? (
              <div className="text-center py-8 text-muted-foreground">
                <Phone className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No calls recorded yet</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lead.calls.map((call: any) => (
                  <div key={call.id} className="p-3.5 rounded-xl border border-border bg-secondary space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant={call.status === "COMPLETED" ? "success" : "outline"}>{call.status}</Badge>
                      <span className="text-xs text-muted-foreground">{format(new Date(call.createdAt), "MMM d, HH:mm")}</span>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      {call.durationSeconds && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{call.durationSeconds}s</span>}
                      {call.sentiment && <span className={cn("capitalize font-medium", sentimentColor(call.sentiment))}>{call.sentiment}</span>}
                      {call.outcome && <span>{call.outcome}</span>}
                    </div>
                    {call.summary && <p className="text-xs text-foreground/70 italic border-t border-border pt-2">{call.summary}</p>}
                    {call.recordingUrl && (
                      <a href={call.recordingUrl} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-primary hover:underline font-medium">
                        <Phone className="w-3 h-3" /> Listen to Recording
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2 text-destructive text-sm p-4 bg-destructive/5 rounded-xl border border-destructive/20">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          Failed to load lead details
        </div>
      )}
    </div>
  );
}

/* ========================================================================
   LIST CARD (sidebar)
   ======================================================================== */
function ListCard({ list, isActive, onClick, onEdit, onDelete }: {
  list: any; isActive: boolean;
  onClick: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { theme } = useTheme();

  return (
    <div
      onClick={onClick}
      className={cn(
        "group relative flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150 border",
        isActive
          ? "bg-primary/10 border-primary/20 text-primary"
          : theme === "light"
            ? "border-transparent hover:bg-secondary hover:border-border text-foreground"
            : "border-transparent hover:bg-white/5 hover:border-white/8 text-foreground"
      )}
    >
      <div
        className="w-3 h-3 rounded-full flex-shrink-0 shadow-sm"
        style={{ backgroundColor: list.color || "#6366f1" }}
      />
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium truncate", isActive ? "text-primary" : "text-foreground")}>{list.name}</p>
        <p className="text-xs text-muted-foreground">{list.contactCount ?? 0} contacts</p>
      </div>
      <button
        onClick={e => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
        className={cn(
          "p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity",
          theme === "light" ? "hover:bg-border" : "hover:bg-white/10"
        )}
      >
        <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
      </button>
      {menuOpen && (
        <div className={cn(
          "absolute right-0 top-full mt-1 w-36 rounded-xl border border-border shadow-xl z-30 overflow-hidden",
          theme === "light" ? "bg-card" : "bg-popover"
        )}>
          <button onClick={e => { e.stopPropagation(); setMenuOpen(false); onEdit(); }}
            className="flex items-center gap-2 w-full px-3 py-2.5 text-sm text-foreground hover:bg-secondary transition-colors">
            <Edit2 className="w-3.5 h-3.5" /> Rename
          </button>
          <button onClick={e => { e.stopPropagation(); setMenuOpen(false); onDelete(); }}
            className="flex items-center gap-2 w-full px-3 py-2.5 text-sm text-destructive hover:bg-destructive/5 transition-colors">
            <Trash2 className="w-3.5 h-3.5" /> Delete List
          </button>
        </div>
      )}
    </div>
  );
}

/* ========================================================================
   MAIN PAGE
   ======================================================================== */
export default function LeadsList() {
  const { theme } = useTheme();
  const isLight = theme === "light";

  // Lists state
  const [lists, setLists] = useState<any[]>([]);
  const [listsLoading, setListsLoading] = useState(true);
  const [activeListId, setActiveListId] = useState<string | "all" | "unassigned">("all");

  // Contacts state
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const listIdParam = activeListId === "all" ? undefined : activeListId;
  const { data, isLoading: leadsLoading, refetch } = useListLeads(
    { search, page, limit: PAGE_SIZE, ...(listIdParam ? { listId: listIdParam } : {}) } as any,
    { request: { credentials: "include" } }
  );

  const { data: campaigns } = useListCampaigns({ request: { credentials: "include" } });
  const { data: agents } = useListAgents({ request: { credentials: "include" } });

  // UI state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [isMoveListOpen, setIsMoveListOpen] = useState(false);
  const [isNewListOpen, setIsNewListOpen] = useState(false);
  const [isEditListOpen, setIsEditListOpen] = useState(false);
  const [editingList, setEditingList] = useState<any>(null);
  const [bulkCampaignId, setBulkCampaignId] = useState("");
  const [bulkTargetListId, setBulkTargetListId] = useState("");
  const [isBulkLoading, setIsBulkLoading] = useState(false);

  // Import state
  const [importStep, setImportStep] = useState<"upload" | "map" | "preview">("upload");
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<any[]>([]);
  const [columnMappings, setColumnMappings] = useState<Record<string, string>>({});
  const [mappedRows, setMappedRows] = useState<{ name: string; phone: string; email?: string }[]>([]);
  const [importTargetList, setImportTargetList] = useState("");

  const openImportModal = () => {
    setImportStep("upload");
    setCsvHeaders([]); setCsvRows([]); setColumnMappings({}); setMappedRows([]);
    const preselect = activeListId !== "all" && activeListId !== "unassigned" ? activeListId : "";
    setImportTargetList(preselect);
    setIsImportOpen(true);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  // New/edit list form
  const [listForm, setListForm] = useState({ name: "", description: "", color: "#6366f1" });

  const { value: newLead, setValue: setNewLead, clearDraft: clearLeadDraft } = useDraft("bhashaai:draft:lead:new", { name: "", phone: "", email: "" });

  // Fetch lead lists
  const fetchLists = useCallback(async () => {
    setListsLoading(true);
    try {
      const r = await fetch(`${BASE_URL}/api/lead-lists`, { credentials: "include" });
      if (r.ok) setLists(await r.json());
    } catch {}
    setListsLoading(false);
  }, []);

  useEffect(() => { fetchLists(); }, [fetchLists]);

  // Reset page when list/search changes
  useEffect(() => { setPage(1); setSelectedIds(new Set()); }, [activeListId, search, statusFilter]);

  // Mutations
  const createMutation = useCreateLead({
    request: { credentials: "include" },
    mutation: {
      onSuccess: () => {
        toast.success("Contact added successfully");
        setIsAddOpen(false);
        clearLeadDraft();
        setNewLead({ name: "", phone: "", email: "" });
        refetch();
        fetchLists();
      }
    }
  });

  const deleteMutation = useDeleteLead({
    request: { credentials: "include" },
    mutation: {
      onSuccess: () => {
        toast.success("Contact deleted");
        refetch();
        fetchLists();
      }
    }
  });

  const importMutation = useImportLeads({
    request: { credentials: "include" },
    mutation: {
      onSuccess: (res: any) => {
        toast.success(`Successfully imported ${res.imported} contacts!`);
        setIsImportOpen(false);
        setImportStep("upload");
        setCsvHeaders([]); setCsvRows([]); setColumnMappings({}); setMappedRows([]);
        setImportTargetList("");
        refetch();
        fetchLists();
      }
    }
  });

  // List CRUD
  const createList = async () => {
    if (!listForm.name.trim()) { toast.error("List name is required"); return; }
    try {
      const r = await fetch(`${BASE_URL}/api/lead-lists`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(listForm),
      });
      if (!r.ok) throw new Error((await r.json()).error);
      const list = await r.json();
      toast.success(`List "${list.name}" created`);
      setIsNewListOpen(false);
      setListForm({ name: "", description: "", color: "#6366f1" });
      fetchLists();
      setActiveListId(list.id);
    } catch (e: any) { toast.error(e.message); }
  };

  const updateList = async () => {
    if (!editingList || !listForm.name.trim()) { toast.error("List name is required"); return; }
    try {
      const r = await fetch(`${BASE_URL}/api/lead-lists/${editingList.id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(listForm),
      });
      if (!r.ok) throw new Error((await r.json()).error);
      toast.success("List updated");
      setIsEditListOpen(false);
      setEditingList(null);
      setListForm({ name: "", description: "", color: "#6366f1" });
      fetchLists();
    } catch (e: any) { toast.error(e.message); }
  };

  const deleteList = async (listId: string) => {
    if (!confirm("Delete this list? Contacts will remain but will be unassigned.")) return;
    try {
      await fetch(`${BASE_URL}/api/lead-lists/${listId}`, { method: "DELETE", credentials: "include" });
      toast.success("List deleted");
      if (activeListId === listId) setActiveListId("all");
      fetchLists();
      refetch();
    } catch { toast.error("Failed to delete list"); }
  };

  // File parsing
  const parseFile = (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();
    const reader = new FileReader();
    reader.onload = (e) => {
      const raw = e.target?.result;
      let headers: string[] = [];
      let rows: any[] = [];
      try {
        if (ext === "csv" || ext === "txt") {
          const text = raw as string;
          const lines = text.split(/\r?\n/).filter(Boolean);
          headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
          rows = lines.slice(1).map(line => {
            const vals = line.match(/(".*?"|[^,]+|(?<=,)(?=,)|(?<=,)$|^(?=,))/g) || line.split(",");
            const cleaned = vals.map(v => v.trim().replace(/^"|"$/g, ""));
            return Object.fromEntries(headers.map((h, i) => [h, cleaned[i] || ""]));
          }).filter(r => Object.values(r).some(Boolean));
        } else {
          const wb = XLSX.read(raw, { type: "binary" });
          const ws = wb.Sheets[wb.SheetNames[0]];
          const data = XLSX.utils.sheet_to_json<any>(ws, { header: 1 });
          headers = (data[0] as string[]).map(h => String(h || "").trim()).filter(Boolean);
          rows = (data.slice(1) as any[][])
            .map(row => Object.fromEntries(headers.map((h, i) => [h, String(row[i] ?? "").trim()])))
            .filter(r => Object.values(r).some(v => v !== ""));
        }
        if (headers.length === 0) { toast.error("No headers found in file"); return; }
        setCsvHeaders(headers);
        setCsvRows(rows);
        const autoMap: Record<string, string> = {};
        headers.forEach(h => {
          const l = h.toLowerCase();
          if (l.includes("name") || l.includes("first") || l.includes("last") || l.includes("full")) autoMap[h] = "name";
          else if (l.includes("phone") || l.includes("mobile") || l.includes("cell") || l.includes("number") || l.includes("tel")) autoMap[h] = "phone";
          else if (l.includes("email") || l.includes("mail")) autoMap[h] = "email";
          else autoMap[h] = "skip";
        });
        setColumnMappings(autoMap);
        setImportStep("map");
      } catch (err) { toast.error("Failed to parse file. Please check the format."); }
    };
    if (ext === "csv" || ext === "txt") reader.readAsText(file);
    else reader.readAsBinaryString(file);
  };

  const applyMappings = () => {
    const mapped = csvRows.map(row => {
      const out: any = {};
      Object.entries(columnMappings).forEach(([col, field]) => {
        if (field !== "skip" && row[col]) out[field] = row[col];
      });
      return out;
    }).filter(r => r.name && r.phone);
    if (mapped.length === 0) {
      toast.error("No valid rows found — ensure name and phone columns are mapped correctly");
      return;
    }
    setMappedRows(mapped);
    setImportStep("preview");
  };

  const handleImport = () => {
    importMutation.mutate({ data: { leads: mappedRows, listId: importTargetList || undefined } } as any);
  };

  // Bulk actions
  const bulkAction = async (action: string, extra?: Record<string, any>) => {
    if (selectedIds.size === 0) { toast.error("Select contacts first"); return; }
    setIsBulkLoading(true);
    try {
      const r = await fetch(`${BASE_URL}/api/leads/bulk`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds), action, ...extra }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      toast.success(`${d.affected} contacts updated`);
      setSelectedIds(new Set());
      setIsAssignOpen(false);
      setIsMoveListOpen(false);
      refetch();
      fetchLists();
    } catch (e: any) { toast.error(e.message); }
    setIsBulkLoading(false);
  };

  const leads = (data as any)?.leads || [];
  const total = (data as any)?.total || 0;
  const totalPages = (data as any)?.totalPages || Math.ceil(total / PAGE_SIZE) || 1;

  const activeList = lists.find(l => l.id === activeListId);

  const allSelected = leads.length > 0 && leads.every((l: any) => selectedIds.has(l.id));
  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(leads.map((l: any) => l.id)));
  };

  const panelBg = isLight
    ? "bg-card border border-border shadow-sm"
    : "bg-card/40 border border-white/5 backdrop-blur-sm";

  const sectionHeaderBg = isLight
    ? "bg-secondary/60 border-b border-border"
    : "bg-white/[0.03] border-b border-white/5";

  return (
    <AppLayout>
      {/* Page Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold font-display text-foreground">Lead Lists</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Organize contacts into lists for targeted campaigns</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={openImportModal}>
            <Upload className="w-4 h-4 mr-1.5" /> Import CSV
          </Button>
          <Button size="sm" onClick={() => setIsNewListOpen(true)}>
            <PlusCircle className="w-4 h-4 mr-1.5" /> New List
          </Button>
        </div>
      </div>

      <div className="flex gap-5 h-[calc(100vh-12rem)] min-h-0">
        {/* ================================================================
            LEFT SIDEBAR — LISTS
            ============================================================== */}
        <div className={cn("w-60 flex-shrink-0 rounded-2xl overflow-hidden flex flex-col", panelBg)}>
          {/* Sidebar header */}
          <div className={cn("px-4 py-3 flex items-center justify-between", sectionHeaderBg)}>
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your Lists</span>
            <button onClick={() => setIsNewListOpen(true)}
              className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-0.5 no-scrollbar">
            {/* All contacts */}
            <div
              onClick={() => setActiveListId("all")}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150 border text-sm font-medium",
                activeListId === "all"
                  ? "bg-primary/10 border-primary/20 text-primary"
                  : isLight
                    ? "border-transparent text-foreground hover:bg-secondary"
                    : "border-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground"
              )}
            >
              <Globe className="w-4 h-4 flex-shrink-0" />
              <span className="flex-1">All Contacts</span>
            </div>

            {/* Unassigned */}
            <div
              onClick={() => setActiveListId("unassigned")}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150 border text-sm font-medium",
                activeListId === "unassigned"
                  ? "bg-primary/10 border-primary/20 text-primary"
                  : isLight
                    ? "border-transparent text-foreground hover:bg-secondary"
                    : "border-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground"
              )}
            >
              <FolderKanban className="w-4 h-4 flex-shrink-0" />
              <span className="flex-1">Unassigned</span>
            </div>

            {/* Divider */}
            {lists.length > 0 && <div className="h-px bg-border mx-2 my-1.5" />}

            {/* List items */}
            {listsLoading ? (
              [...Array(3)].map((_, i) => (
                <div key={i} className="h-10 rounded-xl bg-secondary animate-pulse mx-1" />
              ))
            ) : (
              lists.map(list => (
                <ListCard
                  key={list.id}
                  list={list}
                  isActive={activeListId === list.id}
                  onClick={() => setActiveListId(list.id)}
                  onEdit={() => {
                    setEditingList(list);
                    setListForm({ name: list.name, description: list.description || "", color: list.color || "#6366f1" });
                    setIsEditListOpen(true);
                  }}
                  onDelete={() => deleteList(list.id)}
                />
              ))
            )}

            {!listsLoading && lists.length === 0 && (
              <div className="px-3 py-6 text-center">
                <FolderOpen className="w-7 h-7 mx-auto mb-2 text-muted-foreground/50" />
                <p className="text-xs text-muted-foreground">No lists yet</p>
                <button onClick={() => setIsNewListOpen(true)}
                  className="text-xs text-primary hover:underline mt-1 block mx-auto">
                  Create first list
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ================================================================
            RIGHT PANEL — CONTACTS TABLE
            ============================================================== */}
        <div className={cn("flex-1 rounded-2xl overflow-hidden flex flex-col min-w-0", panelBg)}>
          {/* Table Toolbar */}
          <div className={cn("px-5 py-3 flex items-center gap-3 flex-wrap", sectionHeaderBg)}>
            {/* List name */}
            <div className="flex items-center gap-2 mr-auto">
              {activeListId === "all" ? (
                <><Globe className="w-4 h-4 text-muted-foreground" /><span className="font-semibold text-foreground text-sm">All Contacts</span></>
              ) : activeListId === "unassigned" ? (
                <><FolderKanban className="w-4 h-4 text-muted-foreground" /><span className="font-semibold text-foreground text-sm">Unassigned Contacts</span></>
              ) : (
                <>
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: activeList?.color || "#6366f1" }} />
                  <span className="font-semibold text-foreground text-sm">{activeList?.name || "List"}</span>
                </>
              )}
              <span className="text-xs text-muted-foreground ml-1">
                {total.toLocaleString()} {total === 1 ? "contact" : "contacts"}
              </span>
            </div>

            {/* Bulk actions */}
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                  {selectedIds.size} selected
                </span>
                <Button size="sm" variant="outline" onClick={() => setIsMoveListOpen(true)}>
                  <MoveRight className="w-3.5 h-3.5 mr-1.5" /> Move to List
                </Button>
                <Button size="sm" variant="outline" onClick={() => setIsAssignOpen(true)}>
                  <Megaphone className="w-3.5 h-3.5 mr-1.5" /> Assign Campaign
                </Button>
                <Button size="sm" variant="outline" onClick={() => bulkAction("dnc")}>
                  <Ban className="w-3.5 h-3.5 mr-1.5" /> DNC
                </Button>
                <Button size="sm" variant="outline" onClick={() => bulkAction("reset")}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Reset
                </Button>
                <Button size="sm" variant="destructive" onClick={() => bulkAction("delete")} isLoading={isBulkLoading}>
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Delete
                </Button>
              </div>
            )}

            {/* Search */}
            <div className="relative w-56">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search contacts..."
                className={cn(
                  "w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground",
                  "focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/50 transition-all"
                )}
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Add contact */}
            <Button size="sm" variant="outline" onClick={() => setIsAddOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Contact
            </Button>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-auto no-scrollbar">
            <table className="w-full text-sm text-left">
              <thead className={cn("sticky top-0 z-10 text-xs font-semibold uppercase tracking-wider text-muted-foreground", sectionHeaderBg)}>
                <tr>
                  <th className="px-4 py-3 w-10">
                    <input type="checkbox" className="w-4 h-4 rounded accent-primary cursor-pointer"
                      checked={allSelected} onChange={toggleAll} />
                  </th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 hidden md:table-cell">Email</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 hidden lg:table-cell">Added</th>
                  <th className="px-4 py-3 w-20 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={cn("divide-y", isLight ? "divide-border" : "divide-white/[0.04]")}>
                {leadsLoading ? (
                  [...Array(12)].map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3"><div className="w-4 h-4 rounded bg-secondary animate-pulse" /></td>
                      <td className="px-4 py-3"><div className="h-4 w-32 bg-secondary rounded animate-pulse" /></td>
                      <td className="px-4 py-3"><div className="h-4 w-24 bg-secondary rounded animate-pulse" /></td>
                      <td className="px-4 py-3 hidden md:table-cell"><div className="h-4 w-36 bg-secondary rounded animate-pulse" /></td>
                      <td className="px-4 py-3"><div className="h-5 w-16 bg-secondary rounded-full animate-pulse" /></td>
                      <td className="px-4 py-3 hidden lg:table-cell"><div className="h-4 w-16 bg-secondary rounded animate-pulse" /></td>
                      <td className="px-4 py-3" />
                    </tr>
                  ))
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-16 text-center">
                      <div className="flex flex-col items-center gap-3 text-muted-foreground">
                        <Users className="w-10 h-10 opacity-30" />
                        <div>
                          <p className="font-medium text-foreground">No contacts found</p>
                          <p className="text-sm mt-1">
                            {search ? `No results for "${search}"` : "Import a CSV file or add contacts manually"}
                          </p>
                        </div>
                        {!search && (
                          <div className="flex gap-2 mt-1">
                            <Button size="sm" variant="outline" onClick={openImportModal}>
                              <Upload className="w-3.5 h-3.5 mr-1.5" /> Import CSV
                            </Button>
                            <Button size="sm" onClick={() => setIsAddOpen(true)}>
                              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Contact
                            </Button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  leads.map((lead: any) => (
                    <tr
                      key={lead.id}
                      className={cn(
                        "transition-colors",
                        isLight ? "hover:bg-secondary/50" : "hover:bg-white/[0.02]",
                        selectedIds.has(lead.id) && (isLight ? "bg-primary/5" : "bg-primary/5")
                      )}
                    >
                      <td className="px-4 py-3">
                        <input type="checkbox" className="w-4 h-4 rounded accent-primary cursor-pointer"
                          checked={selectedIds.has(lead.id)}
                          onChange={() => setSelectedIds(prev => {
                            const n = new Set(prev);
                            n.has(lead.id) ? n.delete(lead.id) : n.add(lead.id);
                            return n;
                          })}
                          onClick={e => e.stopPropagation()} />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          className="font-medium text-foreground hover:text-primary transition-colors text-left"
                          onClick={() => setSelectedLeadId(lead.id)}
                        >
                          {lead.name}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-sm text-muted-foreground">{lead.phone}</span>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-muted-foreground text-sm truncate max-w-[160px] block">{lead.email || "—"}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={STATUS_BADGE[lead.status] || "outline"} className="text-xs">
                          {STATUS_LABELS[lead.status] || lead.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-muted-foreground text-xs">{format(new Date(lead.createdAt), "MMM d, yyyy")}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 justify-end">
                          <button
                            onClick={() => setSelectedLeadId(lead.id)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                            title="View details"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { if (confirm("Delete this contact?")) deleteMutation.mutate({ id: lead.id }); }}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {!leadsLoading && total > 0 && (
            <div className={cn("px-5 py-3 flex items-center justify-between border-t", isLight ? "border-border bg-secondary/40" : "border-white/5 bg-white/[0.02]")}>
              <p className="text-sm text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{((page - 1) * PAGE_SIZE) + 1}</span>–<span className="font-semibold text-foreground">{Math.min(page * PAGE_SIZE, total)}</span> of <span className="font-semibold text-foreground">{total.toLocaleString()}</span> contacts
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className={cn(
                    "flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                    isLight
                      ? "border-border text-foreground hover:bg-secondary"
                      : "border-border text-foreground hover:bg-white/5"
                  )}
                >
                  <ChevronLeft className="w-4 h-4" /> Prev
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let p: number;
                    if (totalPages <= 5) p = i + 1;
                    else if (page <= 3) p = i + 1;
                    else if (page >= totalPages - 2) p = totalPages - 4 + i;
                    else p = page - 2 + i;
                    return (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        className={cn(
                          "w-8 h-8 text-sm font-medium rounded-lg transition-colors",
                          page === p
                            ? "bg-primary text-white"
                            : isLight ? "text-foreground hover:bg-secondary" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
                        )}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className={cn(
                    "flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                    isLight
                      ? "border-border text-foreground hover:bg-secondary"
                      : "border-border text-foreground hover:bg-white/5"
                  )}
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================
          LEAD DETAIL DRAWER
          ============================================================== */}
      <Drawer isOpen={!!selectedLeadId} onClose={() => setSelectedLeadId(null)} title="Contact Details">
        {selectedLeadId && (
          <LeadDetailDrawer leadId={selectedLeadId} agents={agents || []} onClose={() => setSelectedLeadId(null)} />
        )}
      </Drawer>

      {/* ================================================================
          ADD CONTACT MODAL
          ============================================================== */}
      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="Add Contact">
        <form onSubmit={e => { e.preventDefault(); createMutation.mutate({ data: { ...newLead, listId: activeListId !== "all" && activeListId !== "unassigned" ? activeListId : undefined } as any }); }} className="space-y-4 mt-2">
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">Full Name <span className="text-destructive">*</span></label>
            <Input value={newLead.name} onChange={e => setNewLead({ ...newLead, name: e.target.value })} placeholder="John Smith" required />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">Phone Number <span className="text-destructive">*</span></label>
            <Input value={newLead.phone} onChange={e => setNewLead({ ...newLead, phone: e.target.value })} placeholder="+1 555 000 0000" required />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">Email Address</label>
            <Input value={newLead.email} onChange={e => setNewLead({ ...newLead, email: e.target.value })} placeholder="john@example.com" type="email" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button type="submit" isLoading={createMutation.isPending}>Add Contact</Button>
          </div>
        </form>
      </Modal>

      {/* ================================================================
          CSV IMPORT MODAL
          ============================================================== */}
      <Modal isOpen={isImportOpen} onClose={() => { setIsImportOpen(false); setImportStep("upload"); setImportTargetList(""); setCsvHeaders([]); setCsvRows([]); setColumnMappings({}); setMappedRows([]); }} title="Import Contacts">
        <div className="mt-2 space-y-4">
          {/* Step indicator */}
          <div className="flex items-center gap-1">
            {["upload", "map", "preview"].map((step, i) => (
              <div key={step} className="flex items-center">
                <div className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                  importStep === step ? "bg-primary text-white" :
                    ["upload", "map", "preview"].indexOf(importStep) > i ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"
                )}>
                  {["upload", "map", "preview"].indexOf(importStep) > i ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
                </div>
                <span className="ml-2 text-xs font-medium text-muted-foreground capitalize hidden sm:block">{step}</span>
                {i < 2 && <div className={cn("w-8 h-px mx-2", ["upload", "map", "preview"].indexOf(importStep) > i ? "bg-emerald-500" : "bg-border")} />}
              </div>
            ))}
          </div>

          {importStep === "upload" && (
            <>
              <div
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all",
                  isLight
                    ? "border-border hover:border-primary/50 hover:bg-primary/3"
                    : "border-white/10 hover:border-primary/50 hover:bg-primary/3"
                )}
              >
                <FileSpreadsheet className="w-12 h-12 mx-auto mb-3 text-muted-foreground/60" />
                <p className="font-semibold text-foreground mb-1">Drop your CSV or Excel file here</p>
                <p className="text-sm text-muted-foreground">Supports .csv, .xlsx, .xls files — all sizes</p>
                <Button size="sm" variant="outline" className="mt-4" type="button">Browse files</Button>
              </div>
              <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls,.txt" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) parseFile(f); e.target.value = ""; }} />
              <div>
                <label className="block text-sm font-medium mb-1.5 text-foreground">Import into List (optional)</label>
                <Select value={importTargetList} onChange={setImportTargetList} options={[
                  { label: "— No list (unassigned) —", value: "" },
                  ...lists.map(l => ({ label: l.name, value: l.id })),
                ]} />
              </div>
            </>
          )}

          {importStep === "map" && (
            <>
              <div className={cn("flex items-center gap-2 text-sm px-3 py-2.5 rounded-xl", isLight ? "bg-blue-50 text-blue-700" : "bg-blue-500/10 text-blue-300")}>
                <ListFilter className="w-4 h-4 flex-shrink-0" />
                <span><strong>{csvRows.length.toLocaleString()}</strong> rows detected — map the columns below</span>
              </div>
              <ColumnMappingStep headers={csvHeaders} mappings={columnMappings} onChange={setColumnMappings} />
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={() => setImportStep("upload")}>Back</Button>
                <Button onClick={applyMappings}>Preview Mapped Data</Button>
              </div>
            </>
          )}

          {importStep === "preview" && (
            <>
              <div className={cn("flex items-center gap-2 text-sm px-3 py-2.5 rounded-xl", isLight ? "bg-emerald-50 text-emerald-700" : "bg-emerald-500/10 text-emerald-400")}>
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span><strong>{mappedRows.length.toLocaleString()}</strong> valid contacts ready to import</span>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5 text-foreground">
                  Import into List
                </label>
                <Select value={importTargetList} onChange={setImportTargetList} options={[
                  { label: "— No list (unassigned) —", value: "" },
                  ...lists.map(l => ({ label: l.name, value: l.id })),
                ]} />
                {importTargetList && (
                  <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    Contacts will be added to: <strong className="text-foreground">{lists.find(l => l.id === importTargetList)?.name}</strong>
                  </p>
                )}
              </div>
              <div className={cn("rounded-xl border overflow-hidden", isLight ? "border-border" : "border-white/8")}>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className={cn("sticky top-0 text-xs font-semibold text-muted-foreground uppercase", isLight ? "bg-secondary" : "bg-white/5")}>
                      <tr>
                        <th className="px-3 py-2 text-left">#</th>
                        <th className="px-3 py-2 text-left">Name</th>
                        <th className="px-3 py-2 text-left">Phone</th>
                        <th className="px-3 py-2 text-left hidden sm:table-cell">Email</th>
                      </tr>
                    </thead>
                    <tbody className={cn("divide-y", isLight ? "divide-border" : "divide-white/5")}>
                      {mappedRows.slice(0, 50).map((r, i) => (
                        <tr key={i} className={isLight ? "hover:bg-secondary/50" : "hover:bg-white/[0.02]"}>
                          <td className="px-3 py-2 text-muted-foreground font-mono text-xs">{i + 1}</td>
                          <td className="px-3 py-2 font-medium text-foreground">{r.name}</td>
                          <td className="px-3 py-2 font-mono text-muted-foreground text-xs">{r.phone}</td>
                          <td className="px-3 py-2 text-muted-foreground text-xs hidden sm:table-cell">{r.email || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {mappedRows.length > 50 && (
                    <div className={cn("text-center py-3 text-sm text-muted-foreground border-t", isLight ? "border-border" : "border-white/5")}>
                      + {(mappedRows.length - 50).toLocaleString()} more contacts not shown
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={() => setImportStep("map")}>Back</Button>
                <Button onClick={handleImport} isLoading={importMutation.isPending}>
                  <Upload className="w-4 h-4 mr-2" /> Import {mappedRows.length.toLocaleString()} Contacts
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* ================================================================
          CREATE NEW LIST MODAL
          ============================================================== */}
      <Modal isOpen={isNewListOpen} onClose={() => setIsNewListOpen(false)} title="Create New List">
        <div className="space-y-4 mt-2">
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">List Name <span className="text-destructive">*</span></label>
            <Input value={listForm.name} onChange={e => setListForm({ ...listForm, name: e.target.value })} placeholder="e.g. Q1 Prospects, Healthcare Leads" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">Description</label>
            <Input value={listForm.description} onChange={e => setListForm({ ...listForm, description: e.target.value })} placeholder="Optional description..." />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-foreground">Color</label>
            <div className="flex gap-2 flex-wrap">
              {LIST_COLORS.map(color => (
                <button key={color} onClick={() => setListForm({ ...listForm, color })}
                  className={cn("w-8 h-8 rounded-full transition-all", listForm.color === color ? "ring-2 ring-offset-2 ring-foreground scale-110" : "hover:scale-105")}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsNewListOpen(false)}>Cancel</Button>
            <Button onClick={createList} disabled={!listForm.name.trim()}>Create List</Button>
          </div>
        </div>
      </Modal>

      {/* ================================================================
          EDIT LIST MODAL
          ============================================================== */}
      <Modal isOpen={isEditListOpen} onClose={() => setIsEditListOpen(false)} title="Rename List">
        <div className="space-y-4 mt-2">
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">List Name <span className="text-destructive">*</span></label>
            <Input value={listForm.name} onChange={e => setListForm({ ...listForm, name: e.target.value })} placeholder="List name" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5 text-foreground">Description</label>
            <Input value={listForm.description} onChange={e => setListForm({ ...listForm, description: e.target.value })} placeholder="Optional..." />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-foreground">Color</label>
            <div className="flex gap-2 flex-wrap">
              {LIST_COLORS.map(color => (
                <button key={color} onClick={() => setListForm({ ...listForm, color })}
                  className={cn("w-8 h-8 rounded-full transition-all", listForm.color === color ? "ring-2 ring-offset-2 ring-foreground scale-110" : "hover:scale-105")}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsEditListOpen(false)}>Cancel</Button>
            <Button onClick={updateList} disabled={!listForm.name.trim()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      {/* ================================================================
          ASSIGN TO CAMPAIGN MODAL
          ============================================================== */}
      <Modal isOpen={isAssignOpen} onClose={() => setIsAssignOpen(false)} title={`Assign ${selectedIds.size} Contacts to Campaign`}>
        <div className="space-y-4 mt-2">
          <Select value={bulkCampaignId} onChange={setBulkCampaignId} options={[
            { label: "Select campaign...", value: "" },
            ...(campaigns?.map((c: any) => ({ label: c.name, value: c.id })) || []),
          ]} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsAssignOpen(false)}>Cancel</Button>
            <Button onClick={() => bulkAction("assign", { campaignId: bulkCampaignId })}
              isLoading={isBulkLoading} disabled={!bulkCampaignId}>
              Assign to Campaign
            </Button>
          </div>
        </div>
      </Modal>

      {/* ================================================================
          MOVE TO LIST MODAL
          ============================================================== */}
      <Modal isOpen={isMoveListOpen} onClose={() => setIsMoveListOpen(false)} title={`Move ${selectedIds.size} Contacts to List`}>
        <div className="space-y-4 mt-2">
          <Select value={bulkTargetListId} onChange={setBulkTargetListId} options={[
            { label: "— Remove from list (unassign) —", value: "" },
            ...lists.map(l => ({ label: l.name, value: l.id })),
          ]} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsMoveListOpen(false)}>Cancel</Button>
            <Button onClick={() => bulkAction("move-list", { listId: bulkTargetListId || null })} isLoading={isBulkLoading}>
              Move Contacts
            </Button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  );
}
