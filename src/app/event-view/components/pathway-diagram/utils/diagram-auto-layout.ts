/**
 * "Auto Layout" for the pathway diagram editor: rearrange the selected reactions, or the whole
 * diagram, so that each reaction reads left to right (inputs, reaction, outputs, with catalysts and
 * regulators beside the reaction), nodes don't overlap, and lines are straight.
 *
 * This file maps the cytoscape network onto the plain geometry of auto-layout.ts and back. What it
 * adds is what makes a Reactome diagram more than a graph, none of which cytoscape knows about:
 *
 * - Compartments are drawn boxes, not cytoscape parents, so the compartment of an entity is only
 *   where it is drawn. Moving an entity out of its box would silently put it in another
 *   compartment. So each compartment is laid out on its own, inside its box and around the
 *   compartments drawn inside it, and the overlap pass may never push a node out.
 * - A membrane entity (a receptor, a channel) is drawn across a compartment's border. It may slide
 *   along that border but not leave it.
 * - A complex's subunits are separate nodes drawn inside its box (see entity-z-order.ts), and
 *   modifications (PTMs) are drawn on an entity's border. Both move with their entity, by the same
 *   amount, and are never laid out on their own.
 * - In editing mode a reaction is a HyperEdge: bend points and input/output hubs are nodes of
 *   their own. Once the participants have moved, bend points placed for the old positions only make
 *   lines zigzag, so they are removed from every reaction that moved, and the hubs are put between
 *   the reaction and its inputs or outputs again.
 *
 * Compartments themselves are never moved or resized.
 */

import { Core } from 'cytoscape';
import { EDGE_POINT_CLASS, INPUT_HUB_CLASS, LABEL_CLASS, OUTPUT_HUB_CLASS } from 'src/app/core/models/reactome-instance.model';
import {
    applyConstraint, Box, computeLayeredLayout, DEFAULT_LAYERED_OPTIONS, DEFAULT_OVERLAP_OPTIONS, findFreeOffset,
    LayeredLayoutOptions, LayoutEdge, LayoutRect, PlacementConstraint, Position, resolveOverlaps
} from './auto-layout';
import { getCompartmentLayerKey } from './compartment-z-order';
import { getModificationNodes } from './node-alias';

export type AutoLayoutScope = 'selection' | 'diagram';

/** What the PathwayDiagramUtilService provides here; an interface so tests can pass a stub. */
export interface AutoLayoutHost {
    getHyperEdgeId(element: any): any;
    /** Remove a bend point of a HyperEdge, joining its two edges (see HyperEdge.removeNode()). */
    removePoint(element: any): void;
}

export interface AutoLayoutReport {
    /** Number of entities, reactions and pathway nodes moved (not counting subunits and PTMs). */
    moved: number;
    /** Names of compartments whose nodes could not all be placed without overlapping. */
    crowdedCompartments: string[];
}

/**
 * Distances below are for a diagram whose entities are this tall, as in the diagram JSON, and are
 * scaled to the entities actually drawn: the diagram library draws everything at a larger scale
 * (twice the JSON size at the time of writing), and gaps that don't scale with it come out half as
 * wide as meant, with catalysts touching their reactions.
 */
const REFERENCE_ENTITY_HEIGHT = 40;
/** Space kept between a node and the border of its compartment. */
const COMPARTMENT_PADDING = 20;
/** How far a hub is put from its reaction, at most, and as a fraction of the way to its entities. */
const HUB_MAX_DISTANCE = 60;
const HUB_FRACTION = 0.4;
/** Tighter spacing, tried when the normal one does not fit in the compartment. */
const COMPACT_OPTIONS: LayeredLayoutOptions = { layerGap: 40, nodeGap: 15 };
/** Grid step when looking for a free place for a laid-out compartment (see findFreeOffset()). */
const PLACEMENT_STEP = 10;

/** The distances above, scaled to the diagram. */
interface Spacing {
    padding: number;
    margin: number;
    hubMaxDistance: number;
    layered: LayeredLayoutOptions;
    compact: LayeredLayoutOptions;
    placementStep: number;
}
/** Key of the group of nodes drawn outside every compartment. */
const NO_COMPARTMENT = '';

interface Compartment {
    key: string;
    name: string;
    /** Where nodes of this compartment may go: the inner layer, or the only one. */
    inner: Box;
    /** The whole drawn compartment: the outer layer, or the only one. */
    outer: Box;
    area: number;
}

/**
 * Lay out the selected reactions and entities, or the whole diagram, in cy. Expects editing mode
 * (reactions expanded into HyperEdges). The caller takes the undo snapshot and marks the diagram
 * edited.
 */
