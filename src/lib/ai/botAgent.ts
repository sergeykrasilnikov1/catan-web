import { GameAction, GameState, Player, ResourceType } from "@/lib/types";
import {
  canAfford,
  isValidRoadPlacement,
} from "@/lib/game-logic/validation";
import type { BotDifficulty } from "@/store/gameStore";
import {
  BUILD_COSTS,
  chooseDiscardCards,
  chooseMonopolyResource,
  chooseRobberTarget,
  chooseYearOfPlentyResources,
  evaluateTradeOffer,
  findBeneficialBankTrade,
  getBestTradeRatio,
  getValidCityVertices,
  getValidRoadEdges,
  getValidSettlementVertices,
  numberPips,
  scoreRoadEdge,
  scoreSettlementVertex,
  shouldPlayKnight,
} from "./heuristics";

export { getBestTradeRatio, evaluateTradeOffer, chooseDiscardCards };

/** Check whether a bot has a playable dev card of `cardType` (not bought this turn). */
function hasPlayableDevCard(
  player: Player,
  cardType: Player["devCards"][number]
): boolean {
  if (player.devCardPlayedThisTurn) return false;
  return player.devCards.some(
    (c, idx) => c === cardType && !player.devCardsBoughtThisTurn.includes(idx)
  );
}

/**
 * During `pendingTradeOffer` from another player (in `action` phase), choose
 * which bot should act as the single responder so bots don't collide or spam
 * rejections.
 *
 * - Prefers a bot that would `ACCEPT_TRADE` (in turn order).
 * - Otherwise picks the first eligible bot in turn order to `REJECT_TRADE` —
 *   UNLESS `allowReject` is false (e.g. multi-human hotseat where another human
 *   might still want to accept).
 */
export function pickTradeResponder(
  state: GameState,
  options?: { allowReject?: boolean }
): { botId: string; action: Extract<GameAction, { type: "ACCEPT_TRADE" | "REJECT_TRADE" }> } | null {
  const offer = state.pendingTradeOffer;
  if (!offer || state.phase !== "action") return null;
  if (state.status !== "playing") return null;

  const allowReject = options?.allowReject ?? true;
  const rejectedIds = new Set(offer.rejectedByPlayerIds ?? []);
  const eligibleBots = state.turnOrder
    .map((id) => state.players.find((p) => p.id === id))
    .filter(
      (p): p is Player =>
        !!p &&
        !!p.isBot &&
        p.id !== offer.fromPlayerId &&
        p.isConnected !== false &&
        !rejectedIds.has(p.id)
    );

  if (eligibleBots.length === 0) return null;

  for (const bot of eligibleBots) {
    const decision = evaluateTradeOffer(
      state,
      bot.id,
      offer,
      bot.botDifficulty ?? "normal"
    );
    if (decision === "accept") {
      return {
        botId: bot.id,
        action: { type: "ACCEPT_TRADE", offerId: offer.id },
      };
    }
  }

  if (!allowReject) return null;

  return {
    botId: eligibleBots[0].id,
    action: { type: "REJECT_TRADE", offerId: offer.id },
  };
}

function pickBestRoadEdge(
  state: GameState,
  edges: number[],
  botId: string,
  difficulty: BotDifficulty
): number {
  let bestEdge = edges[0];
  let bestScore = -Infinity;
  for (const edgeId of edges) {
    const { score } = scoreRoadEdge(state, edgeId, botId, difficulty);
    if (score > bestScore) {
      bestScore = score;
      bestEdge = edgeId;
    }
  }
  return bestEdge;
}

function pickBestInitialRoad(
  state: GameState,
  botId: string,
  difficulty: BotDifficulty
): number | null {
  const validEdges = getValidRoadEdges(state, botId);
  if (validEdges.length === 0) return null;

  // Prefer edges adjacent to the just-placed settlement (a settlement with no own adjacent roads yet).
  const unroadedSettlement = state.vertices.find((v) => {
    if (v.building?.playerId !== botId) return false;
    return !v.adjacentEdgeIds.some((eId) => {
      const e = state.edges.find((x) => x.id === eId);
      return e?.road?.playerId === botId;
    });
  });

  if (unroadedSettlement) {
    const adjValid = unroadedSettlement.adjacentEdgeIds.filter((eId) =>
      isValidRoadPlacement(eId, state, botId)
    );
    if (adjValid.length > 0) {
      return pickBestRoadEdge(state, adjValid, botId, difficulty);
    }
  }

  return pickBestRoadEdge(state, validEdges, botId, difficulty);
}

function pickBestCityVertex(
  state: GameState,
  vertices: number[],
  difficulty: BotDifficulty
): number {
  let bestV = vertices[0];
  let bestScore = -Infinity;
  for (const vId of vertices) {
    const v = state.vertices.find((x) => x.id === vId)!;
    let pips = 0;
    let oreWheatPips = 0;
    for (const hId of v.adjacentHexIds) {
      const h = state.hexes.find((x) => x.id === hId);
      if (!h || h.type === "desert") continue;
      const p = numberPips(h.numberToken);
      pips += p;
      if (h.type === "mountain" || h.type === "field") {
        oreWheatPips += p;
      }
    }
    let score = pips * 2 + (difficulty === "hard" ? oreWheatPips * 0.6 : 0);
    if (difficulty === "easy") {
      score += (Math.random() - 0.5) * 4;
    }
    if (score > bestScore) {
      bestScore = score;
      bestV = vId;
    }
  }
  return bestV;
}

