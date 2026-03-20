import { Router } from "express";
import multer from "multer";
import { db, knowledgeBasesTable, knowledgeFilesTable, usersTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth } from "../lib/auth.js";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const router = Router();
router.use(requireAuth as any);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const extAllowed = [".txt", ".csv", ".md", ".pdf", ".json", ".docx", ".doc", ".xlsx", ".xls"];
    const ext = "." + (file.originalname.split(".").pop() || "").toLowerCase();
    if (extAllowed.includes(ext)) { cb(null, true); }
    else { cb(new Error("Supported: .txt .csv .md .json .pdf .docx .xlsx .xls")); }
  },
});

async function extractText(buffer: Buffer, filename: string): Promise<string> {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  if (ext === "pdf") {
    try {
      const pdfParse = (await import("pdf-parse")).default;
      const result = await pdfParse(buffer);
      return result.text || "[PDF: no text layer found]";
    } catch (e: any) { return `[PDF extraction failed: ${e.message}]`; }
  }
  if (ext === "docx" || ext === "doc") {
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      return result.value || "[DOCX: no text found]";
    } catch (e: any) { return `[DOCX extraction failed: ${e.message}]`; }
  }
  if (ext === "xlsx" || ext === "xls") {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(buffer, { type: "buffer" });
      const sheets: string[] = [];
      wb.SheetNames.forEach((name) => {
        const ws = wb.Sheets[name];
        const csv = XLSX.utils.sheet_to_csv(ws);
        if (csv.trim()) sheets.push(`--- Sheet: ${name} ---\n${csv}`);
      });
      return sheets.join("\n\n") || "[Excel: no data found]";
    } catch (e: any) { return `[Excel extraction failed: ${e.message}]`; }
  }
  return buffer.toString("utf-8");
}

async function fetchUrlContent(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; BhashaAI/1.0)",
      "Accept": "text/html,application/xhtml+xml,text/plain,*/*",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  const rawText = await res.text();
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/html") || rawText.trimStart().startsWith("<")) {
    return stripHtml(rawText);
  }
  return rawText;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function getR2Client(user: any): { client: S3Client; bucket: string } | null {
  if (!user.r2AccountId || !user.r2AccessKeyId || !user.r2SecretAccessKey || !user.r2BucketName) return null;
  return {
    client: new S3Client({
      region: "auto",
      endpoint: `https://${user.r2AccountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: user.r2AccessKeyId, secretAccessKey: user.r2SecretAccessKey },
    }),
    bucket: user.r2BucketName,
  };
}

function serializeKb(base: any, files: any[]) {
  return {
    ...base,
    createdAt: base.createdAt.toISOString(),
    updatedAt: base.updatedAt?.toISOString() || base.createdAt.toISOString(),
    files: files.map(f => ({ ...f, createdAt: f.createdAt.toISOString() })),
  };
}

router.get("/", async (req, res) => {
  const user = (req as any).user;
  const bases = await db.select().from(knowledgeBasesTable).where(eq(knowledgeBasesTable.userId, user.id)).orderBy(desc(knowledgeBasesTable.createdAt));
  const result = await Promise.all(bases.map(async (base) => {
    const files = await db.select().from(knowledgeFilesTable).where(eq(knowledgeFilesTable.knowledgeBaseId, base.id));
    return serializeKb(base, files);
  }));
  res.json(result);
});

router.get("/:id", async (req, res) => {
  const user = (req as any).user;
  const [base] = await db.select().from(knowledgeBasesTable).where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id))).limit(1);
  if (!base) { res.status(404).json({ error: "Not found" }); return; }
  const files = await db.select().from(knowledgeFilesTable).where(eq(knowledgeFilesTable.knowledgeBaseId, base.id));
  res.json(serializeKb(base, files));
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  const { name, description, purpose, agendaPrompt } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Name required" }); return; }
  const [base] = await db.insert(knowledgeBasesTable).values({
    userId: user.id,
    name: name.trim(),
    description: description?.trim() || null,
    purpose: purpose || "GENERAL",
    agendaPrompt: agendaPrompt?.trim() || null,
  }).returning();
  res.status(201).json(serializeKb(base, []));
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  const { name, description, purpose, agendaPrompt } = req.body;
  if (!name?.trim()) { res.status(400).json({ error: "Name required" }); return; }
  const [base] = await db.update(knowledgeBasesTable)
    .set({ name: name.trim(), description: description?.trim() || null, purpose: purpose || "GENERAL", agendaPrompt: agendaPrompt?.trim() || null, updatedAt: new Date() })
    .where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id)))
    .returning();
  if (!base) { res.status(404).json({ error: "Not found" }); return; }
  const files = await db.select().from(knowledgeFilesTable).where(eq(knowledgeFilesTable.knowledgeBaseId, base.id));
  res.json(serializeKb(base, files));
});

router.post("/:id/upload", upload.single("file"), async (req, res) => {
  const user = (req as any).user;
  const [fullUser] = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).limit(1);
  const [base] = await db.select().from(knowledgeBasesTable).where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id))).limit(1);
  if (!base) { res.status(404).json({ error: "Not found" }); return; }
  if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }

  const { originalname, mimetype, size, buffer } = req.file;
  const extractedText = await extractText(buffer, originalname);

  let fileUrl = `local:${base.id}:${Date.now()}`;
  const r2 = getR2Client(fullUser);
  if (r2) {
    try {
      const key = `knowledge/${user.id}/${base.id}/${Date.now()}-${originalname}`;
      await r2.client.send(new PutObjectCommand({ Bucket: r2.bucket, Key: key, Body: buffer, ContentType: mimetype }));
      fileUrl = `https://${r2.bucket}.r2.dev/${key}`;
    } catch (err: any) { console.error("[knowledge] R2 upload failed:", err.message); }
  }

  const [file] = await db.insert(knowledgeFilesTable).values({
    knowledgeBaseId: base.id,
    fileName: originalname,
    fileUrl,
    fileType: mimetype,
    fileSize: size,
    status: "READY",
    sourceType: "FILE",
    extractedText: extractedText.slice(0, 500000),
  }).returning();
  res.status(201).json({ ...file, createdAt: file.createdAt.toISOString() });
});

