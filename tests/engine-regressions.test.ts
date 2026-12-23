import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { applyAction } from "@/lib/game-logic/actions";
import { distributeResources } from "@/lib/game-logic/resources";
import { calculateLongestRoad, updateLongestRoad } from "@/lib/game-logic/roads";
import { isValidRoadPlacement } from "@/lib/game-logic/validation";
import { chooseBotAction, pickTradeResponder } from "@/lib/ai/botAgent";
import {
  GuestRoomManager,
  HostRoomManager,
  TransportFactory,
  createMemoryTransportHub,
} from "@/lib/multiplayer";
import {
  MemoryGuestTransport,
  MemoryHostTransport,
} from "@/lib/multiplayer/broadcastTransport";
import { generateBoard } from "@/lib/game-logic/board";
import { useGameStore } from "@/store/gameStore";
import {
  Edge,
  GameAction,
  GameState,
  PLAYER_COLORS,
  Player,
  ResourceType,
  Vertex,
} from "@/lib/types";

function makePlayer(
  overrides: Partial<Player> & { id: string; name: string }
): Player {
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

function makeBaseState(players?: Player[]): GameState {
  const defaultPlayers = players ?? [
    makePlayer({ id: "p1", name: "Alice", isHost: true, color: PLAYER_COLORS[0].hex }),
    makePlayer({ id: "p2", name: "Bob", color: PLAYER_COLORS[1].hex }),
    makePlayer({ id: "p3", name: "Carol", color: PLAYER_COLORS[2].hex }),
  ];

  return {
    roomCode: "REG123",
    status: "playing",
    players: defaultPlayers,
    turnOrder: defaultPlayers.map((p) => p.id),
    currentPlayerId: defaultPlayers[0].id,
    phase: "action",
    initialPlacementRound: 1,
    initialPlacementIndex: 0,
    hexes: [
      { id: 0, q: 0, r: 0, type: "desert", numberToken: null, hasRobber: true },
      { id: 1, q: 1, r: 0, type: "forest", numberToken: 6, hasRobber: false },
      { id: 2, q: 0, r: 1, type: "hill", numberToken: 8, hasRobber: false },
    ],
    vertices: [],
    edges: [],
    bank: { wood: 19, brick: 19, wool: 19, wheat: 19, ore: 19 },
    devCardDeckCount: 25,
    freeRoadsRemaining: 0,
    longestRoadPlayerId: null,
    longestRoadLength: 0,
    largestArmyPlayerId: null,
    largestArmyCount: 0,
    lastDiceRoll: [3, 3],
    lastDistribution: null,
    pendingDiscarders: [],
    pendingTradeOffer: null,
    log: [],
    winnerId: null,
    settings: {
      boardLayout: "random",
      victoryPoints: 10,
      maritimeOnly: false,
      turnTimerSeconds: null,
      expansionMode: "base",
      gameMode: "solo",
    },
    specialBuildPhaseActive: false,
    specialBuildOrder: [],
    specialBuildIndex: 0,
  };
}

function makeChain(length: number): { vertices: Vertex[]; edges: Edge[] } {
  const vertices: Vertex[] = [];
  const edges: Edge[] = [];
  for (let i = 0; i <= length; i++) {
    vertices.push({
      id: i,
      x: i,
      y: 0,
      adjacentHexIds: [],
      adjacentEdgeIds: [],
      adjacentVertexIds: [],
      building: null,
      harbor: null,
    });
  }
  for (let i = 0; i < length; i++) {
    edges.push({ id: i, vertexIds: [i, i + 1], road: null });
    vertices[i].adjacentEdgeIds.push(i);
    vertices[i + 1].adjacentEdgeIds.push(i);
    vertices[i].adjacentVertexIds.push(i + 1);
    vertices[i + 1].adjacentVertexIds.push(i);
  }
  return { vertices, edges };
}

describe("Engine regression tests", () => {
  beforeEach(() => {
    useGameStore.getState().initLobby();
  });

  // ── 1. Robber clearing ──────────────────────────────────────────────────
  describe("Robber uniqueness", () => {
    it("MOVE_ROBBER clears hasRobber on all hexes", () => {
      const state = makeBaseState();
      state.phase = "move_robber";
      state.hexes[0].hasRobber = true;
      state.hexes[1].hasRobber = true; // corrupted double robber
      state.hexes[2].hasRobber = false;

      const res = applyAction({ type: "MOVE_ROBBER", hexId: 2 }, "p1", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.hexes.filter((h) => h.hasRobber).map((h) => h.id)).toEqual([2]);
    });

    it("PLAY_KNIGHT clears hasRobber on all hexes", () => {
      const state = makeBaseState();
      state.players[0].devCards = ["knight"];
      state.hexes[0].hasRobber = true;
      state.hexes[1].hasRobber = true;
      state.hexes[2].hasRobber = false;

      const res = applyAction({ type: "PLAY_KNIGHT", hexId: 2 }, "p1", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.hexes.filter((h) => h.hasRobber).map((h) => h.id)).toEqual([2]);
    });
  });

  // ── 2. Strict resource input validation ─────────────────────────────────
  describe("Strict resource input validation", () => {
    const badInputs = [
      { wood: -1 },
      { wood: 1.5 },
      { wood: NaN },
      { wood: Infinity },
      { gold: 1 } as unknown as Partial<Record<ResourceType, number>>,
    ];

    it("rejects invalid inputs in DISCARD_CARDS", () => {
      const state = makeBaseState();
      state.phase = "discard";
      state.pendingDiscarders = ["p1"];
      state.players[0].resources = { wood: 8, brick: 0, wool: 0, wheat: 0, ore: 0 };

      for (const bad of badInputs) {
        const res = applyAction({ type: "DISCARD_CARDS", cards: bad }, "p1", state);
        expect(res.valid).toBe(false);
      }
      // Sneaky negative + positive cancelling out to 4
      const sneaky = applyAction(
        { type: "DISCARD_CARDS", cards: { wood: 5, brick: -1 } },
        "p1",
        state
      );
      expect(sneaky.valid).toBe(false);
    });

    it("rejects invalid inputs in BANK_TRADE offer & request", () => {
      const state = makeBaseState();
      state.players[0].resources = { wood: 8, brick: 0, wool: 0, wheat: 0, ore: 0 };
      for (const bad of badInputs) {
        expect(
          applyAction({ type: "BANK_TRADE", offer: bad, request: { ore: 1 } }, "p1", state).valid
        ).toBe(false);
        expect(
          applyAction({ type: "BANK_TRADE", offer: { wood: 4 }, request: bad }, "p1", state).valid
        ).toBe(false);
      }
    });

    it("rejects invalid inputs in PLAY_YEAR_OF_PLENTY", () => {
      const state = makeBaseState();
      state.players[0].devCards = ["year_of_plenty"];
      for (const bad of badInputs) {
        expect(
          applyAction({ type: "PLAY_YEAR_OF_PLENTY", resources: bad }, "p1", state).valid
        ).toBe(false);
      }
    });

    it("rejects invalid inputs in OFFER_TRADE offer & request", () => {
      const state = makeBaseState();
      state.players[0].resources = { wood: 4, brick: 4, wool: 0, wheat: 0, ore: 0 };
      for (const bad of badInputs) {
        expect(
          applyAction({ type: "OFFER_TRADE", offer: bad, request: { ore: 1 } }, "p1", state).valid
        ).toBe(false);
        expect(
          applyAction({ type: "OFFER_TRADE", offer: { wood: 1 }, request: bad }, "p1", state).valid
        ).toBe(false);
      }
    });

    it("rejects invalid inputs in DEBUG_ADD_RESOURCES", () => {
      const state = makeBaseState();
      for (const bad of badInputs) {
        expect(
          applyAction({ type: "DEBUG_ADD_RESOURCES", resources: bad }, "p1", state).valid
        ).toBe(false);
      }
    });

    it("rejects invalid resource key in PLAY_MONOPOLY", () => {
      const state = makeBaseState();
      state.players[0].devCards = ["monopoly"];
      const res = applyAction(
        { type: "PLAY_MONOPOLY", resource: "gold" as unknown as ResourceType },
        "p1",
        state
      );
      expect(res.valid).toBe(false);
    });
  });

  // ── 3. Knight before dice roll ──────────────────────────────────────────
  describe("PLAY_KNIGHT before dice roll", () => {
    it("keeps phase as 'roll' so player must still roll dice", () => {
      const state = makeBaseState();
      state.phase = "roll";
      state.players[0].devCards = ["knight"];

      const res = applyAction({ type: "PLAY_KNIGHT", hexId: 1 }, "p1", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.phase).toBe("roll");
      expect(res.newState.players[0].knightsPlayed).toBe(1);
      expect(res.newState.players[0].devCardPlayedThisTurn).toBe(true);
      expect(res.newState.hexes.find((h) => h.id === 1)!.hasRobber).toBe(true);

      // Still allowed to roll after playing knight
      const rollRes = applyAction({ type: "ROLL_DICE" }, "p1", res.newState);
      expect(rollRes.valid).toBe(true);
    });
  });

  // ── 4. Round-2 initial road restriction + missing log ──────────────────
  describe("Initial road placement rules", () => {
    it("restricts Round-2 road to the unroaded settlement and logs final road", () => {
      const state = makeBaseState([
        makePlayer({ id: "p1", name: "Alice", isHost: true }),
        makePlayer({ id: "p2", name: "Bob" }),
      ]);
      state.status = "initial_placement";
      state.phase = "initial_road";
      state.initialPlacementRound = 2;
      state.initialPlacementIndex = 0; // p1's final Round-2 road
      state.currentPlayerId = "p1";

      // v0 (Round-1 settlement) has road e0; v2 (Round-2 settlement) has no road yet
      state.vertices = [
        { id: 0, x: 0, y: 0, adjacentHexIds: [], adjacentEdgeIds: [0, 1], adjacentVertexIds: [1, 4], building: { type: "settlement", playerId: "p1" }, harbor: null },
        { id: 1, x: 1, y: 0, adjacentHexIds: [], adjacentEdgeIds: [0], adjacentVertexIds: [0], building: null, harbor: null },
        { id: 4, x: -1, y: 0, adjacentHexIds: [], adjacentEdgeIds: [1], adjacentVertexIds: [0], building: null, harbor: null },
        { id: 2, x: 5, y: 0, adjacentHexIds: [], adjacentEdgeIds: [2], adjacentVertexIds: [3], building: { type: "settlement", playerId: "p1" }, harbor: null },
        { id: 3, x: 6, y: 0, adjacentHexIds: [], adjacentEdgeIds: [2], adjacentVertexIds: [2], building: null, harbor: null },
      ];
      state.edges = [
        { id: 0, vertexIds: [0, 1], road: { playerId: "p1" } },
        { id: 1, vertexIds: [0, 4], road: null }, // adjacent to Round-1 settlement -> must be rejected
        { id: 2, vertexIds: [2, 3], road: null }, // adjacent to Round-2 settlement -> allowed
      ];

      expect(isValidRoadPlacement(1, state, "p1")).toBe(false);
      expect(isValidRoadPlacement(2, state, "p1")).toBe(true);

      const badRes = applyAction({ type: "PLACE_INITIAL_ROAD", edgeId: 1 }, "p1", state);
      expect(badRes.valid).toBe(false);

      const goodRes = applyAction({ type: "PLACE_INITIAL_ROAD", edgeId: 2 }, "p1", state);
      expect(goodRes.valid).toBe(true);
      if (!goodRes.valid) return;
      expect(goodRes.newState.status).toBe("playing");
      expect(goodRes.newState.phase).toBe("roll");
      expect(
        goodRes.newState.log.some(
          (entry) => entry.playerId === "p1" && entry.text === "placed starting road"
        )
      ).toBe(true);
    });
  });

  // ── 5. DEBUG_ADD_RESOURCES guards ───────────────────────────────────────
  describe("DEBUG_ADD_RESOURCES guards", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    afterEach(() => {
      process.env.NODE_ENV = originalNodeEnv;
    });

    it("rejects in online mode", () => {
      const state = makeBaseState();
      state.settings.gameMode = "online";
      const res = applyAction({ type: "DEBUG_ADD_RESOURCES", resources: { wood: 1 } }, "p1", state);
      expect(res.valid).toBe(false);
    });

    it("rejects in production NODE_ENV", () => {
      process.env.NODE_ENV = "production";
      const state = makeBaseState();
      const res = applyAction({ type: "DEBUG_ADD_RESOURCES", resources: { wood: 1 } }, "p1", state);
      expect(res.valid).toBe(false);
    });
  });

  // ── 6. Immediate win on VP Dev Card draw ────────────────────────────────
  describe("Immediate win on VP Dev Card draw", () => {
    it("finishes game immediately when drawing winning VP card on own turn", () => {
      useGameStore.getState().startLocalGame({
        players: [
          { id: "p1", name: "Alice", color: PLAYER_COLORS[0].hex, isBot: false },
          { id: "p2", name: "Bob", color: PLAYER_COLORS[1].hex, isBot: false },
        ],
        settings: { victoryPoints: 10 },
        randomizeTurnOrder: false,
      });

      const gs = useGameStore.getState().gameState!;
      useGameStore.setState({
        devCardDeckOrder: ["victory_point"],
        gameState: {
          ...gs,
          status: "playing",
          phase: "action",
          currentPlayerId: "p1",
          devCardDeckCount: 1,
          players: gs.players.map((p) =>
            p.id === "p1"
              ? {
                  ...p,
                  settlementsBuilt: 5,
                  citiesBuilt: 2, // 5 + 4 = 9 VP
                  resources: { wood: 0, brick: 0, wool: 1, wheat: 1, ore: 1 },
                }
              : p
          ),
        },
      });

      const res = useGameStore.getState().dispatchAction("p1", { type: "BUY_DEV_CARD" });
      expect(res.valid).toBe(true);
      const after = useGameStore.getState().gameState!;
      expect(after.status).toBe("finished");
      expect(after.winnerId).toBe("p1");
      expect(after.log.some((l) => l.playerId === "p1" && l.text === "won the game!")).toBe(true);
    });

    it("does not trigger win when buying a VP card during special_building", () => {
      useGameStore.getState().startLocalGame({
        players: [
          { id: "p1", name: "Alice", color: PLAYER_COLORS[0].hex, isBot: false },
          { id: "p2", name: "Bob", color: PLAYER_COLORS[1].hex, isBot: false },
          { id: "p3", name: "Carol", color: PLAYER_COLORS[2].hex, isBot: false },
          { id: "p4", name: "Dan", color: PLAYER_COLORS[3].hex, isBot: false },
          { id: "p5", name: "Eve", color: PLAYER_COLORS[4].hex, isBot: false },
        ],
        settings: { expansionMode: "5-6", victoryPoints: 10 },
        randomizeTurnOrder: false,
      });

      const gs = useGameStore.getState().gameState!;
      useGameStore.setState({
        devCardDeckOrder: ["victory_point"],
        gameState: {
          ...gs,
          status: "playing",
          phase: "special_building",
          currentPlayerId: "p1",
          specialBuildPhaseActive: true,
          specialBuildOrder: ["p2", "p3", "p4", "p5"],
          specialBuildIndex: 0,
          devCardDeckCount: 1,
          players: gs.players.map((p) =>
            p.id === "p2"
              ? {
                  ...p,
                  settlementsBuilt: 5,
                  citiesBuilt: 2,
                  resources: { wood: 0, brick: 0, wool: 1, wheat: 1, ore: 1 },
                }
              : p
          ),
        },
      });

      const res = useGameStore.getState().dispatchAction("p2", { type: "BUY_DEV_CARD" });
      expect(res.valid).toBe(true);
      const after = useGameStore.getState().gameState!;
      expect(after.status).toBe("playing");
      expect(after.winnerId).toBeNull();
    });
  });

  // ── 7. Special Building Phase devCardsBoughtThisTurn unlock ─────────────
  describe("PASS_SPECIAL_BUILD dev card unlock", () => {
    it("clears devCardsBoughtThisTurn for the passing player", () => {
      const state = makeBaseState([
        makePlayer({ id: "p1", name: "Alice", isHost: true }),
        makePlayer({ id: "p2", name: "Bob", devCards: ["knight"], devCardsBoughtThisTurn: [0] }),
        makePlayer({ id: "p3", name: "Carol" }),
        makePlayer({ id: "p4", name: "Dan" }),
        makePlayer({ id: "p5", name: "Eve" }),
      ]);
      state.settings.expansionMode = "5-6";
      state.phase = "special_building";
      state.specialBuildPhaseActive = true;
      state.specialBuildOrder = ["p2", "p3", "p4", "p5"];
      state.specialBuildIndex = 0;

      const res = applyAction({ type: "PASS_SPECIAL_BUILD" }, "p2", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.players.find((p) => p.id === "p2")!.devCardsBoughtThisTurn).toEqual([]);
    });
  });

  // ── 8. Road Building freeRoadsRemaining cleanup ─────────────────────────
  describe("Road Building freeRoadsRemaining cleanup", () => {
    it("resets freeRoadsRemaining to 0 when hitting 15 roads", () => {
      const state = makeBaseState();
      const { vertices, edges } = makeChain(2);
      vertices[0].building = { type: "settlement", playerId: "p1" };
      state.vertices = vertices;
      state.edges = edges;
      state.players[0].roadsBuilt = 14;
      state.freeRoadsRemaining = 2;

      const res = applyAction({ type: "BUILD_ROAD", edgeId: 0 }, "p1", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.players[0].roadsBuilt).toBe(15);
      expect(res.newState.freeRoadsRemaining).toBe(0);
    });

    it("resets freeRoadsRemaining to 0 when no valid road edges remain", () => {
      const state = makeBaseState();
      const { vertices, edges } = makeChain(1);
      vertices[0].building = { type: "settlement", playerId: "p1" };
      state.vertices = vertices;
      state.edges = edges;
      state.players[0].roadsBuilt = 1;
      state.freeRoadsRemaining = 2;

      const res = applyAction({ type: "BUILD_ROAD", edgeId: 0 }, "p1", state);
      expect(res.valid).toBe(true);
      if (!res.valid) return;
      expect(res.newState.freeRoadsRemaining).toBe(0);
    });
  });

  // ── 9. Clear stale pendingTradeOffer ────────────────────────────────────
  describe("Clearing stale pendingTradeOffer", () => {
    it("clears pendingTradeOffer on END_TURN and ROLL_DICE", () => {
      const state = makeBaseState();
      state.pendingTradeOffer = {
        id: "stale_1",
        fromPlayerId: "p1",
        offer: { wood: 1 },
        request: { ore: 1 },
        rejectedByPlayerIds: [],
      };

      const endRes = applyAction({ type: "END_TURN" }, "p1", state);
      expect(endRes.valid).toBe(true);
      if (endRes.valid) {
        expect(endRes.newState.pendingTradeOffer).toBeNull();
      }

      state.phase = "roll";
      const rollRes = applyAction({ type: "ROLL_DICE" }, "p1", state);
      expect(rollRes.valid).toBe(true);
      if (rollRes.valid) {
        expect(rollRes.newState.pendingTradeOffer).toBeNull();
      }
    });
  });

  // ── 10. Longest Road edge cases ─────────────────────────────────────────
  describe("Longest Road edge cases", () => {
    it("counts a segment bounded by opponent settlements on both ends", () => {
      const { vertices, edges } = makeChain(3);
      for (const e of edges) e.road = { playerId: "p1" };
      vertices[0].building = { type: "settlement", playerId: "p2" };
      vertices[3].building = { type: "settlement", playerId: "p3" };

      expect(calculateLongestRoad("p1", edges, vertices)).toBe(3);
    });

    it("preserves longestRoadLength when a road split leaves a tie with no holder", () => {
      const state = makeBaseState();
      // Build 3 disjoint chains: p1 (len 7), p2 (len 6), p3 (len 6)
      const makeOffsetChain = (startV: number, startE: number, len: number, owner: string) => {
        for (let i = 0; i <= len; i++) {
          state.vertices.push({
            id: startV + i,
            x: startV + i,
            y: 0,
            adjacentHexIds: [],
            adjacentEdgeIds: [],
            adjacentVertexIds: [],
            building: null,
            harbor: null,
          });
        }
        for (let i = 0; i < len; i++) {
          const v1 = startV + i;
          const v2 = startV + i + 1;
          const eId = startE + i;
          state.edges.push({ id: eId, vertexIds: [v1, v2], road: { playerId: owner } });
          state.vertices.find((v) => v.id === v1)!.adjacentEdgeIds.push(eId);
          state.vertices.find((v) => v.id === v2)!.adjacentEdgeIds.push(eId);
        }
      };

      makeOffsetChain(0, 0, 7, "p1");
      makeOffsetChain(20, 20, 6, "p2");
      makeOffsetChain(40, 40, 6, "p3");

      updateLongestRoad(state);
      expect(state.longestRoadPlayerId).toBe("p1");
      expect(state.longestRoadLength).toBe(7);

      // Opponent breaks p1's road in the middle -> p1 drops to 4, p2 & p3 tie at 6
      state.vertices.find((v) => v.id === 3)!.building = { type: "settlement", playerId: "p2" };
      updateLongestRoad(state);

      expect(state.longestRoadPlayerId).toBeNull();
      expect(state.longestRoadLength).toBe(6);
      expect(state.players.every((p) => !p.hasLongestRoad)).toBe(true);
    });
  });

  // ── 11. Multi-player Trade Offer rejection ──────────────────────────────
  describe("Multi-player trade offer rejection", () => {
    it("tracks per-player rejections and clears only when all connected opponents reject", () => {
      const state = makeBaseState([
        makePlayer({ id: "p1", name: "Alice", isHost: true, resources: { wood: 2, brick: 0, wool: 0, wheat: 0, ore: 0 } }),
        makePlayer({ id: "p2", name: "Bob", isConnected: true }),
        makePlayer({ id: "p3", name: "Carol", isConnected: true }),
        makePlayer({ id: "p4", name: "Dan", isConnected: false }), // disconnected
      ]);

      const offerRes = applyAction(
        { type: "OFFER_TRADE", offer: { wood: 1 }, request: { ore: 1 } },
        "p1",
        state
      );
      expect(offerRes.valid).toBe(true);
      if (!offerRes.valid) return;
      const offerId = offerRes.newState.pendingTradeOffer!.id;
      expect(offerRes.newState.pendingTradeOffer!.rejectedByPlayerIds).toEqual([]);

      // p2 rejects -> offer stays open for p3
      const rej1 = applyAction({ type: "REJECT_TRADE", offerId }, "p2", offerRes.newState);
      expect(rej1.valid).toBe(true);
      if (!rej1.valid) return;
      expect(rej1.newState.pendingTradeOffer).not.toBeNull();
      expect(rej1.newState.pendingTradeOffer!.rejectedByPlayerIds).toEqual(["p2"]);

      // Duplicate rejection by p2 fails
      const dup = applyAction({ type: "REJECT_TRADE", offerId }, "p2", rej1.newState);
      expect(dup.valid).toBe(false);

      // p3 rejects -> all connected opponents (p2, p3) rejected; p4 is disconnected -> clears
      const rej2 = applyAction({ type: "REJECT_TRADE", offerId }, "p3", rej1.newState);
      expect(rej2.valid).toBe(true);
      if (!rej2.valid) return;
      expect(rej2.newState.pendingTradeOffer).toBeNull();
    });

    it("pickTradeResponder and chooseBotAction skip bots already in rejectedByPlayerIds", () => {
      const state = makeBaseState([
        makePlayer({ id: "p1", name: "Human", isHost: true, resources: { wood: 5, brick: 0, wool: 0, wheat: 0, ore: 0 } }),
        makePlayer({ id: "b1", name: "Bot 1", isBot: true, botDifficulty: "normal", resources: { wood: 0, brick: 3, wool: 0, wheat: 0, ore: 0 } }),
        makePlayer({ id: "b2", name: "Bot 2", isBot: true, botDifficulty: "normal", resources: { wood: 0, brick: 3, wool: 0, wheat: 0, ore: 0 } }),
      ]);
      state.pendingTradeOffer = {
        id: "t1",
        fromPlayerId: "p1",
        offer: { wood: 1 },
        request: { brick: 3 },
        rejectedByPlayerIds: ["b1"],
      };

      const pick = pickTradeResponder(state, { allowReject: true });
      expect(pick?.botId).toBe("b2");
      expect(pick?.action.type).toBe("REJECT_TRADE");
      expect(chooseBotAction(state, "b1", "normal")).toBeNull();

      state.pendingTradeOffer.rejectedByPlayerIds = ["b1", "b2"];
      expect(pickTradeResponder(state, { allowReject: true })).toBeNull();
    });
  });

  // ── 12. Bank shortage single-player rule ────────────────────────────────
  describe("Bank shortage distribution rule", () => {
    it("gives remaining bank cards to a single needing player with accurate log/lastDistribution", () => {
      const state = makeBaseState();
      state.bank.wood = 2;
      state.hexes = [{ id: 1, q: 0, r: 0, type: "forest", numberToken: 6, hasRobber: false }];
      // p1 has a city (2) and a settlement (1) -> needs 3 wood, bank has 2
      state.vertices = [
        { id: 0, x: 0, y: 0, adjacentHexIds: [1], adjacentEdgeIds: [], adjacentVertexIds: [], building: { type: "city", playerId: "p1" }, harbor: null },
        { id: 1, x: 1, y: 0, adjacentHexIds: [1], adjacentEdgeIds: [], adjacentVertexIds: [], building: { type: "settlement", playerId: "p1" }, harbor: null },
      ];

      distributeResources(6, state);
      expect(state.players[0].resources.wood).toBe(2);
      expect(state.bank.wood).toBe(0);
      expect(state.lastDistribution).not.toBeNull();
      const totalLogged = state.lastDistribution!.resources.reduce((s, r) => s + r.amount, 0);
      expect(totalLogged).toBe(2);
    });

    it("gives nobody the resource when 2+ players need it and bank is short", () => {
      const state = makeBaseState();
      state.bank.wood = 2;
      state.hexes = [{ id: 1, q: 0, r: 0, type: "forest", numberToken: 6, hasRobber: false }];
      state.vertices = [
        { id: 0, x: 0, y: 0, adjacentHexIds: [1], adjacentEdgeIds: [], adjacentVertexIds: [], building: { type: "city", playerId: "p1" }, harbor: null },
        { id: 1, x: 1, y: 0, adjacentHexIds: [1], adjacentEdgeIds: [], adjacentVertexIds: [], building: { type: "settlement", playerId: "p2" }, harbor: null },
      ];

      distributeResources(6, state);
      expect(state.players[0].resources.wood).toBe(0);
      expect(state.players[1].resources.wood).toBe(0);
      expect(state.bank.wood).toBe(2);
      expect(state.lastDistribution).toBeNull();
    });
  });

  // ── 13. Multiplayer reconnect & close race fixes ────────────────────────
  describe("Multiplayer manager edge cases", () => {
    it("sends updated isConnected: true state on guest reconnect", async () => {
      const hub = createMemoryTransportHub();
      const factory: TransportFactory = {
        createHost: () => new MemoryHostTransport(hub),
        createGuest: () => new MemoryGuestTransport(hub),
      };

      let hostState: GameState | null = makeBaseState([
        makePlayer({ id: "h1", name: "Host", isHost: true }),
        makePlayer({ id: "g1", name: "Guest" }),
      ]);
      hostState.roomCode = "REC123";

      const host = new HostRoomManager(
        "broadcast",
        {
          getGameState: () => hostState,
          onPlayerConnectionChange: (playerId, isConnected) => {
            if (!hostState) return;
            const next = JSON.parse(JSON.stringify(hostState)) as GameState;
            const p = next.players.find((pl) => pl.id === playerId);
            if (p) p.isConnected = isConnected;
            hostState = next;
          },
          onGuestAction: (_playerId, _action: GameAction) => ({ valid: true }),
        },
        factory
      );

      await host.start({
        roomCode: "REC123",
        hostId: "h1",
        hostName: "Host",
        settings: hostState.settings,
        previewBoard: generateBoard("base"),
      });

      const g1 = new GuestRoomManager("broadcast", "g1", {}, factory);
      await g1.connect({ roomCode: "REC123", playerName: "Guest" });
      host.setStatus("playing");
      g1.close();
      expect(hostState!.players.find((p) => p.id === "g1")!.isConnected).toBe(false);

      let acceptedState: GameState | null = null;
      const g1Re = new GuestRoomManager(
        "broadcast",
        "g1",
        {
          onAccepted: (msg) => {
            acceptedState = msg.gameState ?? null;
          },
        },
        factory
      );
      await g1Re.connect({ roomCode: "REC123", playerName: "Guest" });
      expect(acceptedState).not.toBeNull();
      expect(acceptedState!.players.find((p) => p.id === "g1")!.isConnected).toBe(true);
      host.close();
    });
  });
});
