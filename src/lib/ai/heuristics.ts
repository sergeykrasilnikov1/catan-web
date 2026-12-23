import {
  GameAction,
  GameState,
  HexType,
  Player,
  RESOURCE_TYPES,
  ResourceBundle,
  ResourceInput,
  ResourceType,
  TradeOffer,
  Vertex,
  getExpansionConfig,
} from "@/lib/types";
import { getHarborRates } from "@/lib/game-logic/resources";
import {
  canAfford,
  isValidCityPlacement,
  isValidRoadPlacement,
  isValidRobberPlacement,
  isValidSettlementPlacement,
} from "@/lib/game-logic/validation";
import { calculateLongestRoad } from "@/lib/game-logic/roads";
import type { BotDifficulty } from "@/store/gameStore";

export const HEX_RESOURCE_MAP: Record<HexType, ResourceType | null> = {
  forest: "wood",
  hill: "brick",
  pasture: "wool",
  field: "wheat",
  mountain: "ore",
  desert: null,
};

export const BUILD_COSTS = {
  road: { wood: 1, brick: 1 } as ResourceInput,
  settlement: { wood: 1, brick: 1, wool: 1, wheat: 1 } as ResourceInput,
  city: { wheat: 2, ore: 3 } as ResourceInput,
  dev_card: { wool: 1, wheat: 1, ore: 1 } as ResourceInput,
};

/** Probability pips for a Catan number token (6/8 = 5, 5/9 = 4, 4/10 = 3, 3/11 = 2, 2/12 = 1). */
export function numberPips(token: number | null): number {
  if (token === null) return 0;
  const distance = Math.abs(7 - token);
  if (distance === 0 || distance > 5) return 0;
  return 6 - distance;
}

export function totalCards(bundle: ResourceBundle | ResourceInput): number {
  let sum = 0;
  for (const res of RESOURCE_TYPES) {
    sum += Math.max(0, bundle[res] ?? 0);
  }
  return sum;
}

/**
 * Exact maritime/harbor trade ratio for a player and resource (2, 3, or 4).
 * Delegates to the engine's `getHarborRates` so AI and rules stay consistent.
 */
export function getBestTradeRatio(
  state: GameState,
  playerId: string,
  resource: ResourceType
): 2 | 3 | 4 {
  const rates = getHarborRates(playerId, state.vertices);
  const rate = rates[resource];
  if (rate === 2 || rate === 3) return rate;
  return 4;
}

/** Publicly visible VP (excludes hidden opponent VP dev cards). */
export function estimatePublicVP(player: Player, state?: GameState): number {
  let vp = player.settlementsBuilt + player.citiesBuilt * 2;
  if (player.hasLongestRoad) vp += 2;
  if (player.hasLargestArmy) vp += 2;
  if (state && state.currentPlayerId === player.id) {
    // Own turn info not needed for opponents; kept public-only for fairness
  }
  return vp;
}

export function getPlayerProductionPips(
  state: GameState,
  playerId: string
): Record<ResourceType, number> {
  const pips: Record<ResourceType, number> = {
    wood: 0,
    brick: 0,
    wool: 0,
    wheat: 0,
    ore: 0,
  };
  for (const v of state.vertices) {
    if (v.building?.playerId !== playerId) continue;
    const mult = v.building.type === "city" ? 2 : 1;
    for (const hexId of v.adjacentHexIds) {
      const hex = state.hexes.find((h) => h.id === hexId);
      if (!hex || hex.type === "desert") continue;
      const res = HEX_RESOURCE_MAP[hex.type];
      if (!res) continue;
      pips[res] += numberPips(hex.numberToken) * mult;
    }
  }
  return pips;
}

export function getPlayerOwnedHarbors(
  state: GameState,
  playerId: string
): Set<ResourceType | "generic"> {
  const harbors = new Set<ResourceType | "generic">();
  for (const v of state.vertices) {
    if (v.building?.playerId === playerId && v.harbor) {
      harbors.add(v.harbor.type);
    }
  }
  return harbors;
}

