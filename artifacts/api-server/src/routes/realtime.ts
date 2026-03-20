import { Router } from "express";
import { requireAuth } from "../lib/auth.js";
import { sseManager } from "../lib/sse.js";
import crypto from "crypto";

const router = Router();

// SSE endpoint for campaign real-time progress
router.get("/campaign/:id", requireAuth as any, (req, res) => {
  const clientId = crypto.randomUUID();
  sseManager.addClient(clientId, res, [`campaign:${req.params.id}`]);
});

// SSE endpoint for a specific call's live transcript
router.get("/call/:callSid", requireAuth as any, (req, res) => {
  const clientId = crypto.randomUUID();
  sseManager.addClient(clientId, res, [`call:${req.params.callSid}`]);
});

// SSE endpoint for global call feed (all calls for a user)
router.get("/feed", requireAuth as any, (req, res) => {
  const user = (req as any).user;
  const clientId = crypto.randomUUID();
  sseManager.addClient(clientId, res, [`user:${user.id}`]);
});

export default router;
