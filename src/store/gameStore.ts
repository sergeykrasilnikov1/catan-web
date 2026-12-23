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

export type BotDifficulty = "easy" | "normal" | "hard";
export type GameMode = "solo" | "hotseat";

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

  initLobby: () => void;
  shufflePreviewBoard: (expansionMode?: GameSettings["expansionMode"]) => void;
  startLocalGame: (config: LocalGameConfig) => DispatchResult;
  dispatchAction: (playerId: string, action: GameAction) => DispatchResult;
  confirmHotseatSwitch: () => void;
  resetToLobby: () => void;
  dismissError: () => void;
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

  if (newState.log.length > 200) {
    newState.log = newState.log.slice(-200);
  }

  return { valid: true, newState, newDeck };
}

export const useGameStore = create<GameStore>((set, get) => ({
  gameState: null,
  previewBoard: null,
  devCardDeckOrder: [],
  isLobby: true,
  gameMode: "solo",
  localPlayerId: null,
  activeHumanPlayerId: null,
  awaitingDevicePass: false,
  error: null,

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
    });

    return { valid: true };
  },

  dispatchAction: (playerId, action) => {
    const {
      gameState,
      devCardDeckOrder,
      gameMode,
      activeHumanPlayerId,
      localPlayerId,
    } = get();

    if (!gameState) {
      const error = "No active game.";
      set({ error });
      return { valid: false, error };
    }

    let nextState: GameState;
    let nextDeck = devCardDeckOrder;

    if (action.type === "BUY_DEV_CARD") {
      const buyResult = applyBuyDevCard(gameState, devCardDeckOrder, playerId, action);
      if (!buyResult.valid) {
        set({ error: buyResult.error });
        return { valid: false, error: buyResult.error };
      }
      nextState = buyResult.newState;
      nextDeck = buyResult.newDeck;
    } else {
      const result = applyAction(action, playerId, gameState);
      if (!result.valid) {
        set({ error: result.error });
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
      // Solo mode: localPlayerId stays on the human player
      nextActiveHuman = localPlayerId;
      nextAwaitingPass = false;
    }

    set({
      gameState: nextState,
      devCardDeckOrder: nextDeck,
      activeHumanPlayerId: nextActiveHuman,
      awaitingDevicePass: nextAwaitingPass,
      error: null,
    });

    return { valid: true };
  },

  confirmHotseatSwitch: () => {
    set({ awaitingDevicePass: false });
  },

  resetToLobby: () => {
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
    });
  },

  dismissError: () => {
    set({ error: null });
  },
}));