export function getOpponentsByThreat(
  state: GameState,
  botId: string
): Player[] {
  return state.players
    .filter((p) => p.id !== botId)
    .sort((a, b) => {
      const vpDiff = estimatePublicVP(b, state) - estimatePublicVP(a, state);
      if (vpDiff !== 0) return vpDiff;
      return totalCards(b.resources) - totalCards(a.resources);
    });
}

function getVertexHexResources(
  state: GameState,
  vertex: Vertex
): { resource: ResourceType; pips: number; hexId: number }[] {
  const list: { resource: ResourceType; pips: number; hexId: number }[] = [];
  for (const hexId of vertex.adjacentHexIds) {
    const hex = state.hexes.find((h) => h.id === hexId);
    if (!hex || hex.type === "desert") continue;
    const resource = HEX_RESOURCE_MAP[hex.type];
    if (!resource) continue;
    list.push({ resource, pips: numberPips(hex.numberToken), hexId: hex.id });
  }
  return list;
}

/** Deterministic-friendly slight jitter for `easy` difficulty. */
function easyJitter(magnitude: number): number {
  return (Math.random() - 0.5) * magnitude;
}

/** Score a vertex for initial settlement or mid-game settlement placement. */
export function scoreSettlementVertex(
  state: GameState,
  vertexId: number,
  botId: string,
  difficulty: BotDifficulty,
  isInitial: boolean
): number {
  const vertex = state.vertices.find((v) => v.id === vertexId);
  if (!vertex) return -Infinity;

  const existingPips = getPlayerProductionPips(state, botId);
  const ownedHarbors = getPlayerOwnedHarbors(state, botId);
  const hexEntries = getVertexHexResources(state, vertex);

  let score = 0;

  // Base pip sum
  const pipSum = hexEntries.reduce((sum, e) => sum + e.pips, 0);
  score += pipSum * 2.2;

  // Resource diversity across this vertex + existing settlements
  const localResources = new Set(hexEntries.map((e) => e.resource));
  score += localResources.size * 1.6;

  let newDistinct = 0;
  for (const res of localResources) {
    if (existingPips[res] === 0) {
      newDistinct += 1;
      score += isInitial ? 2.8 : 2.2;
    } else {
      // Diminishing return slightly so we don't stack only one resource
      score += Math.max(0, 1.0 - existingPips[res] * 0.08);
    }
  }

  // Early game synergy: brick+wood (expansion) & wheat+ore (cities/dev cards)
  if (isInitial) {
    const hasWood = existingPips.wood > 0 || localResources.has("wood");
    const hasBrick = existingPips.brick > 0 || localResources.has("brick");
    const hasWheat = existingPips.wheat > 0 || localResources.has("wheat");
    const hasOre = existingPips.ore > 0 || localResources.has("ore");
    const hasWool = existingPips.wool > 0 || localResources.has("wool");

    if (hasWood && hasBrick) score += 2.6;
    if (hasWheat && hasOre) score += 2.2;
    if (hasWood && hasBrick && hasWool && hasWheat) score += 1.8;

    // Slight bonus for getting a starting resource that pairs with existing
    const allCovered =
      (hasWood ? 1 : 0) +
      (hasBrick ? 1 : 0) +
      (hasWool ? 1 : 0) +
      (hasWheat ? 1 : 0) +
      (hasOre ? 1 : 0);
    if (allCovered === 5) score += 2.5;
  }

  // Avoid desert adjacency slightly if low pip sum
  if (hexEntries.length < 3 && !vertex.harbor) {
    score -= 0.4;
  }

  // Harbor synergy
  if (vertex.harbor && !ownedHarbors.has(vertex.harbor.type)) {
    if (vertex.harbor.type === "generic") {
      score += isInitial ? 1.5 : 2.6;
    } else {
      const hRes = vertex.harbor.type;
      const combinedPips =
        existingPips[hRes] +
        hexEntries
          .filter((e) => e.resource === hRes)
          .reduce((sum, e) => sum + e.pips, 0);
      if (combinedPips >= 4) {
        score += 3.2;
      } else if (combinedPips >= 2) {
        score += 1.8;
      } else {
        score += 0.6;
      }
    }
  }

  // Prefer vertices with more open neighbor expansion directions (distance-2 reachable)
  let openDistance2 = 0;
  for (const adjId of vertex.adjacentVertexIds) {
    const adj = state.vertices.find((v) => v.id === adjId);
    if (!adj) continue;
    for (const d2Id of adj.adjacentVertexIds) {
      if (d2Id === vertexId) continue;
      const d2 = state.vertices.find((v) => v.id === d2Id);
      if (!d2 || d2.building) continue;
      const blocked = d2.adjacentVertexIds.some((nId) => {
        const n = state.vertices.find((v) => v.id === nId);
        return n?.building !== null;
      });
      if (!blocked) openDistance2 += 1;
    }
  }
  score += Math.min(openDistance2, 4) * 0.35;

  // Hard difficulty: bonus for blocking high-pip hexes opponents are adjacent to or competing over
  if (difficulty === "hard" && isInitial) {
    const hexIds = new Set(hexEntries.map((e) => e.hexId));
    let opponentSharedPips = 0;
    for (const v of state.vertices) {
      if (!v.building || v.building.playerId === botId) continue;
      for (const hId of v.adjacentHexIds) {
        if (hexIds.has(hId)) {
          const hex = state.hexes.find((h) => h.id === hId);
          opponentSharedPips += numberPips(hex?.numberToken ?? null);
        }
      }
    }
    // Slight blocking edge on contested prime spots, plus penalize letting opponents claim high-pip hubs
    score += Math.min(opponentSharedPips * 0.12, 1.5);
    if (newDistinct >= 2 && pipSum >= 10) score += 1.2;
  }

  if (difficulty === "easy") {
    score += easyJitter(6.0);
  }

  return score;
}

