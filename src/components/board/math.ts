// Math constants and functions for SVG board rendering
import type { Edge, Hex, ResourceType, Vertex } from "../../lib/types";

export const HEX_SIZE = 55;
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;
export const HEX_HEIGHT = 2 * HEX_SIZE;

export const HARBOR_DOCK_DISTANCE = 44;
export const HARBOR_BADGE_RADIUS = 21;

export interface Point {
    x: number;
    y: number;
}

export interface HarborLayout {
    edgeId: number;
    harborType: ResourceType | "generic";
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    mx: number;
    my: number;
    hx: number;
    hy: number;
    nx: number;
    ny: number;
}

/**
 * Pointy-top axial to pixel coordinates
 */
export function axialToPixel(q: number, r: number): Point {
    const x = HEX_SIZE * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r);
    const y = HEX_SIZE * ((3 / 2) * r);
    return { x, y };
}

/**
 * Scale unit-radius coordinates from the board engine to SVG pixels
 */
export function scaleCoords(x: number, y: number): Point {
    return {
        x: x * HEX_SIZE,
        y: y * HEX_SIZE,
    };
}

/**
 * Compute the 6 corner points of a pointy-top hex
 */
export function hexCorners(cx: number, cy: number, size: number): Point[] {
    return Array.from({ length: 6 }, (_, i) => {
        const angle = (Math.PI / 180) * (60 * i - 30);
        return { x: cx + size * Math.cos(angle), y: cy + size * Math.sin(angle) };
    });
}

/**
 * Convert an array of points into an SVG polygon points string
 */
export function pointsToString(points: Point[]): string {
    return points.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
}

/**
 * Compute outward harbor pier & badge layouts using each coastal edge's true
 * owning-hex normal so piers never skew or overlap on 5-6 / 7-8 player boards.
 */
export function getHarborLayouts(
    edges: Edge[],
    vertices: Vertex[],
    hexes: { id: number; q: number; r: number }[],
    dockDistance = HARBOR_DOCK_DISTANCE
): HarborLayout[] {
    const vertexById = new Map<number, Vertex>();
    for (const v of vertices) vertexById.set(v.id, v);

    const hexById = new Map<number, { id: number; q: number; r: number }>();
    for (const h of hexes) hexById.set(h.id, h);

    const layouts: HarborLayout[] = [];

    for (const edge of edges) {
        const v1 = vertexById.get(edge.vertexIds[0]);
        const v2 = vertexById.get(edge.vertexIds[1]);
        if (!v1 || !v2 || !v1.harbor || !v2.harbor) continue;
        if (v1.harbor.type !== v2.harbor.type) continue;

        const commonHexIds = v1.adjacentHexIds.filter(id => v2.adjacentHexIds.includes(id));
        // Harbors only sit on true coastal edges (adjacent to exactly 1 land hex)
        if (commonHexIds.length !== 1) continue;

        const p1 = scaleCoords(v1.x, v1.y);
        const p2 = scaleCoords(v2.x, v2.y);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;

        const owningHex = hexById.get(commonHexIds[0]);
        let dx = mx;
        let dy = my;
        if (owningHex) {
            const center = axialToPixel(owningHex.q, owningHex.r);
            dx = mx - center.x;
            dy = my - center.y;
        }

        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;

        layouts.push({
            edgeId: edge.id,
            harborType: v1.harbor.type,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            mx,
            my,
            hx: mx + nx * dockDistance,
            hy: my + ny * dockDistance,
            nx,
            ny,
        });
    }

    return layouts;
}

/**
 * Calculate the SVG bounding box covering all hexes (and optional harbor badges)
 * with generous coastal ocean padding so no board size ever clips a badge.
 */
export function getBoardBounds(
    hexes: { id?: number; q: number; r: number }[],
    vertices?: Vertex[],
    edges?: Edge[]
) {
    if (hexes.length === 0) {
        return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, centerX: 0, centerY: 0 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const frameExpand = 16; // matches outer wooden island rim

    hexes.forEach(h => {
        const { x, y } = axialToPixel(h.q, h.r);
        const corners = hexCorners(x, y, HEX_SIZE + frameExpand);
        corners.forEach(c => {
            minX = Math.min(minX, c.x);
            minY = Math.min(minY, c.y);
            maxX = Math.max(maxX, c.x);
            maxY = Math.max(maxY, c.y);
        });
    });

    if (vertices && edges) {
        const indexedHexes = hexes.map((h, idx) => ({ id: h.id ?? idx, q: h.q, r: h.r }));
        const harbors = getHarborLayouts(edges, vertices, indexedHexes);
        for (const harbor of harbors) {
            minX = Math.min(minX, harbor.hx - HARBOR_BADGE_RADIUS);
            minY = Math.min(minY, harbor.hy - HARBOR_BADGE_RADIUS);
            maxX = Math.max(maxX, harbor.hx + HARBOR_BADGE_RADIUS);
            maxY = Math.max(maxY, harbor.hy + HARBOR_BADGE_RADIUS);
        }
        const oceanPadding = 34;
        const finalMinX = minX - oceanPadding;
        const finalMinY = minY - oceanPadding;
        const finalMaxX = maxX + oceanPadding;
        const finalMaxY = maxY + oceanPadding;
        return {
            minX: finalMinX,
            minY: finalMinY,
            maxX: finalMaxX,
            maxY: finalMaxY,
            width: finalMaxX - finalMinX,
            height: finalMaxY - finalMinY,
            centerX: (finalMinX + finalMaxX) / 2,
            centerY: (finalMinY + finalMaxY) / 2,
        };
    }

    // Fallback padding when called with hexes only
    const padding = HEX_SIZE * 1.4;
    const finalMinX = minX - padding;
    const finalMinY = minY - padding;
    const finalMaxX = maxX + padding;
    const finalMaxY = maxY + padding;
    return {
        minX: finalMinX,
        minY: finalMinY,
        maxX: finalMaxX,
        maxY: finalMaxY,
        width: finalMaxX - finalMinX,
        height: finalMaxY - finalMinY,
        centerX: (finalMinX + finalMaxX) / 2,
        centerY: (finalMinY + finalMaxY) / 2,
    };
}

/**
 * Determine whether a hex color string is perceptually light (for contrast outlines)
 */
export function isLightColor(color: string): boolean {
    const trimmed = color.trim().toLowerCase();
    if (trimmed === "white" || trimmed === "yellow" || trimmed === "ivory" || trimmed === "cream") {
        return true;
    }
    const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!hexMatch) return false;
    let hex = hexMatch[1];
    if (hex.length === 3) {
        hex = hex.split("").map(ch => ch + ch).join("");
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.68;
}
