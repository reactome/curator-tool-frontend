import { computeLayeredLayout, findFreeOffset, LayoutEdge, LayoutRect, placeInOrder, PlacementConstraint, resolveOverlaps } from './auto-layout';

function rect(id: string, x: number, y: number, width = 100, height = 40): LayoutRect {
  return { id, x, y, width, height };
}

function overlap(a: LayoutRect, b: LayoutRect): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;
}

describe('auto-layout', () => {
  describe('placeInOrder', () => {
    it('gives every node what it wants when there is room', () => {
      expect(placeInOrder([0, 100, 300], [50, 50])).toEqual([0, 100, 300]);
    });

    it('keeps the order and the gaps, centered on what the crowded nodes want', () => {
      // Both want 0 but must be 50 apart: least squares puts them at -25 and 25.
      expect(placeInOrder([0, 0], [50])).toEqual([-25, 25]);
      const ys = placeInOrder([0, -100, 500], [40, 40]);
      expect(ys[1] - ys[0]).toBeCloseTo(40);
      expect(ys[2]).toBe(500);
    });
  });

  describe('computeLayeredLayout', () => {
    const reaction: LayoutEdge[] = [
      { source: 'in', target: 'r', layered: true },
      { source: 'r', target: 'out', layered: true },
      { source: 'cat', target: 'r', layered: false },
    ];

    it('lays a reaction out left to right, with its catalyst in its column', () => {
      // Drawn in a muddle: output on the left, catalyst far away.
      const nodes = [rect('out', 0, 0), rect('r', 50, 300, 12, 12), rect('in', 400, 0), rect('cat', 900, 900)];
      const pos = computeLayeredLayout(nodes, reaction);
      expect(pos.get('in')!.x).toBeLessThan(pos.get('r')!.x);
      expect(pos.get('r')!.x).toBeLessThan(pos.get('out')!.x);
      expect(pos.get('cat')!.x).toBeCloseTo(pos.get('r')!.x, 0);
      // Input and output in line with each other
      expect(pos.get('in')!.y).toBeCloseTo(pos.get('out')!.y, 0);
      // The catalyst does not sit on top of the reaction
      expect(Math.abs(pos.get('cat')!.y - pos.get('r')!.y)).toBeGreaterThanOrEqual((40 + 12) / 2);
    });

    it('chains reactions: the output of one feeds the next one column further', () => {
      const nodes = [rect('a', 0, 0), rect('r1', 0, 0, 12, 12), rect('b', 0, 0), rect('r2', 0, 0, 12, 12), rect('c', 0, 0)];
      const edges: LayoutEdge[] = [
        { source: 'a', target: 'r1', layered: true }, { source: 'r1', target: 'b', layered: true },
        { source: 'b', target: 'r2', layered: true }, { source: 'r2', target: 'c', layered: true },
      ];
      const pos = computeLayeredLayout(nodes, edges);
      const xs = ['a', 'r1', 'b', 'r2', 'c'].map(id => pos.get(id)!.x);
      for (let i = 1; i < xs.length; i++)
        expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    });

    it('lays out a cycle, reversing the edge that points backwards on screen', () => {
      const nodes = [rect('a', 0, 0), rect('r1', 100, 0, 12, 12), rect('b', 200, 0), rect('r2', 100, 100, 12, 12)];
      const edges: LayoutEdge[] = [
        { source: 'a', target: 'r1', layered: true }, { source: 'r1', target: 'b', layered: true },
        { source: 'b', target: 'r2', layered: true }, { source: 'r2', target: 'a', layered: true },
      ];
      const pos = computeLayeredLayout(nodes, edges);
      expect(pos.size).toBe(4);
      expect(pos.get('a')!.x).toBeLessThan(pos.get('b')!.x);
    });

    it('leaves out nodes without edges, so that they stay where they are', () => {
      const pos = computeLayeredLayout([rect('in', 0, 0), rect('r', 0, 0, 12, 12), rect('lonely', 0, 0)],
        [{ source: 'in', target: 'r', layered: true }]);
      expect(pos.has('lonely')).toBeFalse();
      expect(pos.size).toBe(2);
    });

    it('does not stack nodes of one column on top of each other', () => {
      const nodes = [rect('r', 0, 0, 12, 12), ...['a', 'b', 'c', 'd'].map(id => rect(id, 0, 0))];
      const edges = ['a', 'b', 'c', 'd'].map(id => ({ source: id, target: 'r', layered: true }));
      const pos = computeLayeredLayout(nodes, edges);
      const placed = ['a', 'b', 'c', 'd'].map(id => ({ ...rect(id, 0, 0), ...pos.get(id)! }));
      for (let i = 0; i < placed.length; i++)
        for (let j = i + 1; j < placed.length; j++)
          expect(overlap(placed[i], placed[j])).toBeFalse();
    });
  });

  describe('findFreeOffset', () => {
    const row = [rect('a', 0, 0), rect('b', 150, 0)];

    it('does not move what is already clear', () => {
      expect(findFreeOffset(row, undefined, [{ x1: 500, y1: 500, x2: 600, y2: 600 }], 10, 1000)).toEqual({ x: 0, y: 0 });
    });

    it('moves the group as one piece, by the least it takes, to clear an obstacle', () => {
      // An obstacle under the right end of b (which spans x 100..200, y -20..20): moving 30 to the
      // left clears it with the 10px margin, which is less than the 40 it takes to go above it.
      const offset = findFreeOffset(row, undefined, [{ x1: 180, y1: 0, x2: 400, y2: 100 }], 10, 1000, 10)!;
      expect(offset).toEqual({ x: -30, y: 0 });
    });

    it('stays inside the container', () => {
      const offset = findFreeOffset(row, { x1: -50, y1: -100, x2: 500, y2: 100 }, [], 10, 1000)!;
      expect(offset.x).toBeGreaterThanOrEqual(0);
    });

    it('gives up when nothing within reach is free', () => {
      expect(findFreeOffset(row, undefined, [{ x1: -1000, y1: -1000, x2: 1000, y2: 1000 }], 10, 100)).toBeUndefined();
    });
  });

  describe('resolveOverlaps', () => {
    it('pushes overlapping nodes apart', () => {
      const a = rect('a', 0, 0);
      const b = rect('b', 10, 5);
      const left = resolveOverlaps([a, b], [], new Map());
      expect(left.size).toBe(0);
      expect(overlap(a, b)).toBeFalse();
    });

    it('moves only the movable node off a fixed one', () => {
      const a = rect('a', 0, 0);
      const fixed = rect('fixed', 10, 0);
      resolveOverlaps([a], [fixed], new Map());
      expect(fixed.x).toBe(10);
      expect(overlap(a, fixed)).toBeFalse();
    });

    it('keeps a node in its container and out of a box to avoid', () => {
      const a = rect('a', 0, 0);
      const constraints = new Map<string, PlacementConstraint>([['a', {
        container: { x1: -200, y1: -200, x2: 200, y2: 200 },
        avoid: [{ x1: -60, y1: -60, x2: 60, y2: 60 }],
      }]]);
      resolveOverlaps([a], [], constraints);
      expect(a.x - 50).toBeGreaterThanOrEqual(-200);
      expect(a.x + 50).toBeLessThanOrEqual(200);
      const outside = a.x - 50 >= 60 || a.x + 50 <= -60 || a.y - 20 >= 60 || a.y + 20 <= -60;
      expect(outside).toBeTrue();
    });

    it('lets a pinned node slide along its axis only', () => {
      const a = rect('a', 0, 0);
      const b = rect('b', 0, 0);
      const constraints = new Map<string, PlacementConstraint>([['a', { fixX: 0 }]]);
      resolveOverlaps([a, b], [], constraints);
      expect(a.x).toBe(0);
      expect(overlap(a, b)).toBeFalse();
    });

    it('reports what is still overlapping when there is no room', () => {
      const box = { x1: -60, y1: -30, x2: 60, y2: 30 };
      const a = rect('a', 0, 0);
      const b = rect('b', 5, 0);
      const left = resolveOverlaps([a, b], [], new Map([['a', { container: box }], ['b', { container: box }]]));
      expect(left.size).toBeGreaterThan(0);
    });
  });
});