/**
 * Check whether placing a settlement on `vertexId` would satisfy the distance rule
 * (ignoring road connectivity, for lookahead road scoring).
 */
function canEverSettleAt(state: GameState, vertexId: number): boolean {
  const v = state.vertices.find((x) => x.id === vertexId);
  if (!v || v.building) return false;
  return !v.adjacentVertexIds.some((adjId) => {
    const adj = state.vertices.find((x) => x.id === adjId);
    return adj?.building !== null;
  });
}

function scoreTargetVertexPotential(
  state: GameState,
  vertex: Vertex,
  botId: string
): number {
  const hexEntries = getVertexHexResources(state, vertex);
  let value = hexEntries.reduce((s, e) => s + e.pips, 0);
  const ownedHarbors = getPlayerOwnedHarbors(state, botId);
  if (vertex.harbor && !ownedHarbors.has(vertex.harbor.type)) {
    value += vertex.harbor.type === "generic" ? 3.5 : 3.0;
  }
  return value;
}

/** Score a candidate road edge (used for both initial placement and expansion). */
export function scoreRoadEdge(
  state: GameState,
  edgeId: number,
  botId: string,
  difficulty: BotDifficulty
): { score: number; opensSettlement: boolean; advancesLongestRoad: boolean } {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge) {
    return { score: -Infinity, opensSettlement: false, advancesLongestRoad: false };
  }

  const [v1, v2] = edge.vertexIds.map(
    (id) => state.vertices.find((v) => v.id === id)!
  );

  // Pick the outward endpoint (the one that isn't already our building)
  const candidates: Vertex[] = [];
  if (v1.building?.playerId !== botId) candidates.push(v1);
  if (v2.building?.playerId !== botId) candidates.push(v2);

  let score = 0;
  let opensSettlement = false;

  for (const outV of candidates) {
    if (canEverSettleAt(state, outV.id)) {
      opensSettlement = true;
      score += 5 + scoreTargetVertexPotential(state, outV, botId) * 0.9;
    } else {
      // Look 1 step further from outV
      let bestNext = 0;
      for (const adjId of outV.adjacentVertexIds) {
        const adj = state.vertices.find((x) => x.id === adjId);
        if (!adj || adj.id === v1.id || adj.id === v2.id) continue;
        if (canEverSettleAt(state, adj.id)) {
          bestNext = Math.max(
            bestNext,
            scoreTargetVertexPotential(state, adj, botId)
          );
        }
      }
      if (bestNext > 0) {
        score += 2.5 + bestNext * 0.55;
      }
    }
    if (outV.harbor) {
      score += 2.0;
    }
  }

  // Check if this road extends longest road
  const beforeLen = calculateLongestRoad(botId, state.edges, state.vertices);
  const simulatedEdges = state.edges.map((e) =>
    e.id === edgeId ? { ...e, road: { playerId: botId } } : e
  );
  const afterLen = calculateLongestRoad(botId, simulatedEdges, state.vertices);
  const advancesLongestRoad = afterLen > beforeLen;

  if (advancesLongestRoad) {
    score += 1.5;
    if (afterLen >= 5 && afterLen > state.longestRoadLength) {
      // Immediately claims or steals Longest Road (+2 VP)!
      score += difficulty === "hard" ? 12 : 9;
    } else if (afterLen >= 4 && state.longestRoadPlayerId !== botId) {
      score += 3.0;
    }
  }

  // Slight bias toward center (higher adjacent hex count on outward vertex)
  const centerBonus = Math.max(
    ...candidates.map((v) => v.adjacentHexIds.length),
    0
  );
  score += centerBonus * 0.25;

  if (difficulty === "easy") {
    score += easyJitter(4.5);
  }

  return { score, opensSettlement, advancesLongestRoad };
}