export function autoLayoutDiagram(cy: Core, scope: AutoLayoutScope, host: AutoLayoutHost): AutoLayoutReport {
    const ctx = buildContext(cy, host);
    if (!ctx)
        return { moved: 0, crowdedCompartments: [] };
    const { spacing, roots, compartments, key2compartment, edges, id2rect } = ctx;
    const movableIds = getMovableIds(ctx, scope);
    if (movableIds.size === 0)
        return { moved: 0, crowdedCompartments: [] };

    // Where each movable root belongs.
    const group2ids = new Map<string, string[]>();
    const constraints = new Map<string, PlacementConstraint>();
    for (const id of movableIds) {
        const rect = id2rect.get(id)!;
        const placement = placeInCompartments(rect, compartments, spacing);
        if (!group2ids.has(placement.group))
            group2ids.set(placement.group, []);
        group2ids.get(placement.group)!.push(id);
        constraints.set(id, placement.constraint);
    }

    // Lay out each compartment's share, where it is drawn now, or as near to that as there is room.
    const fixedBoxes = roots.filter(node => !movableIds.has(node.id())).map(node => getBox(node));
    group2ids.forEach((ids, group) => {
        const compartment = key2compartment.get(group);
        const container = compartment ? shrink(compartment.inner, spacing.padding) : undefined;
        const rects = ids.map(id => id2rect.get(id)!);
        const inGroup = new Set(ids);
        const groupEdges = edges.filter(edge => inGroup.has(edge.source) && inGroup.has(edge.target));
        let positions = computeLayeredLayout(rects, groupEdges, spacing.layered);
        if (container && !fits(positions, id2rect, container))
            positions = computeLayeredLayout(rects, groupEdges, spacing.compact);
        if (positions.size === 0)
            return;
        if (container && !fits(positions, id2rect, container))
            squeeze(positions, id2rect, container);
        placeGroup(positions, id2rect, container);
        // Then move it clear of the compartments drawn inside this one and, for a selection, of
        // everything left in place. Pinned (membrane) nodes are left out of the test: they sit on
        // the border of an inner compartment by definition, and are put back on it below anyway.
        const free = [...positions.keys()].filter(id => {
            const c = constraints.get(id)!;
            return c.fixX === undefined && c.fixY === undefined;
        });
        const avoid = free.length > 0 ? constraints.get(free[0])!.avoid ?? [] : [];
        const placed = free.map(id => ({ ...id2rect.get(id)!, ...positions.get(id)! }));
        const reach = container ? Math.max(container.x2 - container.x1, container.y2 - container.y1) :
            Math.max(...placed.map(r => r.width)) * 20;
        // Clearing the nodes left in place is only worth a short move: a selected reaction thrown
        // across the compartment to the first empty spot would be lost to the curator who is
        // looking at it, so beyond that, overlaps are left to resolveOverlaps().
        const size = placed.length === 0 ? 0 : Math.max(
            Math.max(...placed.map(r => r.x + r.width / 2)) - Math.min(...placed.map(r => r.x - r.width / 2)),
            Math.max(...placed.map(r => r.y + r.height / 2)) - Math.min(...placed.map(r => r.y - r.height / 2)));
        const nearReach = fixedBoxes.length > 0 ? Math.min(reach, 2 * size) : reach;
        const offset = findFreeOffset(placed, container, [...avoid, ...fixedBoxes], spacing.placementStep, nearReach, spacing.margin) ??
            // No room anywhere without overlaps: stay where the nodes were and let resolveOverlaps()
            // do what it can, which still keeps everything in its compartment.
            findFreeOffset(placed, container, avoid, spacing.placementStep, reach, spacing.margin) ?? { x: 0, y: 0 };
        positions.forEach(pos => {
            pos.x += offset.x;
            pos.y += offset.y;
        });
        positions.forEach((pos, id) => {
            const rect = id2rect.get(id)!;
            rect.x = pos.x;
            rect.y = pos.y;
            applyConstraint(rect, constraints.get(id)!);
        });
    });

    return settleAndApply(ctx, movableIds, constraints);
}

/** Everything the layouts need to know about the diagram, read once. */
interface LayoutContext {
    cy: Core;
    host: AutoLayoutHost;
    spacing: Spacing;
    layoutNodes: any[];
    /** For every layout node, the node it moves with (itself, or the complex it is drawn in). */
    id2root: Map<string, any>;
    roots: any[];
    compartments: Compartment[];
    key2compartment: Map<string, Compartment>;
    hyperEdges: Map<any, any[]>;
    edges: RoleEdge[];
    /** Every root's rectangle: where it is now, edited in place by the layouts. */
    id2rect: Map<string, LayoutRect>;
    /** Where every root was before. */
    original: Map<string, Position>;
}

