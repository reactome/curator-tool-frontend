import * as cytoscapeModule from 'cytoscape';
import { Core } from 'cytoscape';

import { assignEntityZOrder, ENTITY_BASE_Z_INDEX } from './entity-z-order';

// allowSyntheticDefaultImports is off (see tsconfig.json), so reach the callable default export
// by hand; the bundled ESM build puts it on `default`.
const cytoscape: typeof cytoscapeModule = (cytoscapeModule as any).default ?? cytoscapeModule;

/** An entity node whose top-left corner is at (x, y), as the diagram JSON gives it in prop. */
function entity(id: string, cls: string, x: number, y: number, width: number, height: number) {
  return {
    data: { id, width, height },
    position: { x: x + width / 2, y: y + height / 2 },
    classes: [cls, 'PhysicalEntity']
  };
}

describe('entity-z-order', () => {
  describe('assignEntityZOrder', () => {
    let cy: Core;
    const zIndex = (id: string) => cy.getElementById(id).numericStyle('z-index');

    beforeEach(() => {
      cy = cytoscape({
        headless: true,
        styleEnabled: true,
        // The default null layout would move every node to (0, 0)
        layout: { name: 'preset' },
        style: [{ selector: 'node', style: { width: 'data(width)', height: 'data(height)' } }],
        // Taken from the diagram of "Assembly of mediator complex" (PathwayDiagram 9978332).
        elements: [
          // Tail module comes before its subunits: file order alone already draws them above it.
          entity('5', 'Complex', 208, 128, 180, 115),
          entity('6', 'Complex', 856, 217, 212, 115), // Mediator complex
          entity('26', 'Complex', 978, 225, 87, 23), // Head module, drawn inside Mediator complex
          entity('29', 'Protein', 220, 136, 66, 23), // OsMED16, in Tail module
          // CKM's subunits come before CKM itself, so file order alone draws CKM over them.
          entity('33', 'Protein', 521, 73, 41, 23), // CDKE
          entity('34', 'Protein', 639, 108, 66, 23), // OsCycC_1
          entity('35', 'Protein', 513, 118, 80, 23), // OsMED12_1
          entity('36', 'Protein', 583, 74, 66, 23), // OsMED13
          entity('39', 'Complex', 476, 55, 242, 108), // CKM
          // Straddles the right edge of CKM
          entity('40', 'Protein', 700, 100, 60, 20),
          // A PTM on OsCycC_1's boundary, and one whose entity cannot be found
          { data: { id: 'mod_1', nodeId: 34, width: 12, height: 12 }, position: { x: 639, y: 108 }, classes: ['Modification'] },
          { data: { id: 'mod_2', nodeId: 999, width: 12, height: 12 }, position: { x: 0, y: 0 }, classes: ['Modification'] },
          // A resize widget on OsCycC_1, kept above everything by its own z-index
          { data: { id: '34-nw', compartment: '34', width: 16, height: 16 }, position: { x: 639, y: 108 }, classes: ['Modification', 'resizing'] },
          // A compartment around everything, which compartment-z-order.ts stacks
          { data: { id: 'nucleoplasm', width: 3000, height: 3000 }, position: { x: 0, y: 0 }, classes: ['Compartment', 'outer'] }
        ]
      });
      cy.getElementById('34-nw').style('z-index', 1000);
    });

    afterEach(() => cy.destroy());

    it('puts the subunits of a complex above it, whatever the order of the nodes', () => {
      assignEntityZOrder(cy);

      expect(zIndex('39')).toBe(ENTITY_BASE_Z_INDEX);
      for (const subunit of ['33', '34', '35', '36'])
        expect(zIndex(subunit)).toBe(ENTITY_BASE_Z_INDEX + 1);
      expect(zIndex('5')).toBe(ENTITY_BASE_Z_INDEX);
      expect(zIndex('29')).toBe(ENTITY_BASE_Z_INDEX + 1);
    });

    it('stacks one level per nesting', () => {
      // A subunit of Head module, inside it and so inside Mediator complex too
      cy.add(entity('27', 'Protein', 980, 227, 20, 10));

      assignEntityZOrder(cy);

      expect(zIndex('6')).toBe(ENTITY_BASE_Z_INDEX);
      expect(zIndex('26')).toBe(ENTITY_BASE_Z_INDEX + 1);
      expect(zIndex('27')).toBe(ENTITY_BASE_Z_INDEX + 2);
    });

    it('only nests an entity that lies wholly inside another', () => {
      assignEntityZOrder(cy);

      expect(zIndex('40')).toBe(ENTITY_BASE_Z_INDEX);
    });

    it('keeps two entities with the same bounds at the same level', () => {
      cy.add(entity('41', 'Complex', 476, 55, 242, 108)); // A second CKM drawn exactly over the first

      assignEntityZOrder(cy);

      expect(zIndex('41')).toBe(ENTITY_BASE_Z_INDEX);
      expect(zIndex('39')).toBe(ENTITY_BASE_Z_INDEX);
    });

    it('follows an entity that has been moved', () => {
      assignEntityZOrder(cy);
      cy.getElementById('34').position({ x: -5000, y: -5000 });

      assignEntityZOrder(cy);

      expect(zIndex('34')).toBe(ENTITY_BASE_Z_INDEX);
    });

    it('gives a modification the z-index of its entity, or the base one if that is missing', () => {
      assignEntityZOrder(cy);

      expect(zIndex('mod_1')).toBe(zIndex('34'));
      expect(zIndex('mod_2')).toBe(ENTITY_BASE_Z_INDEX);
    });

    it('leaves resize widgets and compartments alone', () => {
      cy.getElementById('nucleoplasm').style('z-index', 0);

      assignEntityZOrder(cy);

      expect(zIndex('34-nw')).toBe(1000);
      expect(zIndex('nucleoplasm')).toBe(0);
    });
  });
});