/**
 * Choose the best robber target hex and mandatory steal victim.
 * ALWAYS returns `stealFromPlayerId` when ANY opponent has a building adjacent
 * to the target hex, even if that opponent holds 0 cards (engine requirement).
 */
export function chooseRobberTarget(
  state: GameState,
  botId: string,
  difficulty: BotDifficulty
): { hexId: number; stealFromPlayerId?: string } {
  const validHexes = state.hexes.filter((h) => isValidRobberPlacement(h.id, state));
  if (validHexes.length === 0) {
    return { hexId: 0 };
  }

  const threats = getOpponentsByThreat(state, botId);
  const threatRank = new Map<string, number>();
  threats.forEach((p, idx) => threatRank.set(p.id, threats.length - idx));

  const targetVp = state.settings.victoryPoints || 10;

  let bestHexId = validHexes[0].id;
  let bestScore = -Infinity;
  let bestVictim: string | undefined;

  for (const hex of validHexes) {
    const pips = numberPips(hex.numberToken);
    const adjBuildings = state.vertices.filter(
      (v) => v.adjacentHexIds.includes(hex.id) && v.building
    );

    let ownImpact = 0;
    const opponentIds = new Set<string>();
    let opponentImpact = 0;

    for (const v of adjBuildings) {
      const b = v.building!;
      const weight = b.type === "city" ? 2 : 1;
      if (b.playerId === botId) {
        ownImpact += weight * (pips + 1);
      } else {
        opponentIds.add(b.playerId);
        const opp = state.players.find((p) => p.id === b.playerId);
        const oppVp = opp ? estimatePublicVP(opp, state) : 0;
        const leaderMult =
          opp && threats[0]?.id === opp.id
            ? difficulty === "hard"
              ? 2.2
              : 1.6
            : 1.0;
        const winThreatMult = oppVp >= targetVp - 2 ? 1.8 : 1.0;
        opponentImpact += weight * (pips + 0.5) * leaderMult * winThreatMult;
      }
    }

    // Strongly avoid blocking own hexes when alternatives exist
    let score = opponentImpact - ownImpact * 6.0;
    if (hex.type === "desert") {
      score -= 3.0;
    }

    // Pick best steal victim among adjacent opponents (even if 0 cards)
    let victimId: string | undefined;
    if (opponentIds.size > 0) {
      const sortedVictims = Array.from(opponentIds)
        .map((id) => state.players.find((p) => p.id === id)!)
        .sort((a, b) => {
          const aHasCards = totalCards(a.resources) > 0 ? 1 : 0;
          const bHasCards = totalCards(b.resources) > 0 ? 1 : 0;
          if (bHasCards !== aHasCards) return bHasCards - aHasCards;
          const vpDiff = estimatePublicVP(b, state) - estimatePublicVP(a, state);
          if (vpDiff !== 0) return vpDiff;
          return (threatRank.get(b.id) ?? 0) - (threatRank.get(a.id) ?? 0);
        });
      victimId = sortedVictims[0].id;
      if (totalCards(sortedVictims[0].resources) > 0) {
        score += 2.5;
      }
    }

    if (difficulty === "easy") {
      score += easyJitter(6.0);
    }

    if (score > bestScore) {
      bestScore = score;
      bestHexId = hex.id;
      bestVictim = victimId;
    }
  }

  return bestVictim ? { hexId: bestHexId, stealFromPlayerId: bestVictim } : { hexId: bestHexId };
}