function buildContext(cy: Core, host: AutoLayoutHost): LayoutContext | undefined {
    const layoutNodes = cy.nodes().filter((node: any) => isLayoutNode(node)).toArray();
    if (layoutNodes.length === 0)
        return undefined;
    const id2root = findRoots(layoutNodes);
    const roots = layoutNodes.filter(node => id2root.get(node.id()) === node);
    const compartments = collectCompartments(cy);
    const hyperEdges = groupHyperEdges(cy, host);
    // Rectangles for every root, at their current place. A complex's rectangle is its own box,
    // which holds its subunits.
    const id2rect = new Map<string, LayoutRect>();
    roots.forEach(node => id2rect.set(node.id(), toRect(node)));
    const original = new Map<string, Position>();
    id2rect.forEach((rect, id) => original.set(id, { x: rect.x, y: rect.y }));
    return {
        cy, host, layoutNodes, id2root, roots, compartments, hyperEdges, id2rect, original,
        spacing: getSpacing(layoutNodes),
        key2compartment: new Map(compartments.map(c => [c.key, c])),
        edges: collectLayoutEdges(hyperEdges, id2root),
    };
}

function getMovableIds(ctx: LayoutContext, scope: AutoLayoutScope): Set<string> {
    return scope === 'diagram' ?
        new Set(ctx.roots.map(node => node.id())) :
        collectSelectedRoots(ctx.cy, ctx.hyperEdges, ctx.id2root, ctx.compartments, ctx.spacing);
}

/**
 * The last steps shared by Auto Layout and the AI layout: push the moved nodes off each other and
 * off everything else (which stays put), keeping each in its compartment, then move them in the
 * diagram with their subunits and modifications, and straighten the reactions that moved.
 */
function settleAndApply(ctx: LayoutContext, movableIds: Set<string>, constraints: Map<string, PlacementConstraint>): AutoLayoutReport {
    const { cy, host, spacing, layoutNodes, id2root, roots, compartments, key2compartment, hyperEdges, id2rect, original } = ctx;
    const report: AutoLayoutReport = { moved: 0, crowdedCompartments: [] };
    const movable = [...movableIds].map(id => id2rect.get(id)!);
    const fixed = roots.filter(node => !movableIds.has(node.id())).map(node => id2rect.get(node.id())!);
    const stillOverlapping = resolveOverlaps(movable, fixed, constraints, { ...DEFAULT_OVERLAP_OPTIONS, margin: spacing.margin });
    const crowded = new Set<string>();
    stillOverlapping.forEach(id => {
        const group = placeInCompartments({ ...id2rect.get(id)!, ...original.get(id)! }, compartments, spacing).group;
        crowded.add(key2compartment.get(group)?.name ?? 'outside compartments');
    });
    report.crowdedCompartments = [...crowded].sort();

    // Apply, moving subunits and modifications along.
    const id2riders = new Map<string, any[]>();
    layoutNodes.forEach(node => {
        const root = id2root.get(node.id())!;
        if (root !== node) {
            if (!id2riders.has(root.id()))
                id2riders.set(root.id(), []);
            id2riders.get(root.id())!.push(node);
        }
    });
    const movedNodeIds = new Set<string>();
    cy.batch(() => {
        for (const id of movableIds) {
            const rect = id2rect.get(id)!;
            const before = original.get(id)!;
            const dx = rect.x - before.x;
            const dy = rect.y - before.y;
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)
                continue;
            report.moved++;
            const root = cy.getElementById(id);
            for (const node of [root, ...(id2riders.get(id) ?? [])]) {
                shift(node, dx, dy);
                getModificationNodes(node, cy).forEach((mod: any) => shift(mod, dx, dy));
                movedNodeIds.add(node.id());
            }
        }
    });

    straightenHyperEdges(cy, hyperEdges, movedNodeIds, host, spacing);
    return report;
}

/** A box as the layout assistant takes it. */
export interface AgentBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/** One node in a request to the layout assistant. Coordinates are model coordinates, x/y the center. */
export interface AgentNode {
    id: string;
    name: string;
    kind: 'entity' | 'reaction' | 'pathway';
    x: number;
    y: number;
    width: number;
    height: number;
    compartment: string | null;
    movable: boolean;
    container?: AgentBox;
    avoid?: AgentBox[];
    pinX?: number;
    pinY?: number;
}

/** What the layout assistant (curator-tool-llm, POST /diagram/layout) is sent. */
export interface LayoutAgentRequest {
    nodes: AgentNode[];
    links: { source: string, target: string, role: LinkRole }[];
    compartments: (AgentBox & { id: string, name: string })[];
    instruction?: string;
}

/** The most nodes sent to the layout assistant; the service refuses more. */
export const MAX_AGENT_NODES = 600;

