import { nanoid } from "nanoid";
import {
  Edge,
  GameAction,
  GameSettings,
  GameState,
  Hex,
  PLAYER_COLORS,
  Vertex,
  getExpansionConfig,
} from "../types";
import { generateBoard } from "../game-logic/board";
import { sanitizeStateForPlayer } from "../sanitize";
import {
  ChatMessage,
  ClientToHostMessage,
  ConnectionStatus,
  HostToClientMessage,
  MAX_CHAT_MESSAGES,
  MAX_CHAT_TEXT_LENGTH,
  OnlineLobbyPlayer,
  OnlineLobbyState,
  OnlineProfilePatch,
  TransportKind,
  normalizeRoomCode,
  sanitizePlayerName,
} from "./protocol";
import { GuestTransport, HostTransport } from "./transport";
import { PeerJsGuestTransport, PeerJsHostTransport } from "./peerTransport";
import { BroadcastGuestTransport, BroadcastHostTransport } from "./broadcastTransport";

export type BotDifficulty = "easy" | "normal" | "hard";

export interface PreviewBoardData {
  hexes: Hex[];
  vertices: Vertex[];
  edges: Edge[];
}

export interface TransportFactory {
  createHost(kind: TransportKind): HostTransport;
  createGuest(kind: TransportKind): GuestTransport;
}

export const defaultTransportFactory: TransportFactory = {
  createHost(kind: TransportKind): HostTransport {
    return kind === "broadcast" ? new BroadcastHostTransport() : new PeerJsHostTransport();
  },
  createGuest(kind: TransportKind): GuestTransport {
    return kind === "broadcast" ? new BroadcastGuestTransport() : new PeerJsGuestTransport();
  },
};

function expansionForPlayerCount(count: number): GameSettings["expansionMode"] {
  if (count <= 4) return "base";
  if (count <= 6) return "5-6";
  return "7-8";
}

function expansionRank(mode: GameSettings["expansionMode"]): number {
  if (mode === "7-8") return 3;
  if (mode === "5-6") return 2;
  return 1;
}

function pickAvailableColor(players: OnlineLobbyPlayer[], preferred?: string): string {
  const taken = new Set(players.map((p) => p.color.toLowerCase()));
  if (
    preferred &&
    PLAYER_COLORS.some((c) => c.hex.toLowerCase() === preferred.toLowerCase()) &&
    !taken.has(preferred.toLowerCase())
  ) {
    return PLAYER_COLORS.find((c) => c.hex.toLowerCase() === preferred.toLowerCase())!.hex;
  }
  const free = PLAYER_COLORS.find((c) => !taken.has(c.hex.toLowerCase()));
  return free ? free.hex : PLAYER_COLORS[players.length % PLAYER_COLORS.length].hex;
}

function cloneLobby(lobby: OnlineLobbyState): OnlineLobbyState {
  return JSON.parse(JSON.stringify(lobby)) as OnlineLobbyState;
}

const BOT_NAMES = ["Ada", "Bjorn", "Cora", "Dario", "Elin", "Finn", "Greta", "Hugo"];

export interface HostRoomCallbacks {
  onLobbyChange?: (lobby: OnlineLobbyState) => void;
  onConnectionStatusChange?: (status: ConnectionStatus) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onError?: (error: string) => void;
  getGameState?: () => GameState | null;
  onGuestAction?: (
    playerId: string,
    action: GameAction
  ) => { valid: true } | { valid: false; error: string };
  onPlayerConnectionChange?: (playerId: string, isConnected: boolean) => void;
}

export class HostRoomManager {
  readonly transportKind: TransportKind;
  readonly transport: HostTransport;
  private callbacks: HostRoomCallbacks;
  private lobby: OnlineLobbyState | null = null;
  private peerToClientId = new Map<string, string>();
  private clientIdToPeer = new Map<string, string>();
  private chatHistory: ChatMessage[] = [];
  private manualExpansionMode = false;
  private closed = false;

  constructor(
    transportKind: TransportKind,
    callbacks: HostRoomCallbacks = {},
    factory: TransportFactory = defaultTransportFactory
  ) {
    this.transportKind = transportKind;
    this.callbacks = callbacks;
    this.transport = factory.createHost(transportKind);
    this.bindTransport();
  }