router.post("/:id/url", async (req, res) => {
  const user = (req as any).user;
  const [base] = await db.select().from(knowledgeBasesTable).where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id))).limit(1);
  if (!base) { res.status(404).json({ error: "Not found" }); return; }

  const { url } = req.body;
  if (!url?.trim()) { res.status(400).json({ error: "URL required" }); return; }

  let parsedUrl: URL;
  try { parsedUrl = new URL(url.trim()); } catch { res.status(400).json({ error: "Invalid URL format" }); return; }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    res.status(400).json({ error: "Only http:// and https:// URLs are supported" }); return;
  }

  try {
    const content = await fetchUrlContent(parsedUrl.href);
    if (!content.trim()) { res.status(422).json({ error: "No readable text found at this URL" }); return; }

    const hostname = parsedUrl.hostname;
    const pathSlug = parsedUrl.pathname.replace(/\//g, "-").slice(0, 60).replace(/^-|-$/, "");
    const fileName = `${hostname}${pathSlug ? `-${pathSlug}` : ""}.txt`;

    const [file] = await db.insert(knowledgeFilesTable).values({
      knowledgeBaseId: base.id,
      fileName,
      fileUrl: parsedUrl.href,
      fileType: "text/html",
      fileSize: Buffer.byteLength(content, "utf8"),
      status: "READY",
      sourceType: "URL",
      sourceUrl: parsedUrl.href,
      extractedText: content.slice(0, 500000),
    }).returning();

    res.status(201).json({ ...file, createdAt: file.createdAt.toISOString() });
  } catch (err: any) {
    res.status(502).json({ error: `Failed to fetch URL: ${err.message}` });
  }
});

router.post("/:id/text", async (req, res) => {
  const user = (req as any).user;
  const [base] = await db.select().from(knowledgeBasesTable).where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id))).limit(1);
  if (!base) { res.status(404).json({ error: "Not found" }); return; }

  const { text, label } = req.body;
  if (!text?.trim()) { res.status(400).json({ error: "Text content required" }); return; }

  const fileName = (label?.trim() || `pasted-text-${Date.now()}`) + ".txt";
  const content = text.trim();

  const [file] = await db.insert(knowledgeFilesTable).values({
    knowledgeBaseId: base.id,
    fileName,
    fileUrl: `paste:${Date.now()}`,
    fileType: "text/plain",
    fileSize: Buffer.byteLength(content, "utf8"),
    status: "READY",
    sourceType: "TEXT_PASTE",
    extractedText: content.slice(0, 500000),
  }).returning();

  res.status(201).json({ ...file, createdAt: file.createdAt.toISOString() });
});

router.delete("/:id/files/:fileId", async (req, res) => {
  await db.delete(knowledgeFilesTable).where(eq(knowledgeFilesTable.id, req.params.fileId));
  res.status(204).send();
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  await db.delete(knowledgeFilesTable).where(eq(knowledgeFilesTable.knowledgeBaseId, req.params.id));
  await db.delete(knowledgeBasesTable).where(and(eq(knowledgeBasesTable.id, req.params.id), eq(knowledgeBasesTable.userId, user.id)));
  res.status(204).send();
});

export default router;
