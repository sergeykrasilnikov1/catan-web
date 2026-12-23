import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameState, Hex, Vertex, Edge } from "../../lib/types";
import {
    HARBOR_BADGE_RADIUS,
    HEX_SIZE,
    axialToPixel,
    getBoardBounds,
    getHarborLayouts,
    hexCorners,
    pointsToString,
} from "./math";
import { HexTile, TerrainDefs } from "./HexTile";
import { BoardOverlay } from "./BoardOverlay";
import { RoadPiece } from "./RoadPiece";
import { SettlementPiece } from "./SettlementPiece";
import { CityPiece } from "./CityPiece";
import {
    TreePine,
    BrickWall,
    Wheat,
    Mountain,
    Cloud,
    Minus,
    Plus,
    RotateCcw,
} from "lucide-react";
import { useI18n } from "@/i18n";
import "../../styles/board.css";

interface Props {
    gameState: GameState;
    myPlayerId: string;
    onVertexClick: (vertexId: number) => void;
    onEdgeClick: (edgeId: number) => void;
    onHexClick: (hexId: number) => void;
    compact?: boolean;
    showZoomControls?: boolean;
    interactive?: boolean;
    knightMode?: boolean;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.6;
const ZOOM_STEP = 0.25;
const DRAG_THRESHOLD_PX = 5;
const TOUCH_DRAG_THRESHOLD_PX = 7;

interface ViewState {
    zoom: number;
    panX: number;
    panY: number;
}

const HARBOR_STYLE: Record<
    string,
    { label: string; color: string; rim: string; bgTint: string }
> = {
    generic: { label: "3:1", color: "#475569", rim: "#94a3b8", bgTint: "#f1f5f9" },
    wood: { label: "2:1", color: "#15803d", rim: "#22c55e", bgTint: "#dcfce7" },
    brick: { label: "2:1", color: "#b93815", rim: "#e8643a", bgTint: "#ffedd5" },
    wheat: { label: "2:1", color: "#a16207", rim: "#eab308", bgTint: "#fef9c3" },
    ore: { label: "2:1", color: "#334155", rim: "#64748b", bgTint: "#e2e8f0" },
    wool: { label: "2:1", color: "#4d7c0f", rim: "#84cc16", bgTint: "#ecfccb" },
};

function HarborIcon({ type, color }: { type: string; color: string }) {
    switch (type) {
        case "wood":
            return <TreePine size={14} color={color} strokeWidth={2.5} />;
        case "brick":
            return <BrickWall size={14} color={color} strokeWidth={2.5} />;
        case "wheat":
            return <Wheat size={14} color={color} strokeWidth={2.5} />;
        case "ore":
            return <Mountain size={14} color={color} strokeWidth={2.5} />;
        case "wool":
            return <Cloud size={14} color={color} strokeWidth={2.5} />;
        default:
            return (
                <text
                    x="7"
                    y="12"
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="900"
                    fill={color}
                    style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                >
                    ?
                </text>
            );
    }
}

function HarborPier({
    x1,
    y1,
    x2,
    y2,
    hx,
    hy,
    harborType,
}: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    hx: number;
    hy: number;
    harborType: string;
}) {
    const style = HARBOR_STYLE[harborType] ?? HARBOR_STYLE.generic;

    // Cross-plank slats along both wooden pier rails
    const renderSlats = (ax: number, ay: number, bx: number, by: number, keyPrefix: string) => {
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len;
        const py = dx / len;
        return [0.28, 0.48, 0.68].map((t, i) => {
            const cx = ax + dx * t;
            const cy = ay + dy * t;
            return (
                <line
                    key={`${keyPrefix}-${i}`}
                    x1={cx - px * 4.5}
                    y1={cy - py * 4.5}
                    x2={cx + px * 4.5}
                    y2={cy + py * 4.5}
                    stroke="#d6a56d"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                />
            );
        });
    };

    return (
        <g className="harbor-pier" pointerEvents="none">
            {/* Water shadows beneath piers */}
            <line x1={x1} y1={y1 + 2.5} x2={hx} y2={hy + 2.5} stroke="rgba(6,24,38,0.45)" strokeWidth="8.5" strokeLinecap="round" />
            <line x1={x2} y1={y2 + 2.5} x2={hx} y2={hy + 2.5} stroke="rgba(6,24,38,0.45)" strokeWidth="8.5" strokeLinecap="round" />

            {/* Outer dark timber rails */}
            <line x1={x1} y1={y1} x2={hx} y2={hy} stroke="#4e2e14" strokeWidth="7.4" strokeLinecap="round" />
            <line x1={x2} y1={y2} x2={hx} y2={hy} stroke="#4e2e14" strokeWidth="7.4" strokeLinecap="round" />

            {/* Warm cedar rail core */}
            <line x1={x1} y1={y1} x2={hx} y2={hy} stroke="#8f5c2d" strokeWidth="4.4" strokeLinecap="round" />
            <line x1={x2} y1={y2} x2={hx} y2={hy} stroke="#8f5c2d" strokeWidth="4.4" strokeLinecap="round" />

            {/* Cross-planks */}
            {renderSlats(x1, y1, hx, hy, "l")}
            {renderSlats(x2, y2, hx, hy, "r")}

            {/* Small dock bollards at both coastal vertices */}
            <circle cx={x1} cy={y1} r="2.8" fill="#5e3819" stroke="#d6b482" strokeWidth="0.9" />
            <circle cx={x2} cy={y2} r="2.8" fill="#5e3819" stroke="#d6b482" strokeWidth="0.9" />

            {/* Badge water shadow */}
            <circle cx={hx} cy={hy + 3} r={HARBOR_BADGE_RADIUS} fill="rgba(6,24,38,0.45)" />

            {/* Circular parchment harbor badge */}
            <circle
                cx={hx}
                cy={hy}
                r={HARBOR_BADGE_RADIUS}
                fill="url(#catan-token-parchment)"
                stroke="#4e2e14"
                strokeWidth="2.4"
            />
            <circle
                cx={hx}
                cy={hy}
                r={HARBOR_BADGE_RADIUS - 3.2}
                fill={style.bgTint}
                fillOpacity="0.65"
                stroke={style.rim}
                strokeWidth="1.9"
            />

            {/* Crisp resource icon or '?' */}
            <g transform={`translate(${hx - 7}, ${hy - 14.5})`}>
                <HarborIcon type={harborType} color={style.color} />
            </g>

            {/* Trade ratio pill */}
            <text
                x={hx}
                y={hy + 12}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="900"
                letterSpacing="-0.3"
                fill="#1e293b"
                style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
            >
                {style.label}
            </text>
        </g>
    );
}