  private bindTransport(): void {
    this.transport.setCallbacks({
      onPeerConnect: () => {
        // Wait for JOIN_REQUEST before adding player to lobby
      },
      onPeerDisconnect: (peerId) => {
        this.handlePeerDisconnect(peerId);
      },
      onMessage: (peerId, msg) => {
        this.handleClientMessage(peerId, msg);
      },
      onStatusChange: (status) => {
        this.callbacks.onConnectionStatusChange?.(status);
      },
      onError: (err) => {
        this.callbacks.onError?.(err);
      },
    });
  }

  getLobby(): OnlineLobbyState | null {
    return this.lobby ? cloneLobby(this.lobby) : null;
  }

  getChatHistory(): ChatMessage[] {
    return [...this.chatHistory];
  }

  async start(opts: {
    roomCode: string;
    hostId: string;
    hostName: string;
    hostColor?: string;
    settings: GameSettings;
    previewBoard: PreviewBoardData;
  }): Promise<void> {
    const normalizedCode = normalizeRoomCode(opts.roomCode);
    this.closed = false;
    await this.transport.start(normalizedCode);
    if (this.closed) return;

    const hostPlayer: OnlineLobbyPlayer = {
      id: opts.hostId,
      name: sanitizePlayerName(opts.hostName, "Host"),
      color: opts.hostColor ?? PLAYER_COLORS[0].hex,
      isHost: true,
      isBot: false,
      isReady: true,
      isConnected: true,
    };

    this.manualExpansionMode = opts.settings.expansionMode !== "base";
    this.lobby = {
      roomCode: normalizedCode,
      transportKind: this.transportKind,
      players: [hostPlayer],
      settings: { ...opts.settings, gameMode: "online" },
      previewBoard: JSON.parse(JSON.stringify(opts.previewBoard)) as PreviewBoardData,
      status: "lobby",
    };
    this.chatHistory = [];
    this.peerToClientId.clear();
    this.clientIdToPeer.clear();

    this.emitLobby();
    this.sendSystemChat(`Room ${normalizedCode} created`);
  }

  updateHostProfile(patch: OnlineProfilePatch): void {
    if (!this.lobby || this.lobby.status !== "lobby") return;
    const host = this.lobby.players.find((p) => p.isHost);
    if (!host) return;
    if (this.applyProfilePatch(host, patch)) {
      this.emitLobby();
    }
  }

  addBot(difficulty: BotDifficulty = "normal"): { valid: true } | { valid: false; error: string } {
    if (!this.lobby) return { valid: false, error: "Room is not open." };
    if (this.lobby.status !== "lobby") {
      return { valid: false, error: "Cannot add bots after game has started." };
    }
    if (this.lobby.players.length >= 8) {
      return { valid: false, error: "Maximum of 8 players reached." };
    }

    const nextCount = this.lobby.players.length + 1;
    const autoMode = expansionForPlayerCount(nextCount);
    if (expansionRank(autoMode) > expansionRank(this.lobby.settings.expansionMode)) {
      this.lobby.settings = { ...this.lobby.settings, expansionMode: autoMode };
      this.lobby.previewBoard = generateBoard(autoMode);
    }

    const usedNames = new Set(this.lobby.players.map((p) => p.name.toLowerCase()));
    const baseName =
      BOT_NAMES.find((n) => !usedNames.has(`bot ${n.toLowerCase()}`)) ??
      `AI ${nextCount}`;

    const bot: OnlineLobbyPlayer = {
      id: `bot_${nanoid(6)}`,
      name: `Bot ${baseName}`,
      color: pickAvailableColor(this.lobby.players),
      isHost: false,
      isBot: true,
      botDifficulty: difficulty,
      isReady: true,
      isConnected: true,
    };

    this.lobby.players = [...this.lobby.players, bot];
    this.emitLobby();
    this.sendSystemChat(`${bot.name} (${difficulty}) joined`);
    return { valid: true };
  }

  removeBot(playerId: string): void {
    if (!this.lobby || this.lobby.status !== "lobby") return;
    const target = this.lobby.players.find((p) => p.id === playerId && p.isBot);
    if (!target) return;

    this.lobby.players = this.lobby.players.filter((p) => p.id !== playerId);

    if (!this.manualExpansionMode) {
      const autoMode = expansionForPlayerCount(this.lobby.players.length);
      if (autoMode !== this.lobby.settings.expansionMode) {
        this.lobby.settings = { ...this.lobby.settings, expansionMode: autoMode };
        this.lobby.previewBoard = generateBoard(autoMode);
      }
    }

    this.emitLobby();
    this.sendSystemChat(`${target.name} removed`);
  }

