import { describe, expect, it } from "vitest";
import {
  getPlayerDevCardCount,
  getPlayerResourceCount,
  sanitizeStateForPlayer,
} from "@/lib/sanitize";
import { generateBoard, shuffleArray } from "@/lib/game-logic/board";
import { applyAction } from "@/lib/game-logic/actions";
import { GameAction, GameSettings, GameState, PLAYER_COLORS, Player } from "@/lib/types";
import {
  BroadcastGuestTransport,
  BroadcastHostTransport,
  ChatMessage,
  GuestRoomManager,
  HostRoomManager,
  OnlineLobbyState,
  TransportFactory,
  createMemoryTransportHub,
  generateRoomCode,
  getOrCreateClientId,
  normalizeRoomCode,
} from "@/lib/multiplayer";
import { MemoryGuestTransport, MemoryHostTransport } from "@/lib/multiplayer/broadcastTransport";
import { shouldRunAiController } from "@/hooks/useAiTurn";
import { useGameStore } from "@/store/gameStore";

function makePlayer(overrides: Partial<Player> & { id: string; name: string }): Player {
  return {
    color: PLAYER_COLORS[0].hex,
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
    isHost: false,
    ...overrides,
  };
}

function makeSampleState(status: GameState["status"] = "playing"): GameState {
  const board = generateBoard("base");
  const p1 = makePlayer({
    id: "p1",
    name: "Alice",
    color: PLAYER_COLORS[0].hex,
    isHost: true,
    resources: { wood: 2, brick: 1, wool: 0, wheat: 3, ore: 1 },
    devCards: ["knight", "victory_point"],
    devCardPlayedThisTurn: true,
    devCardsBoughtThisTurn: [1],
  });
  const p2 = makePlayer({
    id: "p2",
    name: "Bob",
    color: PLAYER_COLORS[1].hex,
    resources: { wood: 0, brick: 2, wool: 2, wheat: 0, ore: 1 },
    devCards: ["monopoly", "victory_point", "road_building"],
    devCardPlayedThisTurn: true,
    devCardsBoughtThisTurn: [0, 2],
  });

  return {
    roomCode: "CATAN2",
    status,
    players: [p1, p2],
    turnOrder: ["p1", "p2"],
    currentPlayerId: "p1",
    phase: "action",
    initialPlacementRound: 1,
    initialPlacementIndex: 0,
    hexes: board.hexes,
    vertices: board.vertices,
    edges: board.edges,
    bank: { wood: 17, brick: 16, wool: 17, wheat: 16, ore: 17 },
    devCardDeckCount: 20,
    freeRoadsRemaining: 0,
    longestRoadPlayerId: null,
    longestRoadLength: 0,
    largestArmyPlayerId: null,
    largestArmyCount: 0,
    lastDiceRoll: [3, 5],
    lastDistribution: null,
    pendingDiscarders: [],
    pendingTradeOffer: null,
    log: [],
    winnerId: status === "finished" ? "p2" : null,
    settings: {
      boardLayout: "random",
      victoryPoints: 10,
      maritimeOnly: false,
      turnTimerSeconds: null,
      expansionMode: "base",
      gameMode: "online",
    },
    specialBuildPhaseActive: false,
    specialBuildOrder: [],
    specialBuildIndex: 0,
  };
}

function makeMemoryFactory(): TransportFactory {
  const hub = createMemoryTransportHub();
  return {
    createHost: () => new MemoryHostTransport(hub),
    createGuest: () => new MemoryGuestTransport(hub),
  };
}

const BASE_SETTINGS: GameSettings = {
  boardLayout: "random",
  victoryPoints: 10,
  maritimeOnly: false,
  turnTimerSeconds: null,
  expansionMode: "base",
  gameMode: "online",
  botSpeedMs: 700,
};