function CompassRose({ x, y, radius }: { x: number; y: number; radius: number }) {
    const r = radius;
    const inner = r * 0.28;
    const diag = r * 0.56;
    return (
        <g transform={`translate(${x}, ${y})`} opacity="0.24" pointerEvents="none">
            <circle cx="0" cy="0" r={r * 0.78} fill="none" stroke="#f5e7c4" strokeWidth="1.2" />
            <circle cx="0" cy="0" r={r * 0.68} fill="none" stroke="#f5e7c4" strokeWidth="0.6" strokeDasharray="3 3" />
            {/* Secondary diagonal points */}
            <polygon points={`0,-${inner} ${diag},-${diag} ${inner},0 0,0`} fill="#f5e7c4" opacity="0.55" />
            <polygon points={`${inner},0 ${diag},${diag} 0,${inner} 0,0`} fill="#cbd5e1" opacity="0.45" />
            <polygon points={`0,${inner} -${diag},${diag} -${inner},0 0,0`} fill="#f5e7c4" opacity="0.55" />
            <polygon points={`-${inner},0 -${diag},-${diag} 0,-${inner} 0,0`} fill="#cbd5e1" opacity="0.45" />
            {/* Primary cardinal star */}
            <polygon points={`0,-${r} ${inner * 0.7},0 0,0`} fill="#fffaf0" />
            <polygon points={`0,-${r} -${inner * 0.7},0 0,0`} fill="#c9ab78" />
            <polygon points={`${r},0 0,${inner * 0.7} 0,0`} fill="#fffaf0" />
            <polygon points={`${r},0 0,-${inner * 0.7} 0,0`} fill="#c9ab78" />
            <polygon points={`0,${r} -${inner * 0.7},0 0,0`} fill="#fffaf0" />
            <polygon points={`0,${r} ${inner * 0.7},0 0,0`} fill="#c9ab78" />
            <polygon points={`-${r},0 0,-${inner * 0.7} 0,0`} fill="#fffaf0" />
            <polygon points={`-${r},0 0,${inner * 0.7} 0,0`} fill="#c9ab78" />
            <circle cx="0" cy="0" r="3" fill="#fffaf0" stroke="#4e2e14" strokeWidth="0.8" />
            <text x="0" y={-(r + 7)} textAnchor="middle" fontSize="11" fontWeight="800" fill="#fffaf0" style={{ fontFamily: 'Georgia, serif' }}>N</text>
            <text x="0" y={r + 14} textAnchor="middle" fontSize="9" fontWeight="700" fill="#f5e7c4" style={{ fontFamily: 'Georgia, serif' }}>S</text>
            <text x={r + 11} y="3.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#f5e7c4" style={{ fontFamily: 'Georgia, serif' }}>E</text>
            <text x={-(r + 11)} y="3.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#f5e7c4" style={{ fontFamily: 'Georgia, serif' }}>W</text>
        </g>
    );
}

