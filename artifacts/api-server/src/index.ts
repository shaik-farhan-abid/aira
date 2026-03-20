import { createServer } from "http";
import WebSocket, { WebSocketServer } from "ws";
import { URL } from "url";
import app from "./app";
import { startScheduler } from "./lib/scheduler.js";
import { handleMediaStream } from "./lib/voice-pipeline.js";
import { handleBrowserConversation } from "./lib/browser-voice-pipeline.js";

const rawPort = process.env["PORT"];
if (!rawPort) throw new Error("PORT environment variable is required but was not provided.");
const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) throw new Error(`Invalid PORT value: "${rawPort}"`);

const server = createServer(app);

// WebSocket server for Twilio Media Streams
const wss = new WebSocketServer({ noServer: true });
// WebSocket server for Browser Conversations
const browserWss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const pathname = new URL(req.url || "", `http://${req.headers.host}`).pathname;
  if (pathname === "/api/voice/stream") {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  } else if (pathname === "/api/voice/browser-conversation") {
    browserWss.handleUpgrade(req, socket, head, (ws) => {
      browserWss.emit("connection", ws, req);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", (ws: WebSocket, req: any) => {
  const urlParams = new URL(req.url, `http://${req.headers.host}`).searchParams;
  const agentId = urlParams.get("agentId") || "";
  const userId = urlParams.get("userId") || "";
  const callSid = urlParams.get("callSid") || `ws_${Date.now()}`;

  console.log(`[ws] Media stream connected: callSid=${callSid} agentId=${agentId} userId=${userId}`);
  handleMediaStream(ws, agentId, userId, callSid).catch((err) => {
    console.error(`[ws] Pipeline fatal error for ${callSid}:`, err);
  });
});

browserWss.on("connection", (ws: WebSocket, req: any) => {
  console.log(`[browser-ws] New browser conversation connection`);
  handleBrowserConversation(ws, req).catch((err) => {
    console.error(`[browser-ws] Fatal error:`, err);
    ws.close(1011, "Internal error");
  });
});

server.listen(port, () => {
  console.log(`Server listening on port ${port}`);
  startScheduler();
});