function chooseBuildOrPassAction(
  state: GameState,
  bot: Player,
  difficulty: BotDifficulty,
  isSpecialBuild: boolean
): GameAction {
  const passAction: GameAction = isSpecialBuild
    ? { type: "PASS_SPECIAL_BUILD" }
    : { type: "END_TURN" };

  // 0. Finish any free roads from Road Building immediately (guards against roadsBuilt === 14 edge case)
  if (state.freeRoadsRemaining > 0) {
    if (bot.roadsBuilt < 15) {
      const freeEdges = getValidRoadEdges(state, bot.id);
      if (freeEdges.length > 0) {
        return {
          type: "BUILD_ROAD",
          edgeId: pickBestRoadEdge(state, freeEdges, bot.id, difficulty),
        };
      }
    }
    // If no legal free road can be placed, fall through so END_TURN clears freeRoadsRemaining
  }

  // 1-2. Dev card plays (only in regular `action` phase, never `special_building`)
  if (!isSpecialBuild && !bot.devCardPlayedThisTurn) {
    // 1. Play Knight
    if (hasPlayableDevCard(bot, "knight") && shouldPlayKnight(state, bot, difficulty)) {
      const target = chooseRobberTarget(state, bot.id, difficulty);
      return {
        type: "PLAY_KNIGHT",
        hexId: target.hexId,
        ...(target.stealFromPlayerId
          ? { stealFromPlayerId: target.stealFromPlayerId }
          : {}),
      };
    }

    // 2a. Play Road Building if road space exists
    if (hasPlayableDevCard(bot, "road_building") && bot.roadsBuilt < 15) {
      const edges = getValidRoadEdges(state, bot.id);
      if (edges.length > 0) {
        return { type: "PLAY_ROAD_BUILDING" };
      }
    }

    // 2b. Play Year of Plenty when it completes a build target
    if (hasPlayableDevCard(bot, "year_of_plenty")) {
      const yopRes = chooseYearOfPlentyResources(state, bot, difficulty);
      if (yopRes) {
        return { type: "PLAY_YEAR_OF_PLENTY", resources: yopRes };
      }
    }

    // 2c. Play Monopoly on scarce/high-demand resource estimated from public bank
    if (hasPlayableDevCard(bot, "monopoly")) {
      const monoRes: ResourceType | null = chooseMonopolyResource(
        state,
        bot,
        difficulty
      );
      if (monoRes) {
        return { type: "PLAY_MONOPOLY", resource: monoRes };
      }
    }
  }

  // 3. Build City
  if (bot.citiesBuilt < 4 && canAfford(BUILD_COSTS.city, bot)) {
    const cityVertices = getValidCityVertices(state, bot.id);
    if (cityVertices.length > 0) {
      return {
        type: "BUILD_CITY",
        vertexId: pickBestCityVertex(state, cityVertices, difficulty),
      };
    }
  }

  // 4. Build Settlement
  if (bot.settlementsBuilt < 5 && canAfford(BUILD_COSTS.settlement, bot)) {
    const settleVertices = getValidSettlementVertices(state, bot.id);
    if (settleVertices.length > 0) {
      let bestV = settleVertices[0];
      let bestScore = -Infinity;
      for (const vId of settleVertices) {
        const s = scoreSettlementVertex(state, vId, bot.id, difficulty, false);
        if (s > bestScore) {
          bestScore = s;
          bestV = vId;
        }
      }
      return { type: "BUILD_SETTLEMENT", vertexId: bestV };
    }
  }

  // Check if bot is very close to a City or Settlement (so we avoid blowing wheat/wood/brick prematurely)
  const validSettleCount =
    bot.settlementsBuilt < 5
      ? getValidSettlementVertices(state, bot.id).length
      : 0;
  const closeToCity =
    bot.citiesBuilt < 4 &&
    getValidCityVertices(state, bot.id).length > 0 &&
    bot.resources.ore >= 2 &&
    bot.resources.wheat >= 1;
  const closeToSettlement =
    validSettleCount > 0 &&
    bot.resources.wood >= 1 &&
    bot.resources.brick >= 1 &&
    (bot.resources.wool >= 1 || bot.resources.wheat >= 1);

  // 5. Build Road (if it opens a settlement spot or advances Longest Road)
  if (bot.roadsBuilt < 15 && canAfford(BUILD_COSTS.road, bot)) {
    const roadEdges = getValidRoadEdges(state, bot.id);
    if (roadEdges.length > 0 && !closeToSettlement) {
      let bestEdge: number | null = null;
      let bestScore = -Infinity;
      let bestUseful = false;
      for (const eId of roadEdges) {
        const evalResult = scoreRoadEdge(state, eId, bot.id, difficulty);
        const useful =
          evalResult.opensSettlement || evalResult.advancesLongestRoad;
        if (useful && evalResult.score > bestScore) {
          bestScore = evalResult.score;
          bestEdge = eId;
          bestUseful = true;
        }
      }
      if (bestEdge !== null && bestUseful) {
        // Avoid building unnecessary roads while we already have plenty of open settlement spots
        // unless we're contending for Longest Road or have extra wood/brick
        const shouldBuildRoad =
          validSettleCount < 2 ||
          bot.resources.wood >= 2 ||
          bot.resources.brick >= 2 ||
          bestScore >= 10 ||
          difficulty === "easy";
        if (shouldBuildRoad) {
          return { type: "BUILD_ROAD", edgeId: bestEdge };
        }
      }
    }
  }

  // 6. Buy Dev Card
  if (state.devCardDeckCount > 0 && canAfford(BUILD_COSTS.dev_card, bot)) {
    const hurtsCity = closeToCity && bot.resources.ore < 4 && bot.resources.wheat < 3;
    const hurtsSettlement =
      closeToSettlement && bot.resources.wool < 2 && bot.resources.wheat < 2;
    if (!hurtsCity && !hurtsSettlement) {
      return { type: "BUY_DEV_CARD" };
    }
  }

  // 7. Maritime / Harbor BANK_TRADE (only during `action`, never `special_building`)
  if (!isSpecialBuild) {
    const bankTrade = findBeneficialBankTrade(state, bot, difficulty);
    if (bankTrade) {
      return bankTrade;
    }
  }

  // 8. End Turn / Pass Special Build
  return passAction;
}