  updateSettings(partial: Partial<GameSettings>): void {
    if (!this.lobby) return;

    const nextSettings: GameSettings = {
      ...this.lobby.settings,
      ...partial,
      gameMode: "online",
    };

    if (partial.expansionMode && partial.expansionMode !== this.lobby.settings.expansionMode) {
      const expConfig = getExpansionConfig(partial.expansionMode);
      if (this.lobby.players.length > expConfig.maxPlayers) {
        this.callbacks.onError?.(
          `Cannot switch to ${partial.expansionMode} mode with ${this.lobby.players.length} players.`
        );
        return;
      }
      this.manualExpansionMode = true;
      this.lobby.previewBoard = generateBoard(partial.expansionMode);
    }

    this.lobby.settings = nextSettings;
    this.emitLobby();
  }

  shufflePreviewBoard(): void {
    if (!this.lobby) return;
    this.lobby.previewBoard = generateBoard(this.lobby.settings.expansionMode);
    this.emitLobby();
  }

  setStatus(status: "lobby" | "playing"): void {
    if (!this.lobby) return;
    this.lobby.status = status;
    this.emitLobby();
  }

  broadcastGameState(state: GameState): void {
    if (!this.lobby) return;
    for (const [peerId, clientId] of this.peerToClientId.entries()) {
      const sanitized = sanitizeStateForPlayer(state, clientId);
      this.transport.sendToPeer(peerId, { type: "GAME_STATE", state: sanitized });
    }
  }

  sendHostChat(text: string): void {
    if (!this.lobby) return;
    const host = this.lobby.players.find((p) => p.isHost);
    if (!host) return;
    const cleaned = text.trim().slice(0, MAX_CHAT_TEXT_LENGTH);
    if (!cleaned) return;

    const message: ChatMessage = {
      id: `chat_${nanoid(8)}`,
      playerId: host.id,
      playerName: host.name,
      playerColor: host.color,
      text: cleaned,
      timestamp: Date.now(),
    };
    this.pushChat(message);
  }

  sendSystemChat(text: string): ChatMessage {
    const message: ChatMessage = {
      id: `sys_${nanoid(8)}`,
      playerId: "system",
      playerName: "System",
      playerColor: "#94a3b8",
      text,
      timestamp: Date.now(),
      isSystem: true,
    };
    this.pushChat(message);
    return message;
  }

  close(reason = "Host closed the room."): void {
    this.closed = true;
    if (this.lobby) {
      this.transport.broadcast({ type: "HOST_CLOSED", reason });
    }
    this.transport.close();
    this.lobby = null;
    this.peerToClientId.clear();
    this.clientIdToPeer.clear();
  }

  private pushChat(message: ChatMessage): void {
    this.chatHistory.push(message);
    if (this.chatHistory.length > MAX_CHAT_MESSAGES) {
      this.chatHistory = this.chatHistory.slice(-MAX_CHAT_MESSAGES);
    }
    this.callbacks.onChatMessage?.(message);
    this.transport.broadcast({ type: "CHAT_BROADCAST", message });
  }

  private emitLobby(): void {
    if (!this.lobby) return;
    const snapshot = cloneLobby(this.lobby);
    this.callbacks.onLobbyChange?.(snapshot);
    this.transport.broadcast({ type: "LOBBY_STATE", lobby: snapshot });
  }

  private applyProfilePatch(player: OnlineLobbyPlayer, patch: OnlineProfilePatch): boolean {
    if (!this.lobby) return false;
    let changed = false;

    if (typeof patch.name === "string") {
      const nextName = sanitizePlayerName(patch.name, player.name);
      if (nextName !== player.name) {
        player.name = nextName;
        changed = true;
      }
    }

    if (typeof patch.color === "string") {
      const candidate = PLAYER_COLORS.find(
        (c) => c.hex.toLowerCase() === patch.color!.toLowerCase()
      );
      if (candidate) {
        const takenByOther = this.lobby.players.some(
          (p) => p.id !== player.id && p.color.toLowerCase() === candidate.hex.toLowerCase()
        );
        if (!takenByOther && player.color !== candidate.hex) {
          player.color = candidate.hex;
          changed = true;
        }
      }
    }

    if (typeof patch.isReady === "boolean" && player.isReady !== patch.isReady) {
      player.isReady = patch.isReady;
      changed = true;
    }

    return changed;
  }