/**
 * Compute an exact, non-negative integer discard bundle of length `Math.floor(total / 2)`.
 * Keeps balanced resources toward imminent builds and drops surplus counts first.
 */
export function chooseDiscardCards(
  player: Player,
  difficulty: BotDifficulty
): ResourceInput {
  const hand: ResourceBundle = { ...player.resources };
  const total = totalCards(hand);
  const toDiscard = Math.floor(total / 2);

  const discard: ResourceBundle = {
    wood: 0,
    brick: 0,
    wool: 0,
    wheat: 0,
    ore: 0,
  };

  // Desired target reserve to bias which cards we try to keep
  const keepTarget: ResourceBundle =
    player.settlementsBuilt > 0 && player.citiesBuilt < 4
      ? { wood: 1, brick: 1, wool: 1, wheat: 2, ore: 2 }
      : { wood: 1, brick: 1, wool: 1, wheat: 1, ore: 1 };

  for (let i = 0; i < toDiscard; i++) {
    let pick: ResourceType | null = null;
    let bestScore = -Infinity;

    for (const res of RESOURCE_TYPES) {
      if (hand[res] <= 0) continue;
      // Higher score = more willing to discard
      const surplus = hand[res] - keepTarget[res];
      let score = surplus * 3 + hand[res];
      if (difficulty === "easy") {
        score += easyJitter(5.0);
      }
      if (score > bestScore) {
        bestScore = score;
        pick = res;
      }
    }

    if (!pick) break;
    hand[pick] -= 1;
    discard[pick] += 1;
  }

  const payload: ResourceInput = {};
  for (const res of RESOURCE_TYPES) {
    if (discard[res] > 0) {
      payload[res] = Math.floor(discard[res]);
    }
  }
  return payload;
}

export function getValidSettlementVertices(
  state: GameState,
  botId: string
): number[] {
  return state.vertices
    .filter((v) => isValidSettlementPlacement(v.id, state, botId))
    .map((v) => v.id);
}

export function getValidCityVertices(
  state: GameState,
  botId: string
): number[] {
  return state.vertices
    .filter((v) => isValidCityPlacement(v.id, state, botId))
    .map((v) => v.id);
}

export function getValidRoadEdges(
  state: GameState,
  botId: string
): number[] {
  return state.edges
    .filter((e) => isValidRoadPlacement(e.id, state, botId))
    .map((e) => e.id);
}

/** Determine whether a Knight play is strategically worthwhile right now. */
export function shouldPlayKnight(
  state: GameState,
  player: Player,
  difficulty: BotDifficulty
): boolean {
  const robberHex = state.hexes.find((h) => h.hasRobber);
  if (robberHex) {
    const blocksOwn = state.vertices.some(
      (v) =>
        v.adjacentHexIds.includes(robberHex.id) &&
        v.building?.playerId === player.id
    );
    if (blocksOwn) {
      const pips = numberPips(robberHex.numberToken);
      if (pips >= 2 || difficulty !== "hard") return true;
    }
  }

  // Grab or defend Largest Army (+2 VP)
  const wouldClaimLargestArmy =
    player.knightsPlayed + 1 >= 3 &&
    player.knightsPlayed + 1 > state.largestArmyCount &&
    state.largestArmyPlayerId !== player.id;
  if (wouldClaimLargestArmy) return true;

  // On normal/hard, use Knight aggressively to disrupt the leader
  if (difficulty !== "easy") {
    const threats = getOpponentsByThreat(state, player.id);
    const leader = threats[0];
    if (leader && estimatePublicVP(leader, state) >= (state.settings.victoryPoints || 10) - 3) {
      return true;
    }
    if (difficulty === "hard" && leader && totalCards(leader.resources) >= 4) {
      return true;
    }
  }

  // Easy bots occasionally play knights just for the steal
  if (difficulty === "easy") {
    return Math.random() < 0.4;
  }

  return false;
}

