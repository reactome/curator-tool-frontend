/**
 * The geometry behind "Auto Layout" in the pathway diagram editor: a layered (Sugiyama-style)
 * layout and an overlap-removal pass. Everything here works on plain rectangles and ids, with no
 * cytoscape, so it can be tested on its own; diagram-auto-layout.ts maps a diagram onto it and the
 * results back.
 *
 * Why this is hand-written rather than ELK, dagre or cola: a library would have to be added to
 * package.json, which is kept out of commits in some checkouts (it holds per-machine values), and
 * none of them know the Reactome conventions that matter here anyway: compartments are drawn
 * boxes rather than cytoscape parents, membrane entities sit on a compartment's border, and a
 * complex's subunits are separate nodes inside its box. Those are handled by the caller, through
 * the constraints that resolveOverlaps() takes. What is left is a small, well-known algorithm.
 *
 * The layered layout lays reactions out left to right, the way Reactome diagrams read: inputs in
 * one column, the reaction in the next, its outputs after that. Catalysts and regulators are not
 * part of that flow: they go in the reaction's own column, next to it, so they end up above or
 * below it as curators draw them.
 */

export interface Position {
    x: number;
    y: number;
}

/** A node to lay out: its id, current center, and size. */
export interface LayoutRect {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface LayoutEdge {
    source: string;
    target: string;
    /**
     * True for an edge that orders its ends from left to right: an input to its reaction, a
     * reaction to its output, a flow line. False for one that only pulls its ends together
     * (a catalyst or regulator), which puts the source in the column of its target.
     */
    layered: boolean;
}

export interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export interface LayeredLayoutOptions {
    /** Free space between two neighboring columns. */
    layerGap: number;
    /** Free space between two nodes in one column. */
    nodeGap: number;
}

export const DEFAULT_LAYERED_OPTIONS: LayeredLayoutOptions = {
    // A 130px entity, a gap, a reaction node, a gap, a 130px entity puts the entities about
    // 140px from the reaction, close to RENDERING_CONSTS.DEFAULT_DISTANCE_FROM_REACTION_PE_NODE
    // that the single-reaction layout (HyperEdge.layout()) uses.
    layerGap: 70,
    nodeGap: 30,
};

const ORDER_SWEEPS = 8;
// In a column, how much more a node in the left-to-right flow counts than a catalyst or regulator
// placed beside it (see assignCoordinates()).
const FLOW_WEIGHT = 1e6;
// Coordinate sweeps stop once nothing moves by more than this, or after the maximum.
const MAX_COORDINATE_SWEEPS = 40;
const CONVERGED = 0.5;

/**
 * Lay out the passed nodes in columns. Returns the new center of every node with at least one
 * edge to another passed node, laid out around (0, 0); nodes with no such edge are left out, so
 * that the caller leaves them where they are. Edges with an end outside the passed nodes are
 * ignored.
 *
 * The current positions are used as a starting point wherever the algorithm has a free choice
 * (which way to break a cycle, the order of nodes in a column), so that a diagram that already
 * reads well keeps its shape and the curator still recognizes it.
 */
export function computeLayeredLayout(nodes: LayoutRect[],
    edges: LayoutEdge[],
    options: LayeredLayoutOptions = DEFAULT_LAYERED_OPTIONS): Map<string, Position> {
    const id2node = new Map(nodes.map(node => [node.id, node]));
    const usable = edges.filter(edge => edge.source !== edge.target && id2node.has(edge.source) && id2node.has(edge.target));
    const connected = new Set<string>();
    usable.forEach(edge => {
        connected.add(edge.source);
        connected.add(edge.target);
    });
    const laidOut = nodes.filter(node => connected.has(node.id));
    if (laidOut.length === 0)
        return new Map();

    const id2layer = assignLayers(laidOut, usable);
    const layers = orderLayers(laidOut, usable, id2layer);
    return assignCoordinates(layers, usable, id2node, options);
}

/**
 * Column of each node. Layered edges are made acyclic first: Reactome pathways have cycles
 * (a cofactor recycled by a later reaction, a cyclic pathway such as the TCA cycle) and a layered
 * layout needs a direction. An edge is reversed when it closes a cycle in a depth-first search that
 * visits nodes from left to right as they are drawn now, so the edge that gets reversed is the one
 * that already points backwards on screen.
 */
function assignLayers(nodes: LayoutRect[], edges: LayoutEdge[]): Map<string, number> {
    const layered = edges.filter(edge => edge.layered);
    const succs = new Map<string, string[]>();
    nodes.forEach(node => succs.set(node.id, []));
    layered.forEach(edge => succs.get(edge.source)!.push(edge.target));

    // Drop the back edges of a depth-first search (iterative: a long linear pathway would overflow
    // the stack of a recursive one).
    const byX = [...nodes].sort((a, b) => a.x - b.x || a.y - b.y);
    const state = new Map<string, number>(); // 1: on the current path, 2: done
    const forward = new Map<string, string[]>();
    nodes.forEach(node => forward.set(node.id, []));
    for (const start of byX) {
        if (state.has(start.id))
            continue;
        const stack: { id: string, next: number }[] = [{ id: start.id, next: 0 }];
        state.set(start.id, 1);
        while (stack.length > 0) {
            const top = stack[stack.length - 1];
            const children = succs.get(top.id)!;
            if (top.next >= children.length) {
                state.set(top.id, 2);
                stack.pop();
                continue;
            }
            const child = children[top.next++];
            const childState = state.get(child);
            if (childState === 1)
                continue; // A back edge: leave it out of the layering
            forward.get(top.id)!.push(child);
            if (childState === undefined) {
                state.set(child, 1);
                stack.push({ id: child, next: 0 });
            }
        }
    }

    // Longest path from the sources, in topological order.
    const preds = new Map<string, string[]>();
    nodes.forEach(node => preds.set(node.id, []));
    forward.forEach((targets, source) => targets.forEach(target => preds.get(target)!.push(source)));
    const order = topologicalOrder(nodes, forward, preds);
    const id2layer = new Map<string, number>();
    for (const id of order) {
        const ps = preds.get(id)!;
        id2layer.set(id, ps.length === 0 ? 0 : Math.max(...ps.map(p => id2layer.get(p)!)) + 1);
    }
    // Longest-path layering puts every source in column 0, so an input of a reaction late in the
    // pathway would sit far to its left, with a long edge across everything in between. Pull each
    // source up against its first successor instead.
    for (const id of [...order].reverse()) {
        const ss = forward.get(id)!;
        if (preds.get(id)!.length === 0 && ss.length > 0)
            id2layer.set(id, Math.min(...ss.map(s => id2layer.get(s)!)) - 1);
    }

    // Nodes with only non-layered edges (a catalyst of one reaction, nothing else) go in the column
    // of what they point at.
    const id2layered = new Set<string>();
    layered.forEach(edge => {
        id2layered.add(edge.source);
        id2layered.add(edge.target);
    });
    const pending = nodes.filter(node => !id2layered.has(node.id));
    // Iterated because a node can point at another one that is itself placed only here (a chain of
    // catalysts); each round places whatever now has a placed neighbor.
    let progress = true;
    while (pending.length > 0 && progress) {
        progress = false;
        for (let i = pending.length - 1; i >= 0; i--) {
            const id = pending[i].id;
            const neighborLayers = edges
                .filter(edge => edge.source === id || edge.target === id)
                .map(edge => id2layer.get(edge.source === id ? edge.target : edge.source))
                .filter((layer): layer is number => layer !== undefined);
            if (neighborLayers.length === 0)
                continue;
            id2layer.set(id, Math.round(neighborLayers.reduce((a, b) => a + b, 0) / neighborLayers.length));
            pending.splice(i, 1);
            progress = true;
        }
    }
    // Whatever is left is only linked to others like it: put them all in one column.
    pending.forEach(node => id2layer.set(node.id, 0));

    // Columns may have gone negative when sources were pulled up; start them at 0.
    const min = Math.min(...id2layer.values());
    id2layer.forEach((layer, id) => id2layer.set(id, layer - min));
    return id2layer;
}

function topologicalOrder(nodes: LayoutRect[], succs: Map<string, string[]>, preds: Map<string, string[]>): string[] {
    const indegree = new Map<string, number>();
    nodes.forEach(node => indegree.set(node.id, preds.get(node.id)!.length));
    const queue = nodes.filter(node => indegree.get(node.id) === 0).map(node => node.id);
    const order: string[] = [];
    while (queue.length > 0) {
        const id = queue.shift()!;
        order.push(id);
        for (const s of succs.get(id)!) {
            indegree.set(s, indegree.get(s)! - 1);
            if (indegree.get(s) === 0)
                queue.push(s);
        }
    }
    return order;
}

/**
 * The nodes of each column, top to bottom. Starts from the order on screen, then reduces edge
 * crossings by moving each node toward the mean position of its neighbors (the barycenter
 * heuristic), sweeping left to right and back. Positions are compared as a fraction of the column
 * height, since neighbors can be in columns of any size.
 */
function orderLayers(nodes: LayoutRect[], edges: LayoutEdge[], id2layer: Map<string, number>): string[][] {
    const layerCount = Math.max(...id2layer.values()) + 1;
    const layers: LayoutRect[][] = Array.from({ length: layerCount }, () => []);
    nodes.forEach(node => layers[id2layer.get(node.id)!].push(node));
    const ordered = layers.map(layer => layer.sort((a, b) => a.y - b.y || a.x - b.x).map(node => node.id));

    const neighbors = buildNeighbors(edges);
    const rank = new Map<string, number>();
    const updateRanks = (layer: string[]) => layer.forEach((id, i) => rank.set(id, (i + 0.5) / layer.length));
    ordered.forEach(updateRanks);

    for (let sweep = 0; sweep < ORDER_SWEEPS; sweep++) {
        const indices = [...ordered.keys()];
        if (sweep % 2 === 1)
            indices.reverse();
        for (const i of indices) {
            const layer = ordered[i];
            const key = new Map<string, number>();
            for (const id of layer) {
                const ns = neighbors.get(id) ?? [];
                key.set(id, ns.length === 0 ? rank.get(id)! : ns.reduce((sum, n) => sum + rank.get(n)!, 0) / ns.length);
            }
            // Array.prototype.sort is stable, so ties keep their current order.
            layer.sort((a, b) => key.get(a)! - key.get(b)!);
            updateRanks(layer);
        }
    }
    return ordered;
}

/**
 * x is fixed per column, wide enough for its widest node. y is chosen per column to bring each node
 * as close as possible to the mean y of its neighbors without changing the order or letting nodes
 * get closer than the gap (see placeInOrder()). Repeated a few times, this straightens chains of
 * reactions and centers each reaction on its participants.
 */
function assignCoordinates(layers: string[][],
    edges: LayoutEdge[],
    id2node: Map<string, LayoutRect>,
    options: LayeredLayoutOptions): Map<string, Position> {
    const id2pos = new Map<string, Position>();
    let x = 0;
    layers.forEach((layer, i) => {
        const width = Math.max(...layer.map(id => id2node.get(id)!.width));
        if (i > 0)
            x += options.layerGap;
        const center = x + width / 2;
        // Start with each column stacked and centered on y = 0.
        const heights = layer.map(id => id2node.get(id)!.height);
        const total = heights.reduce((a, b) => a + b, 0) + options.nodeGap * Math.max(0, layer.length - 1);
        let y = -total / 2;
        layer.forEach((id, j) => {
            id2pos.set(id, { x: center, y: y + heights[j] / 2 });
            y += heights[j] + options.nodeGap;
        });
        x += width;
    });

    // A node in the left-to-right flow lines up with its flow neighbors only; a catalyst or regulator
    // (no layered edge) lines up with its reaction. And in a column, the flow node counts far more,
    // so where the two can't both have their wish, the catalyst steps aside and the reaction stays in
    // line with its input and output. With equal pulls both ways, a reaction and its catalyst each
    // wanted the other's place, which the gap between them never allows, so the pair crept down
    // the column on every sweep and never settled.
    const flowNeighbors = buildNeighbors(edges.filter(edge => edge.layered));
    const allNeighbors = buildNeighbors(edges);
    const neighborsOf = (id: string) => flowNeighbors.get(id) ?? allNeighbors.get(id) ?? [];
    const weightOf = (id: string) => flowNeighbors.has(id) ? FLOW_WEIGHT : 1;

    // Swept to convergence, not a fixed number of times: a column placed late in a sweep moves the
    // columns placed before it, so stopping after a set count can leave the input and output of a
    // reaction at different heights, the input having followed the reaction's old place.
    for (let sweep = 0; sweep < MAX_COORDINATE_SWEEPS; sweep++) {
        let maxMove = 0;
        const indices = [...layers.keys()];
        if (sweep % 2 === 1)
            indices.reverse();
        for (const i of indices) {
            const layer = layers[i];
            const desired = layer.map(id => {
                const ns = neighborsOf(id);
                if (ns.length === 0)
                    return id2pos.get(id)!.y;
                return ns.reduce((sum, n) => sum + id2pos.get(n)!.y, 0) / ns.length;
            });
            const gaps = layer.slice(1).map((id, j) =>
                (id2node.get(layer[j])!.height + id2node.get(id)!.height) / 2 + options.nodeGap);
            const ys = placeInOrder(desired, gaps, layer.map(weightOf));
            layer.forEach((id, j) => {
                maxMove = Math.max(maxMove, Math.abs(id2pos.get(id)!.y - ys[j]));
                id2pos.get(id)!.y = ys[j];
            });
        }
        if (maxMove < CONVERGED)
            break;
    }

    // Center on (0, 0) so the caller can put the result wherever it belongs.
    const box = boxOfCenters(layers.flat().map(id => ({ ...id2node.get(id)!, ...id2pos.get(id)! })));
    const cx = (box.x1 + box.x2) / 2;
    const cy = (box.y1 + box.y2) / 2;
    id2pos.forEach(pos => {
        pos.x -= cx;
        pos.y -= cy;
    });
    return id2pos;
}

/**
 * The y of each node in a column that is closest (weighted least squares) to the desired y, keeping
 * the nodes in order and at least gaps[i] apart (between node i and i + 1). Weights default to 1.
 *
 * Shifting each node by the sum of the gaps above it turns this into fitting a non-decreasing
 * sequence, which pool-adjacent-violators solves exactly: walk down the column, merging a node into
 * the block above it whenever it would otherwise have to sit above that block, and put each block
 * at the mean of what its members want.
 */
export function placeInOrder(desired: number[], gaps: number[], weights?: number[]): number[] {
    const offsets: number[] = [0];
    for (let i = 0; i < gaps.length; i++)
        offsets.push(offsets[i] + gaps[i]);
    const targets = desired.map((d, i) => d - offsets[i]);
    // Each block: the weighted sum of its members' targets, their total weight, and how many there are.
    const blocks: { sum: number, weight: number, count: number }[] = [];
    targets.forEach((t, i) => {
        const w = weights?.[i] ?? 1;
        blocks.push({ sum: t * w, weight: w, count: 1 });
        while (blocks.length > 1) {
            const last = blocks[blocks.length - 1];
            const prev = blocks[blocks.length - 2];
            if (prev.sum / prev.weight <= last.sum / last.weight)
                break;
            prev.sum += last.sum;
            prev.weight += last.weight;
            prev.count += last.count;
            blocks.pop();
        }
    });
    const result: number[] = [];
    for (const block of blocks) {
        const value = block.sum / block.weight;
        for (let k = 0; k < block.count; k++)
            result.push(value + offsets[result.length]);
    }
    return result;
}

function buildNeighbors(edges: LayoutEdge[]): Map<string, string[]> {
    const neighbors = new Map<string, string[]>();
    const add = (a: string, b: string) => {
        if (!neighbors.has(a))
            neighbors.set(a, []);
        neighbors.get(a)!.push(b);
    };
    edges.forEach(edge => {
        add(edge.source, edge.target);
        add(edge.target, edge.source);
    });
    return neighbors;
}

/** The bounds of the passed rectangles. */
export function boxOfCenters(rects: LayoutRect[]): Box {
    return {
        x1: Math.min(...rects.map(r => r.x - r.width / 2)),
        y1: Math.min(...rects.map(r => r.y - r.height / 2)),
        x2: Math.max(...rects.map(r => r.x + r.width / 2)),
        y2: Math.max(...rects.map(r => r.y + r.height / 2)),
    };
}

/** Where a movable node may go, for resolveOverlaps(). */
export interface PlacementConstraint {
    /** The node must lie inside this box (its compartment, less some padding). */
    container?: Box;
    /** The node must not overlap these boxes (compartments inside its own). */
    avoid?: Box[];
    /**
     * Pin x (or y) to this value: a membrane entity drawn on the left or right (top or bottom)
     * border of its compartment may slide along the border but not off it.
     */
    fixX?: number;
    fixY?: number;
}

export interface OverlapOptions {
    /** Free space to keep between two nodes. */
    margin: number;
    maxIterations: number;
}

export const DEFAULT_OVERLAP_OPTIONS: OverlapOptions = {
    margin: 12,
    maxIterations: 80,
};

/**
 * Push the movable rectangles apart, in place, until no two of them overlap and none overlaps a
 * fixed one, while keeping each inside its constraint. Each overlap is resolved along the axis
 * where the two overlap least, which is the smallest move; two movable rectangles share it, a
 * fixed one doesn't move.
 *
 * Constraints win over overlaps: a compartment too small for what is in it ends with overlapping
 * nodes rather than nodes moved out of it, since moving an entity out of its compartment would
 * draw it somewhere it is not. Returns the ids of the movable rectangles still overlapping
 * something, so the caller can tell the curator.
 */
export function resolveOverlaps(movable: LayoutRect[],
    fixed: LayoutRect[],
    constraints: Map<string, PlacementConstraint>,
    options: OverlapOptions = DEFAULT_OVERLAP_OPTIONS): Set<string> {
    const all = [...movable.map(rect => ({ rect, isFixed: false })), ...fixed.map(rect => ({ rect, isFixed: true }))];
    const m = options.margin;
    let overlapping = new Set<string>();

    for (let iteration = 0; iteration < options.maxIterations; iteration++) {
        overlapping = new Set<string>();
        // Sweep by left edge so only rectangles that can overlap in x are compared: a diagram can
        // have hundreds of nodes and this runs many times.
        all.sort((a, b) => (a.rect.x - a.rect.width / 2) - (b.rect.x - b.rect.width / 2));
        for (let i = 0; i < all.length; i++) {
            const a = all[i];
            const aRight = a.rect.x + a.rect.width / 2;
            for (let j = i + 1; j < all.length; j++) {
                const b = all[j];
                if (b.rect.x - b.rect.width / 2 >= aRight + m)
                    break;
                if (a.isFixed && b.isFixed)
                    continue;
                const overlapX = (a.rect.width + b.rect.width) / 2 + m - Math.abs(a.rect.x - b.rect.x);
                const overlapY = (a.rect.height + b.rect.height) / 2 + m - Math.abs(a.rect.y - b.rect.y);
                if (overlapX <= 0 || overlapY <= 0)
                    continue;
                if (!a.isFixed)
                    overlapping.add(a.rect.id);
                if (!b.isFixed)
                    overlapping.add(b.rect.id);
                const share = a.isFixed || b.isFixed ? 1 : 0.5;
                if (overlapX < overlapY) {
                    // Ties (same x) are split by id so that identical nodes still come apart.
                    const sign = a.rect.x < b.rect.x || (a.rect.x === b.rect.x && a.rect.id < b.rect.id) ? -1 : 1;
                    if (!a.isFixed)
                        a.rect.x += sign * overlapX * share;
                    if (!b.isFixed)
                        b.rect.x -= sign * overlapX * share;
                }
                else {
                    const sign = a.rect.y < b.rect.y || (a.rect.y === b.rect.y && a.rect.id < b.rect.id) ? -1 : 1;
                    if (!a.isFixed)
                        a.rect.y += sign * overlapY * share;
                    if (!b.isFixed)
                        b.rect.y -= sign * overlapY * share;
                }
            }
        }
        for (const rect of movable) {
            const constraint = constraints.get(rect.id);
            if (!constraint)
                continue;
            for (const box of constraint.avoid ?? []) {
                if (pushOutOf(rect, box, m))
                    overlapping.add(rect.id);
            }
            applyConstraint(rect, constraint);
        }
        if (overlapping.size === 0)
            break;
    }
    // The last pass may have ended with a constraint pushing something back into an overlap.
    return overlapping;
}

/** Move rect out of box along the shorter way out. Returns whether it had to. */
function pushOutOf(rect: LayoutRect, box: Box, margin: number): boolean {
    const left = rect.x + rect.width / 2 + margin - box.x1;
    const right = box.x2 - (rect.x - rect.width / 2 - margin);
    const top = rect.y + rect.height / 2 + margin - box.y1;
    const bottom = box.y2 - (rect.y - rect.height / 2 - margin);
    if (left <= 0 || right <= 0 || top <= 0 || bottom <= 0)
        return false;
    const min = Math.min(left, right, top, bottom);
    if (min === left)
        rect.x -= left;
    else if (min === right)
        rect.x += right;
    else if (min === top)
        rect.y -= top;
    else
        rect.y += bottom;
    return true;
}

/** Put rect back inside its container and on its pinned axis. */
export function applyConstraint(rect: LayoutRect, constraint: PlacementConstraint) {
    const c = constraint.container;
    if (c) {
        rect.x = clamp(rect.x, c.x1 + rect.width / 2, c.x2 - rect.width / 2, (c.x1 + c.x2) / 2);
        rect.y = clamp(rect.y, c.y1 + rect.height / 2, c.y2 - rect.height / 2, (c.y1 + c.y2) / 2);
    }
    if (constraint.fixX !== undefined)
        rect.x = constraint.fixX;
    if (constraint.fixY !== undefined)
        rect.y = constraint.fixY;
}

/** value limited to [min, max], or the fallback if the range is empty (a node wider than its box). */
function clamp(value: number, min: number, max: number, fallback: number): number {
    if (min > max)
        return fallback;
    return Math.min(max, Math.max(min, value));
}

/**
 * The smallest move (dx, dy) of the passed rectangles, as one piece, that keeps them all inside the
 * container (if any) and clear of every obstacle by at least the margin. Tries moves in rings of
 * growing size, step apart, up to maxDistance; returns undefined if none of them is free.
 *
 * A laid-out compartment is put where its nodes were drawn, which may be across a compartment drawn
 * inside it. Leaving that to resolveOverlaps() pushes each node out on its own, by different
 * amounts, which undoes the straight rows the layout just made. Moving the group as a whole first
 * keeps them.
 */
export function findFreeOffset(rects: LayoutRect[],
    container: Box | undefined,
    obstacles: Box[],
    step: number,
    maxDistance: number,
    margin: number = 0): Position | undefined {
    if (rects.length === 0)
        return { x: 0, y: 0 };
    const boxes = rects.map(r => ({ x1: r.x - r.width / 2, y1: r.y - r.height / 2, x2: r.x + r.width / 2, y2: r.y + r.height / 2 }));
    const all = {
        x1: Math.min(...boxes.map(b => b.x1)), y1: Math.min(...boxes.map(b => b.y1)),
        x2: Math.max(...boxes.map(b => b.x2)), y2: Math.max(...boxes.map(b => b.y2)),
    };
    const isFree = (dx: number, dy: number) => {
        if (container && (all.x1 + dx < container.x1 || all.x2 + dx > container.x2 ||
            all.y1 + dy < container.y1 || all.y2 + dy > container.y2))
            return false;
        for (const o of obstacles) {
            // Cheap test on the whole group first; most obstacles are nowhere near it.
            if (!boxesOverlap(all, o, dx, dy, margin))
                continue;
            if (boxes.some(b => boxesOverlap(b, o, dx, dy, margin)))
                return false;
        }
        return true;
    };
    const rings = Math.floor(maxDistance / step);
    for (let ring = 0; ring <= rings; ring++) {
        // The cells on the border of a square of side 2 * ring, nearest first.
        const candidates: Position[] = [];
        for (let i = -ring; i <= ring; i++) {
            for (let j = -ring; j <= ring; j++) {
                if (Math.max(Math.abs(i), Math.abs(j)) === ring)
                    candidates.push({ x: i * step + 0, y: j * step + 0 }); // + 0 turns -0 into 0
            }
        }
        candidates.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
        const free = candidates.find(c => isFree(c.x, c.y));
        if (free)
            return free;
    }
    return undefined;
}

function boxesOverlap(a: Box, b: Box, dx: number, dy: number, margin: number): boolean {
    return a.x1 + dx < b.x2 + margin && b.x1 - margin < a.x2 + dx && a.y1 + dy < b.y2 + margin && b.y1 - margin < a.y2 + dy;
}
