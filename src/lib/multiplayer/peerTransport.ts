import Peer, { DataConnection } from "peerjs";
import {
  ClientToHostMessage,
  HostToClientMessage,
  PEER_ID_PREFIX,
  TransportKind,
  normalizeRoomCode,
} from "./protocol";
import {
  GuestTransport,
  GuestTransportCallbacks,
  HostTransport,
  HostTransportCallbacks,
} from "./transport";

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

const CONNECT_TIMEOUT_MS = 12_000;

interface PeerJsError extends Error {
  type?: string;
}

function mapPeerJsError(err: unknown, role: "host" | "guest"): string {
  const peerErr = err as PeerJsError | undefined;
  const type = peerErr?.type;

  switch (type) {
    case "peer-unavailable":
      return "Room not found. Double-check the code and make sure the host is online.";
    case "unavailable-id":
      return "Room code is already in use. Please try creating another room.";
    case "browser-incompatible":
      return "WebRTC is not supported in this browser. Try Local Tabs mode.";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return "Unable to reach the signaling server. Check your connection or try Local Tabs mode.";
    case "ssl-unavailable":
      return "Secure WebRTC connection is unavailable in this browser context.";
    case "invalid-id":
      return "Invalid room code format.";
    default:
      if (peerErr?.message) {
        return peerErr.message;
      }
      return role === "host"
        ? "Failed to open online room."
        : "Failed to connect to room.";
  }
}

function toPeerId(roomCode: string): string {
  return `${PEER_ID_PREFIX}${normalizeRoomCode(roomCode)}`;
}

export class PeerJsHostTransport implements HostTransport {
  readonly kind: TransportKind = "peerjs";
  private callbacks: HostTransportCallbacks = {};
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private closed = false;

  setCallbacks(callbacks: HostTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  start(roomCode: string): Promise<void> {
    this.close();
    this.closed = false;
    this.callbacks.onStatusChange?.("connecting");

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const peerId = toPeerId(roomCode);

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        const msg = "Timed out waiting for signaling server. Try again or use Local Tabs mode.";
        this.callbacks.onStatusChange?.("error");
        this.callbacks.onError?.(msg);
        this.close();
        reject(new Error(msg));
      }, CONNECT_TIMEOUT_MS);

      let peer: Peer;
      try {
        peer = new Peer(peerId, {
          config: { iceServers: DEFAULT_ICE_SERVERS },
        });
      } catch (err) {
        clearTimeout(timeout);
        const msg = mapPeerJsError(err, "host");
        this.callbacks.onStatusChange?.("error");
        this.callbacks.onError?.(msg);
        reject(new Error(msg));
        return;
      }

      this.peer = peer;

      peer.on("open", () => {
        if (this.closed) return;
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.callbacks.onStatusChange?.("connected");
          resolve();
        }
      });

      peer.on("connection", (conn) => {
        if (this.closed) {
          conn.close();
          return;
        }
        this.registerConnection(conn);
      });

      peer.on("disconnected", () => {
        if (this.closed) return;
        this.callbacks.onStatusChange?.("reconnecting");
        try {
          if (!peer.destroyed) {
            peer.reconnect();
          }
        } catch {
          // Ignore reconnect errors; close/error handler will surface failures
        }
      });

      peer.on("close", () => {
        if (this.closed) return;
        this.callbacks.onStatusChange?.("disconnected");
      });

      peer.on("error", (err) => {
        const msg = mapPeerJsError(err, "host");
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.callbacks.onStatusChange?.("error");
          this.callbacks.onError?.(msg);
          this.close();
          reject(new Error(msg));
          return;
        }
        if (!this.closed) {
          this.callbacks.onError?.(msg);
        }
      });
    });
  }

  private registerConnection(conn: DataConnection): void {
    const remotePeerId = conn.peer;

    const cleanup = () => {
      if (this.connections.get(remotePeerId) === conn) {
        this.connections.delete(remotePeerId);
        this.callbacks.onPeerDisconnect?.(remotePeerId);
      }
    };

    conn.on("open", () => {
      if (this.closed) {
        conn.close();
        return;
      }
      this.connections.set(remotePeerId, conn);
      this.callbacks.onPeerConnect?.(remotePeerId);
    });

    conn.on("data", (data) => {
      if (this.closed) return;
      if (!data || typeof data !== "object" || !("type" in data)) return;
      this.callbacks.onMessage?.(remotePeerId, data as ClientToHostMessage);
    });

    conn.on("close", cleanup);
    conn.on("error", cleanup);
  }

  sendToPeer(peerId: string, msg: HostToClientMessage): void {
    const conn = this.connections.get(peerId);
    if (conn && conn.open) {
      conn.send(msg);
    }
  }

  broadcast(msg: HostToClientMessage): void {
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  close(): void {
    this.closed = true;
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // Ignore close errors
      }
    }
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }
  }
}

