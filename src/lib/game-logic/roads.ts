import { GameState, Edge, Vertex } from "../types";

export function calculateLongestRoad(playerId: string, edges: Edge[], vertices: Vertex[]): number {
    const playerEdges = edges.filter(e => e.road?.playerId === playerId);
    if (playerEdges.length === 0) return 0;

    let maxLength = 0;

    // DFS function to find longest path from a given vertex, taking care not to reuse edges
    function dfs(v: number, visitedEdges: Set<number>, currentLength: number) {
        maxLength = Math.max(maxLength, currentLength);

        const vertexNode = vertices.find(node => node.id === v);
        // If opponent building is here mid-path, we can't continue 'through' it.
        // Allow starting a DFS from an opponent building so segments bounded on both ends are counted.
        if (currentLength > 0 && vertexNode && vertexNode.building && vertexNode.building.playerId !== playerId) {
            return;
        }

        const connectedEdges = playerEdges.filter(e => e.vertexIds.includes(v) && !visitedEdges.has(e.id));

        for (const edge of connectedEdges) {
            const nextV = edge.vertexIds[0] === v ? edge.vertexIds[1] : edge.vertexIds[0];
            visitedEdges.add(edge.id);
            dfs(nextV, visitedEdges, currentLength + 1);
            visitedEdges.delete(edge.id);
        }
    }

    // Start DFS from every vertex that is part of a player road
    const allVerticesInRoads = new Set(playerEdges.flatMap(e => e.vertexIds));
    for (const startV of Array.from(allVerticesInRoads)) {
        dfs(startV, new Set<number>(), 0);
    }

    return maxLength;
}

export function updateLongestRoad(state: GameState): GameState {
    // Calculate each player's longest contiguous road WITHOUT overwriting roadsBuilt
    const playerRoadLengths: Record<string, number> = {};
    for (const p of state.players) {
        playerRoadLengths[p.id] = calculateLongestRoad(p.id, state.edges, state.vertices);
    }

    let newLongestId = state.longestRoadPlayerId;
    let newLongestLength = state.longestRoadLength;

    // Rule: Must be >= 5 to claim.
    // Rule: Challenger must strictly exceed to steal.
    for (const p of state.players) {
        const roadLen = playerRoadLengths[p.id];
        if (roadLen >= 5 && roadLen > newLongestLength) {
            newLongestId = p.id;
            newLongestLength = roadLen;
        }
    }

    // If previous holder lost their road (e.g. broken by opponent settlement),
    // we might need to find the next longest.
    if (state.longestRoadPlayerId) {
        const currentHolderLen = playerRoadLengths[state.longestRoadPlayerId] ?? 0;
        if (currentHolderLen < state.longestRoadLength) {
            // Recalculate true longest
            let maxDrop = 0;
            let candidates: string[] = [];
            for (const p of state.players) {
                const len = playerRoadLengths[p.id];
                if (len >= 5) {
                    if (len > maxDrop) {
                        maxDrop = len;
                        candidates = [p.id];
                    } else if (len === maxDrop) {
                        candidates.push(p.id);
                    }
                }
            }

            if (maxDrop >= 5) {
                if (candidates.length === 1) {
                    newLongestId = candidates[0];
                    newLongestLength = maxDrop;
                } else if (candidates.includes(state.longestRoadPlayerId)) {
                    // Tie, original holder keeps it
                    newLongestId = state.longestRoadPlayerId;
                    newLongestLength = maxDrop;
                } else {
                    // Tie among new players: NO ONE gets it until someone takes lead
                    newLongestId = null;
                    newLongestLength = maxDrop;
                }
            } else {
                newLongestId = null;
                newLongestLength = 4; // effectively reset threshold
            }
        }
    }

    // Apply state
    state.longestRoadPlayerId = newLongestId;
    state.longestRoadLength = newLongestId ? newLongestLength : Math.max(4, newLongestLength);
    for (const p of state.players) {
        p.hasLongestRoad = p.id === newLongestId;
    }

    return state;
}

export function updateLargestArmy(state: GameState): GameState {
    let newLargestId = state.largestArmyPlayerId;
    let newLargestCount = state.largestArmyCount;

    for (const p of state.players) {
        if (p.knightsPlayed >= 3 && p.knightsPlayed > newLargestCount) {
            newLargestId = p.id;
            newLargestCount = p.knightsPlayed;
        }
    }

    state.largestArmyPlayerId = newLargestId;
    state.largestArmyCount = newLargestId ? newLargestCount : 2;
    for (const p of state.players) {
        p.hasLargestArmy = p.id === newLargestId;
    }

    return state;
}