describe("sanitizeStateForPlayer & count helpers", () => {
  it("masks opponent hands with accurate counts while preserving own hand and types", () => {
    const original = makeSampleState("playing");
    const viewForP1 = sanitizeStateForPlayer(original, "p1");

    const p1 = viewForP1.players.find((p) => p.id === "p1")!;
    const p2 = viewForP1.players.find((p) => p.id === "p2")!;

    // Viewer's own hand intact
    expect(p1.resources).toEqual({ wood: 2, brick: 1, wool: 0, wheat: 3, ore: 1 });
    expect(p1.devCards).toEqual(["knight", "victory_point"]);
    expect(p1.devCardPlayedThisTurn).toBe(true);
    expect(p1.devCardsBoughtThisTurn).toEqual([1]);
    expect(p1.hiddenResourceCount).toBeUndefined();
    expect(p1.hiddenDevCardCount).toBeUndefined();
    expect(getPlayerResourceCount(p1)).toBe(7);
    expect(getPlayerDevCardCount(p1)).toBe(2);

    // Opponent's hand masked cleanly with proper types
    expect(p2.resources).toEqual({ wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 });
    expect(Array.isArray(p2.devCards)).toBe(true);
    expect(p2.devCards).toHaveLength(0);
    expect(p2.devCardPlayedThisTurn).toBe(false);
    expect(p2.devCardsBoughtThisTurn).toEqual([]);
    expect(p2.hiddenResourceCount).toBe(5);
    expect(p2.hiddenDevCardCount).toBe(3);
    expect(getPlayerResourceCount(p2)).toBe(5);
    expect(getPlayerDevCardCount(p2)).toBe(3);

    // Original state untouched
    expect(original.players[1].resources.brick).toBe(2);
    expect(original.players[1].devCards).toHaveLength(3);
  });

  it("reveals full unsanitized state when game is finished", () => {
    const finished = makeSampleState("finished");
    const viewForP1 = sanitizeStateForPlayer(finished, "p1");
    const p2 = viewForP1.players.find((p) => p.id === "p2")!;

    expect(p2.resources).toEqual({ wood: 0, brick: 2, wool: 2, wheat: 0, ore: 1 });
    expect(p2.devCards).toEqual(["monopoly", "victory_point", "road_building"]);
    expect(p2.hiddenResourceCount).toBeUndefined();
    expect(p2.hiddenDevCardCount).toBeUndefined();
  });
});

