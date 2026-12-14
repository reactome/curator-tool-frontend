import * as cytoscapeModule from 'cytoscape';
import { Core } from 'cytoscape';

import { EDGE_POINT_CLASS } from 'src/app/core/models/reactome-instance.model';
import { applyAgentMoves, autoLayoutDiagram, AutoLayoutHost, describeForLayoutAgent } from './diagram-auto-layout';

// allowSyntheticDefaultImports is off (see tsconfig.json), so reach the callable default export
// by hand; the bundled ESM build puts it on `default`.
const cytoscape: typeof cytoscapeModule = (cytoscapeModule as any).default ?? cytoscapeModule;

/** A two-layer compartment, centered at (x, y). */
function compartment(id: string, x: number, y: number, width: number, height: number) {
  return [
    { data: { id: `${id}-outer`, displayName: id, width: width + 20, height: height + 20 }, position: { x, y }, classes: ['Compartment', 'outer'] },
    { data: { id: `${id}-inner`, displayName: id, width, height }, position: { x, y }, classes: ['Compartment', 'inner'] }
  ];
}

function entity(id: string, x: number, y: number, width = 100, height = 40) {
  return { data: { id, reactomeId: id, width, height }, position: { x, y }, classes: ['PhysicalEntity', 'Protein'] };
}

function reaction(id: string, x: number, y: number) {
  return { data: { id, reactomeId: id, reactionId: id, width: 12, height: 12 }, position: { x, y }, classes: ['reaction', 'transition'] };
}

function edge(source: string, target: string, reactomeId: string, classes: string[]) {
  return { data: { id: `${source}--${target}`, source, target, reactomeId }, classes };
}

/** Joins the two edges of a bend point, as HyperEdge.removeNode() does. */
const host: AutoLayoutHost & { removed: string[] } = {
  removed: [],
  getHyperEdgeId: (element: any) => element.data('reactomeId') ?? element.data('hyperEdgeId'),
  removePoint(node: any) {
    const edges = node.connectedEdges();
    const incoming = edges.filter((e: any) => e.target() === node)[0];
    const outgoing = edges.filter((e: any) => e.source() === node)[0];
    const cy = node.cy();
    cy.add({ data: { ...outgoing.data(), id: incoming.source().id() + '--' + outgoing.target().id(), source: incoming.source().id() }, classes: outgoing.classes() });
    cy.remove(edges);
    cy.remove(node);
    this.removed.push(node.id());
  }
};

function makeCy(elements: any[]): Core {
  return cytoscape({
    headless: true,
    styleEnabled: true,
    // The default null layout would move every node to (0, 0)
    layout: { name: 'preset' },
    style: [{ selector: 'node', style: { width: 'data(width)', height: 'data(height)' } }],
    elements
  });
}

function box(cy: Core, id: string) {
  const node = cy.getElementById(id);
  const pos = node.position();
  return { x1: pos.x - node.width() / 2, y1: pos.y - node.height() / 2, x2: pos.x + node.width() / 2, y2: pos.y + node.height() / 2 };
}

function overlaps(cy: Core, a: string, b: string): boolean {
  const p = box(cy, a);
  const q = box(cy, b);
  return p.x1 < q.x2 && q.x1 < p.x2 && p.y1 < q.y2 && q.y1 < p.y2;
}