/**
 * Pure decision function returning the next legal `GameAction` for `botId`,
 * or `null` if it is not the bot's turn to act.
 */
export function chooseBotAction(
  state: GameState,
  botId: string,
  difficulty?: BotDifficulty
): GameAction | null {
  if (state.status !== "playing" && state.status !== "initial_placement") {
    return null;
  }

  const bot = state.players.find((p) => p.id === botId);
  if (!bot) return null;

  const effectiveDifficulty: BotDifficulty =
    difficulty ?? bot.botDifficulty ?? "normal";

  // Simultaneous discard phase bypasses turn order
  if (state.phase === "discard") {
    if (!state.pendingDiscarders.includes(botId)) return null;
    const cards = chooseDiscardCards(bot, effectiveDifficulty);
    return { type: "DISCARD_CARDS", cards };
  }

  // Pending trade offer from another player (allowed only in `action` phase)
  if (
    state.phase === "action" &&
    state.pendingTradeOffer &&
    state.pendingTradeOffer.fromPlayerId !== botId &&
    !(state.pendingTradeOffer.rejectedByPlayerIds ?? []).includes(botId)
  ) {
    const decision = evaluateTradeOffer(
      state,
      botId,
      state.pendingTradeOffer,
      effectiveDifficulty
    );
    return decision === "accept"
      ? { type: "ACCEPT_TRADE", offerId: state.pendingTradeOffer.id }
      : { type: "REJECT_TRADE", offerId: state.pendingTradeOffer.id };
  }

  // Special building phase checks `specialBuildOrder[specialBuildIndex]`
  if (state.phase === "special_building") {
    if (
      !state.specialBuildPhaseActive ||
      state.specialBuildOrder[state.specialBuildIndex] !== botId
    ) {
      return null;
    }
    return chooseBuildOrPassAction(state, bot, effectiveDifficulty, true);
  }

  // All remaining phases require it to be `botId`'s turn
  if (state.currentPlayerId !== botId) {
    return null;
  }

  switch (state.phase) {
    case "initial_settlement": {
      const validVertices = getValidSettlementVertices(state, botId);
      if (validVertices.length === 0) return null;
      let bestV = validVertices[0];
      let bestScore = -Infinity;
      for (const vId of validVertices) {
        const s = scoreSettlementVertex(
          state,
          vId,
          botId,
          effectiveDifficulty,
          true
        );
        if (s > bestScore) {
          bestScore = s;
          bestV = vId;
        }
      }
      return { type: "PLACE_INITIAL_SETTLEMENT", vertexId: bestV };
    }

    case "initial_road": {
      const edgeId = pickBestInitialRoad(state, botId, effectiveDifficulty);
      if (edgeId === null) return null;
      return { type: "PLACE_INITIAL_ROAD", edgeId };
    }

    case "roll": {
      // Roll dice first; knights can still be played during `action` phase after seeing the roll.
      return { type: "ROLL_DICE" };
    }

    case "move_robber": {
      const target = chooseRobberTarget(state, botId, effectiveDifficulty);
      return {
        type: "MOVE_ROBBER",
        hexId: target.hexId,
        ...(target.stealFromPlayerId
          ? { stealFromPlayerId: target.stealFromPlayerId }
          : {}),
      };
    }

    case "action": {
      return chooseBuildOrPassAction(state, bot, effectiveDifficulty, false);
    }

    default:
      return null;
  }
}
