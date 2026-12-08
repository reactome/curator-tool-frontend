// Runs setCompartmentsFixed() against a live headless cytoscape instance. It reads nothing from
// the service's injected dependencies, so it is called off the prototype rather than building
// the service and the dialog/data services it needs.
import * as cytoscapeModule from 'cytoscape';
import { Core } from 'cytoscape';

import { PathwayDiagramUtilService } from './pathway-diagram-utils';

// allowSyntheticDefaultImports is off (see tsconfig.json), so reach the callable default export
// by hand; the bundled ESM build puts it on `default`.
const cytoscape: typeof cytoscapeModule = (cytoscapeModule as any).default ?? cytoscapeModule;

describe('PathwayDiagramUtilService.setCompartmentsFixed', () => {
  let cy: Core;

  const setFixed = (fixed: boolean) =>
    PathwayDiagramUtilService.prototype.setCompartmentsFixed.call({}, { cy } as any, fixed);

  beforeEach(() => {
    cy = cytoscape({
      headless: true,
      elements: [
        { data: { id: 'c1-outer' }, classes: ['Compartment', 'outer'] },
        { data: { id: 'c1-inner' }, classes: ['Compartment', 'inner'] },
        { data: { id: 'c1-outer-label', compartmentId: 'c1-outer' }, classes: ['Compartment', 'label'] },
        { data: { id: 'p1' }, classes: ['PhysicalEntity', 'Protein'] },
        { data: { id: 'c1-inner_resize_node_nw', compartment: 'c1-inner' }, classes: ['Modification', 'resizing'] },
        { data: { id: 'p1_resize_node_nw', compartment: 'p1' }, classes: ['Modification', 'resizing'] }
      ]
    });
    // As PathwayDiagramUtilService.enableEditing() leaves them.
    cy.nodes().grabify().unpanify();
  });

  afterEach(() => cy.destroy());

  it('stops every compartment layer and label from being dragged', () => {
    setFixed(true);

    expect(cy.nodes('.Compartment').every((node: any) => !node.grabbable())).toBeTrue();
  });

  it('lets a drag on a fixed compartment pan the view, as the background does', () => {
    setFixed(true);

    expect(cy.nodes('.Compartment').every((node: any) => node.pannable())).toBeTrue();
  });

  it('leaves other nodes draggable', () => {
    setFixed(true);

    expect(cy.getElementById('p1').grabbable()).toBeTrue();
  });

  it('does not lock nodes, which would be written into the uploaded JSON', () => {
    setFixed(true);

    expect(cy.nodes().every((node: any) => !node.locked())).toBeTrue();
  });

  it('removes resize widgets of compartments only', () => {
    setFixed(true);

    expect(cy.getElementById('c1-inner_resize_node_nw').length).toBe(0);
    expect(cy.getElementById('p1_resize_node_nw').length).toBe(1);
  });

  it('makes compartments draggable again when unfixed', () => {
    setFixed(true);
    setFixed(false);

    const compartments = cy.nodes('.Compartment');
    expect(compartments.every((node: any) => node.grabbable() && !node.pannable())).toBeTrue();
  });
});

describe('PathwayDiagramUtilService.snapModificationToParentBoundary', () => {
  let cy: Core;

  // The helpers it calls live on the prototype, so use that as `this`.
  const snap = (modNode: any) =>
    PathwayDiagramUtilService.prototype.snapModificationToParentBoundary.call(
      PathwayDiagramUtilService.prototype, modNode, cy);

  // p1 spans x: 50..150, y: 80..120
  beforeEach(() => {
    cy = cytoscape({
      headless: true,
      // Keep the given positions; the default layout would reset them all to the origin.
      layout: { name: 'preset' },
      elements: [
        { data: { id: 'p1', reactomeId: 1, width: 100, height: 40 }, position: { x: 100, y: 100 }, classes: ['PhysicalEntity', 'Protein'] },
        // A second drawing of the same entity, elsewhere in the diagram
        { data: { id: 'p2', reactomeId: 1, width: 100, height: 40 }, position: { x: 500, y: 500 }, classes: ['PhysicalEntity', 'Protein'] },
        { data: { id: 'm1', nodeId: 'p1', nodeReactomeId: 1, width: 20, height: 20 }, position: { x: 100, y: 80 }, classes: ['Modification'] }
      ]
    });
  });

  afterEach(() => cy.destroy());

  const moveAndSnap = (pos: { x: number, y: number }) => {
    const mod = cy.getElementById('m1');
    mod.position(pos);
    snap(mod);
    return mod.position();
  };

  it('projects a point outside the node onto the nearest edge', () => {
    expect(moveAndSnap({ x: 120, y: 20 })).toEqual({ x: 120, y: 80 });
    expect(moveAndSnap({ x: 200, y: 110 })).toEqual({ x: 150, y: 110 });
  });

  it('projects a point beyond a corner onto that corner', () => {
    expect(moveAndSnap({ x: 0, y: 0 })).toEqual({ x: 50, y: 80 });
  });

  it('projects a point inside the node onto the nearest edge', () => {
    expect(moveAndSnap({ x: 60, y: 100 })).toEqual({ x: 50, y: 100 });
    expect(moveAndSnap({ x: 100, y: 115 })).toEqual({ x: 100, y: 120 });
  });

  it('uses the drawn occurrence named by nodeId, not another with the same reactomeId', () => {
    expect(moveAndSnap({ x: 480, y: 480 })).toEqual({ x: 150, y: 120 });
  });
});

