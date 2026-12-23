import {
  ClientToHostMessage,
  ConnectionStatus,
  HostToClientMessage,
  TransportKind,
} from "./protocol";

export interface HostTransportCallbacks {
  onPeerConnect?: (peerId: string) => void;
  onPeerDisconnect?: (peerId: string) => void;
  onMessage?: (peerId: string, msg: ClientToHostMessage) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
  onError?: (error: string) => void;
}

export interface HostTransport {
  readonly kind: TransportKind;
  setCallbacks(callbacks: HostTransportCallbacks): void;
  start(roomCode: string): Promise<void>;
  sendToPeer(peerId: string, msg: HostToClientMessage): void;
  broadcast(msg: HostToClientMessage): void;
  close(): void;
}

export interface GuestTransportCallbacks {
  onMessage?: (msg: HostToClientMessage) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
  onError?: (error: string) => void;
  onDisconnect?: () => void;
}

export interface GuestTransport {
  readonly kind: TransportKind;
  setCallbacks(callbacks: GuestTransportCallbacks): void;
  connect(roomCode: string): Promise<void>;
  sendToHost(msg: ClientToHostMessage): void;
  close(): void;
}