/**
 * Describe the diagram for the layout assistant: the selected part (as Auto Layout Selection
 * reads a selection) or the whole diagram as movable, and for a selection the nodes around it and
 * linked to it as fixed context. Each movable node carries the same limits Auto Layout keeps: its
 * compartment box, the compartments it must stay out of, and a pinned x or y for a node on a
 * compartment's border. The service enforces them, and applyAgentMoves() checks them again.
 * Returns undefined if there is nothing to send.
 */
export function describeForLayoutAgent(cy: Core, scope: AutoLayoutScope, host: AutoLayoutHost): LayoutAgentRequest | undefined {
    const ctx = buildContext(cy, host);
    if (!ctx)
        return undefined;
    const movableIds = getMovableIds(ctx, scope);
    if (movableIds.size === 0)
        return undefined;
    const { spacing, roots, compartments, key2compartment, edges, id2rect } = ctx;

    // Context for a selection: whatever is drawn near it, and whatever it is linked to.
    const included = new Set(movableIds);
    if (scope === 'selection') {
        const region = grow(boxOf([...movableIds].map(id => id2rect.get(id)!)), 400 * spacing.padding / COMPARTMENT_PADDING);
        roots.forEach(node => {
            if (intersects(region, getBox(node)))
                included.add(node.id());
        });
        edges.forEach(edge => {
            if (movableIds.has(edge.source))
                included.add(edge.target);
            if (movableIds.has(edge.target))
                included.add(edge.source);
        });
    }

    const nodes: AgentNode[] = [];
    let region: Box | undefined;
    for (const id of included) {
        const node = ctx.cy.getElementById(id);
        const rect = id2rect.get(id)!;
        const placement = placeInCompartments(rect, compartments, spacing);
        const c = placement.constraint;
        const movable = movableIds.has(id);
        nodes.push({
            id,
            name: String(node.data('displayName') ?? node.data('reactomeId') ?? id),
            kind: isReactionNode(node) ? 'reaction' : node.hasClass('Pathway') ? 'pathway' : 'entity',
            x: Math.round(rect.x), y: Math.round(rect.y), width: rect.width, height: rect.height,
            compartment: key2compartment.get(placement.group)?.name ?? null,
            movable,
            ...(movable && c.container ? { container: toAgentBox(c.container) } : {}),
            ...(movable && c.avoid?.length ? { avoid: c.avoid.map(toAgentBox) } : {}),
            ...(movable && c.fixX !== undefined ? { pinX: c.fixX } : {}),
            ...(movable && c.fixY !== undefined ? { pinY: c.fixY } : {}),
        });
        const box = rectToBox(rect);
        region = region ? { x1: Math.min(region.x1, box.x1), y1: Math.min(region.y1, box.y1), x2: Math.max(region.x2, box.x2), y2: Math.max(region.y2, box.y2) } : box;
    }
    return {
        nodes,
        links: edges.filter(edge => included.has(edge.source) && included.has(edge.target))
            .map(edge => ({ source: edge.source, target: edge.target, role: edge.role })),
        // The compartments in view, drawn by their outer layer
        compartments: compartments.filter(c => region && intersects(c.outer, region))
            .map(c => ({ id: c.key, name: c.name, ...toAgentBox(c.outer) })),
    };
}

/**
 * Apply the moves the layout assistant returned, as one edit: each move is checked again against
 * the node's compartment and border (the service is not trusted with that), nodes left overlapping
 * are pushed apart, and the moved nodes take their subunits and modifications along, as with Auto
 * Layout. Moves of nodes that are not movable layout nodes (unknown ids, subunits, bend points) are
 * ignored. The caller takes the undo snapshot and marks the diagram edited.
 */
export function applyAgentMoves(cy: Core, moves: { id: string, x: number, y: number }[], host: AutoLayoutHost): AutoLayoutReport {
    const ctx = buildContext(cy, host);
    if (!ctx)
        return { moved: 0, crowdedCompartments: [] };
    const movableIds = new Set<string>();
    const constraints = new Map<string, PlacementConstraint>();
    for (const move of moves) {
        const rect = ctx.id2rect.get(String(move.id));
        if (!rect || !Number.isFinite(move.x) || !Number.isFinite(move.y))
            continue;
        // The limits are read from where the node is drawn now, before it moves.
        const constraint = placeInCompartments(rect, ctx.compartments, ctx.spacing).constraint;
        rect.x = move.x;
        rect.y = move.y;
        applyConstraint(rect, constraint);
        movableIds.add(rect.id);
        constraints.set(rect.id, constraint);
    }
    if (movableIds.size === 0)
        return { moved: 0, crowdedCompartments: [] };
    return settleAndApply(ctx, movableIds, constraints);
}

