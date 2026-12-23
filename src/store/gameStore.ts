import { create } from "zustand";
import { nanoid } from "nanoid";
import {
  DevCardType,
  Edge,
  GameAction,
  GameSettings,
  GameState,
  Hex,
  PLAYER_COLORS,
  Player,
  Vertex,
  getExpansionConfig,
} from "@/lib/types";
import { applyAction } from "@/lib/game-logic/actions";
import { generateBoard, shuffleArray, shuffleDevCards } from "@/lib/game-logic/board";
import { canAfford, isPlayerTurn, isValidPhase } from "@/lib/game-logic/validation";
import { checkWinCondition } from "@/lib/game-logic/victory";
import {
  ChatMessage,
  ConnectionStatus,
  GuestRoomManager,
  HostRoomManager,
  MAX_CHAT_MESSAGES,
  OnlineLobbyState,
  TransportKind,
  generateRoomCode,
  getOrCreateClientId,
  normalizeRoomCode,
} from "@/lib/multiplayer";

export type BotDifficulty = "easy" | "normal" | "hard";
export type GameMode = "solo" | "hotseat" | "online";
export type OnlineRole = "host" | "guest" | null;

export interface BoardData {
  hexes: Hex[];
  vertices: Vertex[];
  edges: Edge[];
}

export interface LocalPlayerConfig {
  id?: string;
  name: string;
  color: string;
  isBot?: boolean;
  botDifficulty?: BotDifficulty;
}

export interface LocalGameConfig {
  players: LocalPlayerConfig[];
  settings?: Partial<GameSettings>;
  randomizeTurnOrder?: boolean;
}

export type DispatchResult =
  | { valid: true }
  | { valid: false; error: string };

export interface GameStore {
  gameState: GameState | null;
  previewBoard: BoardData | null;
  devCardDeckOrder: DevCardType[];
  isLobby: boolean;
  gameMode: GameMode;
  localPlayerId: string | null;
  activeHumanPlayerId: string | null;
  awaitingDevicePass: boolean;
  error: string | null;

  // Online multiplayer state
  onlineRole: OnlineRole;
  roomCode: string | null;
  transportKind: TransportKind;
  connectionStatus: ConnectionStatus;
  onlineLobby: OnlineLobbyState | null;
  chatMessages: ChatMessage[];
  unreadChatCount: number;
  onlineNotice: string | null;

  initLobby: () => void;
  shufflePreviewBoard: (expansionMode?: GameSettings["expansionMode"]) => void;
  startLocalGame: (config: LocalGameConfig) => DispatchResult;
  dispatchAction: (playerId: string, action: GameAction) => DispatchResult;
  confirmHotseatSwitch: () => void;
  resetToLobby: () => void;
  dismissError: () => void;

  // Online multiplayer actions
  createOnlineRoom: (opts: {
    hostName: string;
    transportKind?: TransportKind;
  }) => Promise<DispatchResult>;
  joinOnlineRoom: (opts: {
    roomCode: string;
    playerName: string;
    transportKind?: TransportKind;
  }) => Promise<DispatchResult>;
  leaveOnlineRoom: () => void;
  updateOnlineProfile: (patch: { name?: string; color?: string; isReady?: boolean }) => void;
  addOnlineBot: (difficulty?: BotDifficulty) => DispatchResult;
  removeOnlineBot: (playerId: string) => void;
  updateOnlineSettings: (partial: Partial<GameSettings>) => void;
  shuffleOnlineBoard: () => void;
  startOnlineGame: () => DispatchResult;
  sendChatMessage: (text: string) => void;
  markChatRead: () => void;
  clearOnlineNotice: () => void;
}

const DEFAULT_SETTINGS: GameSettings = {
  boardLayout: "random",
  victoryPoints: 10,
  maritimeOnly: false,
  turnTimerSeconds: null,
  expansionMode: "base",
  gameMode: "solo",
  botSpeedMs: 700,
};

// Module-scoped session managers (non-serializable, kept outside Zustand state)
let activeHostManager: HostRoomManager | null = null;
let activeGuestManager: GuestRoomManager | null = null;

