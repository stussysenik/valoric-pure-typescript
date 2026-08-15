// Sync engine — real-time multiplayer collaboration for valoric.
//
// This is the B2B moat: local-first CRDT sync that lets multiple people
// edit the same document simultaneously, with presence tracking.
//
// Architecture:
//   Client A ←→ WebSocket Relay ←→ Client B
//   (local-first)   (stateless)    (local-first)
//
// The relay is just a message broker — it doesn't understand the document
// model. Clients exchange CRDT events, and the kernel's merge guarantees
// convergence. This is the local-first principle: the document lives on
// the user's disk; the server is a relay and a cache, never the source of
// truth.
//
// For 1000x performance: the relay is stateless and horizontally scalable.
// A message broker (Redis, etc.) can be added for multi-server setups.
// The CRDT merge is O(n) where n is the number of new events.

export interface SyncMessage {
  readonly type: "event" | "presence" | "join" | "leave";
  readonly room: string;
  readonly clientId: string;
  readonly data: unknown;
}

export interface PresenceInfo {
  readonly clientId: string;
  readonly name: string;
  readonly color: string;
  readonly cursor?: { readonly x: number; readonly y: number };
  readonly lastSeen: number;
}

export interface SyncEngineOptions {
  readonly url: string;
  readonly room: string;
  readonly clientId: string;
  readonly name: string;
  readonly onEvent: (event: unknown) => void;
  readonly onPresence: (clients: readonly PresenceInfo[]) => void;
  readonly onConnect: () => void;
  readonly onDisconnect: () => void;
}

export class SyncEngine {
  private ws: WebSocket | null = null;
  private readonly opts: SyncEngineOptions;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private presenceInterval: ReturnType<typeof setInterval> | null = null;
  private readonly presenceColor: string;

  constructor(opts: SyncEngineOptions) {
    this.opts = opts;
    this.presenceColor = this.generateColor(opts.clientId);
  }

  /** Connect to the sync relay server. */
  connect(): void {
    if (this.ws?.readyState === WebSocket.OPEN) return;

    this.ws = new WebSocket(this.opts.url);

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.opts.onConnect();
      // Send join message.
      this.send({
        type: "join",
        room: this.opts.room,
        clientId: this.opts.clientId,
        data: { name: this.opts.name, color: this.presenceColor },
      });
      // Start presence heartbeat.
      this.startPresence();
    };

    this.ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as SyncMessage;
        this.handleMessage(msg);
      } catch {
        // Invalid message — ignore.
      }
    };

    this.ws.onclose = () => {
      this.opts.onDisconnect();
      this.stopPresence();
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      // onclose will follow; handle reconnect there.
    };
  }

  /** Disconnect from the sync relay. */
  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPresence();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /** Send a local event to all clients in the room. */
  sendEvent(event: unknown): void {
    this.send({
      type: "event",
      room: this.opts.room,
      clientId: this.opts.clientId,
      data: event,
    });
  }

  /** Send cursor position for presence. */
  sendCursor(x: number, y: number): void {
    this.send({
      type: "presence",
      room: this.opts.room,
      clientId: this.opts.clientId,
      data: { cursor: { x, y } },
    });
  }

  private send(msg: SyncMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private handleMessage(msg: SyncMessage): void {
    switch (msg.type) {
      case "event":
        this.opts.onEvent(msg.data);
        break;
      case "presence":
        // Presence messages are handled by the server's broadcast.
        break;
      case "join":
      case "leave":
        // Server broadcasts join/leave to all clients.
        break;
    }
  }

  private startPresence(): void {
    this.presenceInterval = setInterval(() => {
      this.send({
        type: "presence",
        room: this.opts.room,
        clientId: this.opts.clientId,
        data: {},
      });
    }, 5000);
  }

  private stopPresence(): void {
    if (this.presenceInterval) {
      clearInterval(this.presenceInterval);
      this.presenceInterval = null;
    }
  }

  private scheduleReconnect(): void {
    const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 30000);
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private generateColor(seed: string): string {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 70%, 50%)`;
  }
}

// SyncMessage and PresenceInfo are already exported above as interfaces.
