import { describe, it, expect, beforeEach } from "vitest";
import { useGameStore, type BotDifficulty } from "@/store/gameStore";
import {
  chooseBotAction,
  chooseDiscardCards,
  evaluateTradeOffer,
  getBestTradeRatio,
  pickTradeResponder,
} from "@/lib/ai/botAgent";
import { chooseRobberTarget, totalCards } from "@/lib/ai/heuristics";
import {
  GameAction,
  GameState,
  PLAYER_COLORS,
  RESOURCE_TYPES,
  ResourceBundle,
  TradeOffer,
} from "@/lib/types";

const MAX_ACTIONS = 2000;
const MAX_TURNS = 400;

function getActiveActorId(state: GameState): string {
  if (state.phase === "discard" && state.pendingDiscarders.length > 0) {
    return state.pendingDiscarders[0];
  }
  if (state.phase === "special_building" && state.specialBuildPhaseActive) {
    return state.specialBuildOrder[state.specialBuildIndex];
  }
  return state.currentPlayerId;
}

function getAdjacentOpponents(
  state: GameState,
  hexId: number,
  actorId: string
): string[] {
  const opps = new Set<string>();
  for (const v of state.vertices) {
    if (v.adjacentHexIds.includes(hexId) && v.building && v.building.playerId !== actorId) {
      opps.add(v.building.playerId);
    }
  }
  return Array.from(opps);
}

function assertActionInvariants(
  state: GameState,
  actorId: string,
  action: GameAction
): void {
  const actor = state.players.find((p) => p.id === actorId);
  expect(actor, `actor ${actorId} must exist`).toBeDefined();

  if (action.type === "DISCARD_CARDS") {
    const handTotal = totalCards(actor!.resources);
    const expectedDiscard = Math.floor(handTotal / 2);
    let actualDiscard = 0;

    for (const [res, amt] of Object.entries(action.cards)) {
      const value = amt ?? 0;
      expect(
        Number.isInteger(value) && value >= 0,
        `discard amount for ${res} must be non-negative integer, got ${value}`
      ).toBe(true);
      expect(
        value <= actor!.resources[res as keyof ResourceBundle],
        `cannot discard more ${res} (${value}) than held (${actor!.resources[res as keyof ResourceBundle]})`
      ).toBe(true);
      actualDiscard += value;
    }

    expect(
      actualDiscard,
      `expected exact discard ${expectedDiscard} from hand ${handTotal}`
    ).toBe(expectedDiscard);
  }

  if (action.type === "MOVE_ROBBER" || action.type === "PLAY_KNIGHT") {
    const adjacentOpponents = getAdjacentOpponents(state, action.hexId, actorId);
    if (adjacentOpponents.length > 0) {
      expect(
        action.stealFromPlayerId,
        `${action.type} on hex ${action.hexId} must set stealFromPlayerId when opponents are adjacent (${adjacentOpponents.join(",")})`
      ).toBeDefined();
      expect(adjacentOpponents).toContain(action.stealFromPlayerId);
    } else {
      expect(action.stealFromPlayerId).toBeUndefined();
    }
  }
}