describe('diagram-auto-layout', () => {
  let cy: Core;

  beforeEach(() => host.removed.length = 0);
  afterEach(() => cy?.destroy());

  /** One reaction in the cytosol, drawn in a muddle: output left of the reaction, input on its right. */
  function muddledReaction() {
    return [
      ...compartment('cytosol', 0, 0, 1200, 800),
      entity('in', 300, 100),
      reaction('r', 0, 0),
      entity('out', -300, -100),
      entity('cat', 400, 300),
      // A subunit drawn inside the input's box, and a PTM on its border
      entity('sub', 300, 100, 40, 20),
      { data: { id: 'ptm', nodeId: 'in', width: 16, height: 16 }, position: { x: 350, y: 80 }, classes: ['PhysicalEntity', 'Modification'] },
      edge('in', 'r', 'r', ['consumption', 'incoming', 'reaction']),
      edge('r', 'out', 'r', ['production', 'outgoing', 'reaction']),
      edge('cat', 'r', 'r', ['catalysis', 'incoming', 'reaction']),
    ];
  }

  it('lays out a reaction left to right, inside its compartment', () => {
    cy = makeCy(muddledReaction());
    const report = autoLayoutDiagram(cy, 'diagram', host);

    expect(report.moved).toBeGreaterThan(0);
    const x = (id: string) => cy.getElementById(id).position().x;
    const y = (id: string) => cy.getElementById(id).position().y;
    expect(x('in')).toBeLessThan(x('r'));
    expect(x('r')).toBeLessThan(x('out'));
    expect(Math.abs(y('in') - y('out'))).toBeLessThan(1);
    expect(Math.abs(x('cat') - x('r'))).toBeLessThan(1);
    for (const id of ['in', 'r', 'out', 'cat']) {
      const b = box(cy, id);
      const c = box(cy, 'cytosol-inner');
      expect(b.x1 >= c.x1 && b.x2 <= c.x2 && b.y1 >= c.y1 && b.y2 <= c.y2).withContext(id).toBeTrue();
    }
    expect(overlaps(cy, 'cat', 'r')).toBeFalse();
    // The compartment itself never moves
    expect(cy.getElementById('cytosol-inner').position()).toEqual({ x: 0, y: 0 });
  });

  it('moves subunits and modifications with their entity', () => {
    cy = makeCy(muddledReaction());
    autoLayoutDiagram(cy, 'diagram', host);
    const inPos = cy.getElementById('in').position();
    const dx = inPos.x - 300;
    const dy = inPos.y - 100;
    expect(cy.getElementById('sub').position()).toEqual({ x: 300 + dx, y: 100 + dy });
    expect(cy.getElementById('ptm').position()).toEqual({ x: 350 + dx, y: 80 + dy });
  });

  it('leaves what is not selected in place', () => {
    cy = makeCy([
      ...muddledReaction(),
      entity('other', -500, 300),
      reaction('r2', -500, 0),
      edge('other', 'r2', 'r2', ['consumption', 'incoming', 'reaction']),
    ]);
    cy.getElementById('r').select();
    autoLayoutDiagram(cy, 'selection', host);
    expect(cy.getElementById('other').position()).toEqual({ x: -500, y: 300 });
    expect(cy.getElementById('r2').position()).toEqual({ x: -500, y: 0 });
    // The selected reaction brought its participants along
    expect(cy.getElementById('in').position().x).toBeLessThan(cy.getElementById('out').position().x);
  });

  it('keeps a membrane entity on its border, and every other node in its own compartment', () => {
    cy = makeCy([
      ...compartment('cytosol', 0, 0, 1600, 1000),
      ...compartment('nucleus', 0, 0, 400, 300),
      // Across the left border of the nucleus (outer box x1 = -210)
      entity('pore', -210, 50),
      reaction('r', -400, 0),
      entity('a', -50, 0),
      edge('a', 'r', 'r', ['consumption', 'incoming', 'reaction']),
      edge('r', 'pore', 'r', ['production', 'outgoing', 'reaction']),
    ]);
    autoLayoutDiagram(cy, 'diagram', host);
    expect(cy.getElementById('pore').position().x).toBe(-210);
    // a is drawn in the nucleus, r in the cytosol around it
    const a = box(cy, 'a');
    const nucleus = box(cy, 'nucleus-inner');
    expect(a.x1 >= nucleus.x1 && a.x2 <= nucleus.x2 && a.y1 >= nucleus.y1 && a.y2 <= nucleus.y2).toBeTrue();
    expect(overlaps(cy, 'r', 'nucleus-outer')).toBeFalse();
  });

  it('removes bend points from a reaction it moved', () => {
    cy = makeCy([
      ...compartment('cytosol', 0, 0, 1200, 800),
      entity('in', 300, 100),
      reaction('r', 0, 0),
      entity('out', -300, -100),
      { data: { id: 'r:150_300', reactomeId: 'r', width: 4, height: 4 }, position: { x: 150, y: 300 }, classes: ['input', EDGE_POINT_CLASS, 'reaction'] },
      edge('in', 'r:150_300', 'r', ['consumption', 'incoming', 'reaction']),
      edge('r:150_300', 'r', 'r', ['consumption', 'incoming', 'reaction']),
      edge('r', 'out', 'r', ['production', 'outgoing', 'reaction']),
    ]);
    autoLayoutDiagram(cy, 'diagram', host);
    expect(host.removed).toEqual(['r:150_300']);
    // The bend point was not laid out as if it were an entity
    expect(cy.getElementById('in').position().x).toBeLessThan(cy.getElementById('r').position().x);
  });

  it('reports nothing moved when nothing is selected', () => {
    cy = makeCy(muddledReaction());
    const report = autoLayoutDiagram(cy, 'selection', host);
    expect(report.moved).toBe(0);
    expect(cy.getElementById('in').position()).toEqual({ x: 300, y: 100 });
  });

  describe('for the layout assistant', () => {
    it('describes the selection as movable, with what is around it as fixed context', () => {
      cy = makeCy([
        ...muddledReaction(),
        entity('far', -5000, 5000),
      ]);
      cy.getElementById('r').select();
      const request = describeForLayoutAgent(cy, 'selection', host)!;
      const byId = new Map(request.nodes.map(n => [n.id, n]));
      expect(['in', 'r', 'out', 'cat'].every(id => byId.get(id)?.movable)).toBeTrue();
      // The subunit moves with its complex and the PTM with its entity: neither is sent on its own.
      expect(byId.has('sub')).toBeFalse();
      expect(byId.has('ptm')).toBeFalse();
      // Far outside the selection and not linked to it
      expect(byId.has('far')).toBeFalse();
      expect(byId.get('in')!.compartment).toBe('cytosol');
      expect(byId.get('in')!.container).toBeDefined();
      expect(byId.get('r')!.kind).toBe('reaction');
      expect(request.links).toContain({ source: 'cat', target: 'r', role: 'catalyst' });
      expect(request.links).toContain({ source: 'r', target: 'out', role: 'output' });
      expect(request.compartments.map(c => c.name)).toEqual(['cytosol']);
      // Plain JSON: no Infinity anywhere
      expect(JSON.stringify(request)).not.toContain('null,');
    });

    it('pins a membrane entity and sends finite boxes for it', () => {
      cy = makeCy([
        ...compartment('cytosol', 0, 0, 1600, 1000),
        ...compartment('nucleus', 0, 0, 400, 300),
        entity('pore', -210, 50),
        reaction('r', -400, 0),
        edge('r', 'pore', 'r', ['production', 'outgoing', 'reaction']),
      ]);
      const pore = describeForLayoutAgent(cy, 'diagram', host)!.nodes.find(n => n.id === 'pore')!;
      expect(pore.pinX).toBe(-210);
      expect(Object.values(pore.container!).every(v => Number.isFinite(v))).toBeTrue();
    });

    it('applies moves inside the rules, with subunits and modifications along', () => {
      cy = makeCy(muddledReaction());
      const report = applyAgentMoves(cy, [
        { id: 'in', x: -100, y: 100 },
        { id: 'out', x: 99999, y: 0 },          // outside the cytosol: kept in it
        { id: 'sub', x: 0, y: 0 },              // a subunit is not moved on its own
        { id: 'nope', x: 0, y: 0 },
      ], host);
      expect(report.moved).toBe(2);
      expect(cy.getElementById('in').position()).toEqual({ x: -100, y: 100 });
      expect(cy.getElementById('sub').position()).toEqual({ x: -100, y: 100 });
      expect(cy.getElementById('ptm').position()).toEqual({ x: -50, y: 80 });
      const out = box(cy, 'out');
      expect(out.x2).toBeLessThanOrEqual(box(cy, 'cytosol-inner').x2);
      // Not moved: nothing asked for it
      expect(cy.getElementById('cat').position()).toEqual({ x: 400, y: 300 });
    });
  });
});
