import { nanoid } from "nanoid";
import {
  BROADCAST_CHANNEL_PREFIX,
  ClientToHostMessage,
  HostToClientMessage,
  TransportKind,
  normalizeRoomCode,
} from "./protocol";
import {
  GuestTransport,
  GuestTransportCallbacks,
  HostTransport,
  HostTransportCallbacks,
} from "./transport";

type BroadcastEnvelope =
  | { from: "host"; to?: string; kind: "msg"; payload: HostToClientMessage }
  | { from: "host"; kind: "host_closed" }
  | { from: "guest"; peerId: string; kind: "hello" }
  | { from: "guest"; peerId: string; kind: "bye" }
  | { from: "guest"; peerId: string; kind: "msg"; payload: ClientToHostMessage };

function channelNameForRoom(roomCode: string): string {
  return `${BROADCAST_CHANNEL_PREFIX}${normalizeRoomCode(roomCode)}`;
}

export class BroadcastHostTransport implements HostTransport {
  readonly kind: TransportKind = "broadcast";
  private callbacks: HostTransportCallbacks = {};
  private channel: BroadcastChannel | null = null;
  private peers = new Set<string>();
  private closed = false;

  setCallbacks(callbacks: HostTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  async start(roomCode: string): Promise<void> {
    this.close();
    if (typeof BroadcastChannel === "undefined") {
      const msg = "BroadcastChannel is not supported in this environment.";
      this.callbacks.onStatusChange?.("error");
      this.callbacks.onError?.(msg);
      throw new Error(msg);
    }

    this.closed = false;
    const ch = new BroadcastChannel(channelNameForRoom(roomCode));
    this.channel = ch;

    ch.onmessage = (event: MessageEvent<BroadcastEnvelope>) => {
      if (this.closed) return;
      const env = event.data;
      if (!env || env.from !== "guest" || !env.peerId) return;

      if (env.kind === "hello") {
        if (!this.peers.has(env.peerId)) {
          this.peers.add(env.peerId);
          this.callbacks.onPeerConnect?.(env.peerId);
        }
        return;
      }

      if (env.kind === "bye") {
        if (this.peers.delete(env.peerId)) {
          this.callbacks.onPeerDisconnect?.(env.peerId);
        }
        return;
      }

      if (env.kind === "msg") {
        if (!this.peers.has(env.peerId)) {
          this.peers.add(env.peerId);
          this.callbacks.onPeerConnect?.(env.peerId);
        }
        this.callbacks.onMessage?.(env.peerId, env.payload);
      }
    };

    this.callbacks.onStatusChange?.("connected");
  }

  sendToPeer(peerId: string, msg: HostToClientMessage): void {
    if (this.closed || !this.channel) return;
    const env: BroadcastEnvelope = { from: "host", to: peerId, kind: "msg", payload: msg };
    this.channel.postMessage(env);
  }

  broadcast(msg: HostToClientMessage): void {
    if (this.closed || !this.channel) return;
    const env: BroadcastEnvelope = { from: "host", kind: "msg", payload: msg };
    this.channel.postMessage(env);
  }

  close(): void {
    if (this.channel) {
      if (!this.closed) {
        try {
          const env: BroadcastEnvelope = { from: "host", kind: "host_closed" };
          this.channel.postMessage(env);
        } catch {
          // Ignore postMessage errors during close
        }
      }
      try {
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
    this.closed = true;
    this.peers.clear();
  }
}

export class BroadcastGuestTransport implements GuestTransport {
  readonly kind: TransportKind = "broadcast";
  private callbacks: GuestTransportCallbacks = {};
  private channel: BroadcastChannel | null = null;
  private peerId: string;
  private closed = false;

  constructor(peerId?: string) {
    this.peerId = peerId ?? `bc_${nanoid(8)}`;
  }

  setCallbacks(callbacks: GuestTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  async connect(roomCode: string): Promise<void> {
    this.close();
    if (typeof BroadcastChannel === "undefined") {
      const msg = "BroadcastChannel is not supported in this environment.";
      this.callbacks.onStatusChange?.("error");
      this.callbacks.onError?.(msg);
      throw new Error(msg);
    }

    this.closed = false;
    this.callbacks.onStatusChange?.("connecting");

    const ch = new BroadcastChannel(channelNameForRoom(roomCode));
    this.channel = ch;

    ch.onmessage = (event: MessageEvent<BroadcastEnvelope>) => {
      if (this.closed) return;
      const env = event.data;
      if (!env || env.from !== "host") return;

      if (env.kind === "host_closed") {
        this.callbacks.onStatusChange?.("disconnected");
        this.callbacks.onDisconnect?.();
        return;
      }

      if (env.kind === "msg") {
        if (env.to && env.to !== this.peerId) return;
        this.callbacks.onMessage?.(env.payload);
      }
    };

    const hello: BroadcastEnvelope = { from: "guest", peerId: this.peerId, kind: "hello" };
    ch.postMessage(hello);
    this.callbacks.onStatusChange?.("connected");
  }

  sendToHost(msg: ClientToHostMessage): void {
    if (this.closed || !this.channel) return;
    const env: BroadcastEnvelope = {
      from: "guest",
      peerId: this.peerId,
      kind: "msg",
      payload: msg,
    };
    this.channel.postMessage(env);
  }

  close(): void {
    if (this.channel) {
      if (!this.closed) {
        try {
          const bye: BroadcastEnvelope = { from: "guest", peerId: this.peerId, kind: "bye" };
          this.channel.postMessage(bye);
        } catch {
          // Ignore postMessage errors during close
        }
      }
      try {
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
    this.closed = true;
  }
}

// ---------------------------------------------------------------------------
// Deterministic In-Memory Transport (for Vitest & local unit tests)
// ---------------------------------------------------------------------------

function cloneMessage<T>(msg: T): T {
  return JSON.parse(JSON.stringify(msg)) as T;
}

export interface MemoryTransportHub {
  hosts: Map<string, MemoryHostTransport>;
  guests: Map<string, Map<string, MemoryGuestTransport>>;
}

export function createMemoryTransportHub(): MemoryTransportHub {
  return {
    hosts: new Map(),
    guests: new Map(),
  };
}

export class MemoryHostTransport implements HostTransport {
  readonly kind: TransportKind = "broadcast";
  private callbacks: HostTransportCallbacks = {};
  private roomCode: string | null = null;
  private hub: MemoryTransportHub;

  constructor(hub: MemoryTransportHub) {
    this.hub = hub;
  }

  setCallbacks(callbacks: HostTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  async start(roomCode: string): Promise<void> {
    this.roomCode = normalizeRoomCode(roomCode);
    this.hub.hosts.set(this.roomCode, this);
    this.callbacks.onStatusChange?.("connected");
  }

  receiveConnect(peerId: string): void {
    this.callbacks.onPeerConnect?.(peerId);
  }

  receiveDisconnect(peerId: string): void {
    this.callbacks.onPeerDisconnect?.(peerId);
  }

  receiveMessage(peerId: string, msg: ClientToHostMessage): void {
    this.callbacks.onMessage?.(peerId, cloneMessage(msg));
  }

  sendToPeer(peerId: string, msg: HostToClientMessage): void {
    if (!this.roomCode) return;
    const guest = this.hub.guests.get(this.roomCode)?.get(peerId);
    guest?.receiveMessage(cloneMessage(msg));
  }

  broadcast(msg: HostToClientMessage): void {
    if (!this.roomCode) return;
    const roomGuests = this.hub.guests.get(this.roomCode);
    if (!roomGuests) return;
    for (const guest of roomGuests.values()) {
      guest.receiveMessage(cloneMessage(msg));
    }
  }

  close(): void {
    if (!this.roomCode) return;
    const roomGuests = this.hub.guests.get(this.roomCode);
    if (roomGuests) {
      for (const guest of roomGuests.values()) {
        guest.receiveHostDisconnect();
      }
    }
    this.hub.hosts.delete(this.roomCode);
    this.roomCode = null;
    this.callbacks.onStatusChange?.("disconnected");
  }
}

export class MemoryGuestTransport implements GuestTransport {
  readonly kind: TransportKind = "broadcast";
  readonly peerId: string;
  private callbacks: GuestTransportCallbacks = {};
  private roomCode: string | null = null;
  private hub: MemoryTransportHub;

  constructor(hub: MemoryTransportHub, peerId?: string) {
    this.hub = hub;
    this.peerId = peerId ?? `mem_${nanoid(8)}`;
  }

  setCallbacks(callbacks: GuestTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  async connect(roomCode: string): Promise<void> {
    const normalized = normalizeRoomCode(roomCode);
    const host = this.hub.hosts.get(normalized);
    if (!host) {
      const err = "Room not found.";
      this.callbacks.onStatusChange?.("error");
      this.callbacks.onError?.(err);
      throw new Error(err);
    }

    this.roomCode = normalized;
    if (!this.hub.guests.has(normalized)) {
      this.hub.guests.set(normalized, new Map());
    }
    this.hub.guests.get(normalized)!.set(this.peerId, this);
    this.callbacks.onStatusChange?.("connected");
    host.receiveConnect(this.peerId);
  }

  receiveMessage(msg: HostToClientMessage): void {
    this.callbacks.onMessage?.(cloneMessage(msg));
  }

  receiveHostDisconnect(): void {
    this.callbacks.onStatusChange?.("disconnected");
    this.callbacks.onDisconnect?.();
  }

  sendToHost(msg: ClientToHostMessage): void {
    if (!this.roomCode) return;
    const host = this.hub.hosts.get(this.roomCode);
    host?.receiveMessage(this.peerId, cloneMessage(msg));
  }

  close(): void {
    if (!this.roomCode) return;
    const normalized = this.roomCode;
    this.hub.guests.get(normalized)?.delete(this.peerId);
    const host = this.hub.hosts.get(normalized);
    this.roomCode = null;
    host?.receiveDisconnect(this.peerId);
    this.callbacks.onStatusChange?.("disconnected");
  }
}

export function createMemoryTransportPair(roomCode = "TEST99") {
  const hub = createMemoryTransportHub();
  const host = new MemoryHostTransport(hub);
  const createGuest = (peerId?: string) => new MemoryGuestTransport(hub, peerId);
  return { hub, roomCode, host, createGuest };
}
