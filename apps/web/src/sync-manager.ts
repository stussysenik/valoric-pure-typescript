// Sync manager — connects the web app's engine to the sync relay.
//
// This is the B2B multiplayer moat. It:
// 1. Intercepts local engine dispatches and sends them to the relay
// 2. Receives remote events from the relay and applies them locally
// 3. Tracks presence (who's online)
// 4. Handles reconnection and conflict resolution
//
// The architecture is local-first: the document lives on the user's disk,
// and the sync manager just exchanges events with the relay. CRDT merge
// guarantees convergence.

import { SyncEngine } from "@valoric/sync";

export interface SyncManagerOptions {
  readonly url: string;
  readonly room: string;
  readonly clientId: string;
  readonly userName: string;
  readonly engine: {
    dispatch: (msg: any) => void;
    current: () => any;
  };
  readonly onPresenceChange?: (clients: readonly any[]) => void;
}

export class SyncManager {
  private sync: SyncEngine | null = null;
  private readonly opts: SyncManagerOptions;
  private lastEventCount = 0;
  private connected = false;

  constructor(opts: SyncManagerOptions) {
    this.opts = opts;
    this.lastEventCount = opts.engine.current().kernel?.events?.length ?? 0;
  }

  /** Start syncing. */
  start(): void {
    this.sync = new SyncEngine({
      url: this.opts.url,
      room: this.opts.room,
      clientId: this.opts.clientId,
      name: this.opts.userName,
      onEvent: (event) => this.handleRemoteEvent(event),
      onPresence: (clients) => this.opts.onPresenceChange?.(clients),
      onConnect: () => { this.connected = true; },
      onDisconnect: () => { this.connected = false; },
    });
    this.sync.connect();
  }

  /** Stop syncing. */
  stop(): void {
    this.sync?.disconnect();
    this.sync = null;
  }

  /** Call this after every local dispatch to send new events. */
  syncLocalChanges(): void {
    const current = this.opts.engine.current();
    const events = current.kernel?.events ?? [];
    const newEvents = events.slice(this.lastEventCount);
    this.lastEventCount = events.length;

    for (const evt of newEvents) {
      this.sync?.sendEvent(evt);
    }
  }

  private handleRemoteEvent(event: unknown): void {
    // Apply the remote event to the local kernel by dispatching a KernelEvent.
    const evt = event as { kind: string; path: string; fields: Record<string, number | null> };
    this.opts.engine.dispatch({
      type: "KernelEvent",
      kind: evt.kind,
      path: evt.path,
      fields: evt.fields,
    });
    this.lastEventCount++;
  }

  isConnected(): boolean {
    return this.connected;
  }
}
