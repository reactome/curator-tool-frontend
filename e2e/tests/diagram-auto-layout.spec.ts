/**
 * "Auto Layout" in the pathway diagram editor, driven through the toolbar on a real (mocked)
 * diagram: two reactions in the cytosol, drawn in a muddle with a bent line, a catalyst far away,
 * and a nucleus in the way. The geometry itself is covered by the unit specs next to
 * diagram-auto-layout.ts; this checks the wiring: the diagram as the library builds it, editing
 * mode's HyperEdges, the toolbar menu, the message, and Undo.
 */

import { expect, test } from '../fixtures/test';
import { PATHWAY_DIAGRAM } from '../../src/testing/api-fixtures';

/** A two-layer compartment in the diagram JSON format. */
function compartment(id: number, reactomeId: number, displayName: string, x: number, y: number, width: number, height: number) {
  return {
    id, reactomeId, displayName,
    schemaClass: 'Compartment', renderableClass: 'Compartment',
    position: { x: x + width / 2, y: y + height / 2 },
    prop: { x, y, width, height },
    insets: { x: x + 10, y: y + 10, width: width - 20, height: height - 20 },
    textPosition: { x: x + 20, y: y + height - 20 },
    isDisease: false, isFadeOut: false
  };
}

type ConnectorType = 'INPUT' | 'OUTPUT' | 'CATALYST';

/** An entity centered at (x, y), linked to reactions by connectors given as [reaction, type, bend points]. */
function entity(id: number, displayName: string, x: number, y: number,
  links: [reaction: { id: number, position: { x: number, y: number } }, type: ConnectorType, bends?: { x: number, y: number }[]][]) {
  return {
    id, reactomeId: id, displayName,
    schemaClass: 'SimpleEntity', renderableClass: 'Chemical',
    position: { x, y },
    prop: { x: x - 60, y: y - 20, width: 120, height: 40 },
    bgColor: null, fgColor: null,
    isDisease: false, isFadeOut: false, isCrossed: false,
    connectors: links.map(([r, type, bends]) => {
      // Segments run from the entity to the reaction, whatever the direction of the connector.
      const points = [{ x, y }, ...(bends ?? []), r.position];
      return {
        edgeId: r.id, type,
        segments: points.slice(1).map((to, i) => ({ from: points[i], to })),
        stoichiometry: { value: 1 },
        endShape: { centre: r.position },
        isFadeOut: false
      };
    })
  };
}

function reaction(id: number, x: number, y: number) {
  return {
    id, reactomeId: id, displayName: `Reaction ${id}`,
    schemaClass: 'Reaction', renderableClass: 'Reaction', reactionType: 'transition',
    position: { x, y },
    segments: [], inputs: [], outputs: [], catalysts: [], activators: [], inhibitors: [],
    isDisease: false, isFadeOut: false
  };
}

const R1 = reaction(101, 700, 300);
const R2 = reaction(102, 300, 700);
const MUDDLED = {
  ...PATHWAY_DIAGRAM,
  nodes: [
    // R1: input right of it, output left, catalyst down in the corner; the input's line is bent.
    entity(201, 'glucose', 1100, 250, [[R1, 'INPUT', [{ x: 900, y: 500 }]]]),
    entity(202, 'glucose-6-phosphate', 250, 350, [[R1, 'OUTPUT'], [R2, 'INPUT']]),
    entity(203, 'hexokinase', 1150, 800, [[R1, 'CATALYST']]),
    // R2's output is drawn far up to the right.
    entity(205, 'fructose-6-phosphate', 1000, 120, [[R2, 'OUTPUT']])
  ],
  edges: [R1, R2],
  compartments: [
    compartment(2, 7660, 'nucleoplasm', 500, 450, 300, 200),
    compartment(1, 70101, 'cytosol', 0, 0, 1400, 1000)
  ]
};

