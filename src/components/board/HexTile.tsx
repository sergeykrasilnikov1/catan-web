import React from "react";
import { HexType } from "../../lib/types";
import { hexCorners, pointsToString } from "./math";

interface Props {
    q: number;
    r: number;
    type: HexType;
    cx: number;
    cy: number;
    size: number;
    numberToken: number | null;
    hasRobber: boolean;
    hexId?: number;
    isDiceMatch?: boolean;
    isRobberMovable?: boolean;
}

/**
 * Shared SVG gradients & filters for terrain tiles, number tokens, and robber pawn.
 * Mount once inside HexBoard's <defs> to avoid duplicate IDs across tiles.
 */
export function TerrainDefs() {
    return (
        <>
            {/* Forest (Wood) */}
            <linearGradient id="catan-grad-forest" x1="15%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#356e38" />
                <stop offset="55%" stopColor="#27552d" />
                <stop offset="100%" stopColor="#1b3d22" />
            </linearGradient>

            {/* Hill (Brick) */}
            <linearGradient id="catan-grad-hill" x1="10%" y1="0%" x2="90%" y2="100%">
                <stop offset="0%" stopColor="#d96b43" />
                <stop offset="52%" stopColor="#bc4c2b" />
                <stop offset="100%" stopColor="#8d3219" />
            </linearGradient>

            {/* Pasture (Wool) */}
            <linearGradient id="catan-grad-pasture" x1="20%" y1="0%" x2="80%" y2="100%">
                <stop offset="0%" stopColor="#9cd35e" />
                <stop offset="55%" stopColor="#76b041" />
                <stop offset="100%" stopColor="#568731" />
            </linearGradient>

            {/* Field (Wheat) */}
            <linearGradient id="catan-grad-field" x1="15%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#f3c64f" />
                <stop offset="55%" stopColor="#daa228" />
                <stop offset="100%" stopColor="#b07b16" />
            </linearGradient>

            {/* Mountain (Ore) */}
            <linearGradient id="catan-grad-mountain" x1="15%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#7b8aa0" />
                <stop offset="55%" stopColor="#586478" />
                <stop offset="100%" stopColor="#3c4454" />
            </linearGradient>

            {/* Desert */}
            <linearGradient id="catan-grad-desert" x1="15%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#ecd29a" />
                <stop offset="55%" stopColor="#d8b272" />
                <stop offset="100%" stopColor="#bc8f52" />
            </linearGradient>

            {/* Parchment Number Token */}
            <radialGradient id="catan-token-parchment" cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#fffaf0" />
                <stop offset="68%" stopColor="#f5e7c4" />
                <stop offset="100%" stopColor="#dcc18e" />
            </radialGradient>

            {/* Robber Pawn Body */}
            <linearGradient id="catan-robber-body" x1="20%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="48%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#090d14" />
            </linearGradient>

            {/* Subtle top-left sunlight sheen across tiles */}
            <linearGradient id="catan-tile-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fff8dc" stopOpacity="0.16" />
                <stop offset="45%" stopColor="#fff8dc" stopOpacity="0.02" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0.16" />
            </linearGradient>
        </>
    );
}

function PineTree({ x, y, scale, dark, highlight }: { x: number; y: number; scale: number; dark: string; highlight: string }) {
    return (
        <g transform={`translate(${x}, ${y}) scale(${scale})`}>
            <rect x="-1.4" y="6" width="2.8" height="4.5" rx="0.5" fill="#4a2e19" />
            <polygon points="0,-13 -8.5,-1 8.5,-1" fill={dark} />
            <polygon points="0,-13 -8.5,-1 -0.5,-1" fill={highlight} opacity="0.55" />
            <polygon points="0,-7.5 -10.5,6.5 10.5,6.5" fill={dark} />
            <polygon points="0,-7.5 -10.5,6.5 -0.5,6.5" fill={highlight} opacity="0.45" />
        </g>
    );
}