  private handleClientMessage(peerId: string, msg: ClientToHostMessage): void {
    if (!this.lobby) return;

    switch (msg.type) {
      case "JOIN_REQUEST":
        this.handleJoinRequest(peerId, msg);
        return;
      case "UPDATE_PROFILE": {
        const boundId = this.peerToClientId.get(peerId);
        if (!boundId || boundId !== msg.clientId) return;
        if (this.lobby.status !== "lobby") return;
        const player = this.lobby.players.find((p) => p.id === boundId);
        if (player && this.applyProfilePatch(player, msg.patch)) {
          this.emitLobby();
        }
        return;
      }
      case "PLAYER_ACTION": {
        const boundId = this.peerToClientId.get(peerId);
        if (!boundId || boundId !== msg.clientId) {
          this.transport.sendToPeer(peerId, {
            type: "ACTION_ERROR",
            message: "Unauthorized player action.",
            actionType: msg.action.type,
          });
          return;
        }
        const res = this.callbacks.onGuestAction?.(boundId, msg.action) ?? {
          valid: false,
          error: "Game handler unavailable.",
        };
        if (!res.valid) {
          this.transport.sendToPeer(peerId, {
            type: "ACTION_ERROR",
            message: res.error,
            actionType: msg.action.type,
          });
        }
        return;
      }
      case "CHAT_MESSAGE": {
        const boundId = this.peerToClientId.get(peerId);
        if (!boundId || boundId !== msg.clientId) return;
        const player = this.lobby.players.find((p) => p.id === boundId);
        if (!player) return;
        const cleaned = msg.text.trim().slice(0, MAX_CHAT_TEXT_LENGTH);
        if (!cleaned) return;
        this.pushChat({
          id: `chat_${nanoid(8)}`,
          playerId: player.id,
          playerName: player.name,
          playerColor: player.color,
          text: cleaned,
          timestamp: Date.now(),
        });
        return;
      }
      case "LEAVE_ROOM": {
        const boundId = this.peerToClientId.get(peerId);
        if (!boundId || boundId !== msg.clientId) return;
        this.handlePeerDisconnect(peerId, true);
        return;
      }
      case "PING": {
        this.transport.sendToPeer(peerId, { type: "PONG", timestamp: msg.timestamp });
        return;
      }
    }
  }

  private handleJoinRequest(
    peerId: string,
    msg: Extract<ClientToHostMessage, { type: "JOIN_REQUEST" }>
  ): void {
    if (!this.lobby) return;
    const clientId = msg.clientId.trim();
    if (!clientId) {
      this.transport.sendToPeer(peerId, {
        type: "JOIN_REJECTED",
        reason: "Invalid client identity.",
      });
      return;
    }

    const existing = this.lobby.players.find((p) => p.id === clientId);
    if (existing) {
      if (existing.isBot || existing.isHost) {
        this.transport.sendToPeer(peerId, {
          type: "JOIN_REJECTED",
          reason: "Player ID conflicts with an existing slot.",
        });
        return;
      }

      // Clean up any stale previous peer binding for this clientId
      const previousPeer = this.clientIdToPeer.get(clientId);
      if (previousPeer && previousPeer !== peerId) {
        this.peerToClientId.delete(previousPeer);
      }

      this.peerToClientId.set(peerId, clientId);
      this.clientIdToPeer.set(clientId, peerId);
      existing.isConnected = true;

      if (this.lobby.status === "lobby" && msg.name) {
        existing.name = sanitizePlayerName(msg.name, existing.name);
      }

      if (this.lobby.status === "playing") {
        this.callbacks.onPlayerConnectionChange?.(clientId, true);
      }

      const activeState = this.callbacks.getGameState?.() ?? null;
      const sanitizedGameState = activeState
        ? sanitizeStateForPlayer(activeState, clientId)
        : null;

      this.transport.sendToPeer(peerId, {
        type: "JOIN_ACCEPTED",
        clientId,
        roomCode: this.lobby.roomCode,
        playerId: clientId,
        reconnected: true,
        lobby: cloneLobby(this.lobby),
        gameState: sanitizedGameState,
        chatHistory: [...this.chatHistory],
      });

      this.emitLobby();
      this.sendSystemChat(`${existing.name} reconnected`);
      if (activeState) {
        this.broadcastGameState(activeState);
      }
      return;
    }

    // New guest joining
    if (this.lobby.status === "playing") {
      this.transport.sendToPeer(peerId, {
        type: "JOIN_REJECTED",
        reason: "Game has already started.",
      });
      return;
    }

    const maxPlayers = getExpansionConfig(this.lobby.settings.expansionMode).maxPlayers;
    if (this.lobby.players.length >= maxPlayers) {
      this.transport.sendToPeer(peerId, {
        type: "JOIN_REJECTED",
        reason: `Room is full (max ${maxPlayers} players).`,
      });
      return;
    }

    const newPlayer: OnlineLobbyPlayer = {
      id: clientId,
      name: sanitizePlayerName(msg.name, `Player ${this.lobby.players.length + 1}`),
      color: pickAvailableColor(this.lobby.players, msg.color),
      isHost: false,
      isBot: false,
      isReady: false,
      isConnected: true,
    };

    this.lobby.players = [...this.lobby.players, newPlayer];
    this.peerToClientId.set(peerId, clientId);
    this.clientIdToPeer.set(clientId, peerId);

    this.transport.sendToPeer(peerId, {
      type: "JOIN_ACCEPTED",
      clientId,
      roomCode: this.lobby.roomCode,
      playerId: clientId,
      lobby: cloneLobby(this.lobby),
      gameState: null,
      chatHistory: [...this.chatHistory],
    });

    this.emitLobby();
    this.sendSystemChat(`${newPlayer.name} joined the room`);
  }