function teardownOnlineManagers(reason?: string): void {
  if (activeHostManager) {
    activeHostManager.close(reason);
    activeHostManager = null;
  }
  if (activeGuestManager) {
    activeGuestManager.leave();
    activeGuestManager = null;
  }
}

function createPlayer(cfg: LocalPlayerConfig, index: number): Player {
  return {
    id: cfg.id ?? `p_${nanoid(6)}`,
    name: cfg.name.trim() || `Player ${index + 1}`,
    color: cfg.color || PLAYER_COLORS[index % PLAYER_COLORS.length].hex,
    resources: { wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 },
    devCards: [],
    devCardPlayedThisTurn: false,
    devCardsBoughtThisTurn: [],
    knightsPlayed: 0,
    roadsBuilt: 0,
    settlementsBuilt: 0,
    citiesBuilt: 0,
    hasLongestRoad: false,
    hasLargestArmy: false,
    isReady: true,
    isConnected: true,
    isHost: index === 0,
    isBot: cfg.isBot ?? false,
    botDifficulty: cfg.isBot ? (cfg.botDifficulty ?? "normal") : undefined,
  };
}

/**
 * Determine which human player should currently have focus in the UI.
 * - During `discard`: keep current activeHumanPlayerId if they still need to discard;
 *   otherwise pick the first human in `pendingDiscarders`.
 * - During `special_building`: pick the current special builder if human.
 * - Otherwise: pick `currentPlayerId` if human.
 * Returns null if the active actor is a bot (or game finished).
 */
function resolveActiveHuman(
  state: GameState,
  currentActiveHumanId: string | null
): string | null {
  if (state.status === "finished" || state.status === "lobby") {
    return currentActiveHumanId;
  }

  if (state.phase === "discard" && state.pendingDiscarders.length > 0) {
    if (currentActiveHumanId && state.pendingDiscarders.includes(currentActiveHumanId)) {
      const stillHuman = state.players.find(
        (p) => p.id === currentActiveHumanId && !p.isBot
      );
      if (stillHuman) return stillHuman.id;
    }
    const nextDiscarder = state.pendingDiscarders.find((id) => {
      const p = state.players.find((pl) => pl.id === id);
      return p && !p.isBot;
    });
    return nextDiscarder ?? null;
  }

  if (state.phase === "special_building" && state.specialBuildPhaseActive) {
    const builderId = state.specialBuildOrder[state.specialBuildIndex];
    const builder = state.players.find((p) => p.id === builderId);
    return builder && !builder.isBot ? builder.id : null;
  }

  const current = state.players.find((p) => p.id === state.currentPlayerId);
  return current && !current.isBot ? current.id : null;
}

/**
 * Handle BUY_DEV_CARD locally since `applyAction` does not hold the hidden deck order.
 */