function Sheep({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
    return (
        <g transform={`translate(${x}, ${y}) scale(${scale})`}>
            <ellipse cx="0" cy="3.8" rx="6.5" ry="1.8" fill="rgba(34, 62, 18, 0.28)" />
            {/* Legs */}
            <line x1="-3.4" y1="1.6" x2="-3.4" y2="4.2" stroke="#3b2f2f" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="3.1" y1="1.6" x2="3.1" y2="4.2" stroke="#3b2f2f" strokeWidth="1.2" strokeLinecap="round" />
            {/* Fluffy wool body */}
            <circle cx="-3.6" cy="-0.4" r="2.7" fill="#fdfaf0" />
            <circle cx="0" cy="-1.6" r="3.2" fill="#fffdf6" />
            <circle cx="3.5" cy="-0.3" r="2.5" fill="#f3ecd8" />
            <ellipse cx="0" cy="0.5" rx="5.1" ry="2.6" fill="#faf5e6" />
            {/* Head */}
            <ellipse cx="6.2" cy="-0.6" rx="2.2" ry="1.8" fill="#3f332c" />
            <circle cx="7" cy="-1" r="0.38" fill="#fef3c7" />
        </g>
    );
}

function WheatSheaf({ x, y, scale = 1, tilt = 0 }: { x: number; y: number; scale?: number; tilt?: number }) {
    return (
        <g transform={`translate(${x}, ${y}) rotate(${tilt}) scale(${scale})`}>
            <path d="M 0,11 Q -1,2 0,-9" stroke="#7c4d0f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            {/* Grains */}
            <ellipse cx="-2.4" cy="-7" rx="1.6" ry="3" transform="rotate(-24 -2.4 -7)" fill="#fef08a" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="2.4" cy="-6.2" rx="1.6" ry="3" transform="rotate(24 2.4 -6.2)" fill="#fde047" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="-2.7" cy="-2.2" rx="1.7" ry="3.1" transform="rotate(-26 -2.7 -2.2)" fill="#fde047" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="2.7" cy="-1.6" rx="1.7" ry="3.1" transform="rotate(26 2.7 -1.6)" fill="#facc15" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="-2.3" cy="2.6" rx="1.6" ry="2.8" transform="rotate(-24 -2.3 2.6)" fill="#facc15" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="2.3" cy="3.1" rx="1.6" ry="2.8" transform="rotate(24 2.3 3.1)" fill="#eab308" stroke="#92400e" strokeWidth="0.4" />
            <ellipse cx="0" cy="-10.5" rx="1.4" ry="2.9" fill="#fef9c3" stroke="#92400e" strokeWidth="0.4" />
        </g>
    );
}

function TerrainScenery({ type }: { type: HexType }) {
    switch (type) {
        case "forest":
            return (
                <g pointerEvents="none">
                    {/* Soft sunlit clearing glow */}
                    <ellipse cx="-14" cy="-18" rx="22" ry="12" fill="#86efac" opacity="0.14" />
                    {/* Back hill contour */}
                    <path d="M -52,8 Q -18,-6 18,4 Q 36,10 52,0 L 52,58 L -52,58 Z" fill="#17351d" opacity="0.45" />
                    {/* Layered evergreen canopy */}
                    <PineTree x={-21} y={-20} scale={0.92} dark="#14321c" highlight="#2f6c3b" />
                    <PineTree x={18} y={-18} scale={0.96} dark="#16361f" highlight="#32723f" />
                    <PineTree x={-1} y={-26} scale={1.08} dark="#1a4023" highlight="#3d8349" />
                    <PineTree x={-28} y={-2} scale={0.78} dark="#102916" highlight="#255730" />
                    <PineTree x={27} y={1} scale={0.82} dark="#102916" highlight="#275c32" />
                    <PineTree x={-12} y={-3} scale={0.86} dark="#16371e" highlight="#347542" />
                    <PineTree x={11} y={-2} scale={0.84} dark="#14331b" highlight="#316f3f" />
                </g>
            );

        case "hill":
            return (
                <g pointerEvents="none">
                    {/* Warm sunset glow */}
                    <ellipse cx="-10" cy="-28" rx="24" ry="12" fill="#fed7aa" opacity="0.18" />
                    {/* Distant ridge */}
                    <path d="M -55,-2 Q -26,-28 2,-10 Q 28,-32 55,-6 L 55,60 L -55,60 Z" fill="#8e351a" opacity="0.65" />
                    {/* Mid rolling clay hill */}
                    <path d="M -55,8 Q -20,-18 14,4 Q 34,-12 55,10 L 55,60 L -55,60 Z" fill="#b44928" />
                    <path d="M -55,8 Q -20,-18 14,4" fill="none" stroke="#f4a27d" strokeWidth="1.5" opacity="0.48" />
                    {/* Foreground quarry terrace */}
                    <path d="M -55,20 Q -6,-2 55,22 L 55,60 L -55,60 Z" fill="#772611" opacity="0.58" />
                    {/* Subtle carved clay / brick ledges */}
                    <g fill="#e07a52" opacity="0.34" stroke="#5c1d0d" strokeWidth="0.6">
                        <rect x="-24" y="-11" width="11" height="4.5" rx="0.8" />
                        <rect x="-12" y="-11" width="10" height="4.5" rx="0.8" />
                        <rect x="-18" y="-6" width="11" height="4.5" rx="0.8" />
                        <rect x="13" y="-6" width="10" height="4.2" rx="0.8" />
                        <rect x="18" y="-1.5" width="9" height="4.2" rx="0.8" />
                    </g>
                    {/* Tiny sunlit top highlight */}
                    <path d="M 16,-10 Q 30,-20 42,-8" fill="none" stroke="#fdba74" strokeWidth="1.3" opacity="0.45" />
                </g>
            );

        case "pasture":
            return (
                <g pointerEvents="none">
                    {/* Sunlit meadow patches */}
                    <path d="M -55,-2 Q -18,-18 22,-4 Q 38,2 55,-8 L 55,60 L -55,60 Z" fill="#5e9933" opacity="0.45" />
                    <path d="M -55,14 Q -8,-2 55,12 L 55,60 L -55,60 Z" fill="#4b7c27" opacity="0.38" />
                    {/* Soft grass tufts */}
                    <g stroke="#3d691d" strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.45">
                        <path d="M -26,-16 Q -24,-20 -22,-16 M -24,-16 L -24,-21" />
                        <path d="M 24,-12 Q 26,-16 28,-12" />
                        <path d="M -3,3 Q -1,-1 1,3" />
                    </g>
                    {/* Stylized fluffy sheep */}
                    <Sheep x={-16} y={-14} scale={0.95} />
                    <Sheep x={15} y={-18} scale={0.82} />
                    <Sheep x={3} y={-4} scale={0.78} />
                </g>
            );

        case "field":
            return (
                <g pointerEvents="none">
                    {/* Golden harvest highlight */}
                    <ellipse cx="0" cy="-24" rx="28" ry="14" fill="#fef08a" opacity="0.22" />
                    {/* Plowed amber rows */}
                    <g stroke="#925e0b" strokeWidth="1.4" opacity="0.28" fill="none">
                        <path d="M -52,-18 Q 0,-30 52,-14" />
                        <path d="M -52,-9 Q 0,-21 52,-5" />
                        <path d="M -52,0 Q 0,-12 52,4" />
                        <path d="M -52,9 Q 0,-3 52,13" />
                        <path d="M -52,18 Q 0,6 52,22" />
                        <path d="M -52,27 Q 0,15 52,31" />
                    </g>
                    {/* Sunlit golden sheaves */}
                    <WheatSheaf x={-19} y={-15} scale={0.88} tilt={-14} />
                    <WheatSheaf x={0} y={-20} scale={1.0} tilt={2} />
                    <WheatSheaf x={19} y={-14} scale={0.88} tilt={14} />
                </g>
            );

        case "mountain":
            return (
                <g pointerEvents="none">
                    {/* Cool alpine glow */}
                    <ellipse cx="0" cy="-30" rx="24" ry="10" fill="#cbd5e1" opacity="0.22" />
                    {/* Left back peak */}
                    <polygon points="-44,10 -20,-28 2,10" fill="#3b4658" />
                    <polygon points="-20,-28 -9,-8 -20,10 -44,10" fill="#64748b" opacity="0.72" />
                    <polygon points="-20,-28 -26,-18 -21,-16 -17,-19 -14,-17" fill="#e2e8f0" opacity="0.9" />
                    {/* Right back peak */}
                    <polygon points="2,10 24,-24 46,10" fill="#334155" />
                    <polygon points="24,-24 33,-9 24,10 2,10" fill="#526176" opacity="0.75" />
                    <polygon points="24,-24 19,-15 23,-14 27,-16 30,-14" fill="#cbd5e1" opacity="0.88" />
                    {/* Center tall jagged peak */}
                    <polygon points="-26,12 1,-38 28,12" fill="#2c3545" />
                    <polygon points="1,-38 -26,12 1,12 4,-8" fill="#708097" />
                    <polygon points="1,-38 4,-8 1,12 28,12" fill="#334155" />
                    {/* Snow cap */}
                    <polygon points="1,-38 -9,-19 -3,-22 1,-16 6,-22 11,-18" fill="#f8fafc" />
                    <polygon points="1,-38 6,-22 11,-18 1,-16 2,-28" fill="#cbd5e1" opacity="0.7" />
                    {/* Soft valley mist */}
                    <ellipse cx="0" cy="8" rx="40" ry="7" fill="#e2e8f0" opacity="0.14" />
                </g>
            );

        case "desert":
            return (
                <g pointerEvents="none">
                    {/* Sweeping sunlit sand dunes */}
                    <path d="M -55,-2 Q -18,-20 20,-2 Q 38,6 55,-6 L 55,60 L -55,60 Z" fill="#c79b5c" opacity="0.72" />
                    <path d="M -55,-2 Q -18,-20 20,-2" fill="none" stroke="#f8e6be" strokeWidth="1.5" opacity="0.55" />
                    <path d="M -55,16 Q -4,-4 55,18 L 55,60 L -55,60 Z" fill="#b48448" opacity="0.6" />
                    <path d="M -55,16 Q -4,-4 55,18" fill="none" stroke="#f5dfad" strokeWidth="1.2" opacity="0.4" />
                    {/* Small desert oasis pool */}
                    <g transform="translate(15, -18)">
                        <ellipse cx="0" cy="0" rx="8.5" ry="4.2" fill="#38bdf8" opacity="0.75" stroke="#fde68a" strokeWidth="1.2" />
                        <ellipse cx="-2" cy="-0.8" rx="3.2" ry="1.3" fill="#bae6fd" opacity="0.7" />
                        {/* Tiny palm */}
                        <path d="M 6,0 Q 8,-7 5,-12" stroke="#6b4423" strokeWidth="1.3" fill="none" />
                        <path d="M 5,-12 Q 0,-14 -2,-10 M 5,-12 Q 9,-15 11,-11 M 5,-12 Q 3,-17 6,-18" stroke="#2f6f3e" strokeWidth="1.4" fill="none" strokeLinecap="round" />
                    </g>
                    {/* Minimal desert cactus */}
                    <g transform="translate(-19, -12)" fill="#4d7c3f" stroke="#2c4a24" strokeWidth="0.6">
                        <rect x="-1.6" y="-10" width="3.2" height="12" rx="1.6" />
                        <path d="M -1.6,-4 L -4.6,-4 Q -5.8,-4 -5.8,-5.4 L -5.8,-8" fill="none" stroke="#4d7c3f" strokeWidth="2.1" strokeLinecap="round" />
                        <path d="M 1.6,-6 L 4.4,-6 Q 5.6,-6 5.6,-7.4 L 5.6,-9.5" fill="none" stroke="#4d7c3f" strokeWidth="1.9" strokeLinecap="round" />
                    </g>
                </g>
            );
    }
}

function RobberPawn({ x, y, movable }: { x: number; y: number; movable?: boolean }) {
    return (
        <g transform={`translate(${x}, ${y})`} pointerEvents="none">
            {/* Pulsing crimson/gold ring when robber can be moved */}
            {movable && (
                <ellipse
                    cx="0"
                    cy="8"
                    rx="15"
                    ry="6.5"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.2"
                    className="board-robber-aura"
                />
            )}
            <g className={movable ? "board-robber-movable" : undefined}>
                {/* Base ground shadow */}
                <ellipse cx="0" cy="9.5" rx="10.5" ry="4" fill="rgba(0,0,0,0.52)" />
                {/* Classic hooded pawn silhouette */}
                <path
                    d="M -9.5,8.5 C -9.5,3.5 -6,2.5 -4.8,-2.5 L -6.2,-3.8 C -6.5,-5.2 -4.8,-6 -3.5,-6 C -5.8,-7.8 -6.6,-11 -5.6,-14 C -4.6,-17.5 -2.2,-19.8 0,-19.8 C 2.2,-19.8 4.6,-17.5 5.6,-14 C 6.6,-11 5.8,-7.8 3.5,-6 C 4.8,-6 6.5,-5.2 6.2,-3.8 L 4.8,-2.5 C 6,2.5 9.5,3.5 9.5,8.5 Z"
                    fill="url(#catan-robber-body)"
                    stroke={movable ? "#fbbf24" : "#dc2626"}
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                />
                {/* Collar accent */}
                <ellipse cx="0" cy="-4.6" rx="5.2" ry="1.2" fill="rgba(248, 250, 252, 0.25)" />
                {/* Rim highlight */}
                <path
                    d="M -3.2,-14.5 C -2.8,-17 -1.2,-18.2 0,-18.2"
                    fill="none"
                    stroke="rgba(255,255,255,0.45)"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                />
                {/* Glowing hooded eyes hint */}
                <circle cx="-1.8" cy="-12" r="0.85" fill={movable ? "#fde68a" : "#fca5a5"} opacity="0.85" />
                <circle cx="1.8" cy="-12" r="0.85" fill={movable ? "#fde68a" : "#fca5a5"} opacity="0.85" />
            </g>
        </g>
    );
}

export function HexTile({
    q,
    r,
    type,
    cx,
    cy,
    size,
    numberToken,
    hasRobber,
    hexId,
    isDiceMatch = false,
    isRobberMovable = false,
}: Props) {
    const corners = hexCorners(cx, cy, size);
    const points = pointsToString(corners);
    const innerPoints = pointsToString(hexCorners(cx, cy, size - 2.1));
    const clipId = `catan-hex-clip-${hexId ?? `${q}-${r}`}`;

    const getDotsCount = (num: number) => (num <= 7 ? num - 1 : 13 - num);
    const isRed = numberToken === 6 || numberToken === 8;

    const tokenY = hasRobber ? cy + 25 : cy + 19;
    const tokenScale = hasRobber ? 0.8 : 1;

    return (
        <g className="hex-tile">
            <defs>
                <clipPath id={clipId}>
                    <polygon points={points} />
                </clipPath>
            </defs>

            {/* Base terrain fill */}
            <polygon points={points} fill={`url(#catan-grad-${type})`} />

            {/* Clipped vector scenery */}
            <g clipPath={`url(#${clipId})`}>
                <g transform={`translate(${cx}, ${cy})`}>
                    <TerrainScenery type={type} />
                </g>
                {/* Warm sunlit directional sheen */}
                <polygon points={points} fill="url(#catan-tile-sheen)" pointerEvents="none" />

                {/* Warm golden pulse wash on matching dice roll */}
                {isDiceMatch && !hasRobber && (
                    <polygon
                        points={points}
                        fill="#fef08a"
                        opacity="0.18"
                        pointerEvents="none"
                    />
                )}

                {/* Dimmed vignette when robber blocks this hex */}
                {hasRobber && (
                    <polygon
                        points={points}
                        fill="#0f172a"
                        opacity="0.38"
                        pointerEvents="none"
                    />
                )}
            </g>

            {/* Outer interlocking cardboard seam */}
            <polygon
                points={points}
                fill="none"
                stroke="#2e1e11"
                strokeWidth="2.1"
                strokeOpacity="0.62"
                strokeLinejoin="round"
                pointerEvents="none"
            />

            {/* Crisp inner highlight bevel */}
            <polygon
                points={innerPoints}
                fill="none"
                stroke={isDiceMatch && !hasRobber ? "#fde047" : "#fff4d6"}
                strokeWidth={isDiceMatch && !hasRobber ? "2" : "1.1"}
                strokeOpacity={isDiceMatch && !hasRobber ? "0.78" : "0.28"}
                strokeLinejoin="round"
                pointerEvents="none"
            />

            {/* Parchment number token */}
            {numberToken !== null && typeof numberToken === "number" && (
                <g
                    transform={`translate(${cx}, ${tokenY}) scale(${tokenScale})`}
                    opacity={hasRobber ? 0.62 : 1}
                    pointerEvents="none"
                >
                    {/* Glowing ring on matching dice roll */}
                    {isDiceMatch && !hasRobber && (
                        <circle
                            cx="0"
                            cy="0"
                            r="18.5"
                            fill="none"
                            stroke="#facc15"
                            strokeWidth="2.8"
                            className="board-dice-ring"
                        />
                    )}
                    {/* Token contact shadow */}
                    <circle cx="0" cy="1.8" r="15.2" fill="rgba(18, 11, 5, 0.42)" />
                    {/* Outer brass/wood rim */}
                    <circle
                        cx="0"
                        cy="0"
                        r="15.4"
                        fill="url(#catan-token-parchment)"
                        stroke={isDiceMatch && !hasRobber ? "#ca8a04" : "#9c7a49"}
                        strokeWidth={isDiceMatch && !hasRobber ? "2.1" : "1.4"}
                    />
                    {/* Inner ring detail */}
                    <circle
                        cx="0"
                        cy="0"
                        r="13.2"
                        fill="none"
                        stroke="rgba(120, 82, 36, 0.24)"
                        strokeWidth="0.8"
                    />
                    {/* Crisp serif numeral */}
                    <text
                        x="0"
                        y={numberToken >= 10 ? "3.2" : "3.5"}
                        textAnchor="middle"
                        fontSize={numberToken >= 10 ? "13.2" : "14.8"}
                        fontWeight="800"
                        letterSpacing={numberToken >= 10 ? "-0.5" : "0"}
                        fill={isRed ? "#b91c1c" : "#292524"}
                        style={{ fontFamily: 'Georgia, "Times New Roman", ui-serif, serif' }}
                    >
                        {numberToken}
                    </text>
                    {/* Probability pips beneath */}
                    <g transform="translate(0, 8.8)">
                        {Array.from({ length: getDotsCount(numberToken) }).map((_, i, arr) => (
                            <circle
                                key={i}
                                cx={(i - (arr.length - 1) / 2) * 4.1}
                                cy="0"
                                r="1.45"
                                fill={isRed ? "#b91c1c" : "#3f362d"}
                            />
                        ))}
                    </g>
                </g>
            )}

            {/* Robber pawn silhouette */}
            {hasRobber && (
                <RobberPawn
                    x={cx}
                    y={numberToken !== null ? cy + 2 : cy + 5}
                    movable={isRobberMovable}
                />
            )}
        </g>
    );
}