/** JSON has no Infinity: a membrane node's open-ended side becomes a very large number. */
function toAgentBox(box: Box): AgentBox {
    const finite = (v: number) => Number.isFinite(v) ? Math.round(v) : Math.sign(v) * 1e9;
    return { x1: finite(box.x1), y1: finite(box.y1), x2: finite(box.x2), y2: finite(box.y2) };
}

/** The layout distances, scaled by how tall entities are drawn in this diagram (median, at least 1x). */
function getSpacing(layoutNodes: any[]): Spacing {
    const heights = layoutNodes.filter(node => node.hasClass('PhysicalEntity')).map(node => node.height()).sort((a, b) => a - b);
    const median = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : REFERENCE_ENTITY_HEIGHT;
    const unit = Math.max(1, median / REFERENCE_ENTITY_HEIGHT);
    const scale = (options: LayeredLayoutOptions) => ({ layerGap: options.layerGap * unit, nodeGap: options.nodeGap * unit });
    return {
        padding: COMPARTMENT_PADDING * unit,
        margin: DEFAULT_OVERLAP_OPTIONS.margin * unit,
        hubMaxDistance: HUB_MAX_DISTANCE * unit,
        layered: scale(DEFAULT_LAYERED_OPTIONS),
        compact: scale(COMPACT_OPTIONS),
        placementStep: PLACEMENT_STEP * unit,
    };
}

/** Entities, reactions and pathway nodes: what is laid out. */
function isLayoutNode(node: any): boolean {
    if (['Modification', 'Compartment', 'resizing', EDGE_POINT_CLASS, LABEL_CLASS].some(cls => node.hasClass(cls)))
        return false;
    return node.hasClass('PhysicalEntity') || node.hasClass('Pathway') || node.hasClass('reaction');
}

function isReactionNode(node: any): boolean {
    return node.isNode() && node.hasClass('reaction') && !node.hasClass(EDGE_POINT_CLASS);
}

/**
 * For every layout node, the node it moves with: itself, or for a subunit drawn inside a complex,
 * the outermost entity whose box holds it.
 */
function findRoots(nodes: any[]): Map<string, any> {
    const entities = nodes.filter(node => node.hasClass('PhysicalEntity'));
    const id2box = new Map(entities.map(node => [node.id(), getBox(node)]));
    // Largest first, so a container's own root is known before anything inside it.
    const sorted = [...entities].sort((a, b) => area(id2box.get(b.id())!) - area(id2box.get(a.id())!));
    const id2root = new Map<string, any>();
    nodes.forEach(node => id2root.set(node.id(), node));
    sorted.forEach((node, i) => {
        const box = id2box.get(node.id())!;
        for (let j = 0; j < i; j++) {
            const other = sorted[j];
            if (contains(id2box.get(other.id())!, box)) {
                id2root.set(node.id(), id2root.get(other.id()));
                break;
            }
        }
    });
    return id2root;
}

function collectCompartments(cy: Core): Compartment[] {
    const key2layers = new Map<string, any[]>();
    cy.nodes('.Compartment').forEach((node: any) => {
        if (node.hasClass(LABEL_CLASS) || node.hasClass('resizing'))
            return;
        const key = getCompartmentLayerKey(node);
        if (!key2layers.has(key))
            key2layers.set(key, []);
        key2layers.get(key)!.push(node);
    });
    const compartments: Compartment[] = [];
    key2layers.forEach((layers, key) => {
        const inner = layers.find(node => node.hasClass('inner')) ?? layers.find(node => !node.hasClass('outer')) ?? layers[0];
        const outer = layers.find(node => node.hasClass('outer')) ?? layers[0];
        const outerBox = getBox(outer);
        compartments.push({
            key,
            name: outer.data('displayName') ?? inner.data('displayName') ?? key,
            inner: getBox(inner),
            outer: outerBox,
            area: area(outerBox),
        });
    });
    return compartments;
}

/**
 * The compartment a node is laid out in, and where it may go: inside the smallest compartment that
 * holds it, around the compartments drawn inside that one, or, for a node drawn across the border of
 * one of those, on that border.
 */
