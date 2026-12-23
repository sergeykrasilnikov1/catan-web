import React, { useMemo, useState } from "react";
import { GameState } from "../../lib/types";
import {
    canAfford,
    isValidCityPlacement,
    isValidRoadPlacement,
    isValidRobberPlacement,
    isValidSettlementPlacement,
} from "../../lib/game-logic/validation";
import { HEX_SIZE, axialToPixel, hexCorners, pointsToString, scaleCoords } from "./math";
import { RoadPiece } from "./RoadPiece";
import { SettlementPiece } from "./SettlementPiece";
import { CityPiece } from "./CityPiece";

interface Props {
    state: GameState;
    myPlayerId: string;
    onVertexClick: (id: number) => void;
    onEdgeClick: (id: number) => void;
    onHexClick: (id: number) => void;
    interactive?: boolean;
    knightMode?: boolean;
}

const ROAD_COST = { wood: 1, brick: 1 } as const;
const SETTLEMENT_COST = { wood: 1, brick: 1, wool: 1, wheat: 1 } as const;
const CITY_COST = { wheat: 2, ore: 3 } as const;

export function BoardOverlay({
    state,
    myPlayerId,
    onVertexClick,
    onEdgeClick,
    onHexClick,
    interactive = true,
    knightMode = false,
}: Props) {
    const [hoveredEdgeId, setHoveredEdgeId] = useState<number | null>(null);
    const [hoveredVertexId, setHoveredVertexId] = useState<number | null>(null);
    const [hoveredHexId, setHoveredHexId] = useState<number | null>(null);

    const activePlayerId = state.specialBuildPhaseActive
        ? state.specialBuildOrder[state.specialBuildIndex] ?? state.currentPlayerId
        : state.currentPlayerId;

    const isPreviewOrEnded =
        !interactive ||
        state.status === "lobby" ||
        state.status === "finished" ||
        !myPlayerId;

    const isMyTurn = !isPreviewOrEnded && activePlayerId === myPlayerId;
    const me = useMemo(
        () => state.players.find(p => p.id === myPlayerId) ?? null,
        [state.players, myPlayerId]
    );
    const myPlayerColor = me?.color || "#f8fafc";

    const legalRobberHexIds = useMemo(() => {
        if (!isMyTurn) return [];
        if (state.phase !== "move_robber" && !knightMode) return [];
        return state.hexes.filter(h => isValidRobberPlacement(h.id, state)).map(h => h.id);
    }, [isMyTurn, state, knightMode]);

    const legalEdges = useMemo(() => {
        if (!isMyTurn || !me || knightMode) return [];
        if (state.phase === "initial_road") {
            // Prefer edges connected to a freshly placed settlement with no road yet
            const unlinkedSettlementEdgeIds = new Set<number>();
            for (const v of state.vertices) {
                if (v.building?.playerId !== myPlayerId) continue;
                const hasOwnRoad = v.adjacentEdgeIds.some(eId => {
                    const edge = state.edges.find(e => e.id === eId);
                    return edge?.road?.playerId === myPlayerId;
                });
                if (!hasOwnRoad) {
                    v.adjacentEdgeIds.forEach(eId => unlinkedSettlementEdgeIds.add(eId));
                }
            }
            const candidates =
                unlinkedSettlementEdgeIds.size > 0
                    ? state.edges.filter(e => unlinkedSettlementEdgeIds.has(e.id))
                    : state.edges;
            return candidates.filter(e => isValidRoadPlacement(e.id, state, myPlayerId));
        }

        if (state.phase === "action" || state.phase === "special_building") {
            const canBuildRoad =
                me.roadsBuilt < 15 &&
                (state.freeRoadsRemaining > 0 || canAfford(ROAD_COST, me));
            if (!canBuildRoad) return [];
            return state.edges.filter(e => isValidRoadPlacement(e.id, state, myPlayerId));
        }

        return [];
    }, [isMyTurn, me, state, myPlayerId, knightMode]);

    const legalSettlementVertexIds = useMemo(() => {
        if (!isMyTurn || !me || knightMode) return new Set<number>();
        if (state.phase === "initial_settlement") {
            return new Set(
                state.vertices
                    .filter(v => isValidSettlementPlacement(v.id, state, myPlayerId))
                    .map(v => v.id)
            );
        }
        if (state.phase === "action" || state.phase === "special_building") {
            if (me.settlementsBuilt >= 5 || !canAfford(SETTLEMENT_COST, me)) return new Set<number>();
            return new Set(
                state.vertices
                    .filter(v => isValidSettlementPlacement(v.id, state, myPlayerId))
                    .map(v => v.id)
            );
        }
        return new Set<number>();
    }, [isMyTurn, me, state, myPlayerId, knightMode]);

    const legalCityVertexIds = useMemo(() => {
        if (!isMyTurn || !me || knightMode) return new Set<number>();
        if (state.phase !== "action" && state.phase !== "special_building") return new Set<number>();
        if (me.citiesBuilt >= 4 || !canAfford(CITY_COST, me)) return new Set<number>();
        return new Set(
            state.vertices
                .filter(v => isValidCityPlacement(v.id, state, myPlayerId))
                .map(v => v.id)
        );
    }, [isMyTurn, me, state, myPlayerId, knightMode]);

    if (!isMyTurn) return null;

    return (
        <g className="board-overlay">
            {/* 1. Legal Robber Target Hexes */}
            {legalRobberHexIds.length > 0 && (
                <g className="robber-targets">
                    {legalRobberHexIds.map(hexId => {
                        const hex = state.hexes.find(h => h.id === hexId);
                        if (!hex) return null;
                        const { x, y } = axialToPixel(hex.q, hex.r);
                        const isHovered = hoveredHexId === hexId;

                        return (
                            <g
                                key={`robber-target-${hexId}`}
                                onClick={() => {
                                    setHoveredHexId(null);
                                    onHexClick(hexId);
                                }}
                                onMouseEnter={() => setHoveredHexId(hexId)}
                                onMouseLeave={() => setHoveredHexId(null)}
                                style={{ cursor: "pointer" }}
                            >
                                {/* Full-hex transparent touch/click hit area */}
                                <polygon
                                    points={pointsToString(hexCorners(x, y, HEX_SIZE))}
                                    fill={isHovered ? "rgba(220, 38, 38, 0.14)" : "transparent"}
                                />
                                <circle
                                    cx={x}
                                    cy={y}
                                    r={HEX_SIZE * 0.72}
                                    fill={isHovered ? "rgba(220, 38, 38, 0.16)" : "transparent"}
                                    pointerEvents="none"
                                />
                                <circle
                                    cx={x}
                                    cy={y}
                                    r={isHovered ? 24 : 20}
                                    fill={isHovered ? "rgba(251, 191, 36, 0.22)" : "rgba(220, 38, 38, 0.08)"}
                                    stroke={isHovered ? "#fde047" : "#f87171"}
                                    strokeWidth={isHovered ? 3 : 2}
                                    strokeDasharray={isHovered ? undefined : "5 4"}
                                    className={isHovered ? undefined : "board-legal-hex"}
                                    pointerEvents="none"
                                />
                                {isHovered && (
                                    <g transform={`translate(${x}, ${y})`} pointerEvents="none" opacity="0.88">
                                        <path
                                            d="M -7,7 C -7,3 -4.5,2 -3.6,-1.8 L -4.6,-2.8 C -4.8,-3.8 -3.6,-4.4 -2.6,-4.4 C -4.2,-5.8 -4.8,-8 -4,-10.2 C -3.3,-12.8 -1.6,-14.4 0,-14.4 C 1.6,-14.4 3.3,-12.8 4,-10.2 C 4.8,-8 4.2,-5.8 2.6,-4.4 C 3.6,-4.4 4.8,-3.8 4.6,-2.8 L 3.6,-1.8 C 4.5,2 7,3 7,7 Z"
                                            fill="#1e293b"
                                            stroke="#fde047"
                                            strokeWidth="1.5"
                                        />
                                    </g>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}

            {/* 2. Legal Road Edges */}
            {legalEdges.length > 0 && (
                <g className="road-targets">
                    {legalEdges.map(edge => {
                        const v1 = state.vertices.find(v => v.id === edge.vertexIds[0]);
                        const v2 = state.vertices.find(v => v.id === edge.vertexIds[1]);
                        if (!v1 || !v2) return null;
                        const p1 = scaleCoords(v1.x, v1.y);
                        const p2 = scaleCoords(v2.x, v2.y);
                        const dx = p2.x - p1.x;
                        const dy = p2.y - p1.y;
                        const len = Math.hypot(dx, dy) || 1;
                        const ux = dx / len;
                        const uy = dy / len;
                        const inset = Math.min(11, len * 0.22);
                        const ix1 = p1.x + ux * inset;
                        const iy1 = p1.y + uy * inset;
                        const ix2 = p2.x - ux * inset;
                        const iy2 = p2.y - uy * inset;

                        const isHovered = hoveredEdgeId === edge.id;

                        return (
                            <g key={`edge-group-${edge.id}`}>
                                {/* Subtle pulsing legal road highlight */}
                                {!isHovered && (
                                    <line
                                        x1={ix1}
                                        y1={iy1}
                                        x2={ix2}
                                        y2={iy2}
                                        stroke="#fef08a"
                                        strokeWidth={7}
                                        strokeLinecap="round"
                                        className="board-legal-edge"
                                        pointerEvents="none"
                                    />
                                )}
                                {/* Generous invisible hit area */}
                                <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke="transparent"
                                    strokeWidth={24}
                                    strokeLinecap="round"
                                    onClick={() => {
                                        setHoveredEdgeId(null);
                                        onEdgeClick(edge.id);
                                    }}
                                    onMouseEnter={() => setHoveredEdgeId(edge.id)}
                                    onMouseLeave={() => setHoveredEdgeId(null)}
                                    style={{ cursor: "pointer" }}
                                />
                                {/* Ghost preview of actual RoadPiece on hover */}
                                {isHovered && (
                                    <g className="board-preview-ghost" pointerEvents="none">
                                        <RoadPiece edge={edge} allVertices={state.vertices} color={myPlayerColor} />
                                    </g>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}

            {/* 3. Legal Settlement & City Vertices */}
            {(legalSettlementVertexIds.size > 0 || legalCityVertexIds.size > 0) && (
                <g className="vertex-targets">
                    {state.vertices.map(vertex => {
                        const isSettlementLegal = legalSettlementVertexIds.has(vertex.id);
                        const isCityLegal = legalCityVertexIds.has(vertex.id);
                        if (!isSettlementLegal && !isCityLegal) return null;

                        const { x, y } = scaleCoords(vertex.x, vertex.y);
                        const isHovered = hoveredVertexId === vertex.id;

                        return (
                            <g key={`vert-group-${vertex.id}`}>
                                {/* Pulsing translucent ring indicating legal placement */}
                                {!isHovered && (
                                    <g pointerEvents="none" className="board-legal-vertex">
                                        <circle
                                            cx={x}
                                            cy={y}
                                            r={isCityLegal ? 19 : 11}
                                            fill={
                                                isCityLegal
                                                    ? "rgba(250, 204, 21, 0.14)"
                                                    : "rgba(254, 249, 195, 0.24)"
                                            }
                                            stroke={isCityLegal ? "#facc15" : "#fffbeb"}
                                            strokeWidth={isCityLegal ? 2.4 : 2}
                                        />
                                        {!isCityLegal && (
                                            <circle cx={x} cy={y} r={3.5} fill={myPlayerColor} opacity={0.8} />
                                        )}
                                    </g>
                                )}

                                {/* Generous invisible hit circle */}
                                <circle
                                    cx={x}
                                    cy={y}
                                    r={22}
                                    fill="transparent"
                                    onClick={() => {
                                        setHoveredVertexId(null);
                                        onVertexClick(vertex.id);
                                    }}
                                    onMouseEnter={() => setHoveredVertexId(vertex.id)}
                                    onMouseLeave={() => setHoveredVertexId(null)}
                                    style={{ cursor: "pointer" }}
                                />

                                {/* Translucent hover ghost preview of the actual piece */}
                                {isHovered && (
                                    <g className="board-preview-ghost" pointerEvents="none">
                                        {isCityLegal ? (
                                            <CityPiece vertex={vertex} color={myPlayerColor} />
                                        ) : (
                                            <SettlementPiece vertex={vertex} color={myPlayerColor} />
                                        )}
                                    </g>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}
        </g>
    );
}