describe('PathwayDiagramUtilService.markLoadedFlowLines', () => {
  let cy: Core;

  const mark = () => PathwayDiagramUtilService.prototype.markLoadedFlowLines.call({}, cy);

  beforeEach(() => {
    cy = cytoscape({
      headless: true,
      elements: [
        { data: { id: '1', reactomeId: 101 }, classes: ['PhysicalEntity', 'Protein'] },
        { data: { id: '2', reactomeId: 202 }, classes: ['Pathway', 'SUB'] },
        { data: { id: '3', reactomeId: 303 }, classes: ['reaction'] },
        { data: { id: '4', reactomeId: 404 }, classes: ['PhysicalEntity', 'EntitySet'] },
        // As ngx-reactome-diagram builds a saved diagram's FlowLine and entity set links
        { data: { id: 'flow', source: '1', target: '2' }, classes: ['production', 'outgoing'], selectable: false },
        { data: { id: 'member', source: '1', target: '4' }, classes: ['set-to-member', 'incoming'], selectable: false },
        { data: { id: 'output', source: '3', target: '1', reactomeId: 303 }, classes: ['production', 'outgoing', 'reaction'] }
      ]
    });
  });

  afterEach(() => cy.destroy());

  it('tags a loaded link as a FlowLine, as createFlowLine() does', () => {
    mark();

    const flow = cy.getElementById('flow');
    expect(flow.data('edgeType')).toBe('FlowLine');
    expect(flow.data('hyperEdgeId')).toBe('101-202');
    expect(flow.selectable()).toBeTrue();
  });

  it('leaves reaction edges and entity set links alone', () => {
    mark();

    expect(cy.getElementById('output').data('edgeType')).toBeUndefined();
    expect(cy.getElementById('member').data('edgeType')).toBeUndefined();
  });

  it('does not overwrite an already tagged FlowLine', () => {
    cy.getElementById('flow').data({ edgeType: 'FlowLine', hyperEdgeId: 'original' });

    mark();

    expect(cy.getElementById('flow').data('hyperEdgeId')).toBe('original');
  });
});

// Selecting an entity selects its PTMs (Modification nodes) too, see PathwayDiagramComponent.handleReactomeEvent().
// Counting them hid "Add Flow Line" for every entity with PTMs.
describe('PathwayDiagramUtilService flow lines from an entity with PTMs', () => {
  let cy: Core;
  let utils: { id2hyperEdge: Map<number | string, any> };

  const diagramComp = () => ({ isEditing: true, diagram: { cy } } as any);
  const isAddable = (element: any) =>
    PathwayDiagramUtilService.prototype.isFlowLineAddable.call(utils, element, diagramComp());
  const add = (elementUnderMouse: any) =>
    PathwayDiagramUtilService.prototype.addFlowLine.call(utils, elementUnderMouse, diagramComp());

  beforeEach(() => {
    utils = { id2hyperEdge: new Map() };
    cy = cytoscape({
      headless: true,
      elements: [
        { data: { id: '1', reactomeId: 101 }, classes: ['PhysicalEntity', 'Protein'] },
        // As ngx-reactome-diagram builds an entity's nodeAttachments
        { data: { id: '1-901', reactomeId: 901, nodeId: '1', nodeReactomeId: 101 }, classes: 'Modification' },
        { data: { id: '1-902', reactomeId: 902, nodeId: '1', nodeReactomeId: 101 }, classes: 'Modification' },
        { data: { id: '2', reactomeId: 202 }, classes: ['Pathway', 'SUB'] }
      ]
    });
    // The entity and its PTMs, as clicking the entity leaves them
    cy.nodes('#1, #1-901, #1-902').select();
  });

  afterEach(() => cy.destroy());

  it('offers a flow line from the selected entity to the pathway under the mouse', () => {
    expect(isAddable(cy.getElementById('2'))).toBeTrue();
  });

  it('offers a flow line when the entity and the pathway are both selected', () => {
    cy.getElementById('2').select();

    expect(isAddable(cy.getElementById('2'))).toBeTrue();
    expect(isAddable(cy.getElementById('1'))).toBeTrue();
  });

  it('adds the flow line between the entity and the pathway', () => {
    cy.getElementById('2').select();

    add(cy.getElementById('2'));

    const flowLines = cy.edges().filter((edge: any) => edge.data('edgeType') === 'FlowLine');
    expect(flowLines.length).toBe(1);
    expect(flowLines[0].source().id()).toBe('1');
    expect(flowLines[0].target().id()).toBe('2');
    expect(utils.id2hyperEdge.has('101-202')).toBeTrue();
  });

  it('still offers nothing for the entity alone', () => {
    expect(isAddable(cy.getElementById('1'))).toBeFalse();
  });
});
