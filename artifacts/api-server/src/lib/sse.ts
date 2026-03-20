import type { Response } from "express";

interface SSEClient {
  id: string;
  res: Response;
  channels: Set<string>;
}

class SSEManager {
  private clients = new Map<string, SSEClient>();

  addClient(id: string, res: Response, channels: string[]): void {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(": connected\n\n");

    const client: SSEClient = { id, res, channels: new Set(channels) };
    this.clients.set(id, client);

    // Heartbeat every 15s
    const interval = setInterval(() => {
      try { res.write(": ping\n\n"); } catch { this.removeClient(id); }
    }, 15000);

    res.on("close", () => {
      clearInterval(interval);
      this.removeClient(id);
    });
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  broadcast(channel: string, event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients.values()) {
      if (client.channels.has(channel)) {
        try { client.res.write(payload); } catch { this.removeClient(client.id); }
      }
    }
  }

  broadcastAll(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients.values()) {
      try { client.res.write(payload); } catch { this.removeClient(client.id); }
    }
  }

  send(clientId: string, event: string, data: unknown): void {
    const client = this.clients.get(clientId);
    if (!client) return;
    try { client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
    catch { this.removeClient(clientId); }
  }
}

export const sseManager = new SSEManager();