export function HexBoard({
    gameState,
    myPlayerId,
    onVertexClick,
    onEdgeClick,
    onHexClick,
    compact = false,
    showZoomControls = true,
    interactive,
    knightMode = false,
}: Props) {
    const { t } = useI18n();
    const { hexes, vertices, edges } = gameState;
    const isInteractive =
        interactive ?? (gameState.status !== "lobby" && gameState.status !== "finished");

    const containerRef = useRef<HTMLDivElement | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const suppressTimerRef = useRef<number | null>(null);
    const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const dragRef = useRef<{
        active: boolean;
        pointerId: number;
        startX: number;
        startY: number;
        startPanX: number;
        startPanY: number;
        moved: boolean;
    }>({
        active: false,
        pointerId: -1,
        startX: 0,
        startY: 0,
        startPanX: 0,
        startPanY: 0,
        moved: false,
    });
    const pinchRef = useRef<{
        active: boolean;
        startDist: number;
        startMidX: number;
        startMidY: number;
        startZoom: number;
        startWorldMidX: number;
        startWorldMidY: number;
        moved: boolean;
    }>({
        active: false,
        startDist: 0,
        startMidX: 0,
        startMidY: 0,
        startZoom: 1,
        startWorldMidX: 0,
        startWorldMidY: 0,
        moved: false,
    });
    const hadMultiTouchRef = useRef(false);
    const suppressClickRef = useRef(false);

    const [view, setView] = useState<ViewState>({ zoom: 1, panX: 0, panY: 0 });
    const viewRef = useRef<ViewState>(view);
    const [isDragging, setIsDragging] = useState(false);

    // Accurate bounding box covering hexes + outer frame + all harbor badges
    const bounds = useMemo(
        () => getBoardBounds(hexes, vertices, edges),
        [hexes, vertices, edges]
    );

    const harborLayouts = useMemo(
        () => getHarborLayouts(edges, vertices, hexes),
        [edges, vertices, hexes]
    );

    // Reset zoom/pan when switching board sizes (e.g. base <-> 5-6 <-> 7-8)
    useEffect(() => {
        const next = { zoom: 1, panX: 0, panY: 0 };
        viewRef.current = next;
        activePointersRef.current.clear();
        dragRef.current.active = false;
        dragRef.current.moved = false;
        pinchRef.current.active = false;
        pinchRef.current.moved = false;
        hadMultiTouchRef.current = false;
        setIsDragging(false);
        setView(next);
    }, [hexes.length]);

    const clampPan = useCallback(
        (panX: number, panY: number, zoom: number) => {
            if (zoom <= 1) {
                const maxPan = Math.max(bounds.width, bounds.height) * 0.15;
                return {
                    panX: Math.max(-maxPan, Math.min(maxPan, panX)),
                    panY: Math.max(-maxPan, Math.min(maxPan, panY)),
                };
            }
            const maxPanX = bounds.width * 0.52;
            const maxPanY = bounds.height * 0.52;
            return {
                panX: Math.max(-maxPanX, Math.min(maxPanX, panX)),
                panY: Math.max(-maxPanY, Math.min(maxPanY, panY)),
            };
        },
        [bounds.width, bounds.height]
    );

    const commitView = useCallback((next: ViewState) => {
        viewRef.current = next;
        setView(next);
    }, []);

    const getSvgScale = useCallback(
        (rect: DOMRect, zoom: number) => {
            const vbW = bounds.width / zoom;
            const vbH = bounds.height / zoom;
            // Account for preserveAspectRatio="xMidYMid meet"
            return Math.max(vbW / (rect.width || 1), vbH / (rect.height || 1));
        },
        [bounds.width, bounds.height]
    );

    const anchorPinch = useCallback(
        (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
            const svg = svgRef.current;
            if (!svg) return;
            const rect = svg.getBoundingClientRect();
            const cur = viewRef.current;
            const scale = getSvgScale(rect, cur.zoom);
            const midX = (p1.x + p2.x) / 2;
            const midY = (p1.y + p2.y) / 2;
            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const rectCenterX = rect.left + rect.width / 2;
            const rectCenterY = rect.top + rect.height / 2;

            pinchRef.current = {
                active: true,
                startDist: dist,
                startMidX: midX,
                startMidY: midY,
                startZoom: cur.zoom,
                startWorldMidX: bounds.centerX + cur.panX + (midX - rectCenterX) * scale,
                startWorldMidY: bounds.centerY + cur.panY + (midY - rectCenterY) * scale,
                moved: false,
            };
        },
        [bounds.centerX, bounds.centerY, getSvgScale]
    );

    const armClickSuppression = useCallback(() => {
        suppressClickRef.current = true;
        if (suppressTimerRef.current !== null) {
            window.clearTimeout(suppressTimerRef.current);
        }
        suppressTimerRef.current = window.setTimeout(() => {
            suppressTimerRef.current = null;
            suppressClickRef.current = false;
        }, 120);
    }, []);

    const clearClickSuppression = useCallback(() => {
        suppressClickRef.current = false;
        if (suppressTimerRef.current !== null) {
            window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
        }
    }, []);

    const handleZoomBy = useCallback(
        (delta: number) => {
            const prev = viewRef.current;
            const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev.zoom + delta).toFixed(2))));
            if (nextZoom === prev.zoom) return;
            const clamped = clampPan(prev.panX, prev.panY, nextZoom);
            commitView({ zoom: nextZoom, panX: clamped.panX, panY: clamped.panY });
        },
        [clampPan, commitView]
    );

    const handleResetView = useCallback(() => {
        commitView({ zoom: 1, panX: 0, panY: 0 });
    }, [commitView]);

    // Non-passive wheel listener for smooth zoom without scrolling the page
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
            const prev = viewRef.current;
            const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * factor));
            if (Math.abs(nextZoom - prev.zoom) < 0.001) return;
            const clamped = clampPan(prev.panX, prev.panY, nextZoom);
            commitView({ zoom: nextZoom, panX: clamped.panX, panY: clamped.panY });
        };

        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, [clampPan, commitView]);

    const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;

        const pointers = activePointersRef.current;
        if (pointers.size === 0) {
            clearClickSuppression();
            hadMultiTouchRef.current = false;
        }

        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointers.size === 1) {
            pinchRef.current.active = false;
            pinchRef.current.moved = false;
            dragRef.current = {
                active: true,
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                startPanX: viewRef.current.panX,
                startPanY: viewRef.current.panY,
                moved: false,
            };
            return;
        }

        // Transitioning into 2+ finger pinch: cancel single-finger drag cleanly
        if (pointers.size === 2) {
            dragRef.current.active = false;
            dragRef.current.moved = false;
            hadMultiTouchRef.current = true;
            suppressClickRef.current = true;
            setIsDragging(true);
            const [p1, p2] = Array.from(pointers.values());
            anchorPinch(p1, p2);
        }
    };

    const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const pointers = activePointersRef.current;
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // Two-finger pinch zoom & midpoint pan
        if (pointers.size >= 2 && pinchRef.current.active && svgRef.current) {
            const [p1, p2] = Array.from(pointers.values());
            const pinch = pinchRef.current;
            if (pinch.startDist < 4) {
                anchorPinch(p1, p2);
                return;
            }
            const midX = (p1.x + p2.x) / 2;
            const midY = (p1.y + p2.y) / 2;
            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            if (dist < 1) return;

            if (
                !pinch.moved &&
                (Math.abs(dist - pinch.startDist) >= 2 ||
                    Math.hypot(midX - pinch.startMidX, midY - pinch.startMidY) >= 2)
            ) {
                pinch.moved = true;
            }

            const rect = svgRef.current.getBoundingClientRect();
            const rectCenterX = rect.left + rect.width / 2;
            const rectCenterY = rect.top + rect.height / 2;
            const nextZoom = Math.max(
                MIN_ZOOM,
                Math.min(MAX_ZOOM, pinch.startZoom * (dist / pinch.startDist))
            );
            const nextScale = getSvgScale(rect, nextZoom);
            const nextPanX = pinch.startWorldMidX - bounds.centerX - (midX - rectCenterX) * nextScale;
            const nextPanY = pinch.startWorldMidY - bounds.centerY - (midY - rectCenterY) * nextScale;
            const clamped = clampPan(nextPanX, nextPanY, nextZoom);
            commitView({ zoom: nextZoom, panX: clamped.panX, panY: clamped.panY });
            return;
        }

        // Single-pointer drag pan
        const drag = dragRef.current;
        if (!drag.active || drag.pointerId !== e.pointerId) return;

        const dxPx = e.clientX - drag.startX;
        const dyPx = e.clientY - drag.startY;
        const dist = Math.hypot(dxPx, dyPx);
        const threshold = e.pointerType === "touch" ? TOUCH_DRAG_THRESHOLD_PX : DRAG_THRESHOLD_PX;

        if (!drag.moved && dist >= threshold) {
            drag.moved = true;
            setIsDragging(true);
            e.currentTarget.setPointerCapture?.(e.pointerId);
        }

        if (drag.moved && svgRef.current) {
            const rect = svgRef.current.getBoundingClientRect();
            const cur = viewRef.current;
            const scale = getSvgScale(rect, cur.zoom);
            const nextPanX = drag.startPanX - dxPx * scale;
            const nextPanY = drag.startPanY - dyPx * scale;
            const clamped = clampPan(nextPanX, nextPanY, cur.zoom);
            commitView({ zoom: cur.zoom, panX: clamped.panX, panY: clamped.panY });
        }
    };

    useEffect(() => {
        const resetPointers = () => {
            activePointersRef.current.clear();
            dragRef.current.active = false;
            dragRef.current.moved = false;
            pinchRef.current.active = false;
            pinchRef.current.moved = false;
            hadMultiTouchRef.current = false;
            setIsDragging(false);
        };
        window.addEventListener("blur", resetPointers);
        return () => {
            window.removeEventListener("blur", resetPointers);
            if (suppressTimerRef.current !== null) {
                window.clearTimeout(suppressTimerRef.current);
                suppressTimerRef.current = null;
            }
        };
    }, []);

    const handlePointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
        const pointers = activePointersRef.current;
        const wasTracked = pointers.delete(e.pointerId);
        try {
            e.currentTarget.releasePointerCapture?.(e.pointerId);
        } catch {
            // Pointer capture may already be released
        }
        if (!wasTracked) return;

        // 3+ -> 2 pointers: re-anchor pinch on the remaining pair without jumping
        if (pointers.size >= 2) {
            const [p1, p2] = Array.from(pointers.values());
            anchorPinch(p1, p2);
            return;
        }

        // 2 -> 1 pointer: end pinch cleanly and re-anchor single-finger drag with zero jump
        if (pointers.size === 1) {
            const [remainingId, remainingPos] = Array.from(pointers.entries())[0];
            pinchRef.current.active = false;
            pinchRef.current.moved = false;
            armClickSuppression();
            dragRef.current = {
                active: true,
                pointerId: remainingId,
                startX: remainingPos.x,
                startY: remainingPos.y,
                startPanX: viewRef.current.panX,
                startPanY: viewRef.current.panY,
                moved: false,
            };
            return;
        }

        // 1 -> 0 pointers: finalize gesture and suppress synthetic click if dragged or pinched
        const shouldSuppress = dragRef.current.moved || hadMultiTouchRef.current;
        if (shouldSuppress) {
            armClickSuppression();
        }
        dragRef.current.active = false;
        dragRef.current.moved = false;
        pinchRef.current.active = false;
        pinchRef.current.moved = false;
        hadMultiTouchRef.current = false;
        setIsDragging(false);
    };

    const handleClickCapture = (e: React.MouseEvent<SVGSVGElement>) => {
        if (suppressClickRef.current) {
            e.stopPropagation();
            e.preventDefault();
            clearClickSuppression();
        }
    };

    const vbWidth = bounds.width / view.zoom;
    const vbHeight = bounds.height / view.zoom;
    const vbMinX = bounds.centerX + view.panX - vbWidth / 2;
    const vbMinY = bounds.centerY + view.panY - vbHeight / 2;

    const oceanSpanX = bounds.width * 1.4;
    const oceanSpanY = bounds.height * 1.4;
    const islandRadius = Math.max(bounds.width, bounds.height) * 0.42;

    const lastRollSum = gameState.lastDiceRoll
        ? gameState.lastDiceRoll[0] + gameState.lastDiceRoll[1]
        : null;

    const activePlayerId = gameState.specialBuildPhaseActive
        ? gameState.specialBuildOrder[gameState.specialBuildIndex] ?? gameState.currentPlayerId
        : gameState.currentPlayerId;
    const isRobberMovable =
        isInteractive &&
        (gameState.phase === "move_robber" || knightMode) &&
        activePlayerId === myPlayerId;

    const compassRadius = Math.max(22, Math.min(34, bounds.width * 0.046));
    const compassX = bounds.minX + compassRadius + 24;
    const compassY = bounds.maxY - compassRadius - 24;

    const playerColorById = useMemo(() => {
        const map = new Map<string, string>();
        for (const p of gameState.players) map.set(p.id, p.color);
        return map;
    }, [gameState.players]);

    const hexPixelCenters = useMemo(
        () => hexes.map(h => ({ hex: h, ...axialToPixel(h.q, h.r) })),
        [hexes]
    );

    const isDefaultView =
        Math.abs(view.zoom - 1) < 0.01 && Math.abs(view.panX) < 1 && Math.abs(view.panY) < 1;

    return (
        <div
            ref={containerRef}
            className="w-full h-full flex items-center justify-center rounded-3xl shadow-inner border border-amber-200/15 overflow-hidden relative bg-[#0c3554]"
        >
            <svg
                ref={svgRef}
                id="catan-board-svg"
                viewBox={`${vbMinX} ${vbMinY} ${vbWidth} ${vbHeight}`}
                preserveAspectRatio="xMidYMid meet"
                className={`board-svg-root${isInteractive ? " board-svg-root--interactive" : ""} w-full h-full`}
                style={{
                    cursor: isDragging ? "grabbing" : "grab",
                    touchAction: isInteractive ? "none" : "pan-y",
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                onClickCapture={handleClickCapture}
            >
                <defs>
                    {/* Deep azure tabletop ocean gradient */}
                    <radialGradient
                        id="catan-ocean-bg"
                        cx="50%"
                        cy="48%"
                        r="62%"
                    >
                        <stop offset="0%" stopColor="#2e89b5" />
                        <stop offset="46%" stopColor="#1c648e" />
                        <stop offset="78%" stopColor="#114468" />
                        <stop offset="100%" stopColor="#092942" />
                    </radialGradient>

                    {/* Soft turquoise coastal shallows glow */}
                    <radialGradient id="catan-coastal-glow" cx="50%" cy="50%" r="50%">
                        <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.28" />
                        <stop offset="82%" stopColor="#0ea5e9" stopOpacity="0.1" />
                        <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
                    </radialGradient>

                    {/* Shared terrain & token gradients */}
                    <TerrainDefs />
                </defs>

                {/* 1. Deep Azure Ocean Backdrop */}
                <rect
                    x={bounds.centerX - oceanSpanX}
                    y={bounds.centerY - oceanSpanY}
                    width={oceanSpanX * 2}
                    height={oceanSpanY * 2}
                    fill="url(#catan-ocean-bg)"
                />

                {/* Coastal shallow-water halo */}
                <circle
                    cx={bounds.centerX}
                    cy={bounds.centerY}
                    r={islandRadius * 1.15}
                    fill="url(#catan-coastal-glow)"
                    pointerEvents="none"
                />

                {/* Subtle concentric shimmer wave rings */}
                <g fill="none" stroke="#bae6fd" pointerEvents="none">
                    <circle
                        cx={bounds.centerX}
                        cy={bounds.centerY}
                        r={islandRadius * 0.88}
                        strokeWidth="1.4"
                        strokeDasharray="18 28"
                        className="board-wave-ring"
                    />
                    <circle
                        cx={bounds.centerX}
                        cy={bounds.centerY}
                        r={islandRadius * 1.02}
                        strokeWidth="1.1"
                        strokeDasharray="24 38"
                        className="board-wave-ring-delayed"
                    />
                    <circle
                        cx={bounds.centerX}
                        cy={bounds.centerY}
                        r={islandRadius * 1.18}
                        strokeWidth="0.9"
                        strokeDasharray="12 42"
                        className="board-wave-ring"
                    />
                </g>

                {/* Delicate drifting wave ripples in the outer ocean */}
                <g fill="none" stroke="#e0f2fe" strokeWidth="1.4" strokeLinecap="round" pointerEvents="none">
                    <path
                        className="board-wave-drift"
                        d={`M ${bounds.minX + 35},${bounds.minY + 62} q 10,-6 20,0 t 20,0`}
                    />
                    <path
                        className="board-wave-drift-slow"
                        d={`M ${bounds.maxX - 95},${bounds.minY + 86} q 12,-6 24,0 t 24,0`}
                    />
                    <path
                        className="board-wave-drift"
                        d={`M ${bounds.maxX - 115},${bounds.maxY - 64} q 11,-5 22,0 t 22,0`}
                    />
                    <path
                        className="board-wave-drift-slow"
                        d={`M ${bounds.minX + 95},${bounds.maxY - 120} q 9,-5 18,0 t 18,0`}
                    />
                </g>

                {/* Subtle compass rose watermark */}
                <CompassRose x={compassX} y={compassY} radius={compassRadius} />

                {/* 2. Continuous Wooden & Parchment Outer Island Bevel Ring */}
                <g className="island-frame" pointerEvents="none">
                    {/* Soft deep shadow beneath the island */}
                    <g fill="rgba(4, 16, 28, 0.45)" transform="translate(0, 7)">
                        {hexPixelCenters.map(({ hex, x, y }) => (
                            <polygon
                                key={`shadow-${hex.id}`}
                                points={pointsToString(hexCorners(x, y, HEX_SIZE + 17))}
                            />
                        ))}
                    </g>

                    {/* Pale turquoise shoreline foam rim */}
                    <g fill="#67c7e2" opacity="0.26">
                        {hexPixelCenters.map(({ hex, x, y }) => (
                            <polygon
                                key={`foam-${hex.id}`}
                                points={pointsToString(hexCorners(x, y, HEX_SIZE + 20))}
                            />
                        ))}
                    </g>

                    {/* Dark walnut outer beveled frame */}
                    <g fill="#422915">
                        {hexPixelCenters.map(({ hex, x, y }) => (
                            <polygon
                                key={`walnut-${hex.id}`}
                                points={pointsToString(hexCorners(x, y, HEX_SIZE + 15))}
                            />
                        ))}
                    </g>

                    {/* Warm carved oak bevel */}
                    <g fill="#7c522d">
                        {hexPixelCenters.map(({ hex, x, y }) => (
                            <polygon
                                key={`oak-${hex.id}`}
                                points={pointsToString(hexCorners(x, y, HEX_SIZE + 11.2))}
                            />
                        ))}
                    </g>

                    {/* Warm parchment / sand coastline ring */}
                    <g fill="#d9be8d">
                        {hexPixelCenters.map(({ hex, x, y }) => (
                            <polygon
                                key={`sand-${hex.id}`}
                                points={pointsToString(hexCorners(x, y, HEX_SIZE + 6.4))}
                            />
                        ))}
                    </g>
                </g>

                {/* 3. Coastal Harbor Piers & Badges */}
                <g className="harbor-layer">
                    {harborLayouts.map(harbor => (
                        <HarborPier
                            key={`harbor-${harbor.edgeId}`}
                            x1={harbor.x1}
                            y1={harbor.y1}
                            x2={harbor.x2}
                            y2={harbor.y2}
                            hx={harbor.hx}
                            hy={harbor.hy}
                            harborType={harbor.harborType}
                        />
                    ))}
                </g>

                {/* 4. Illustrated Terrain Hex Tiles */}
                <g className="tiles-layer">
                    {hexPixelCenters.map(({ hex, x, y }: { hex: Hex; x: number; y: number }) => (
                        <g key={hex.id} id={`hex-${hex.id}`}>
                            <HexTile
                                hexId={hex.id}
                                q={hex.q}
                                r={hex.r}
                                type={hex.type}
                                cx={x}
                                cy={y}
                                size={HEX_SIZE}
                                numberToken={hex.numberToken}
                                hasRobber={hex.hasRobber}
                                isDiceMatch={lastRollSum !== null && hex.numberToken === lastRollSum}
                                isRobberMovable={isRobberMovable}
                            />
                        </g>
                    ))}
                </g>

                {/* 5. Roads */}
                <g className="roads-layer">
                    {edges
                        .filter((e: Edge) => e.road)
                        .map((e: Edge) => (
                            <RoadPiece
                                key={e.id}
                                edge={e}
                                allVertices={vertices}
                                color={playerColorById.get(e.road!.playerId) || "#64748b"}
                            />
                        ))}
                </g>

                {/* 6. Settlements & Cities */}
                <g className="buildings-layer">
                    {vertices
                        .filter((v: Vertex) => v.building)
                        .map((v: Vertex) => {
                            const color = playerColorById.get(v.building!.playerId) || "#64748b";
                            return v.building!.type === "settlement" ? (
                                <SettlementPiece key={v.id} vertex={v} color={color} />
                            ) : (
                                <CityPiece key={v.id} vertex={v} color={color} />
                            );
                        })}
                </g>

                {/* 7. Interactive Legal-Move Highlights & Ghost Previews */}
                <BoardOverlay
                    state={gameState}
                    myPlayerId={myPlayerId}
                    onVertexClick={onVertexClick}
                    onEdgeClick={onEdgeClick}
                    onHexClick={onHexClick}
                    interactive={isInteractive}
                    knightMode={knightMode}
                />
            </svg>

            {/* Floating Zoom Controls */}
            {showZoomControls !== false && (
                <div
                    className={`board-zoom-controls${compact ? " board-zoom-controls--compact" : ""}`}
                    aria-label={t("board.zoomControls")}
                >
                    <button
                        type="button"
                        className="board-zoom-btn min-w-[32px] min-h-[32px]"
                        onClick={() => handleZoomBy(ZOOM_STEP)}
                        disabled={view.zoom >= MAX_ZOOM - 0.01}
                        title={t("board.zoomIn")}
                        aria-label={t("board.zoomIn")}
                    >
                        <Plus size={compact ? 13 : 15} strokeWidth={2.5} />
                    </button>
                    {!compact && (
                        <div className="board-zoom-label hidden sm:inline" title={t("board.zoomCurrent")}>
                            {Math.round(view.zoom * 100)}%
                        </div>
                    )}
                    <button
                        type="button"
                        className="board-zoom-btn min-w-[32px] min-h-[32px]"
                        onClick={() => handleZoomBy(-ZOOM_STEP)}
                        disabled={view.zoom <= MIN_ZOOM + 0.01}
                        title={t("board.zoomOut")}
                        aria-label={t("board.zoomOut")}
                    >
                        <Minus size={compact ? 13 : 15} strokeWidth={2.5} />
                    </button>
                    <button
                        type="button"
                        className="board-zoom-btn min-w-[32px] min-h-[32px]"
                        onClick={handleResetView}
                        disabled={isDefaultView}
                        title={t("board.resetView")}
                        aria-label={t("board.resetView")}
                    >
                        <RotateCcw size={compact ? 12 : 13} strokeWidth={2.4} />
                    </button>
                </div>
            )}
        </div>
    );
}