/** Choose 2 resources for Year of Plenty if it completes a high-value build. */
export function chooseYearOfPlentyResources(
  state: GameState,
  player: Player,
  difficulty: BotDifficulty
): ResourceInput | null {
  const bankAvailable = (res: ResourceType) => state.bank[res] ?? 0;
  const totalBank = RESOURCE_TYPES.reduce((s, r) => s + bankAvailable(r), 0);
  if (totalBank < 2) return null;

  const canBuildCity =
    player.citiesBuilt < 4 && getValidCityVertices(state, player.id).length > 0;
  const canBuildSettlement =
    player.settlementsBuilt < 5 &&
    getValidSettlementVertices(state, player.id).length > 0;
  const canBuildRoad =
    player.roadsBuilt < 15 && getValidRoadEdges(state, player.id).length > 0;

  const targets: { cost: ResourceInput; active: boolean }[] = [
    { cost: BUILD_COSTS.city, active: canBuildCity },
    { cost: BUILD_COSTS.settlement, active: canBuildSettlement },
    { cost: BUILD_COSTS.dev_card, active: state.devCardDeckCount > 0 },
    { cost: BUILD_COSTS.road, active: canBuildRoad },
  ];

  // Look for a target we can complete using at most 2 resources from bank
  for (const target of targets) {
    if (!target.active) continue;
    const needed: ResourceType[] = [];
    for (const res of RESOURCE_TYPES) {
      const req = target.cost[res] ?? 0;
      const deficit = Math.max(0, req - player.resources[res]);
      for (let k = 0; k < deficit; k++) needed.push(res);
    }

    if (needed.length === 0 || needed.length > 2) continue;

    const bundle: ResourceInput = {};
    let feasible = true;
    for (const res of needed) {
      const next = (bundle[res] ?? 0) + 1;
      if (bankAvailable(res) < next) {
        feasible = false;
        break;
      }
      bundle[res] = next;
    }
    if (!feasible) continue;

    // Pad remaining pick (if deficit was 1) with highest-value scarce resource
    while (totalCards(bundle) < 2) {
      const preferredOrder: ResourceType[] =
        difficulty === "easy"
          ? [...RESOURCE_TYPES].sort(() => Math.random() - 0.5)
          : ["ore", "wheat", "brick", "wood", "wool"];
      const filler = preferredOrder.find(
        (r) => bankAvailable(r) > (bundle[r] ?? 0)
      );
      if (!filler) return null;
      bundle[filler] = (bundle[filler] ?? 0) + 1;
    }

    return bundle;
  }

  return null;
}

/**
 * Estimate how many units of each resource opponents hold using public bank info:
 * `bankPerResource - state.bank[r] - player.resources[r]`.
 * Falls back to opponent pip production so it stays fair and smart.
 */
export function chooseMonopolyResource(
  state: GameState,
  player: Player,
  difficulty: BotDifficulty
): ResourceType | null {
  const config = getExpansionConfig(state.settings.expansionMode);
  let bestRes: ResourceType | null = null;
  let bestScore = -Infinity;

  const botPips = getPlayerProductionPips(state, player.id);

  for (const res of RESOURCE_TYPES) {
    const publicInOpponents = Math.max(
      0,
      config.bankPerResource - state.bank[res] - player.resources[res]
    );
    if (publicInOpponents <= 0) continue;

    // Need weight: prioritize scarce resources the bot doesn't produce well
    const scarcityBonus = botPips[res] === 0 ? 1.5 : 1.0;
    const cityNeedBonus = res === "ore" || res === "wheat" ? 1.15 : 1.0;
    let score = publicInOpponents * scarcityBonus * cityNeedBonus;

    if (difficulty === "easy") {
      score += easyJitter(3.0);
    }

    // Hold monopoly until at least 3 cards are estimated in opponent hands (or 2 on easy)
    const minThreshold = difficulty === "easy" ? 2 : 3;
    if (publicInOpponents >= minThreshold && score > bestScore) {
      bestScore = score;
      bestRes = res;
    }
  }

  return bestRes;
}

