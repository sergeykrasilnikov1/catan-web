import React from "react";
import { Vertex } from "../../lib/types";
import { isLightColor, scaleCoords } from "./math";

interface Props {
    vertex: Vertex;
    color: string;
}

export function CityPiece({ vertex, color }: Props) {
    const coords = scaleCoords(vertex.x, vertex.y);
    const light = isLightColor(color);
    const outline = light ? "#292524" : "#14110f";
    const shadeFill = light ? "rgba(41,37,36,0.2)" : "rgba(0,0,0,0.26)";
    const highlightFill = light ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.28)";
    const innerEdge = light ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.3)";

    return (
        <g
            transform={`translate(${coords.x}, ${coords.y})`}
            className="city-piece"
            style={{ pointerEvents: "none" }}
        >
            {/* Ground contact shadow */}
            <ellipse cx="0" cy="12" rx="16.5" ry="5.5" fill="rgba(12, 8, 4, 0.45)" />

            {/* Main castle / keep silhouette (tall tower + crenellated wing) */}
            <path
                d="M -14.5,11 L -14.5,-7 L -15.8,-7 L -8,-16.5 L -0.2,-7 L -1.5,-7 L -1.5,-3.2 L 1.8,-3.2 L 1.8,-6.2 L 5.2,-6.2 L 5.2,-3.2 L 8.2,-3.2 L 8.2,-6.2 L 11.6,-6.2 L 11.6,-3.2 L 14.5,-3.2 L 14.5,11 Z"
                fill={color}
                stroke={outline}
                strokeWidth="2.2"
                strokeLinejoin="round"
            />

            {/* Keep right-side shaded depth plane */}
            <path
                d="M 1.8,-2.5 L 13.7,-2.5 L 13.7,10.2 L 1.8,10.2 Z"
                fill={shadeFill}
                pointerEvents="none"
            />

            {/* Tower sunlit left roof slope */}
            <path
                d="M -14.1,-7.2 L -8,-15 L -8,-11.2 L -11.4,-7.2 Z"
                fill={highlightFill}
                pointerEvents="none"
            />

            {/* Flag / finial atop tower */}
            <line x1="-8" y1="-16.5" x2="-8" y2="-21" stroke={outline} strokeWidth="1.6" strokeLinecap="round" />
            <polygon points="-8,-21 -2.5,-19 -8,-17" fill="#fef3c7" stroke={outline} strokeWidth="0.9" strokeLinejoin="round" />

            {/* Arched castle gate */}
            <path
                d="M 3.2,10.5 L 3.2,4.5 Q 3.2,1.6 6.5,1.6 Q 9.8,1.6 9.8,4.5 L 9.8,10.5 Z"
                fill="rgba(22, 16, 10, 0.62)"
            />

            {/* Tower windows */}
            <rect x="-10.8" y="-3.2" width="3" height="4.8" rx="1.2" fill="rgba(255, 248, 214, 0.72)" stroke={outline} strokeWidth="0.7" />
            <rect x="-10.8" y="3.8" width="3" height="3.2" rx="0.5" fill="rgba(255, 248, 214, 0.55)" stroke={outline} strokeWidth="0.7" />

            {/* Divider line between keep tower and hall */}
            <line x1="-1.5" y1="-3" x2="-1.5" y2="10.2" stroke={outline} strokeWidth="1.2" opacity="0.55" />

            {/* Subtle left rim highlight */}
            <path
                d="M -13.2,9.5 L -13.2,-6.2 L -8.2,-12.8"
                fill="none"
                stroke={innerEdge}
                strokeWidth="1.1"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </g>
    );
}