function placeInCompartments(rect: LayoutRect, compartments: Compartment[], spacing: Spacing): { group: string, constraint: PlacementConstraint } {
    const box = rectToBox(rect);
    const holders = compartments.filter(c => contains(c.inner, box)).sort((a, b) => a.area - b.area);
    const home = holders[0];
    const nested = compartments.filter(c => c !== home && (!home || (c.area < home.area && containsPoint(home.inner, center(c.outer)))));

    const crossed = nested
        .filter(c => intersects(c.outer, box) && !contains(c.inner, box))
        .sort((a, b) => a.area - b.area)[0];
    if (crossed) {
        const o = crossed.outer;
        const distances = [
            { side: 'left', d: Math.abs(rect.x - o.x1) },
            { side: 'right', d: Math.abs(rect.x - o.x2) },
            { side: 'top', d: Math.abs(rect.y - o.y1) },
            { side: 'bottom', d: Math.abs(rect.y - o.y2) },
        ].sort((a, b) => a.d - b.d);
        const vertical = distances[0].side === 'left' || distances[0].side === 'right';
        return {
            group: home?.key ?? NO_COMPARTMENT,
            constraint: vertical ?
                { fixX: rect.x, container: { x1: -Infinity, x2: Infinity, y1: o.y1, y2: o.y2 } } :
                { fixY: rect.y, container: { x1: o.x1, x2: o.x2, y1: -Infinity, y2: Infinity } },
        };
    }
    return {
        group: home?.key ?? NO_COMPARTMENT,
        constraint: {
            container: home ? shrink(home.inner, spacing.padding) : undefined,
            // Only the compartments directly inside home matter: deeper ones are inside those.
            avoid: nested
                .filter(c => !nested.some(other => other !== c && other.area > c.area && contains(other.outer, c.outer)))
                .map(c => grow(c.outer, spacing.padding)),
        },
    };
}

/** The edges of each HyperEdge (reaction or flow line), by its id, as enableEditing() groups them. */
function groupHyperEdges(cy: Core, host: AutoLayoutHost): Map<any, any[]> {
    const id2edges = new Map<any, any[]>();
    cy.edges().forEach((edge: any) => {
        const id = host.getHyperEdgeId(edge);
        if (id === undefined || id === null)
            return;
        if (!id2edges.has(id))
            id2edges.set(id, []);
        id2edges.get(id)!.push(edge);
    });
    return id2edges;
}

/** What a link is to the curator, and to the layout assistant. */
export type LinkRole = 'input' | 'output' | 'catalyst' | 'regulator' | 'flow';

/** A LayoutEdge that also says what kind of link it is. */
interface RoleEdge extends LayoutEdge {
    role: LinkRole;
}

/**
 * The role of a participant from the edge that touches it. The edges of a bent line next to the
 * reaction are restyled as plain inputs (see HyperEdge.expandEdges()), so the role recorded in
 * data, when there is one, is the one to trust.
 */
function getRole(edge: any, participant: any): LinkRole {
    const role = edge.data('role');
    if (role === 'input')
        return 'input';
    if (role === 'output')
        return 'output';
    if (role === 'catalystActivity')
        return 'catalyst';
    if (role === 'regulatedBy')
        return 'regulator';
    if (edge.hasClass('catalysis'))
        return 'catalyst';
    if (edge.hasClass('positive-regulation') || edge.hasClass('negative-regulation'))
        return 'regulator';
    if (edge.hasClass('production'))
        return 'output';
    if (edge.hasClass('consumption'))
        return 'input';
    return edge.source() === participant ? 'input' : 'output';
}

/**
 * Edges between roots: participant to reaction, reaction to participant, along flow lines. Inputs,
 * outputs and flow lines are layered (they set the left-to-right order); catalysts and regulators
 * only pull their entity next to the reaction.
 */
function collectLayoutEdges(hyperEdges: Map<any, any[]>, id2root: Map<string, any>): RoleEdge[] {
    const edges: RoleEdge[] = [];
    const seen = new Set<string>();
    const add = (source: any, target: any, role: LinkRole) => {
        const s = id2root.get(source.id())?.id();
        const t = id2root.get(target.id())?.id();
        if (!s || !t || s === t)
            return;
        const key = `${s}>${t}>${role}`;
        if (seen.has(key))
            return;
        seen.add(key);
        edges.push({ source: s, target: t, role, layered: role === 'input' || role === 'output' || role === 'flow' });
    };
    hyperEdges.forEach(group => {
        const reaction = findReactionNode(group);
        if (reaction) {
            for (const edge of group) {
                for (const end of [edge.source(), edge.target()]) {
                    if (end === reaction || !id2root.has(end.id()))
                        continue;
                    const role = getRole(edge, end);
                    if (role === 'output')
                        add(reaction, end, role);
                    else
                        add(end, reaction, role);
                }
            }
            return;
        }
        // A flow line: from whatever starts it to whatever ends it, through its bend points.
        const starts = group.map(edge => edge.source()).filter(node => id2root.has(node.id()));
        const ends = group.map(edge => edge.target()).filter(node => id2root.has(node.id()));
        starts.forEach(s => ends.forEach(t => add(s, t, 'flow')));
    });
    return edges;
}