test.describe('Auto Layout in the pathway diagram editor', () => {
  test.beforeEach(async ({ page, api }) => {
    api.override({
      name: 'muddled diagram',
      match: p => p.includes('/fetchPathwayDiagramForPathway') || p.includes('/diagram'),
      body: MUDDLED
    });
    await page.goto('/event_view/instance/100');
    await expect(page.locator('app-pathway-diagram')).toBeAttached();
    await page.locator('app-diagram-toolbar').getByRole('button').filter({ hasText: /^edit$/ }).click();
    // Editing mode is on once the bent line has been expanded into a bend point node.
    await expect.poll(() => positions(page).then(p => p.bendPoints)).toBeGreaterThan(0);
  });

  /** Centers of the entities and reactions, and how many bend points are left. */
  function positions(page: any): Promise<{ id2pos: Record<string, { x: number, y: number }>, bendPoints: number }> {
    return page.evaluate(() => {
      const cy = (window as any).ng.getComponent(document.querySelector('app-pathway-diagram'))?.diagram?.cy;
      if (!cy)
        return { id2pos: {}, bendPoints: 0 };
      const id2pos: Record<string, { x: number, y: number }> = {};
      cy.nodes().forEach((node: any) => id2pos[node.id()] = { ...node.position() });
      // Hubs are bend points too, but a reaction with one input has none.
      return { id2pos, bendPoints: cy.nodes('.edge_point').length };
    });
  }

  /**
   * The Auto Layout message. Looked up by its text: some instances in this diagram are missing from
   * the API fixtures, and loading one shows an error snackbar of its own, unrelated to the layout.
   */
  function message(page: any) {
    return page.locator('mat-snack-bar-container', { hasText: 'Auto Layout' });
  }

  async function runAutoLayout(page: any, item: string) {
    await page.locator('app-diagram-toolbar').getByRole('button').filter({ hasText: 'auto_fix_high' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  }

  test('lays the whole diagram out left to right and offers Undo', async ({ page }) => {
    const before = await positions(page);
    await runAutoLayout(page, 'Auto Layout Whole Diagram');

    await expect(message(page)).toContainText(/Auto Layout moved \d+ nodes/);
    const after = await positions(page);
    const x = (id: string) => after.id2pos[id].x;
    // glucose -> R1 -> glucose-6-phosphate -> R2 -> fructose-6-phosphate
    expect(x('201')).toBeLessThan(x('101'));
    expect(x('101')).toBeLessThan(x('202'));
    expect(x('202')).toBeLessThan(x('102'));
    expect(x('102')).toBeLessThan(x('205'));
    // The catalyst sits in its reaction's column
    expect(Math.abs(x('203') - x('101'))).toBeLessThan(1);
    // The bent line was straightened
    expect(after.bendPoints).toBe(0);
    // Compartments stay where they are
    expect(after.id2pos['1-outer']).toEqual(before.id2pos['1-outer']);
    expect(after.id2pos['2-outer']).toEqual(before.id2pos['2-outer']);

    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => positions(page).then(p => p.id2pos['201'])).toEqual(before.id2pos['201']);
  });

  test('lays out only the selected reaction', async ({ page }) => {
    const before = await positions(page);
    await page.evaluate(() => {
      const cy = (window as any).ng.getComponent(document.querySelector('app-pathway-diagram')).diagram.cy;
      cy.getElementById('101').select();
    });
    await runAutoLayout(page, 'Auto Layout Selection');

    await expect(message(page)).toContainText('Auto Layout moved');
    const after = await positions(page);
    expect(after.id2pos['201'].x).toBeLessThan(after.id2pos['101'].x);
    // R2 and its output were not selected
    expect(after.id2pos['102']).toEqual(before.id2pos['102']);
    expect(after.id2pos['205']).toEqual(before.id2pos['205']);
  });

  test('AI Layout sends the selection to the assistant and applies its moves', async ({ page }) => {
    let sent: any;
    // The assistant (curator-tool-llm) is a separate service; answer it with a scripted event stream.
    await page.route('**/api/llm/diagram/layout', async route => {
      sent = route.request().postDataJSON();
      const events = [
        ['status', { text: 'Looking at the diagram…' }],
        ['tool', { name: 'move_nodes', detail: 'moved 1 node' }],
        ['result', { moves: [{ id: '205', x: 2000, y: 1000 }], summary: 'Moved fructose-6-phosphate next to its reaction.' }],
        ['done', {}],
      ];
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('')
      });
    });
    const before = await positions(page);
    await page.evaluate(() => {
      const cy = (window as any).ng.getComponent(document.querySelector('app-pathway-diagram')).diagram.cy;
      cy.getElementById('102').select();
    });
    await runAutoLayout(page, 'AI Layout…');
    const dialog = page.locator('app-ai-layout-dialog');
    await expect(dialog.getByRole('radio', { name: /The selection/ })).toBeChecked();
    await dialog.getByLabel('What should it improve? (optional)').fill('keep it tidy');
    await dialog.getByRole('button', { name: 'Start' }).click();

    await expect(page.locator('mat-snack-bar-container', { hasText: 'Moved fructose-6-phosphate' })).toBeVisible();
    await expect(dialog).toBeHidden();
    // The request: R2 and its participants movable, the instruction passed on, R1's input as fixed context
    const movable = sent.nodes.filter((n: any) => n.movable).map((n: any) => n.id).sort();
    expect(movable).toEqual(['102', '202', '205']);
    expect(sent.instruction).toBe('keep it tidy');
    expect(sent.nodes.find((n: any) => n.id === '101')?.movable).toBe(false);
    const after = await positions(page);
    expect(after.id2pos['205']).toEqual({ x: 2000, y: 1000 });
    expect(after.id2pos['201']).toEqual(before.id2pos['201']);

    await page.locator('mat-snack-bar-container', { hasText: 'Moved fructose' }).getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => positions(page).then(p => p.id2pos['205'])).toEqual(before.id2pos['205']);
  });
});
