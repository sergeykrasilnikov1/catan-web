import { GameState, Vertex, Player, ResourceInput, ResourceType, TurnPhase, GameAction } from "../types";

export function isPlayerTurn(playerId: string, state: GameState): boolean {
    return state.currentPlayerId === playerId;
}

export function isValidPhase(action: GameAction, phase: TurnPhase): boolean {
    switch (action.type) {
        case "ROLL_DICE": return phase === "roll";
        case "MOVE_ROBBER": return phase === "move_robber";
        case "DISCARD_CARDS": return phase === "discard";
        case "PLACE_INITIAL_SETTLEMENT": return phase === "initial_settlement";
        case "PLACE_INITIAL_ROAD": return phase === "initial_road";
        case "PLAY_KNIGHT": return phase === "action" || phase === "roll";
        case "ACCEPT_TRADE": return phase === "action";
        case "REJECT_TRADE": return phase === "action";
        case "PASS_SPECIAL_BUILD": return phase === "special_building";
        // Build/buy actions allowed during both action and special_building
        case "BUILD_ROAD":
        case "BUILD_SETTLEMENT":
        case "BUILD_CITY":
        case "BUY_DEV_CARD":
            return phase === "action" || phase === "special_building";
        // Trading NOT allowed during special_building
        case "BANK_TRADE":
        case "OFFER_TRADE":
        case "CANCEL_TRADE":
            return phase === "action";
        default: return phase === "action";
    }
}

export function canAfford(cost: ResourceInput, player: Player): boolean {
    for (const [res, amt] of Object.entries(cost)) {
        if (!amt || amt <= 0) continue;
        const pAmt = player.resources[res as ResourceType] || 0;
        if (pAmt < amt) return false;
    }
    return true;
}

export function isValidSettlementPlacement(vertexId: number, state: GameState, playerId: string): boolean {
    const vertex = state.vertices.find(v => v.id === vertexId);
    if (!vertex || vertex.building) return false;

    // Distance Rule: no adjacent vertices can have buildings
    const hasAdjacentBuilding = vertex.adjacentVertexIds.some(adjId => {
        const adj = state.vertices.find(v => v.id === adjId);
        return adj?.building !== null;
    });
    if (hasAdjacentBuilding) return false;

    // If initial placement, any valid vertex is fine. Otherwise, must connect to own road
    if (state.phase === "initial_settlement") return true;

    const connectedToOwnRoad = vertex.adjacentEdgeIds.some(edgeId => {
        const edge = state.edges.find(e => e.id === edgeId);
        return edge?.road?.playerId === playerId;
    });

    return connectedToOwnRoad;
}

export function isValidCityPlacement(vertexId: number, state: GameState, playerId: string): boolean {
    const vertex = state.vertices.find(v => v.id === vertexId);
    if (!vertex) return false;
    return vertex.building?.playerId === playerId && vertex.building.type === "settlement";
}

export function isValidRoadPlacement(edgeId: number, state: GameState, playerId: string): boolean {
    const edge = state.edges.find(e => e.id === edgeId);
    if (!edge || edge.road) return false;

    // During initial placement, if the player has a settlement with no adjacent own road yet,
    // the road must attach directly to THAT settlement (prevents attaching Round-2 road to Round-1 settlement).
    if (state.phase === "initial_road") {
        const unroadedSettlement = state.vertices.find(v => {
            if (v.building?.playerId !== playerId) return false;
            return !v.adjacentEdgeIds.some(adjEdgeId => {
                const adjEdge = state.edges.find(e => e.id === adjEdgeId);
                return adjEdge?.road?.playerId === playerId;
            });
        });
        if (unroadedSettlement && !edge.vertexIds.includes(unroadedSettlement.id)) {
            return false;
        }
    }

    // Must connect to own road or own building
    const [v1, v2] = edge.vertexIds.map(id => state.vertices.find(v => v.id === id)!);

    const checkConnection = (v: Vertex) => {
        if (v.building?.playerId === playerId) return true;
        if (v.building && v.building.playerId !== playerId) return false; // Opponent building blocks road extension

        return v.adjacentEdgeIds.some(adjEdgeId => {
            const adjEdge = state.edges.find(e => e.id === adjEdgeId);
            return adjEdge?.road?.playerId === playerId;
        });
    };

    return checkConnection(v1) || checkConnection(v2);
}

export function isValidRobberPlacement(hexId: number, state: GameState): boolean {
    const hex = state.hexes.find(h => h.id === hexId);
    return !!hex && !hex.hasRobber; // cannot move to same hex
}