function findReactionNode(group: any[]): any {
    for (const edge of group) {
        for (const end of [edge.source(), edge.target()]) {
            if (isReactionNode(end))
                return end;
        }
    }
    return undefined;
}

/**
 * The roots to lay out for the "selection" scope: the selected entities and pathway nodes, every
 * participant of a selected reaction (a reaction is selected by its node, one of its lines, or a
 * bend point), and everything drawn in a selected compartment.
 */
function collectSelectedRoots(cy: Core,
    hyperEdges: Map<any, any[]>,
    id2root: Map<string, any>,
    compartments: Compartment[],
    spacing: Spacing): Set<string> {
    const ids = new Set<string>();
    const addNode = (node: any) => {
        const root = id2root.get(node.id());
        if (root)
            ids.add(root.id());
    };
    const addHyperEdge = (group: any[] | undefined) => {
        group?.forEach(edge => {
            addNode(edge.source());
            addNode(edge.target());
        });
    };
    const edgeId2group = new Map<string, any[]>();
    hyperEdges.forEach(group => group.forEach(edge => edgeId2group.set(edge.id(), group)));
    const selectedCompartments = new Set<string>();

    cy.$(':selected').forEach((element: any) => {
        if (element.isEdge()) {
            addHyperEdge(edgeId2group.get(element.id()));
            return;
        }
        if (element.hasClass('Modification'))
            return; // Selected along with its entity
        if (element.hasClass('Compartment')) {
            const layer = element.hasClass(LABEL_CLASS) ? cy.getElementById(element.data('compartmentId')) : element;
            if (layer.nonempty())
                selectedCompartments.add(getCompartmentLayerKey(layer));
            return;
        }
        if (isReactionNode(element) || element.hasClass(EDGE_POINT_CLASS)) {
            // A reaction node is shared by its whole HyperEdge only; a bend point by its own one.
            const groups = [...hyperEdges.values()].filter(group =>
                group.some(edge => edge.source() === element || edge.target() === element));
            groups.forEach(addHyperEdge);
            addNode(element);
            return;
        }
        addNode(element);
    });

    if (selectedCompartments.size > 0) {
        new Set(id2root.values()).forEach((root: any) => {
            const group = placeInCompartments(toRect(root), compartments, spacing).group;
            if (selectedCompartments.has(group))
                ids.add(root.id());
        });
    }
    return ids;
}

/**
 * Put a laid-out group (centered on (0, 0)) where its nodes are drawn now, then slide it into its
 * container if it fits there.
 */
function placeGroup(positions: Map<string, Position>, id2rect: Map<string, LayoutRect>, container?: Box) {
    const current = boxOf([...positions.keys()].map(id => id2rect.get(id)!));
    let dx = (current.x1 + current.x2) / 2;
    let dy = (current.y1 + current.y2) / 2;
    const laidOut = boxOf([...positions.entries()].map(([id, pos]) => ({ ...id2rect.get(id)!, ...pos })));
    if (container) {
        dx = slideInto(laidOut.x1 + dx, laidOut.x2 + dx, container.x1, container.x2) + dx;
        dy = slideInto(laidOut.y1 + dy, laidOut.y2 + dy, container.y1, container.y2) + dy;
    }
    positions.forEach(pos => {
        pos.x += dx;
        pos.y += dy;
    });
}

/** How far to move [lo, hi] to bring it inside [min, max], or to center it there if it is larger. */
function slideInto(lo: number, hi: number, min: number, max: number): number {
    if (hi - lo > max - min)
        return (min + max) / 2 - (lo + hi) / 2;
    if (lo < min)
        return min - lo;
    if (hi > max)
        return max - hi;
    return 0;
}

/**
 * Bring the centers of a laid-out group (centered on (0, 0)) closer together, the same way in both
 * directions, until the group fits in the container. The nodes overlap afterwards and
 * resolveOverlaps() spreads them out again as far as the compartment allows. Clamping each node into
 * the compartment instead piled whole columns up against its walls, losing the order they were in.
 */
function squeeze(positions: Map<string, Position>, id2rect: Map<string, LayoutRect>, container: Box) {
    const box = boxOf([...positions.entries()].map(([id, pos]) => ({ ...id2rect.get(id)!, ...pos })));
    const factor = Math.min((container.x2 - container.x1) / (box.x2 - box.x1), (container.y2 - container.y1) / (box.y2 - box.y1));
    if (!(factor > 0 && factor < 1))
        return;
    positions.forEach(pos => {
        pos.x *= factor;
        pos.y *= factor;
    });
}