export class PeerJsGuestTransport implements GuestTransport {
  readonly kind: TransportKind = "peerjs";
  private callbacks: GuestTransportCallbacks = {};
  private peer: Peer | null = null;
  private connection: DataConnection | null = null;
  private closed = false;

  setCallbacks(callbacks: GuestTransportCallbacks): void {
    this.callbacks = callbacks;
  }

  connect(roomCode: string): Promise<void> {
    this.close();
    this.closed = false;
    this.callbacks.onStatusChange?.("connecting");

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const targetPeerId = toPeerId(roomCode);

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        const msg = "Connection timed out. The host may be offline or behind a strict firewall.";
        this.callbacks.onStatusChange?.("error");
        this.callbacks.onError?.(msg);
        this.close();
        reject(new Error(msg));
      }, CONNECT_TIMEOUT_MS);

      let peer: Peer;
      try {
        peer = new Peer({
          config: { iceServers: DEFAULT_ICE_SERVERS },
        });
      } catch (err) {
        clearTimeout(timeout);
        const msg = mapPeerJsError(err, "guest");
        this.callbacks.onStatusChange?.("error");
        this.callbacks.onError?.(msg);
        reject(new Error(msg));
        return;
      }

      this.peer = peer;

      const fail = (err: unknown) => {
        const msg = mapPeerJsError(err, "guest");
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.callbacks.onStatusChange?.("error");
          this.callbacks.onError?.(msg);
          this.close();
          reject(new Error(msg));
          return;
        }
        if (!this.closed) {
          this.callbacks.onError?.(msg);
        }
      };

      peer.on("open", () => {
        if (this.closed) return;
        const conn = peer.connect(targetPeerId, { reliable: true });
        this.connection = conn;

        conn.on("open", () => {
          if (this.closed) return;
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            this.callbacks.onStatusChange?.("connected");
            resolve();
          }
        });

        conn.on("data", (data) => {
          if (this.closed) return;
          if (!data || typeof data !== "object" || !("type" in data)) return;
          this.callbacks.onMessage?.(data as HostToClientMessage);
        });

        conn.on("close", () => {
          if (this.closed) return;
          if (!settled) {
            fail(new Error("Connection closed before establishing session."));
            return;
          }
          this.callbacks.onStatusChange?.("disconnected");
          this.callbacks.onDisconnect?.();
        });

        conn.on("error", (err) => {
          if (this.closed) return;
          fail(err);
        });
      });

      peer.on("disconnected", () => {
        if (this.closed || !settled) return;
        this.callbacks.onStatusChange?.("reconnecting");
        try {
          if (!peer.destroyed) {
            peer.reconnect();
          }
        } catch {
          // Ignore reconnect errors; close/error handler will surface failures
        }
      });

      peer.on("close", () => {
        if (this.closed) return;
        this.callbacks.onStatusChange?.("disconnected");
      });

      peer.on("error", fail);
    });
  }

  sendToHost(msg: ClientToHostMessage): void {
    if (this.connection && this.connection.open) {
      this.connection.send(msg);
    }
  }

  close(): void {
    this.closed = true;
    if (this.connection) {
      try {
        this.connection.close();
      } catch {
        // Ignore close errors
      }
      this.connection = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }
  }
}