/**
 * Find a single 1-for-1 maritime/harbor `BANK_TRADE` that strictly moves toward
 * a concrete affordable-after-trading build target. Never trades away resources
 * needed for that target and guarantees finite termination.
 */
export function findBeneficialBankTrade(
  state: GameState,
  player: Player,
  difficulty: BotDifficulty
): Extract<GameAction, { type: "BANK_TRADE" }> | null {
  const rates: Record<ResourceType, 2 | 3 | 4> = {
    wood: getBestTradeRatio(state, player.id, "wood"),
    brick: getBestTradeRatio(state, player.id, "brick"),
    wool: getBestTradeRatio(state, player.id, "wool"),
    wheat: getBestTradeRatio(state, player.id, "wheat"),
    ore: getBestTradeRatio(state, player.id, "ore"),
  };

  const canCity =
    player.citiesBuilt < 4 && getValidCityVertices(state, player.id).length > 0;
  const canSettle =
    player.settlementsBuilt < 5 &&
    getValidSettlementVertices(state, player.id).length > 0;
  const canRoad =
    player.roadsBuilt < 15 &&
    getValidRoadEdges(state, player.id).some((eId) => {
      const s = scoreRoadEdge(state, eId, player.id, difficulty);
      return s.opensSettlement || s.advancesLongestRoad;
    });
  const canDev = state.devCardDeckCount > 0;

  const targets: { cost: ResourceInput; active: boolean; allowPartial: boolean }[] = [
    { cost: BUILD_COSTS.city, active: canCity, allowPartial: false },
    { cost: BUILD_COSTS.settlement, active: canSettle, allowPartial: false },
    { cost: BUILD_COSTS.dev_card, active: canDev, allowPartial: false },
    { cost: BUILD_COSTS.road, active: canRoad, allowPartial: false },
  ];

  // Helper: check if we can complete `cost` using only surplus trades
  const tryTarget = (
    cost: ResourceInput,
    allowPartial: boolean
  ): Extract<GameAction, { type: "BANK_TRADE" }> | null => {
    const missingList: { res: ResourceType; deficit: number }[] = [];
    let totalMissing = 0;

    for (const res of RESOURCE_TYPES) {
      const req = cost[res] ?? 0;
      const have = player.resources[res];
      if (have < req) {
        const deficit = req - have;
        if (state.bank[res] < 1) return null; // Bank can't supply
        missingList.push({ res, deficit });
        totalMissing += deficit;
      }
    }

    if (totalMissing === 0) return null; // Already affordable!

    // Compute trade power from strictly surplus resources (never trading needed ones)
    const surplusSources: { res: ResourceType; surplus: number; rate: 2 | 3 | 4; trades: number }[] = [];
    let totalTradePower = 0;

    for (const res of RESOURCE_TYPES) {
      const req = cost[res] ?? 0;
      const surplus = player.resources[res] - req;
      const rate = rates[res];
      if (surplus >= rate) {
        const trades = Math.floor(surplus / rate);
        surplusSources.push({ res, surplus, rate, trades });
        totalTradePower += trades;
      }
    }

    if (totalTradePower === 0) return null;
    if (!allowPartial && totalTradePower < totalMissing) return null;

    // Also verify bank actually has enough of EVERY missing resource if completing
    if (!allowPartial) {
      for (const m of missingList) {
        if (state.bank[m.res] < m.deficit) return null;
      }
    }

    // Prefer cheapest rate, then largest surplus
    surplusSources.sort((a, b) => {
      if (a.rate !== b.rate) return a.rate - b.rate;
      return b.surplus - a.surplus;
    });

    const give = surplusSources[0];
    const get = missingList[0];

    return {
      type: "BANK_TRADE",
      offer: { [give.res]: give.rate },
      request: { [get.res]: 1 },
    };
  };

  for (const t of targets) {
    if (!t.active) continue;
    const trade = tryTarget(t.cost, t.allowPartial);
    if (trade) return trade;
  }

  // Anti-robber safety valve: if hand > 7 cards (at risk of losing half to a 7),
  // convert a large surplus into a needed city/settlement card even if 1 step short.
  if (difficulty !== "easy" && totalCards(player.resources) > 7) {
    for (const t of targets.slice(0, 2)) {
      if (!t.active) continue;
      const trade = tryTarget(t.cost, true);
      if (trade) return trade;
    }
  }

  return null;
}