  private handlePeerDisconnect(peerId: string, explicitLeave = false): void {
    const clientId = this.peerToClientId.get(peerId);
    if (!clientId) return;

    this.peerToClientId.delete(peerId);
    if (this.clientIdToPeer.get(clientId) === peerId) {
      this.clientIdToPeer.delete(clientId);
    }

    if (!this.lobby) return;
    const player = this.lobby.players.find((p) => p.id === clientId);
    if (!player) return;

    if (this.lobby.status === "lobby") {
      this.lobby.players = this.lobby.players.filter((p) => p.id !== clientId);
      this.emitLobby();
      this.sendSystemChat(
        explicitLeave ? `${player.name} left the room` : `${player.name} disconnected`
      );
      return;
    }

    // Active game: keep player slot for reconnect, mark disconnected
    player.isConnected = false;
    this.callbacks.onPlayerConnectionChange?.(clientId, false);
    this.emitLobby();
    this.sendSystemChat(`${player.name} disconnected`);
    const latestState = this.callbacks.getGameState?.() ?? null;
    if (latestState) {
      this.broadcastGameState(latestState);
    }
  }
}

export interface GuestRoomCallbacks {
  onAccepted?: (msg: Extract<HostToClientMessage, { type: "JOIN_ACCEPTED" }>) => void;
  onRejected?: (reason: string) => void;
  onLobbyChange?: (lobby: OnlineLobbyState) => void;
  onGameState?: (state: GameState) => void;
  onActionError?: (message: string, actionType?: GameAction["type"]) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onHostClosed?: (reason: string) => void;
  onConnectionStatusChange?: (status: ConnectionStatus) => void;
  onError?: (error: string) => void;
}

export class GuestRoomManager {
  readonly transportKind: TransportKind;
  readonly transport: GuestTransport;
  readonly clientId: string;
  private callbacks: GuestRoomCallbacks;
  private accepted = false;
  private joinTimeoutMs: number;
  private pendingResolve: ((res: { valid: true; playerId: string } | { valid: false; error: string }) => void) | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private closedByHost = false;
  private closed = false;

  constructor(
    transportKind: TransportKind,
    clientId: string,
    callbacks: GuestRoomCallbacks = {},
    factory: TransportFactory = defaultTransportFactory,
    joinTimeoutMs = 10_000
  ) {
    this.transportKind = transportKind;
    this.clientId = clientId;
    this.callbacks = callbacks;
    this.joinTimeoutMs = joinTimeoutMs;
    this.transport = factory.createGuest(transportKind);
    this.bindTransport();
  }

