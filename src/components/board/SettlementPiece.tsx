import React from "react";
import { Vertex } from "../../lib/types";
import { isLightColor, scaleCoords } from "./math";

interface Props {
    vertex: Vertex;
    color: string;
}

export function SettlementPiece({ vertex, color }: Props) {
    const coords = scaleCoords(vertex.x, vertex.y);
    const light = isLightColor(color);
    const outline = light ? "#292524" : "#14110f";
    const innerEdge = light ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.28)";
    const shadeFill = light ? "rgba(41,37,36,0.18)" : "rgba(0,0,0,0.24)";
    const roofHighlight = light ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.26)";

    return (
        <g
            transform={`translate(${coords.x}, ${coords.y})`}
            className="settlement-piece"
            style={{ pointerEvents: "none" }}
        >
            {/* Ground contact shadow */}
            <ellipse cx="0" cy="10.5" rx="12.5" ry="4.5" fill="rgba(12, 8, 4, 0.4)" />

            {/* Crisp wooden house silhouette */}
            <path
                d="M -11,9.5 L -11,-2.2 L -13,-1.2 L 0,-12.5 L 13,-1.2 L 11,-2.2 L 11,9.5 Z"
                fill={color}
                stroke={outline}
                strokeWidth="2.2"
                strokeLinejoin="round"
            />

            {/* Right-side shaded facade for 3D tabletop depth */}
            <path
                d="M 2.5,-8.5 L 10.2,-1.9 L 10.2,8.7 L 2.5,8.7 Z"
                fill={shadeFill}
                pointerEvents="none"
            />

            {/* Subtle sunlit left roof ridge */}
            <path
                d="M -10.8,-1.8 L 0,-11 L 0,-8.5 L -8.6,-1.1 Z"
                fill={roofHighlight}
                pointerEvents="none"
            />

            {/* Subtle chimney accent */}
            <rect
                x="5"
                y="-11"
                width="3.6"
                height="5.5"
                rx="0.6"
                fill={color}
                stroke={outline}
                strokeWidth="1.4"
            />

            {/* Crisp recessed doorway */}
            <path
                d="M -3.8,9.1 L -3.8,3.6 Q -3.8,1.8 -1.8,1.8 Q 0.2,1.8 0.2,3.6 L 0.2,9.1 Z"
                fill="rgba(24, 18, 12, 0.55)"
            />

            {/* Small glowing gable window */}
            <rect
                x="-7.5"
                y="-0.6"
                width="3"
                height="3"
                rx="0.4"
                fill="rgba(255, 248, 214, 0.7)"
                stroke={outline}
                strokeWidth="0.6"
            />

            {/* Subtle top-left rim highlight for dark pieces */}
            <path
                d="M -9.8,8 L -9.8,-1.4 L -0.4,-9.6"
                fill="none"
                stroke={innerEdge}
                strokeWidth="1"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </g>
    );
}
