import React from "react";
import { Edge, Vertex } from "../../lib/types";
import { isLightColor, scaleCoords } from "./math";

interface Props {
    edge: Edge;
    allVertices: Vertex[];
    color: string;
}

export function RoadPiece({ edge, allVertices, color }: Props) {
    const v1 = allVertices.find(v => v.id === edge.vertexIds[0]);
    const v2 = allVertices.find(v => v.id === edge.vertexIds[1]);
    if (!v1 || !v2) return null;

    const p1 = scaleCoords(v1.x, v1.y);
    const p2 = scaleCoords(v2.x, v2.y);

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    // Inset slightly so roads tuck cleanly between settlements and cities
    const inset = Math.min(9.5, len * 0.2);
    const x1 = p1.x + ux * inset;
    const y1 = p1.y + uy * inset;
    const x2 = p2.x - ux * inset;
    const y2 = p2.y - uy * inset;

    // Subtle highlight shifted slightly toward upper-left light source
    const light = isLightColor(color);
    const outlineColor = light ? "#292524" : "#14110f";
    const highlightColor = light ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.34)";

    return (
        <g className="road-piece" style={{ pointerEvents: "none" }}>
            {/* Grounded soft drop shadow */}
            <line
                x1={x1}
                y1={y1 + 2.2}
                x2={x2}
                y2={y2 + 2.2}
                stroke="rgba(12, 8, 4, 0.42)"
                strokeWidth={11.5}
                strokeLinecap="round"
            />
            {/* Crisp outer wooden rim */}
            <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={outlineColor}
                strokeWidth={11.2}
                strokeLinecap="round"
            />
            {/* Painted wooden body */}
            <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth={7.8}
                strokeLinecap="round"
            />
            {/* Beveled top sheen */}
            <line
                x1={x1 - uy * 1.1}
                y1={y1 + ux * 1.1 - 1.2}
                x2={x2 - uy * 1.1}
                y2={y2 + ux * 1.1 - 1.2}
                stroke={highlightColor}
                strokeWidth={1.6}
                strokeLinecap="round"
            />
        </g>
    );
}