  private bindTransport(): void {
    this.transport.setCallbacks({
      onMessage: (msg) => this.handleHostMessage(msg),
      onStatusChange: (status) => this.callbacks.onConnectionStatusChange?.(status),
      onError: (err) => this.callbacks.onError?.(err),
      onDisconnect: () => {
        if (!this.accepted) {
          this.settleJoin({ valid: false, error: "Disconnected from host before joining." });
          return;
        }
        if (!this.closedByHost) {
          this.callbacks.onHostClosed?.("Lost connection to host.");
        }
      },
    });
  }

  async connect(opts: {
    roomCode: string;
    playerName: string;
    preferredColor?: string;
  }): Promise<{ valid: true; playerId: string } | { valid: false; error: string }> {
    const normalized = normalizeRoomCode(opts.roomCode);
    if (!normalized) {
      return { valid: false, error: "Please enter a room code." };
    }

    this.accepted = false;
    this.closedByHost = false;
    this.closed = false;

    try {
      await this.transport.connect(normalized);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to connect to room.";
      return { valid: false, error: message };
    }

    if (this.closed) {
      return { valid: false, error: "Connection cancelled." };
    }

    return new Promise<{ valid: true; playerId: string } | { valid: false; error: string }>(
      (resolve) => {
        this.pendingResolve = resolve;
        this.joinTimer = setTimeout(() => {
          this.settleJoin({
            valid: false,
            error: "No response from host. Check the room code and make sure the host is online.",
          });
          this.transport.close();
        }, this.joinTimeoutMs);

        this.transport.sendToHost({
          type: "JOIN_REQUEST",
          clientId: this.clientId,
          name: sanitizePlayerName(opts.playerName, "Guest"),
          color: opts.preferredColor,
        });
      }
    );
  }

  updateProfile(patch: OnlineProfilePatch): void {
    if (!this.accepted) return;
    this.transport.sendToHost({
      type: "UPDATE_PROFILE",
      clientId: this.clientId,
      patch,
    });
  }

  sendAction(action: GameAction): void {
    if (!this.accepted) return;
    this.transport.sendToHost({
      type: "PLAYER_ACTION",
      clientId: this.clientId,
      action,
    });
  }

  sendChat(text: string): void {
    if (!this.accepted) return;
    const cleaned = text.trim().slice(0, MAX_CHAT_TEXT_LENGTH);
    if (!cleaned) return;
    this.transport.sendToHost({
      type: "CHAT_MESSAGE",
      clientId: this.clientId,
      text: cleaned,
    });
  }

  leave(): void {
    if (this.accepted) {
      this.transport.sendToHost({
        type: "LEAVE_ROOM",
        clientId: this.clientId,
      });
    }
    this.close();
  }

  close(): void {
    this.closed = true;
    this.clearJoinTimer();
    this.pendingResolve = null;
    this.accepted = false;
    this.transport.close();
  }

  private clearJoinTimer(): void {
    if (this.joinTimer) {
      clearTimeout(this.joinTimer);
      this.joinTimer = null;
    }
  }

  private settleJoin(
    res: { valid: true; playerId: string } | { valid: false; error: string }
  ): void {
    this.clearJoinTimer();
    const resolve = this.pendingResolve;
    this.pendingResolve = null;
    if (resolve) resolve(res);
  }

  private handleHostMessage(msg: HostToClientMessage): void {
    switch (msg.type) {
      case "JOIN_ACCEPTED":
        this.accepted = true;
        this.callbacks.onAccepted?.(msg);
        this.settleJoin({ valid: true, playerId: msg.playerId });
        return;
      case "JOIN_REJECTED":
        this.callbacks.onRejected?.(msg.reason);
        this.settleJoin({ valid: false, error: msg.reason });
        this.transport.close();
        return;
      case "LOBBY_STATE":
        this.callbacks.onLobbyChange?.(msg.lobby);
        return;
      case "GAME_STATE":
        this.callbacks.onGameState?.(msg.state);
        return;
      case "ACTION_ERROR":
        this.callbacks.onActionError?.(msg.message, msg.actionType);
        return;
      case "CHAT_BROADCAST":
        this.callbacks.onChatMessage?.(msg.message);
        return;
      case "HOST_CLOSED":
        this.closedByHost = true;
        this.callbacks.onHostClosed?.(msg.reason);
        this.close();
        return;
      case "PONG":
        return;
    }
  }
}