function runFullBotGame(options: {
  expansionMode: "base" | "5-6";
  difficulties: BotDifficulty[];
  victoryPoints?: number;
  label: string;
}) {
  useGameStore.getState().initLobby();
  const players = options.difficulties.map((diff, i) => ({
    id: `bot_${i + 1}`,
    name: `Bot ${i + 1} (${diff})`,
    color: PLAYER_COLORS[i % PLAYER_COLORS.length].hex,
    isBot: true,
    botDifficulty: diff,
  }));

  const startRes = useGameStore.getState().startLocalGame({
    players,
    settings: {
      expansionMode: options.expansionMode,
      victoryPoints: options.victoryPoints ?? 10,
      gameMode: "solo",
      botSpeedMs: 0,
    },
    randomizeTurnOrder: false,
  });
  expect(startRes.valid, `${options.label}: startLocalGame failed`).toBe(true);

  let actions = 0;
  let turns = 0;
  let sawSpecialBuild = false;
  let sawDiscard = false;
  let sawRobberWithZeroCardOpp = false;
  let sawDevCardBuy = false;
  let sawBankTrade = false;

  while (actions < MAX_ACTIONS && turns < MAX_TURNS) {
    const state = useGameStore.getState().gameState!;
    if (state.status === "finished") break;

    if (state.phase === "special_building") sawSpecialBuild = true;
    if (state.phase === "discard") sawDiscard = true;

    const actorId = getActiveActorId(state);
    const bot = state.players.find((p) => p.id === actorId)!;
    const action = chooseBotAction(state, actorId, bot.botDifficulty);

    expect(
      action,
      `${options.label}: chooseBotAction returned null at action ${actions}, phase=${state.phase}, actor=${actorId}`
    ).not.toBeNull();

    assertActionInvariants(state, actorId, action!);

    if (action!.type === "MOVE_ROBBER" || action!.type === "PLAY_KNIGHT") {
      if (action!.stealFromPlayerId) {
        const victim = state.players.find((p) => p.id === action!.stealFromPlayerId);
        if (victim && totalCards(victim.resources) === 0) {
          sawRobberWithZeroCardOpp = true;
        }
      }
    }
    if (action!.type === "BUY_DEV_CARD") sawDevCardBuy = true;
    if (action!.type === "BANK_TRADE") sawBankTrade = true;

    const dispatchRes = useGameStore.getState().dispatchAction(actorId, action!);
    expect(
      dispatchRes.valid,
      `${options.label}: action ${JSON.stringify(action)} by ${actorId} in phase ${state.phase} rejected: ${
        dispatchRes.valid ? "" : dispatchRes.error
      }`
    ).toBe(true);

    actions += 1;
    if (action!.type === "END_TURN") turns += 1;
  }

  const finalState = useGameStore.getState().gameState!;
  expect(
    finalState.status,
    `${options.label}: game did not finish (actions=${actions}, turns=${turns}, phase=${finalState.phase})`
  ).toBe("finished");
  expect(finalState.winnerId, `${options.label}: winnerId must be set`).not.toBeNull();
  expect(actions).toBeLessThanOrEqual(MAX_ACTIONS);
  expect(turns).toBeLessThanOrEqual(MAX_TURNS);

  return {
    actions,
    turns,
    winnerId: finalState.winnerId!,
    sawSpecialBuild,
    sawDiscard,
    sawRobberWithZeroCardOpp,
    sawDevCardBuy,
    sawBankTrade,
  };
}

function createBaseTestState(): GameState {
  useGameStore.getState().initLobby();
  const res = useGameStore.getState().startLocalGame({
    players: [
      { id: "p1", name: "Bot 1", color: "#ef4444", isBot: true, botDifficulty: "normal" },
      { id: "p2", name: "Human", color: "#3b82f6", isBot: false },
      { id: "p3", name: "Bot 3", color: "#22c55e", isBot: true, botDifficulty: "hard" },
      { id: "p4", name: "Bot 4", color: "#f59e0b", isBot: true, botDifficulty: "easy" },
    ],
    settings: { expansionMode: "base", victoryPoints: 10 },
    randomizeTurnOrder: false,
  });
  expect(res.valid).toBe(true);
  const state = useGameStore.getState().gameState!;
  return {
    ...state,
    status: "playing",
    phase: "action",
    currentPlayerId: "p2",
  };
}

describe("AI Bot Full Game Simulations", () => {
  beforeEach(() => {
    useGameStore.getState().initLobby();
  });

  const baseGames: { label: string; difficulties: BotDifficulty[] }[] = [
    { label: "base-1-mixed", difficulties: ["easy", "normal", "hard", "normal"] },
    { label: "base-2-mixed", difficulties: ["hard", "easy", "normal", "hard"] },
    { label: "base-3-all-normal", difficulties: ["normal", "normal", "normal", "normal"] },
    { label: "base-4-all-hard", difficulties: ["hard", "hard", "hard", "hard"] },
    { label: "base-5-all-easy", difficulties: ["easy", "easy", "easy", "easy"] },
    { label: "base-6-mixed", difficulties: ["normal", "hard", "easy", "hard"] },
  ];

  for (const cfg of baseGames) {
    it(`completes 4-bot ${cfg.label} game validly to victory`, () => {
      const summary = runFullBotGame({
        expansionMode: "base",
        difficulties: cfg.difficulties,
        label: cfg.label,
      });
      expect(summary.winnerId).toMatch(/^bot_\d+$/);
    });
  }

  it("completes 5-bot 5-6 expansion game with special building phase", () => {
    const summary = runFullBotGame({
      expansionMode: "5-6",
      difficulties: ["easy", "normal", "hard", "normal", "hard"],
      label: "expansion-5-6",
    });
    expect(summary.winnerId).toMatch(/^bot_\d+$/);
    expect(summary.sawSpecialBuild).toBe(true);
  });
});

