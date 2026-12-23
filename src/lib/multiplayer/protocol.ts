import { nanoid } from "nanoid";
import { Edge, GameAction, GameSettings, GameState, Hex, Vertex } from "../types";

export type TransportKind = "peerjs" | "broadcast";

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export interface OnlineLobbyPlayer {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  isBot: boolean;
  botDifficulty?: "easy" | "normal" | "hard";
  isReady: boolean;
  isConnected: boolean;
}

export interface OnlineLobbyState {
  roomCode: string;
  transportKind: TransportKind;
  players: OnlineLobbyPlayer[];
  settings: GameSettings;
  previewBoard: { hexes: Hex[]; vertices: Vertex[]; edges: Edge[] };
  status: "lobby" | "playing";
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface OnlineProfilePatch {
  name?: string;
  color?: string;
  isReady?: boolean;
}

export type ClientToHostMessage =
  | { type: "JOIN_REQUEST"; clientId: string; name: string; color?: string }
  | { type: "UPDATE_PROFILE"; clientId: string; patch: OnlineProfilePatch }
  | { type: "PLAYER_ACTION"; clientId: string; action: GameAction }
  | { type: "CHAT_MESSAGE"; clientId: string; text: string }
  | { type: "LEAVE_ROOM"; clientId: string }
  | { type: "PING"; clientId: string; timestamp: number };

export type HostToClientMessage =
  | {
      type: "JOIN_ACCEPTED";
      clientId: string;
      roomCode: string;
      playerId: string;
      reconnected?: boolean;
      lobby: OnlineLobbyState;
      gameState?: GameState | null;
      chatHistory?: ChatMessage[];
    }
  | { type: "JOIN_REJECTED"; reason: string }
  | { type: "LOBBY_STATE"; lobby: OnlineLobbyState }
  | { type: "GAME_STATE"; state: GameState }
  | { type: "ACTION_ERROR"; message: string; actionType?: GameAction["type"] }
  | { type: "CHAT_BROADCAST"; message: ChatMessage }
  | { type: "HOST_CLOSED"; reason: string }
  | { type: "PONG"; timestamp: number };

export const PEER_ID_PREFIX = "catan-web-v1-";
export const BROADCAST_CHANNEL_PREFIX = "catan-web-bc-";
export const ROOM_CODE_LENGTH = 6;
export const MAX_CHAT_MESSAGES = 100;
export const MAX_CHAT_TEXT_LENGTH = 300;
export const MAX_PLAYER_NAME_LENGTH = 24;

// Unambiguous uppercase alphabet (omits 0, O, 1, I)
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(): string {
  let code = "";
  const hasCrypto =
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function";

  if (hasCrypto) {
    const bytes = new Uint8Array(ROOM_CODE_LENGTH);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[idx];
    }
  }

  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

const CLIENT_ID_STORAGE_KEY = "catan-web-online-client-id";
let memoryClientId: string | null = null;

/**
 * Returns a tab-scoped unique client ID.
 * Uses `sessionStorage` so two browser tabs on the same origin get DISTINCT IDs
 * while refreshing a tab preserves its identity for reconnection.
 * Falls back to an in-memory ID in Node/Vitest or restricted storage contexts.
 */
export function getOrCreateClientId(): string {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
      if (existing && existing.trim().length > 0) {
        return existing;
      }
      const created = `c_${nanoid(10)}`;
      window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
      return created;
    }
  } catch {
    // Fall through to in-memory fallback
  }

  if (!memoryClientId) {
    memoryClientId = `c_${nanoid(10)}`;
  }
  return memoryClientId;
}

export function sanitizePlayerName(name: string, fallback = "Player"): string {
  const cleaned = name.trim().replace(/\s+/g, " ").slice(0, MAX_PLAYER_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : fallback;
}