describe("protocol helpers", () => {
  it("generates 6-char unambiguous room codes without 0/O/1/I", () => {
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it("normalizes room codes consistently", () => {
    expect(normalizeRoomCode("  ab-cd 23  ")).toBe("ABCD23");
    expect(normalizeRoomCode("xyz_9")).toBe("XYZ9");
  });

  it("returns a stable client ID in Node fallback", () => {
    const id1 = getOrCreateClientId();
    const id2 = getOrCreateClientId();
    expect(id1.length).toBeGreaterThan(2);
    expect(id1).toBe(id2);
  });
});

describe("HostRoomManager <-> GuestRoomManager full lifecycle (memory transport)", () => {
  it("supports lobby sync, bots, board shuffle, gameplay, privacy, errors, chat, disconnect/reconnect, and host close", async () => {
    const factory = makeMemoryFactory();
    const roomCode = "K7M4P9";

    let hostState: GameState | null = null;
    let hostLobby: OnlineLobbyState | null = null;
    const hostChat: ChatMessage[] = [];

    const host = new HostRoomManager(
      "broadcast",
      {
        onLobbyChange: (lobby) => {
          hostLobby = lobby;
        },
        onChatMessage: (msg) => hostChat.push(msg),
        getGameState: () => hostState,
        onGuestAction: (playerId, action) => {
          if (!hostState) return { valid: false, error: "No active game." };
          const res = applyAction(action, playerId, hostState);
          if (!res.valid) return { valid: false, error: res.error };
          hostState = res.newState;
          host.broadcastGameState(hostState);
          return { valid: true };
        },
        onPlayerConnectionChange: (playerId, isConnected) => {
          if (!hostState) return;
          const next = JSON.parse(JSON.stringify(hostState)) as GameState;
          const p = next.players.find((pl) => pl.id === playerId);
          if (p) p.isConnected = isConnected;
          hostState = next;
        },
      },
      factory
    );

    const initialBoard = generateBoard("base");
    await host.start({
      roomCode,
      hostId: "host-1",
      hostName: "Alice",
      hostColor: PLAYER_COLORS[0].hex,
      settings: BASE_SETTINGS,
      previewBoard: initialBoard,
    });

    // Send a lobby chat message BEFORE guest joins so late-join chatHistory sync is verified
    host.sendHostChat("Welcome to Catan!");

    let guestLobby: OnlineLobbyState | null = null;
    let guestState: GameState | null = null;
    const guestErrors: string[] = [];
    const guestChat: ChatMessage[] = [];
    let guestClosedReason: string | null = null;

    const guest = new GuestRoomManager(
      "broadcast",
      "guest-1",
      {
        onAccepted: (msg) => {
          guestLobby = msg.lobby;
          guestState = msg.gameState ?? null;
          if (msg.chatHistory) {
            guestChat.push(...msg.chatHistory);
          }
        },
        onLobbyChange: (lobby) => {
          guestLobby = lobby;
        },
        onGameState: (state) => {
          guestState = state;
        },
        onActionError: (msg) => guestErrors.push(msg),
        onChatMessage: (msg) => guestChat.push(msg),
        onHostClosed: (reason) => {
          guestClosedReason = reason;
        },
      },
      factory
    );

    const joinRes = await guest.connect({ roomCode, playerName: "Bob" });
    expect(joinRes).toEqual({ valid: true, playerId: "guest-1" });
    expect(hostLobby!.players).toHaveLength(2);
    expect(guestLobby!.players).toHaveLength(2);
    expect(guestChat.some((m) => m.text === "Welcome to Catan!" && m.playerId === "host-1")).toBe(
      true
    );

    // Guest tries to pick host's color (should be prevented) and valid new color + ready
    guest.updateProfile({ name: "Bobby", color: PLAYER_COLORS[0].hex, isReady: true });
    expect(hostLobby!.players.find((p) => p.id === "guest-1")!.color).not.toBe(
      PLAYER_COLORS[0].hex
    );
    expect(hostLobby!.players.find((p) => p.id === "guest-1")!.name).toBe("Bobby");
    expect(hostLobby!.players.find((p) => p.id === "guest-1")!.isReady).toBe(true);

    guest.updateProfile({ color: PLAYER_COLORS[2].hex });
    expect(hostLobby!.players.find((p) => p.id === "guest-1")!.color).toBe(PLAYER_COLORS[2].hex);
    expect(guestLobby!.players.find((p) => p.id === "guest-1")!.color).toBe(PLAYER_COLORS[2].hex);

    // Host adds a bot (3 players)
    expect(host.addBot("hard")).toEqual({ valid: true });
    expect(hostLobby!.players).toHaveLength(3);
    expect(guestLobby!.players).toHaveLength(3);
    expect(hostLobby!.players[2].isBot).toBe(true);
    expect(hostLobby!.players[2].botDifficulty).toBe("hard");

    // Host shuffles board -> guest receives exact same board
    host.shufflePreviewBoard();
    expect(guestLobby!.previewBoard.hexes).toEqual(hostLobby!.previewBoard.hexes);
    expect(guestLobby!.previewBoard.vertices).toEqual(hostLobby!.previewBoard.vertices);

    // Start game with secret resources/dev cards to verify sanitization
    const lobbyPlayers = hostLobby!.players;
    const turnOrder = ["host-1", "guest-1", lobbyPlayers[2].id];
    hostState = {
      roomCode,
      status: "initial_placement",
      players: lobbyPlayers.map((lp) =>
        makePlayer({
          id: lp.id,
          name: lp.name,
          color: lp.color,
          isHost: lp.isHost,
          isBot: lp.isBot,
          botDifficulty: lp.botDifficulty,
          resources:
            lp.id === "host-1"
              ? { wood: 3, brick: 0, wool: 1, wheat: 0, ore: 0 }
              : lp.id === "guest-1"
                ? { wood: 0, brick: 2, wool: 0, wheat: 2, ore: 1 }
                : { wood: 1, brick: 1, wool: 1, wheat: 1, ore: 1 },
          devCards:
            lp.id === "host-1"
              ? ["victory_point", "knight"]
              : lp.id === "guest-1"
                ? ["monopoly"]
                : [],
        })
      ),
      turnOrder,
      currentPlayerId: "host-1",
      phase: "initial_settlement",
      initialPlacementRound: 1,
      initialPlacementIndex: 0,
      hexes: hostLobby!.previewBoard.hexes,
      vertices: hostLobby!.previewBoard.vertices,
      edges: hostLobby!.previewBoard.edges,
      bank: { wood: 19, brick: 19, wool: 19, wheat: 19, ore: 19 },
      devCardDeckCount: 22,
      freeRoadsRemaining: 0,
      longestRoadPlayerId: null,
      longestRoadLength: 0,
      largestArmyPlayerId: null,
      largestArmyCount: 0,
      lastDiceRoll: null,
      lastDistribution: null,
      pendingDiscarders: [],
      pendingTradeOffer: null,
      log: [],
      winnerId: null,
      settings: hostLobby!.settings,
      specialBuildPhaseActive: false,
      specialBuildOrder: [],
      specialBuildIndex: 0,
    };
    host.setStatus("playing");
    host.broadcastGameState(hostState);

    // Guest sees own hand, NOT host's hand or VP cards
    const guestSelf = guestState!.players.find((p) => p.id === "guest-1")!;
    const guestSeesHost = guestState!.players.find((p) => p.id === "host-1")!;
    expect(guestSelf.resources).toEqual({ wood: 0, brick: 2, wool: 0, wheat: 2, ore: 1 });
    expect(guestSelf.devCards).toEqual(["monopoly"]);
    expect(guestSeesHost.resources).toEqual({ wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 });
    expect(guestSeesHost.devCards).toEqual([]);
    expect(getPlayerResourceCount(guestSeesHost)).toBe(4);
    expect(getPlayerDevCardCount(guestSeesHost)).toBe(2);

    // New guest rejected because game already started
    const lateGuest = new GuestRoomManager("broadcast", "late-1", {}, factory);
    const lateRes = await lateGuest.connect({ roomCode, playerName: "Late" });
    expect(lateRes.valid).toBe(false);

    // Invalid guest action (out of turn) returns ACTION_ERROR without mutating host state
    const prevSnapshot = JSON.stringify(hostState);
    guest.sendAction({ type: "ROLL_DICE" });
    expect(guestErrors.length).toBeGreaterThan(0);
    expect(JSON.stringify(hostState)).toBe(prevSnapshot);

    // Host places initial settlement & road
    const v1 = hostState.vertices.find((v) => v.building === null)!;
    const hostSettle = applyAction(
      { type: "PLACE_INITIAL_SETTLEMENT", vertexId: v1.id },
      "host-1",
      hostState
    );
    expect(hostSettle.valid).toBe(true);
    if (!hostSettle.valid) return;
    hostState = hostSettle.newState;
    const e1 = v1.adjacentEdgeIds[0];
    const hostRoad = applyAction({ type: "PLACE_INITIAL_ROAD", edgeId: e1 }, "host-1", hostState);
    expect(hostRoad.valid).toBe(true);
    if (!hostRoad.valid) return;
    hostState = hostRoad.newState;
    host.broadcastGameState(hostState);

    expect(guestState!.currentPlayerId).toBe("guest-1");
    expect(guestState!.phase).toBe("initial_settlement");

    // Guest places initial settlement & road through transport
    const v2 = hostState.vertices.find(
      (v) =>
        v.building === null &&
        v.adjacentVertexIds.every((adj) => hostState!.vertices[adj].building === null)
    )!;
    guest.sendAction({ type: "PLACE_INITIAL_SETTLEMENT", vertexId: v2.id });
    expect(hostState.vertices.find((v) => v.id === v2.id)!.building?.playerId).toBe("guest-1");
    const e2 = v2.adjacentEdgeIds[0];
    guest.sendAction({ type: "PLACE_INITIAL_ROAD", edgeId: e2 });
    expect(hostState.edges.find((e) => e.id === e2)!.road?.playerId).toBe("guest-1");

    // Spoofed action with another clientId is rejected
    const errorsBeforeSpoof = guestErrors.length;
    guest.transport.sendToHost({
      type: "PLAYER_ACTION",
      clientId: "host-1",
      action: { type: "ROLL_DICE" } as GameAction,
    });
    expect(guestErrors.length).toBe(errorsBeforeSpoof + 1);

    // Chat both ways
    host.sendHostChat("GLHF!");
    guest.sendChat("You too!");
    expect(guestChat.some((m) => m.text === "GLHF!" && m.playerId === "host-1")).toBe(true);
    expect(hostChat.some((m) => m.text === "You too!" && m.playerId === "guest-1")).toBe(true);

    // Guest disconnects during active game -> marked disconnected
    guest.close();
    expect(hostState.players.find((p) => p.id === "guest-1")!.isConnected).toBe(false);
    expect(hostLobby!.players.find((p) => p.id === "guest-1")!.isConnected).toBe(false);

    // Guest reconnects with same clientId -> restored + receives sanitized game state
    let reconnectedState: GameState | null = null;
    let reconnectedClosedReason: string | null = null;
    const guestReconnect = new GuestRoomManager(
      "broadcast",
      "guest-1",
      {
        onAccepted: (msg) => {
          expect(msg.reconnected).toBe(true);
          reconnectedState = msg.gameState ?? null;
        },
        onHostClosed: (reason) => {
          reconnectedClosedReason = reason;
        },
      },
      factory
    );
    const reconRes = await guestReconnect.connect({ roomCode, playerName: "Bobby" });
    expect(reconRes.valid).toBe(true);
    expect(hostState.players.find((p) => p.id === "guest-1")!.isConnected).toBe(true);
    expect(reconnectedState).not.toBeNull();
    expect(getPlayerResourceCount(reconnectedState!.players.find((p) => p.id === "host-1")!)).toBe(4);
    expect(reconnectedState!.players.find((p) => p.id === "host-1")!.devCards).toEqual([]);

    // Host closes room -> guest receives HOST_CLOSED
    host.close("Game ended by host.");
    expect(reconnectedClosedReason).toBe("Game ended by host.");
  });

  it("auto-maps expansionMode when adding/removing bots and rejects full rooms", async () => {
    const factory = makeMemoryFactory();
    const host = new HostRoomManager("broadcast", {}, factory);
    await host.start({
      roomCode: "EXP123",
      hostId: "h1",
      hostName: "Host",
      settings: BASE_SETTINGS,
      previewBoard: generateBoard("base"),
    });

    // Add 3 bots -> 4 total (still base)
    expect(host.addBot("easy").valid).toBe(true);
    expect(host.addBot("normal").valid).toBe(true);
    expect(host.addBot("hard").valid).toBe(true);
    expect(host.getLobby()!.settings.expansionMode).toBe("base");

    // Room is now full for base mode (4/4) -> new guest rejected
    const g = new GuestRoomManager("broadcast", "g-overflow", {}, factory);
    const gRes = await g.connect({ roomCode: "EXP123", playerName: "Extra" });
    expect(gRes.valid).toBe(false);

    // Adding 5th player auto-upgrades to 5-6
    expect(host.addBot("normal").valid).toBe(true);
    expect(host.getLobby()!.settings.expansionMode).toBe("5-6");
    expect(host.getLobby()!.previewBoard.hexes.length).toBe(30);

    // Adding 6th & 7th player auto-upgrades to 7-8
    expect(host.addBot("normal").valid).toBe(true);
    expect(host.addBot("normal").valid).toBe(true);
    expect(host.getLobby()!.settings.expansionMode).toBe("7-8");
    expect(host.getLobby()!.previewBoard.hexes.length).toBe(37);

    // Removing bots down to 4 auto-downgrades back to base
    const botIds = host
      .getLobby()!
      .players.filter((p) => p.isBot)
      .map((p) => p.id);
    for (const id of botIds.slice(0, 3)) {
      host.removeBot(id);
    }
    expect(host.getLobby()!.players).toHaveLength(4);
    expect(host.getLobby()!.settings.expansionMode).toBe("base");
    expect(host.getLobby()!.previewBoard.hexes.length).toBe(19);

    host.close();
  });
});

describe("BroadcastChannel transport (native Node BroadcastChannel)", () => {
  it("delivers messages between BroadcastHostTransport and BroadcastGuestTransport", async () => {
    const code = "BC" + shuffleArray(["2", "3", "4", "5", "6", "7", "8", "9"]).slice(0, 4).join("");
    const host = new BroadcastHostTransport();
    const guest = new BroadcastGuestTransport("bc_guest_1");

    const receivedAtHost: unknown[] = [];
    const receivedAtGuest: unknown[] = [];

    host.setCallbacks({
      onMessage: (peerId, msg) => {
        receivedAtHost.push({ peerId, msg });
        host.sendToPeer(peerId, { type: "PONG", timestamp: 42 });
      },
    });
    guest.setCallbacks({
      onMessage: (msg) => {
        receivedAtGuest.push(msg);
      },
    });

    await host.start(code);
    await guest.connect(code);

    guest.sendToHost({ type: "PING", clientId: "c_1", timestamp: 42 });

    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(receivedAtHost).toHaveLength(1);
    expect(receivedAtGuest).toEqual([{ type: "PONG", timestamp: 42 }]);

    guest.close();
    host.close();
  });
});

describe("useAiTurn host guard & store defaults", () => {
  it("only allows AI controller to run for host in online mode", () => {
    expect(shouldRunAiController("solo", null)).toBe(true);
    expect(shouldRunAiController("hotseat", null)).toBe(true);
    expect(shouldRunAiController("online", "host")).toBe(true);
    expect(shouldRunAiController("online", "guest")).toBe(false);
    expect(shouldRunAiController("online", null)).toBe(false);
  });

  it("resets online state cleanly on resetToLobby", async () => {
    useGameStore.getState().initLobby();
    const res = await useGameStore.getState().createOnlineRoom({
      hostName: "Alice",
      transportKind: "broadcast",
    });
    expect(res.valid).toBe(true);
    expect(useGameStore.getState().onlineRole).toBe("host");
    expect(useGameStore.getState().roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(useGameStore.getState().onlineLobby?.players).toHaveLength(1);

    useGameStore.getState().resetToLobby();
    expect(useGameStore.getState().onlineRole).toBeNull();
    expect(useGameStore.getState().roomCode).toBeNull();
    expect(useGameStore.getState().onlineLobby).toBeNull();
    expect(useGameStore.getState().connectionStatus).toBe("idle");
  });
});