function applyBuyDevCard(
  state: GameState,
  deck: DevCardType[],
  playerId: string,
  action: Extract<GameAction, { type: "BUY_DEV_CARD" }>
): { valid: true; newState: GameState; newDeck: DevCardType[] } | { valid: false; error: string } {
  if (state.status !== "playing" && state.status !== "initial_placement") {
    return { valid: false, error: "Game holds inactive status." };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { valid: false, error: "Player not found." };

  const isSpecialBuilder =
    state.phase === "special_building" &&
    state.specialBuildPhaseActive &&
    state.specialBuildOrder[state.specialBuildIndex] === playerId;

  if (!isPlayerTurn(playerId, state) && !isSpecialBuilder) {
    return {
      valid: false,
      error: state.phase === "special_building" ? "Not your special build turn." : "Not your turn.",
    };
  }

  if (!isValidPhase(action, state.phase)) {
    return { valid: false, error: "Cannot buy dev card during this phase." };
  }

  if (deck.length === 0) {
    return { valid: false, error: "Deck is empty." };
  }

  const cost = { wool: 1, wheat: 1, ore: 1 };
  if (!canAfford(cost, player)) {
    return { valid: false, error: "Cannot afford Dev Card." };
  }

  const newState = JSON.parse(JSON.stringify(state)) as GameState;
  const newDeck = [...deck];
  const newPlayer = newState.players.find((p) => p.id === playerId)!;

  newPlayer.resources.wool -= 1;
  newPlayer.resources.wheat -= 1;
  newPlayer.resources.ore -= 1;
  newState.bank.wool += 1;
  newState.bank.wheat += 1;
  newState.bank.ore += 1;

  const card = newDeck.pop()!;
  newPlayer.devCards.push(card);
  newPlayer.devCardsBoughtThisTurn.push(newPlayer.devCards.length - 1);
  newState.devCardDeckCount = newDeck.length;
  newState.lastDistribution = null;
  newState.log.push({
    timestamp: Date.now(),
    text: "bought a development card",
    playerId,
  });

  const winner = checkWinCondition(newState);
  if (winner && newState.status === "playing" && newState.phase !== "special_building") {
    newState.status = "finished";
    newState.winnerId = winner;
    newState.log.push({ timestamp: Date.now(), text: "won the game!", playerId: winner });
  }

  if (newState.log.length > 200) {
    newState.log = newState.log.slice(-200);
  }

  return { valid: true, newState, newDeck };
}

function appendChatMessage(
  existing: ChatMessage[],
  message: ChatMessage,
  localPlayerId: string | null,
  unreadChatCount: number
): { chatMessages: ChatMessage[]; unreadChatCount: number } {
  if (existing.some((m) => m.id === message.id)) {
    return { chatMessages: existing, unreadChatCount };
  }
  const nextMessages = [...existing, message];
  const capped =
    nextMessages.length > MAX_CHAT_MESSAGES
      ? nextMessages.slice(-MAX_CHAT_MESSAGES)
      : nextMessages;
  const shouldBumpUnread = !message.isSystem && message.playerId !== localPlayerId;
  return {
    chatMessages: capped,
    unreadChatCount: shouldBumpUnread ? unreadChatCount + 1 : unreadChatCount,
  };
}

export const useGameStore = create<GameStore>((set, get) => {
  const executeAuthoritativeAction = (
    playerId: string,
    action: GameAction,
    suppressStoreError = false
  ): DispatchResult => {
    const {
      gameState,
      devCardDeckOrder,
      gameMode,
      onlineRole,
      activeHumanPlayerId,
      localPlayerId,
    } = get();

    if (!gameState) {
      const error = "No active game.";
      if (!suppressStoreError) set({ error });
      return { valid: false, error };
    }

    let nextState: GameState;
    let nextDeck = devCardDeckOrder;

    if (action.type === "BUY_DEV_CARD") {
      const buyResult = applyBuyDevCard(gameState, devCardDeckOrder, playerId, action);
      if (!buyResult.valid) {
        if (!suppressStoreError) set({ error: buyResult.error });
        return { valid: false, error: buyResult.error };
      }
      nextState = buyResult.newState;
      nextDeck = buyResult.newDeck;
    } else {
      const result = applyAction(action, playerId, gameState);
      if (!result.valid) {
        if (!suppressStoreError) set({ error: result.error });
        return { valid: false, error: result.error };
      }
      nextState = result.newState;
    }

    let nextActiveHuman = activeHumanPlayerId;
    let nextAwaitingPass = get().awaitingDevicePass;

    if (gameMode === "hotseat") {
      const resolved = resolveActiveHuman(nextState, activeHumanPlayerId);
      if (resolved && resolved !== activeHumanPlayerId) {
        nextActiveHuman = resolved;
        nextAwaitingPass = true;
      } else if (resolved) {
        nextActiveHuman = resolved;
      }
    } else {
      // Solo & Online: localPlayerId stays on the local human player
      nextActiveHuman = localPlayerId;
      nextAwaitingPass = false;
    }

    set({
      gameState: nextState,
      devCardDeckOrder: nextDeck,
      activeHumanPlayerId: nextActiveHuman,
      awaitingDevicePass: nextAwaitingPass,
      error: suppressStoreError ? get().error : null,
    });

    if (gameMode === "online" && onlineRole === "host" && activeHostManager) {
      activeHostManager.broadcastGameState(nextState);
    }

    return { valid: true };
  };

  return {
    gameState: null,
    previewBoard: null,
    devCardDeckOrder: [],
    isLobby: true,
    gameMode: "solo",
    localPlayerId: null,
    activeHumanPlayerId: null,
    awaitingDevicePass: false,
    error: null,

    onlineRole: null,
    roomCode: null,
    transportKind: "peerjs",
    connectionStatus: "idle",
    onlineLobby: null,
    chatMessages: [],
    unreadChatCount: 0,
    onlineNotice: null,

    initLobby: () => {
      const existing = get().previewBoard;
      set({
        gameState: null,
        previewBoard: existing ?? generateBoard("base"),
        devCardDeckOrder: [],
        isLobby: true,
        awaitingDevicePass: false,
        error: null,
      });
    },

    shufflePreviewBoard: (expansionMode = "base") => {
      set({ previewBoard: generateBoard(expansionMode) });
    },

    startLocalGame: (config) => {
      teardownOnlineManagers();

      const mergedSettings: GameSettings = {
        ...DEFAULT_SETTINGS,
        ...config.settings,
      };
      const expansionConfig = getExpansionConfig(mergedSettings.expansionMode);

      if (config.players.length < 2) {
        const error = "Need at least 2 players to start.";
        set({ error });
        return { valid: false, error };
      }
      if (config.players.length > expansionConfig.maxPlayers) {
        const error = `Too many players (max ${expansionConfig.maxPlayers} for ${mergedSettings.expansionMode} mode).`;
        set({ error });
        return { valid: false, error };
      }

      const players = config.players.map((p, i) => createPlayer(p, i));
      const humanPlayers = players.filter((p) => !p.isBot);
      const gameMode: GameMode =
        mergedSettings.gameMode ?? (humanPlayers.length > 1 ? "hotseat" : "solo");
      mergedSettings.gameMode = gameMode;

      const preview = get().previewBoard;
      const canReusePreview =
        preview && preview.hexes.length === expansionConfig.hexCount;
      const board = canReusePreview
        ? (JSON.parse(JSON.stringify(preview)) as BoardData)
        : generateBoard(mergedSettings.expansionMode);

      const devCardDeckOrder = shuffleDevCards(mergedSettings.expansionMode);
      const playerIds = players.map((p) => p.id);
      const turnOrder =
        config.randomizeTurnOrder === false ? playerIds : shuffleArray(playerIds);

      const gameState: GameState = {
        roomCode: "LOCAL",
        status: "initial_placement",
        players,
        turnOrder,
        currentPlayerId: turnOrder[0],
        phase: "initial_settlement",
        initialPlacementRound: 1,
        initialPlacementIndex: 0,
        hexes: board.hexes,
        vertices: board.vertices,
        edges: board.edges,
        bank: {
          wood: expansionConfig.bankPerResource,
          brick: expansionConfig.bankPerResource,
          wool: expansionConfig.bankPerResource,
          wheat: expansionConfig.bankPerResource,
          ore: expansionConfig.bankPerResource,
        },
        devCardDeckCount: devCardDeckOrder.length,
        freeRoadsRemaining: 0,
        longestRoadPlayerId: null,
        longestRoadLength: 0,
        largestArmyPlayerId: null,
        largestArmyCount: 0,
        lastDiceRoll: null,
        lastDistribution: null,
        pendingDiscarders: [],
        pendingTradeOffer: null,
        log: [{ timestamp: Date.now(), text: "Game started!" }],
        winnerId: null,
        settings: mergedSettings,
        specialBuildPhaseActive: false,
        specialBuildOrder: [],
        specialBuildIndex: 0,
      };

      const primaryHumanId = humanPlayers[0]?.id ?? players[0].id;
      const initialActiveHuman =
        gameMode === "hotseat"
          ? resolveActiveHuman(gameState, primaryHumanId) ?? primaryHumanId
          : primaryHumanId;

      set({
        gameState,
        devCardDeckOrder,
        isLobby: false,
        gameMode,
        localPlayerId: primaryHumanId,
        activeHumanPlayerId: initialActiveHuman,
        awaitingDevicePass: false,
        error: null,
        onlineRole: null,
        roomCode: null,
        connectionStatus: "idle",
        onlineLobby: null,
        chatMessages: [],
        unreadChatCount: 0,
        onlineNotice: null,
      });

      return { valid: true };
    },

    dispatchAction: (playerId, action) => {
      const { gameMode, onlineRole } = get();

      if (gameMode === "online" && onlineRole === "guest") {
        if (!activeGuestManager) {
          const error = "Not connected to room host.";
          set({ error });
          return { valid: false, error };
        }
        activeGuestManager.sendAction(action);
        return { valid: true };
      }

      return executeAuthoritativeAction(playerId, action, false);
    },

    confirmHotseatSwitch: () => {
      set({ awaitingDevicePass: false });
    },

    resetToLobby: () => {
      teardownOnlineManagers();
      const mode = get().gameState?.settings.expansionMode ?? "base";
      set({
        gameState: null,
        previewBoard: generateBoard(mode),
        devCardDeckOrder: [],
        isLobby: true,
        localPlayerId: null,
        activeHumanPlayerId: null,
        awaitingDevicePass: false,
        error: null,
        onlineRole: null,
        roomCode: null,
        connectionStatus: "idle",
        onlineLobby: null,
        chatMessages: [],
        unreadChatCount: 0,
        onlineNotice: null,
      });
    },

    dismissError: () => {
      set({ error: null });
    },

    createOnlineRoom: async ({ hostName, transportKind = "peerjs" }) => {
      teardownOnlineManagers();

      const hostId = getOrCreateClientId();
      const code = generateRoomCode();
      const preview = get().previewBoard ?? generateBoard("base");
      const settings: GameSettings = {
        ...DEFAULT_SETTINGS,
        expansionMode: preview.hexes.length >= 37 ? "7-8" : preview.hexes.length >= 30 ? "5-6" : "base",
        gameMode: "online",
      };

      set({
        gameMode: "online",
        onlineRole: "host",
        roomCode: code,
        transportKind,
        connectionStatus: "connecting",
        localPlayerId: hostId,
        activeHumanPlayerId: hostId,
        chatMessages: [],
        unreadChatCount: 0,
        onlineNotice: null,
        error: null,
      });

      const manager = new HostRoomManager(transportKind, {
        onLobbyChange: (lobby) => {
          set({ onlineLobby: lobby, previewBoard: lobby.previewBoard });
        },
        onConnectionStatusChange: (connectionStatus) => {
          set({ connectionStatus });
        },
        onChatMessage: (message) => {
          const { chatMessages, unreadChatCount, localPlayerId } = get();
          set(appendChatMessage(chatMessages, message, localPlayerId, unreadChatCount));
        },
        onError: (error) => {
          set({ error });
        },
        getGameState: () => get().gameState,
        onGuestAction: (playerId, action) =>
          executeAuthoritativeAction(playerId, action, true),
        onPlayerConnectionChange: (playerId, isConnected) => {
          const current = get().gameState;
          if (!current) return;
          const next = JSON.parse(JSON.stringify(current)) as GameState;
          const target = next.players.find((p) => p.id === playerId);
          if (target) {
            target.isConnected = isConnected;
            set({ gameState: next });
          }
        },
      });

      activeHostManager = manager;

      try {
        await manager.start({
          roomCode: code,
          hostId,
          hostName,
          settings,
          previewBoard: preview,
        });
        return { valid: true };
      } catch (err) {
        const error = err instanceof Error ? err.message : "Failed to create room.";
        if (activeHostManager === manager) {
          activeHostManager = null;
        }
        set({
          onlineRole: null,
          roomCode: null,
          connectionStatus: "error",
          onlineLobby: null,
          error,
        });
        return { valid: false, error };
      }
    },

    joinOnlineRoom: async ({ roomCode, playerName, transportKind = "peerjs" }) => {
      teardownOnlineManagers();

      const normalized = normalizeRoomCode(roomCode);
      if (!normalized) {
        const error = "Please enter a valid room code.";
        set({ error });
        return { valid: false, error };
      }

      const clientId = getOrCreateClientId();

      set({
        gameMode: "online",
        onlineRole: "guest",
        roomCode: normalized,
        transportKind,
        connectionStatus: "connecting",
        localPlayerId: clientId,
        activeHumanPlayerId: clientId,
        chatMessages: [],
        unreadChatCount: 0,
        onlineNotice: null,
        error: null,
      });

      const manager = new GuestRoomManager(transportKind, clientId, {
        onAccepted: (msg) => {
          set({
            roomCode: msg.roomCode,
            localPlayerId: msg.playerId,
            activeHumanPlayerId: msg.playerId,
            onlineLobby: msg.lobby,
            previewBoard: msg.lobby.previewBoard,
            gameState: msg.gameState ?? null,
            chatMessages: msg.chatHistory ? msg.chatHistory.slice(-MAX_CHAT_MESSAGES) : [],
            unreadChatCount: 0,
            isLobby: !msg.gameState,
            connectionStatus: "connected",
            error: null,
            onlineNotice: msg.reconnected ? "Reconnected to room." : null,
          });
        },
        onRejected: (reason) => {
          set({
            error: reason,
            connectionStatus: "error",
          });
        },
        onLobbyChange: (lobby) => {
          set({
            onlineLobby: lobby,
            previewBoard: lobby.previewBoard,
          });
        },
        onGameState: (state) => {
          set({
            gameState: state,
            isLobby: false,
            error: null,
          });
        },
        onActionError: (message) => {
          set({ error: message });
        },
        onChatMessage: (message) => {
          const { chatMessages, unreadChatCount, localPlayerId } = get();
          set(appendChatMessage(chatMessages, message, localPlayerId, unreadChatCount));
        },
        onHostClosed: (reason) => {
          if (activeGuestManager === manager) {
            activeGuestManager = null;
          }
          set({
            onlineNotice: reason,
            connectionStatus: "disconnected",
            onlineRole: null,
            roomCode: null,
            onlineLobby: null,
            gameState: null,
            isLobby: true,
          });
        },
        onConnectionStatusChange: (connectionStatus) => {
          set({ connectionStatus });
        },
        onError: (error) => {
          set({ error });
        },
      });

      activeGuestManager = manager;

      const result = await manager.connect({
        roomCode: normalized,
        playerName,
      });

      if (!result.valid) {
        if (activeGuestManager === manager) {
          manager.close();
          activeGuestManager = null;
        }
        set({
          onlineRole: null,
          roomCode: null,
          connectionStatus: "error",
          onlineLobby: null,
          error: result.error,
        });
        return { valid: false, error: result.error };
      }

      return { valid: true };
    },

    leaveOnlineRoom: () => {
      teardownOnlineManagers();
      set({
        onlineRole: null,
        roomCode: null,
        connectionStatus: "idle",
        onlineLobby: null,
        chatMessages: [],
        unreadChatCount: 0,
        onlineNotice: null,
        gameState: null,
        devCardDeckOrder: [],
        isLobby: true,
        localPlayerId: null,
        activeHumanPlayerId: null,
        awaitingDevicePass: false,
        error: null,
      });
    },

    updateOnlineProfile: (patch) => {
      const { onlineRole } = get();
      if (onlineRole === "host" && activeHostManager) {
        activeHostManager.updateHostProfile(patch);
      } else if (onlineRole === "guest" && activeGuestManager) {
        activeGuestManager.updateProfile(patch);
      }
    },

    addOnlineBot: (difficulty = "normal") => {
      if (get().onlineRole !== "host" || !activeHostManager) {
        const error = "Only the host can add bots.";
        set({ error });
        return { valid: false, error };
      }
      const res = activeHostManager.addBot(difficulty);
      if (!res.valid) {
        set({ error: res.error });
      }
      return res;
    },

    removeOnlineBot: (playerId) => {
      if (get().onlineRole !== "host" || !activeHostManager) return;
      activeHostManager.removeBot(playerId);
    },

    updateOnlineSettings: (partial) => {
      if (get().onlineRole !== "host" || !activeHostManager) return;
      activeHostManager.updateSettings(partial);
    },

    shuffleOnlineBoard: () => {
      if (get().onlineRole !== "host" || !activeHostManager) return;
      activeHostManager.shufflePreviewBoard();
    },

    startOnlineGame: () => {
      const { onlineRole, onlineLobby, gameState: previousState } = get();
      if (onlineRole !== "host" || !activeHostManager || !onlineLobby) {
        const error = "Only the host can start the online game.";
        set({ error });
        return { valid: false, error };
      }

      if (onlineLobby.players.length < 2) {
        const error = "Need at least 2 players to start.";
        set({ error });
        return { valid: false, error };
      }

      const settings: GameSettings = {
        ...DEFAULT_SETTINGS,
        ...onlineLobby.settings,
        gameMode: "online",
      };
      const expansionConfig = getExpansionConfig(settings.expansionMode);
      if (onlineLobby.players.length > expansionConfig.maxPlayers) {
        const error = `Too many players (max ${expansionConfig.maxPlayers} for ${settings.expansionMode} mode).`;
        set({ error });
        return { valid: false, error };
      }

      const isRematch = previousState?.status === "finished";
      const canReusePreview =
        !isRematch && onlineLobby.previewBoard.hexes.length === expansionConfig.hexCount;
      const board: BoardData = canReusePreview
        ? (JSON.parse(JSON.stringify(onlineLobby.previewBoard)) as BoardData)
        : generateBoard(settings.expansionMode);

      const players: Player[] = onlineLobby.players.map((lp, idx) => ({
        id: lp.id,
        name: lp.name,
        color: lp.color || PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
        resources: { wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 },
        devCards: [],
        devCardPlayedThisTurn: false,
        devCardsBoughtThisTurn: [],
        knightsPlayed: 0,
        roadsBuilt: 0,
        settlementsBuilt: 0,
        citiesBuilt: 0,
        hasLongestRoad: false,
        hasLargestArmy: false,
        isReady: true,
        isConnected: lp.isBot ? true : lp.isConnected,
        isHost: lp.isHost,
        isBot: lp.isBot,
        botDifficulty: lp.isBot ? (lp.botDifficulty ?? "normal") : undefined,
      }));

      const devCardDeckOrder = shuffleDevCards(settings.expansionMode);
      const turnOrder = shuffleArray(players.map((p) => p.id));

      const gameState: GameState = {
        roomCode: onlineLobby.roomCode,
        status: "initial_placement",
        players,
        turnOrder,
        currentPlayerId: turnOrder[0],
        phase: "initial_settlement",
        initialPlacementRound: 1,
        initialPlacementIndex: 0,
        hexes: board.hexes,
        vertices: board.vertices,
        edges: board.edges,
        bank: {
          wood: expansionConfig.bankPerResource,
          brick: expansionConfig.bankPerResource,
          wool: expansionConfig.bankPerResource,
          wheat: expansionConfig.bankPerResource,
          ore: expansionConfig.bankPerResource,
        },
        devCardDeckCount: devCardDeckOrder.length,
        freeRoadsRemaining: 0,
        longestRoadPlayerId: null,
        longestRoadLength: 0,
        largestArmyPlayerId: null,
        largestArmyCount: 0,
        lastDiceRoll: null,
        lastDistribution: null,
        pendingDiscarders: [],
        pendingTradeOffer: null,
        log: [{ timestamp: Date.now(), text: isRematch ? "Rematch started!" : "Game started!" }],
        winnerId: null,
        settings,
        specialBuildPhaseActive: false,
        specialBuildOrder: [],
        specialBuildIndex: 0,
      };

      const hostPlayer = players.find((p) => p.isHost) ?? players[0];

      set({
        gameState,
        devCardDeckOrder,
        isLobby: false,
        gameMode: "online",
        localPlayerId: hostPlayer.id,
        activeHumanPlayerId: hostPlayer.id,
        awaitingDevicePass: false,
        error: null,
      });

      activeHostManager.setStatus("playing");
      activeHostManager.broadcastGameState(gameState);

      return { valid: true };
    },

    sendChatMessage: (text) => {
      const { onlineRole } = get();
      if (onlineRole === "host" && activeHostManager) {
        activeHostManager.sendHostChat(text);
      } else if (onlineRole === "guest" && activeGuestManager) {
        activeGuestManager.sendChat(text);
      }
    },

    markChatRead: () => {
      if (get().unreadChatCount > 0) {
        set({ unreadChatCount: 0 });
      }
    },

    clearOnlineNotice: () => {
      set({ onlineNotice: null });
    },
  };
});
