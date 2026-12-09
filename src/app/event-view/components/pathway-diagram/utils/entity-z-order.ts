/**
 * Stack the entity nodes (PhysicalEntity) of a pathway diagram by how they are laid out in it: an
 * entity lying inside the bounds of another one gets a higher z-index, so it is always drawn - and
 * hit-tested - above the entity that surrounds it. The typical case is a Complex drawn with its
 * subunits inside its box, as the Java CuratorTool lays them out.
 *
 * Why this is needed: the subunits are not cytoscape children of their complex. Each one is an
 * ordinary node that happens to sit inside the complex's box, and every entity has the same
 * z-index (1, from the "*" rule in ngx-reactome-cytoscape-style). With equal z-indexes cytoscape
 * draws nodes in the order they were added, i.e. the order of the nodes in the diagram JSON. The
 * Complex style paints a filled octagon as its background image, so a complex listed after its own
 * subunits covers them completely. Seen with CKM [nucleoplasm] (9975469) in the diagram of
 * "Assembly of mediator complex" (PathwayDiagram 9978332): its node (id 39) came after its four
 * subunits (ids 33-36), presumably because the complex was redrawn after they were placed, so the
 * box showed up empty in the editing mode while the Head, Middle and Tail modules, listed before
 * their subunits, showed theirs. An upload writes the nodes back in the same order, so saving the
 * diagram does not fix it; stacking by layout makes the file order irrelevant.
 *
 * Unlike compartments (see compartment-z-order.ts), the z-index is set as a style bypass only and
 * not kept in data: it is derived from the layout, and recomputed every time the network is
 * displayed, so there is nothing to persist with the diagram.
 *
 * Modification (PTM) nodes sit on the boundary of their entity, so they never lie inside it. They
 * take the z-index of the entity they belong to and, being added after it, are drawn above it.
 */

import { Core } from 'cytoscape';

/** The z-index of an entity not lying inside any other one: the default of every element. */
export const ENTITY_BASE_Z_INDEX = 1;

const ENTITY_SELECTOR = 'node.PhysicalEntity';
const MODIFICATION_SELECTOR = 'node.Modification';
const RESIZE_WIDGET_SELECTOR = 'node.resizing';

/**
 * Set the z-index of every entity node in cy to ENTITY_BASE_Z_INDEX plus its depth, which is one
 * level below the deepest other entity whose bounds contain it, or 0 if none does. Modification
 * nodes get the z-index of the entity they are attached to.
 */
export function assignEntityZOrder(cy: Core) {
    const entities = cy.nodes(ENTITY_SELECTOR).not(MODIFICATION_SELECTOR);

    const node2box = new Map<string, Box>();
    entities.forEach(node => {
        node2box.set(node.id(), getBox(node));
    });
    const node2depth = new Map<string, number>();
    // Containers first, so that the depth of every entity around a node is known when it is reached
    const sorted = entities.toArray().sort((a, b) => area(node2box.get(b.id())!) - area(node2box.get(a.id())!));
    for (const node of sorted) {
        const box = node2box.get(node.id())!;
        let depth = 0;
        for (const other of sorted) {
            const otherDepth = node2depth.get(other.id());
            // Not placed yet: no larger than this node, so it cannot contain it. contains() also
            // rejects an entity of the same size, so two entities with identical bounds (e.g. one
            // drawn exactly over the other) stay at the same level and are drawn in file order.
            if (otherDepth === undefined)
                continue;
            if (otherDepth + 1 > depth && contains(node2box.get(other.id())!, box))
                depth = otherDepth + 1;
        }
        node2depth.set(node.id(), depth);
    }

    const node2z = new Map<string, number>();
    entities.forEach(node => {
        const z = ENTITY_BASE_Z_INDEX + node2depth.get(node.id())!;
        node2z.set(node.id(), z);
        node.style('z-index', z);
    });

    // Resize widgets borrow the Modification class (see PathwayDiagramUtils) but are kept above
    // everything by their own z-index, so they stay grabbable on a nested entity: leave them alone.
    cy.nodes(MODIFICATION_SELECTOR).not(RESIZE_WIDGET_SELECTOR).forEach(mod => {
        // nodeId is the cytoscape id of the entity, both for modifications loaded with the diagram
        // and for those added in the editing mode (see InstanceConverter).
        const nodeId = mod.data('nodeId');
        const z = nodeId === undefined || nodeId === null ? undefined : node2z.get(String(nodeId));
        mod.style('z-index', z ?? ENTITY_BASE_Z_INDEX);
    });
}

interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

/**
 * The bounds of a node's body, from its position and size. Not boundingBox(): that also counts
 * borders and bounds-expansion (Gene), which would make a subunit drawn flush with the edge of its
 * complex look as if it stuck out.
 */
function getBox(node: any): Box {
    const pos = node.position();
    const halfWidth = node.width() / 2;
    const halfHeight = node.height() / 2;
    return { x1: pos.x - halfWidth, y1: pos.y - halfHeight, x2: pos.x + halfWidth, y2: pos.y + halfHeight };
}

function area(box: Box): number {
    return (box.x2 - box.x1) * (box.y2 - box.y1);
}

/** True if inner lies wholly inside outer and is strictly smaller than it. */
function contains(outer: Box, inner: Box): boolean {
    return outer.x1 <= inner.x1 && outer.y1 <= inner.y1 && outer.x2 >= inner.x2 && outer.y2 >= inner.y2 &&
        area(outer) > area(inner);
}