function fits(positions: Map<string, Position>, id2rect: Map<string, LayoutRect>, container: Box): boolean {
    if (positions.size === 0)
        return true;
    const box = boxOf([...positions.entries()].map(([id, pos]) => ({ ...id2rect.get(id)!, ...pos })));
    return box.x2 - box.x1 <= container.x2 - container.x1 && box.y2 - box.y1 <= container.y2 - container.y1;
}

/**
 * Remove the bend points of every HyperEdge that has a moved node, and put its hubs back between
 * the reaction and the entities they gather.
 */
function straightenHyperEdges(cy: Core, hyperEdges: Map<any, any[]>, movedNodeIds: Set<string>, host: AutoLayoutHost,
    spacing: Spacing) {
    hyperEdges.forEach(group => {
        const touched = group.some(edge => movedNodeIds.has(edge.source().id()) || movedNodeIds.has(edge.target().id()));
        if (!touched)
            return;
        const points = new Set<any>();
        group.forEach(edge => {
            for (const end of [edge.source(), edge.target()]) {
                if (end.hasClass(EDGE_POINT_CLASS))
                    points.add(end);
            }
        });
        // A bend point between two others is only removable once one of them has gone, so repeat
        // until nothing more can be removed. Hubs (three or more edges) always stay.
        let removed = true;
        while (removed) {
            removed = false;
            for (const point of points) {
                if (point.removed()) {
                    points.delete(point);
                    continue;
                }
                if (point.hasClass(INPUT_HUB_CLASS) || point.hasClass(OUTPUT_HUB_CLASS) || point.connectedEdges().length !== 2)
                    continue;
                host.removePoint(point);
                if (point.removed()) {
                    points.delete(point);
                    removed = true;
                }
            }
        }
        const reaction = findReactionNode(group.filter(edge => !edge.removed()));
        if (!reaction)
            return;
        for (const hub of points) {
            // What is left is hubs, plus any bend point removePoint() refused; leave those alone.
            if (hub.removed() || hub.connectedEdges().length < 3)
                continue;
            const others = hub.connectedEdges().connectedNodes().filter((node: any) => node !== hub && node !== reaction);
            if (others.length === 0)
                continue;
            let sx = 0;
            let sy = 0;
            others.forEach((node: any) => {
                sx += node.position().x;
                sy += node.position().y;
            });
            const r = reaction.position();
            const vx = sx / others.length - r.x;
            const vy = sy / others.length - r.y;
            const length = Math.hypot(vx, vy);
            if (length < 1)
                continue;
            const distance = Math.min(spacing.hubMaxDistance, length * HUB_FRACTION);
            hub.position({ x: r.x + vx / length * distance, y: r.y + vy / length * distance });
        }
    });
}

function shift(node: any, dx: number, dy: number) {
    const pos = node.position();
    node.position({ x: pos.x + dx, y: pos.y + dy });
}

function toRect(node: any): LayoutRect {
    const pos = node.position();
    return { id: node.id(), x: pos.x, y: pos.y, width: node.width(), height: node.height() };
}

/**
 * The bounds of a node's body, from its position and size. Not boundingBox(), which also counts
 * borders, labels and bounds-expansion (see entity-z-order.ts).
 */
function getBox(node: any): Box {
    return rectToBox(toRect(node));
}

function rectToBox(rect: LayoutRect): Box {
    return { x1: rect.x - rect.width / 2, y1: rect.y - rect.height / 2, x2: rect.x + rect.width / 2, y2: rect.y + rect.height / 2 };
}

function boxOf(rects: LayoutRect[]): Box {
    return {
        x1: Math.min(...rects.map(r => r.x - r.width / 2)),
        y1: Math.min(...rects.map(r => r.y - r.height / 2)),
        x2: Math.max(...rects.map(r => r.x + r.width / 2)),
        y2: Math.max(...rects.map(r => r.y + r.height / 2)),
    };
}

function area(box: Box): number {
    return (box.x2 - box.x1) * (box.y2 - box.y1);
}

function center(box: Box): Position {
    return { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 };
}

/** True if inner lies wholly inside outer and is strictly smaller than it. */
function contains(outer: Box, inner: Box): boolean {
    return outer.x1 <= inner.x1 && outer.y1 <= inner.y1 && outer.x2 >= inner.x2 && outer.y2 >= inner.y2 &&
        area(outer) > area(inner);
}

function containsPoint(box: Box, p: Position): boolean {
    return box.x1 <= p.x && p.x <= box.x2 && box.y1 <= p.y && p.y <= box.y2;
}

function intersects(a: Box, b: Box): boolean {
    return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

function shrink(box: Box, by: number): Box {
    return { x1: box.x1 + by, y1: box.y1 + by, x2: box.x2 - by, y2: box.y2 - by };
}

function grow(box: Box, by: number): Box {
    return shrink(box, -by);
}