describe("AI Bot Heuristics Unit Tests", () => {
  beforeEach(() => {
    useGameStore.getState().initLobby();
  });

  describe("getBestTradeRatio", () => {
    it("returns 4 with no harbors, 3 with generic harbor, 2 with specific harbor", () => {
      const state = createBaseTestState();
      // Clear all harbors first so test is completely deterministic
      const cleanVertices = state.vertices.map((v) => ({
        ...v,
        building: null,
        harbor: null,
      }));
      const cleanState: GameState = { ...state, vertices: cleanVertices };

      // No harbors -> 4:1 across all resources
      for (const res of RESOURCE_TYPES) {
        expect(getBestTradeRatio(cleanState, "p1", res)).toBe(4);
      }

      // Add a generic 3:1 harbor settlement for p1
      const withGeneric: GameState = {
        ...cleanState,
        vertices: cleanState.vertices.map((v, idx) =>
          idx === 0
            ? {
                ...v,
                building: { type: "settlement", playerId: "p1" },
                harbor: { type: "generic" },
              }
            : v
        ),
      };
      for (const res of RESOURCE_TYPES) {
        expect(getBestTradeRatio(withGeneric, "p1", res)).toBe(3);
      }

      // Add a specific 2:1 ore harbor city for p1 alongside generic 3:1
      const withSpecific: GameState = {
        ...withGeneric,
        vertices: withGeneric.vertices.map((v, idx) =>
          idx === 1
            ? {
                ...v,
                building: { type: "city", playerId: "p1" },
                harbor: { type: "ore" },
              }
            : v
        ),
      };
      expect(getBestTradeRatio(withSpecific, "p1", "ore")).toBe(2);
      expect(getBestTradeRatio(withSpecific, "p1", "wood")).toBe(3);
      expect(getBestTradeRatio(withSpecific, "p1", "brick")).toBe(3);
      expect(getBestTradeRatio(withSpecific, "p1", "wool")).toBe(3);
      expect(getBestTradeRatio(withSpecific, "p1", "wheat")).toBe(3);

      // Opponent p2 still has 4:1
      expect(getBestTradeRatio(withSpecific, "p2", "ore")).toBe(4);
    });
  });

  describe("evaluateTradeOffer", () => {
    it("accepts a favorable trade and rejects a terrible trade", () => {
      const base = createBaseTestState();
      const players = base.players.map((p) => {
        if (p.id === "p1") {
          // Bot has surplus wood, zero ore/wheat
          return {
            ...p,
            resources: { wood: 4, brick: 1, wool: 0, wheat: 0, ore: 0 },
          };
        }
        if (p.id === "p2") {
          return {
            ...p,
            resources: { wood: 3, brick: 3, wool: 3, wheat: 3, ore: 3 },
          };
        }
        return p;
      });
      const state: GameState = { ...base, players };

      // Favorable: p2 offers 1 ore + 1 wheat for 1 of p1's surplus wood
      const favorable: TradeOffer = {
        id: "t_good",
        fromPlayerId: "p2",
        offer: { ore: 1, wheat: 1 },
        request: { wood: 1 },
      };
      expect(evaluateTradeOffer(state, "p1", favorable, "normal")).toBe("accept");
      expect(evaluateTradeOffer(state, "p1", favorable, "hard")).toBe("accept");

      // Terrible: p2 offers 1 wood for 3 cards (ore/wheat/brick)
      const terrible: TradeOffer = {
        id: "t_bad",
        fromPlayerId: "p2",
        offer: { wood: 1 },
        request: { wood: 2, brick: 1 },
      };
      expect(evaluateTradeOffer(state, "p1", terrible, "normal")).toBe("reject");
      expect(evaluateTradeOffer(state, "p1", terrible, "hard")).toBe("reject");

      // Unaffordable request for bot -> must reject
      const cantAfford: TradeOffer = {
        id: "t_unaffordable",
        fromPlayerId: "p2",
        offer: { wood: 2 },
        request: { ore: 1 },
      };
      expect(evaluateTradeOffer(state, "p1", cantAfford, "easy")).toBe("reject");

      // Unaffordable offer from offeror -> must reject
      const offerorPoor: TradeOffer = {
        id: "t_offeror_poor",
        fromPlayerId: "p2",
        offer: { ore: 10 },
        request: { wood: 1 },
      };
      expect(evaluateTradeOffer(state, "p1", offerorPoor, "easy")).toBe("reject");

      // Self-offer -> must reject
      const selfOffer: TradeOffer = {
        id: "t_self",
        fromPlayerId: "p1",
        offer: { wood: 2 },
        request: { wood: 1 },
      };
      expect(evaluateTradeOffer(state, "p1", selfOffer, "normal")).toBe("reject");
    });

    it("pickTradeResponder respects allowReject=false in multi-human games", () => {
      const base = createBaseTestState();
      const players = base.players.map((p) =>
        p.id === "p2"
          ? { ...p, resources: { wood: 5, brick: 0, wool: 0, wheat: 0, ore: 0 } }
          : { ...p, resources: { wood: 0, brick: 3, wool: 0, wheat: 0, ore: 0 } }
      );
      const awfulOffer: TradeOffer = {
        id: "t_awful",
        fromPlayerId: "p2",
        offer: { wood: 1 },
        request: { brick: 3 },
      };
      const state: GameState = { ...base, players, pendingTradeOffer: awfulOffer };

      expect(pickTradeResponder(state, { allowReject: false })).toBeNull();

      const rejectPick = pickTradeResponder(state, { allowReject: true });
      expect(rejectPick).not.toBeNull();
      expect(rejectPick!.action.type).toBe("REJECT_TRADE");
    });

    it("hard bot refuses equal trade helping near-winning opponent", () => {
      const base = createBaseTestState();
      const players = base.players.map((p) => {
        if (p.id === "p2") {
          // Near victory (8 VP visible: 4 cities)
          return {
            ...p,
            citiesBuilt: 4,
            resources: { wood: 2, brick: 2, wool: 2, wheat: 2, ore: 2 },
          };
        }
        if (p.id === "p3") {
          return {
            ...p,
            resources: { wood: 2, brick: 2, wool: 2, wheat: 2, ore: 2 },
          };
        }
        return p;
      });
      const evenOffer: TradeOffer = {
        id: "t_even",
        fromPlayerId: "p2",
        offer: { wheat: 1 },
        request: { wood: 1 },
      };
      const state: GameState = { ...base, players };
      expect(evaluateTradeOffer(state, "p3", evenOffer, "hard")).toBe("reject");
    });
  });

  describe("chooseDiscardCards", () => {
    it("always discards exact non-negative half within player hand", () => {
      const base = createBaseTestState();
      const p = base.players[0];

      for (const hand of [
        { wood: 8, brick: 0, wool: 0, wheat: 0, ore: 0 },
        { wood: 2, brick: 2, wool: 2, wheat: 2, ore: 1 }, // 9 -> discard 4
        { wood: 5, brick: 3, wool: 2, wheat: 2, ore: 1 }, // 13 -> discard 6
      ]) {
        const testPlayer = { ...p, resources: hand };
        for (const diff of ["easy", "normal", "hard"] as BotDifficulty[]) {
          const discard = chooseDiscardCards(testPlayer, diff);
          const expected = Math.floor(totalCards(hand) / 2);
          let sum = 0;
          for (const res of RESOURCE_TYPES) {
            const amt = discard[res] ?? 0;
            expect(Number.isInteger(amt) && amt >= 0).toBe(true);
            expect(amt).toBeLessThanOrEqual(hand[res]);
            sum += amt;
          }
          expect(sum).toBe(expected);
        }
      }
    });
  });

  describe("chooseRobberTarget", () => {
    it("always sets stealFromPlayerId when only 0-card opponent is adjacent", () => {
      const base = createBaseTestState();
      const nonDesertHex = base.hexes.find((h) => h.type !== "desert" && !h.hasRobber)!;
      const targetVertex = base.vertices.find((v) =>
        v.adjacentHexIds.includes(nonDesertHex.id)
      )!;

      // Put 0-card opponent p2 on targetVertex; clear all other buildings
      const vertices = base.vertices.map((v) =>
        v.id === targetVertex.id
          ? { ...v, building: { type: "settlement" as const, playerId: "p2" } }
          : { ...v, building: null }
      );
      const players = base.players.map((p) => ({
        ...p,
        resources: { wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 },
      }));

      const state: GameState = { ...base, vertices, players };
      const target = chooseRobberTarget(state, "p1", "normal");

      expect(targetVertex.adjacentHexIds).toContain(target.hexId);
      expect(target.stealFromPlayerId).toBe("p2");
    });
  });
});