/**
 * Evaluate a pending player-to-player trade offer from `botId`'s perspective.
 * Returns `"accept"` or `"reject"`. Always validates affordability for both sides.
 */
export function evaluateTradeOffer(
  state: GameState,
  botId: string,
  offer: TradeOffer,
  difficulty: BotDifficulty = "normal"
): "accept" | "reject" {
  const bot = state.players.find((p) => p.id === botId);
  const offeror = state.players.find((p) => p.id === offer.fromPlayerId);
  if (!bot || !offeror || offeror.id === botId) return "reject";

  // Must actually be legal for both players
  if (!canAfford(offer.request, bot)) return "reject";
  if (!canAfford(offer.offer, offeror)) return "reject";

  const giveTotal = totalCards(offer.request); // bot gives what offeror requests
  const getTotal = totalCards(offer.offer); // bot receives what offeror offers
  if (giveTotal === 0 || getTotal === 0) return "reject";

  const targetVp = state.settings.victoryPoints || 10;
  const offerorVp = estimatePublicVP(offeror, state);

  // Hard difficulty refuses to help an opponent close to winning
  if (difficulty === "hard" && offerorVp >= targetVp - 2 && getTotal <= giveTotal) {
    return "reject";
  }

  // Reject blatantly lopsided trades where we give much more than we get
  if (giveTotal > getTotal + 1) return "reject";

  const botPips = getPlayerProductionPips(state, botId);

  // Score each resource by need (low production or currently 0) and value
  const resourceValue = (res: ResourceType): number => {
    let val = 1.0;
    if (botPips[res] === 0) val += 0.45;
    if (bot.resources[res] === 0) val += 0.35;
    if (res === "ore" || res === "wheat") val += 0.15;
    // Slightly lower value for resources we hold in surplus
    if (bot.resources[res] >= 3) val -= 0.25;
    if (bot.resources[res] >= 4) val -= 0.2;
    return Math.max(0.4, val);
  };

  let receivedValue = 0;
  let givenValue = 0;

  for (const res of RESOURCE_TYPES) {
    const g = offer.offer[res] ?? 0;
    if (g > 0) receivedValue += g * resourceValue(res);

    const k = offer.request[res] ?? 0;
    if (k > 0) {
      // Giving away a card we only have 1 of hurts more
      const penalty = bot.resources[res] === k ? 0.15 : 0;
      givenValue += k * (resourceValue(res) + penalty);
    }
  }

  // Extra bonus if accepting immediately completes a City or Settlement build!
  const afterHand: ResourceBundle = { ...bot.resources };
  for (const res of RESOURCE_TYPES) {
    afterHand[res] += offer.offer[res] ?? 0;
    afterHand[res] -= offer.request[res] ?? 0;
  }
  const simBot: Player = { ...bot, resources: afterHand };

  const completesCityBefore =
    bot.citiesBuilt < 4 && canAfford(BUILD_COSTS.city, bot);
  const completesCityAfter =
    bot.citiesBuilt < 4 && canAfford(BUILD_COSTS.city, simBot);
  const completesSettleBefore =
    bot.settlementsBuilt < 5 &&
    getValidSettlementVertices(state, botId).length > 0 &&
    canAfford(BUILD_COSTS.settlement, bot);
  const completesSettleAfter =
    bot.settlementsBuilt < 5 &&
    getValidSettlementVertices(state, botId).length > 0 &&
    canAfford(BUILD_COSTS.settlement, simBot);

  if (!completesCityBefore && completesCityAfter) receivedValue += 1.5;
  if (!completesSettleBefore && completesSettleAfter) receivedValue += 1.2;

  // Threshold scales by difficulty
  const minRatio =
    difficulty === "easy" ? 0.8 : difficulty === "hard" ? 1.1 : 0.95;

  if (receivedValue >= givenValue * minRatio) {
    return "accept";
  }

  // Easy bots occasionally accept slightly unfavorable 1:1 trades
  if (difficulty === "easy" && getTotal >= giveTotal && Math.random() < 0.25) {
    return "accept";
  }

  return "reject";
}
