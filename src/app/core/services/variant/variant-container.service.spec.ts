import { TestBed } from '@angular/core/testing';
import { Instance } from '../../models/reactome-instance.model';
import { FakeBackend, setUpCloneTestBed } from 'src/testing/clone-fakes';
import { VariantContainerService } from './variant-container.service';

describe('VariantContainerService', () => {
  let backend: FakeBackend;
  let service: VariantContainerService;
  const cancer = { dbId: 1500689, displayName: 'cancer', schemaClassName: 'Disease' };

  beforeEach(() => {
    ({ backend } = setUpCloneTestBed());
    service = TestBed.inject(VariantContainerService);
  });

  /**
   * The WT EWAS inside complex A (twice, with GTP), A inside set B (with an untouched sibling S),
   * B inside complex C (with another sibling D). A disease complex X also holds the WT.
   */
  function buildFixture() {
    const wt = backend.put(1, 'EntityWithAccessionedSequence', { name: ['KRAS'] });
    const variant = backend.put(2, 'EntityWithAccessionedSequence', { name: ['KRAS G12D'], disease: [cancer] });
    const gtp = backend.put(3, 'SimpleEntity', { name: ['GTP'] });
    const sibling = backend.put(4, 'EntityWithAccessionedSequence', { name: ['HRAS'] });
    const other = backend.put(5, 'EntityWithAccessionedSequence', { name: ['RAF1'] });
    const a = backend.put(10, 'Complex', { name: ['KRAS:GTP'], hasComponent: [wt, gtp, wt] });
    const b = backend.put(11, 'DefinedSet', { name: ['RAS:GTP'], hasMember: [sibling, a] });
    const c = backend.put(12, 'Complex', { name: ['RAS:GTP:RAF1'], hasComponent: [other, b] });
    const x = backend.put(13, 'Complex', { name: ['KRAS G13D:GTP'], hasComponent: [wt], disease: [cancer] });
    backend.addReferrer(1, 'hasComponent', a);
    backend.addReferrer(1, 'hasComponent', x);
    backend.addReferrer(10, 'hasMember', b);
    backend.addReferrer(11, 'hasComponent', c);
    // Not containment: must not be walked.
    backend.addReferrer(1, 'input', backend.put(90, 'Reaction', { name: ['KRAS binds GTP'] }));
    return { wt, variant, gtp, sibling, other, a, b, c, x };
  }

  it('finds the wild-type containers and the links between them, leaving out disease ones', async () => {
    const { wt } = buildFixture();
    const graph = await service.findContainers(wt);
    expect([...graph.containers.keys()].sort()).toEqual([10, 11, 12]);
    expect(graph.diseaseContainers.map(d => d.dbId)).toEqual([13]);
    expect(graph.children.get(10)).toEqual([1]);
    expect(graph.children.get(11)).toEqual([10]);
    expect(graph.children.get(12)).toEqual([11]);
    expect(graph.parents.get(1)).toEqual([10]);
    const tree = service.buildTree(graph);
    expect(tree.instance.dbId).toBe(1);
    expect(tree.children[0].instance.dbId).toBe(10);
    expect(tree.children[0].children[0].children[0].instance.dbId).toBe(12);
  });

  it('ticks every container between a ticked one and the wild type, and locks them', async () => {
    const { wt } = buildFixture();
    const graph = await service.findContainers(wt);
    const ticked = service.closeDownward(graph, [12]);
    expect([...ticked].sort()).toEqual([10, 11, 12]);
    expect(service.isLocked(graph, ticked, 10)).toBeTrue();
    expect(service.isLocked(graph, ticked, 12)).toBeFalse();
    expect(service.cloneOrder(graph, ticked)).toEqual([10, 11, 12]);
  });

  it('ticking C clones A, B and C; the new C reaches the variant through the new B and A', async () => {
    const { wt, variant, gtp, sibling, other } = buildFixture();
    const graph = await service.findContainers(wt);

    const result = await service.cloneContainers(graph, variant, [12]);

    expect(result.created.length).toBe(3);
    const [newA, newB, newC] = [10, 11, 12].map(id => result.oldToNew.get(id)!);
    expect(result.topLevel).toEqual([newC]);
    // C -> B' -> A' -> variant; untouched siblings are shared, not cloned.
    expect(newC.attributes.get('hasComponent').map((i: Instance) => i.dbId)).toEqual([other.dbId, newB.dbId]);
    expect(newB.attributes.get('hasMember').map((i: Instance) => i.dbId)).toEqual([sibling.dbId, newA.dbId]);
    // Order and stoichiometry (the WT twice) are kept.
    expect(newA.attributes.get('hasComponent').map((i: Instance) => i.dbId)).toEqual([variant.dbId, gtp.dbId, variant.dbId]);
    for (const clone of [newA, newB, newC])
      expect(clone.attributes.get('disease').map((d: Instance) => d.dbId)).toEqual([cancer.dbId]);
    // Staged, and the originals are untouched.
    expect(backend.registered.length).toBe(3);
    expect(backend.db.get(10)!.attributes.get('hasComponent').map((i: Instance) => i.dbId)).toEqual([1, 3, 1]);
  });

  it('names the clones after the variant, and takes the curator\'s names when given', async () => {
    const { wt, variant, a, b } = buildFixture();
    const graph = await service.findContainers(wt);
    expect(service.proposeName(a, wt, variant)).toBe('KRAS G12D:GTP');
    expect(service.proposeName(b, wt, variant)).toBe('KRAS G12D RAS:GTP');

    const result = await service.cloneContainers(graph, variant, [11], { names: new Map([[11, 'RAS(G12D):GTP']]) });

    expect(result.oldToNew.get(10)!.attributes.get('name')[0]).toBe('KRAS G12D:GTP');
    expect(result.oldToNew.get(11)!.attributes.get('name')[0]).toBe('RAS(G12D):GTP');
    expect(result.oldToNew.has(12)).toBeFalse();
  });

  it('drops the other members of a set only when asked to', async () => {
    const { wt, variant } = buildFixture();
    const graph = await service.findContainers(wt);
    const result = await service.cloneContainers(graph, variant, [11], { dropOtherMembers: new Set([11]) });
    const newA = result.oldToNew.get(10)!;
    expect(result.oldToNew.get(11)!.attributes.get('hasMember').map((i: Instance) => i.dbId)).toEqual([newA.dbId]);
  });

  it('lists the reactions using an entity as input, through a catalyst, or as a regulator', async () => {
    const { c } = buildFixture();
    const r1 = backend.put(91, 'Reaction', { name: ['r1'] });
    const r2 = backend.put(92, 'Reaction', { name: ['r2'] });
    const r3 = backend.put(93, 'Reaction', { name: ['r3'] });
    const ca = backend.put(94, 'SimpleEntity', {}, 'cat');
    ca.schemaClassName = 'CatalystActivity';
    const reg = backend.put(95, 'SimpleEntity', {}, 'reg');
    reg.schemaClassName = 'PositiveRegulation';
    backend.addReferrer(12, 'input', r1);
    backend.addReferrer(12, 'physicalEntity', ca);
    backend.addReferrer(94, 'catalystActivity', r2);
    backend.addReferrer(12, 'regulator', reg);
    backend.addReferrer(95, 'regulatedBy', r3);
    const reactions = await service.findReactions(c);
    expect(reactions.map(r => r.dbId)).toEqual([91, 92, 93]);
  });
});
