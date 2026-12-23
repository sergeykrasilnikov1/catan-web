import { GameState, ResourceBundle, ResourceType, Player, Vertex } from "../types";

export function distributeResources(roll: number, state: GameState): void {
    if (roll === 7) return; // Robber phase handles this

    const yieldingHexes = state.hexes.filter(h => h.numberToken === roll && !h.hasRobber);
    if (yieldingHexes.length === 0) return;

    const distribution: Record<string, ResourceBundle> = {};
    state.players.forEach(p => distribution[p.id] = { wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 });
    const totalNeeded: ResourceBundle = { wood: 0, brick: 0, wool: 0, wheat: 0, ore: 0 };

    const distributionLog: { hexId: number; playerId: string; resource: ResourceType; amount: number }[] = [];

    for (const hex of yieldingHexes) {
        if (hex.type === "desert") continue;
        const res: ResourceType = hex.type === "forest" ? "wood" :
            hex.type === "field" ? "wheat" :
                hex.type === "mountain" ? "ore" :
                    hex.type === "pasture" ? "wool" : "brick";

        const adjacentVertices = state.vertices.filter(v => v.adjacentHexIds.includes(hex.id));
        for (const v of adjacentVertices) {
            if (v.building) {
                const amount = v.building.type === "city" ? 2 : 1;
                distribution[v.building.playerId][res] += amount;
                totalNeeded[res] += amount;

                distributionLog.push({
                    hexId: hex.id,
                    playerId: v.building.playerId,
                    resource: res,
                    amount
                });
            }
        }
    }

    // Check bank limits: if bank doesn't have enough:
    // - If exactly 1 player needs the resource, give them whatever remains in the bank.
    // - If 2+ players need the resource, nobody gets that resource.
    for (const [res, total] of Object.entries(totalNeeded)) {
        const r = res as ResourceType;
        const bankHas = state.bank[r];
        if (bankHas < total) {
            const needingPlayers = state.players.filter(p => distribution[p.id][r] > 0);
            if (needingPlayers.length === 1 && bankHas > 0) {
                distribution[needingPlayers[0].id][r] = bankHas;
                state.bank[r] = 0;
            } else {
                for (const p of state.players) {
                    distribution[p.id][r] = 0;
                }
            }
        } else {
            state.bank[r] -= total;
        }
    }

    for (const p of state.players) {
        const receivedStrs: string[] = [];
        for (const [res, amt] of Object.entries(distribution[p.id])) {
            if (amt > 0) {
                p.resources[res as ResourceType] += amt;
                receivedStrs.push(`[${amt} ${res}]`);
            }
        }
        if (receivedStrs.length > 0) {
            state.log.push({ timestamp: Date.now(), text: `got ${receivedStrs.join(" ")}`, playerId: p.id });
        }
    }

    const remainingToLog: Record<string, ResourceBundle> = {};
    state.players.forEach(p => {
        remainingToLog[p.id] = { ...distribution[p.id] };
    });
    const finalLogs: { hexId: number; playerId: string; resource: ResourceType; amount: number }[] = [];
    for (const log of distributionLog) {
        const rem = remainingToLog[log.playerId][log.resource];
        if (rem <= 0) continue;
        const loggedAmt = Math.min(log.amount, rem);
        remainingToLog[log.playerId][log.resource] -= loggedAmt;
        finalLogs.push({ ...log, amount: loggedAmt });
    }

    if (finalLogs.length > 0) {
        state.lastDistribution = {
            id: Date.now().toString() + "_" + Math.random().toString(36).slice(2, 7),
            resources: finalLogs
        };
    } else {
        state.lastDistribution = null;
    }
}

export function getHarborRates(playerId: string, vertices: Vertex[]): Partial<Record<string, number>> {
    const rates: Record<string, number> = {
        wood: 4, brick: 4, wool: 4, wheat: 4, ore: 4
    };

    const playerVertices = vertices.filter(v => v.building?.playerId === playerId);
    for (const v of playerVertices) {
        if (v.harbor) {
            if (v.harbor.type === "generic") {
                for (const k in rates) rates[k] = Math.min(rates[k], 3);
            } else {
                rates[v.harbor.type] = 2;
            }
        }
    }

    return rates;
}
