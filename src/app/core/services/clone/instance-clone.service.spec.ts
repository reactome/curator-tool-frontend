import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { NewInstanceActions } from 'src/app/instance/state/instance.actions';
import { FakeBackend, setUpCloneTestBed } from 'src/testing/clone-fakes';
import { InstanceCloneService } from './instance-clone.service';

describe('InstanceCloneService', () => {
  let backend: FakeBackend;
  let store: jasmine.SpyObj<Store>;
  let service: InstanceCloneService;

  beforeEach(() => {
    ({ backend, store } = setUpCloneTestBed());
    service = TestBed.inject(InstanceCloneService);
  });

  describe('cloneInstance', () => {
    it('copies attribute values into a new negative-dbId instance and leaves out the uncloneable ones', async () => {
      const compartment = backend.put(10, 'SimpleEntity', { name: ['cytosol'] });
      const source = backend.put(1, 'EntityWithAccessionedSequence', {
        name: ['KRAS', 'K-Ras'], compartment: [compartment], startCoordinate: 1, endCoordinate: 189,
        stableIdentifier: { dbId: 77, displayName: 'R-HSA-1', schemaClassName: 'StableIdentifier' },
        created: { dbId: 78, displayName: 'edit', schemaClassName: 'InstanceEdit' },
        modified: [{ dbId: 79, displayName: 'edit', schemaClassName: 'InstanceEdit' }],
      });

      const clone = await service.cloneInstance(source);

      expect(clone.dbId).toBeLessThan(0);
      expect(clone.attributes.get('dbId')).toBe(clone.dbId);
      expect(clone.attributes.get('name')).toEqual(['KRAS', 'K-Ras']);
      expect(clone.attributes.get('name')).not.toBe(source.attributes.get('name'));
      expect(clone.attributes.get('compartment')[0]).toBe(compartment); // shallow: same referenced instance
      expect(clone.attributes.get('endCoordinate')).toBe(189);
      expect(clone.attributes.has('stableIdentifier')).toBeFalse();
      expect(clone.attributes.has('created')).toBeFalse();
      expect(clone.attributes.has('modified')).toBeFalse();
      expect(clone.displayName).toBe('KRAS'); // regenerated, not "Clone of ..."
    });

    it('does not stage the clone by itself', async () => {
      await service.cloneInstance(backend.put(1, 'SimpleEntity', { name: ['ATP'] }));
      expect(store.dispatch).not.toHaveBeenCalled();
      expect(backend.registered).toEqual([]);
    });
  });

  describe('cloneRecursively', () => {
    // A Complex with a repeated subunit and a nested Complex shared by two branches.
    function buildHierarchy() {
      const a = backend.put(1, 'EntityWithAccessionedSequence', { name: ['A'] });
      const b = backend.put(2, 'EntityWithAccessionedSequence', { name: ['B'] });
      const atp = backend.put(3, 'SimpleEntity', { name: ['ATP'] });
      const shared = backend.put(20, 'Complex', { name: ['A:B'], hasComponent: [a, b] });
      const branch = backend.put(21, 'Complex', { name: ['A:B:ATP'], hasComponent: [shared, atp] });
      const root = backend.put(30, 'Complex', { name: ['root'], hasComponent: [a, a, shared, branch] });
      return { a, b, atp, shared, branch, root };
    }

    it('clones each distinct child once, and repeats point to the same clone', async () => {
      const { root } = buildHierarchy();

      const { root: rootClone, created } = await service.cloneRecursively(root, 'hasComponent');

      // root, a, shared, b, branch, atp: six distinct instances
      expect(created.length).toBe(6);
      expect(new Set(created.map(c => c.dbId)).size).toBe(6);
      const components = rootClone.attributes.get('hasComponent');
      expect(components.length).toBe(4); // order and repeats kept
      expect(components[0].dbId).toBe(components[1].dbId); // a, a -> the same clone
      expect(components[0].dbId).toBeLessThan(0);
      const sharedClone = created.find(c => c.dbId === components[2].dbId)!;
      const branchClone = created.find(c => c.dbId === components[3].dbId)!;
      expect(branchClone.attributes.get('hasComponent')[0].dbId).toBe(sharedClone.dbId); // shared in both branches
      expect(sharedClone.attributes.get('hasComponent')[0].dbId).toBe(components[0].dbId);
    });

    it('leaves the originals untouched', async () => {
      const { root, a, shared, branch } = buildHierarchy();
      await service.cloneRecursively(root, 'hasComponent');
      expect(root.attributes.get('hasComponent').map((c: any) => c.dbId)).toEqual([a.dbId, a.dbId, shared.dbId, branch.dbId]);
    });

    it('loads children that are only shells before copying them', async () => {
      const { root } = buildHierarchy();
      root.attributes.set('hasComponent', [{ dbId: 20, displayName: 'A:B', schemaClassName: 'Complex' }]);
      const { created } = await service.cloneRecursively(root, 'hasComponent');
      const sharedClone = created.find(c => c.attributes.get('name')?.[0] === 'A:B')!;
      expect(sharedClone.attributes.get('hasComponent').length).toBe(2);
    });

    it('lists the same distinct instances for the preview', async () => {
      const { root } = buildHierarchy();
      const listed = await service.collectRecursive(root, 'hasComponent');
      expect(listed.map(i => i.dbId)).toEqual([30, 1, 20, 2, 21, 3]);
    });

    it('survives a containment cycle', async () => {
      const x = backend.put(40, 'Complex', { name: ['X'] });
      const y = backend.put(41, 'Complex', { name: ['Y'], hasComponent: [x] });
      x.attributes.set('hasComponent', [y]);
      const { created } = await service.cloneRecursively(x, 'hasComponent');
      expect(created.length).toBe(2);
    });
  });

  it('stages instances as new instances', async () => {
    const clone = await service.cloneInstance(backend.put(1, 'SimpleEntity', { name: ['ATP'] }));
    service.stage([clone]);
    expect(backend.registered).toEqual([clone]);
    expect(store.dispatch).toHaveBeenCalledWith(NewInstanceActions.register_new_instance(
      { dbId: clone.dbId, displayName: 'ATP', schemaClassName: 'SimpleEntity' }));
  });

  it('sets values following the cardinality', async () => {
    const ewas = backend.put(1, 'EntityWithAccessionedSequence', {});
    service.setValues(ewas, 'startCoordinate', [5]);
    service.setValues(ewas, 'name', ['a', 'b']);
    expect(ewas.attributes.get('startCoordinate')).toBe(5);
    expect(ewas.attributes.get('name')).toEqual(['a', 'b']);
    service.setValues(ewas, 'name', []);
    expect(ewas.attributes.has('name')).toBeFalse();
    expect(() => service.setValues(ewas, 'hasComponent', [1])).toThrowError(/no attribute hasComponent/);
  });
});
