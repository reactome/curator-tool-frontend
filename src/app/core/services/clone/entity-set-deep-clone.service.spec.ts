import { TestBed } from '@angular/core/testing';
import { FakeBackend, setUpCloneTestBed } from 'src/testing/clone-fakes';
import { EntitySetDeepCloneService } from './entity-set-deep-clone.service';

describe('EntitySetDeepCloneService', () => {
  let backend: FakeBackend;
  let service: EntitySetDeepCloneService;

  const rgp1 = { dbId: 501, displayName: 'UniProt:P1 GENE1', schemaClassName: 'ReferenceGeneProduct' };
  const rgp2 = { dbId: 502, displayName: 'UniProt:P2 GENE2', schemaClassName: 'ReferenceGeneProduct' };
  const psiMod = { dbId: 600, displayName: 'O-phospho-L-serine', schemaClassName: 'PsiMod' };
  const cytosol = { dbId: 700, displayName: 'cytosol', schemaClassName: 'Compartment' };
  const nucleoplasm = { dbId: 701, displayName: 'nucleoplasm', schemaClassName: 'Compartment' };

  beforeEach(() => {
    ({ backend } = setUpCloneTestBed());
    service = TestBed.inject(EntitySetDeepCloneService);
  });

  function buildSet() {
    const m1 = backend.put(1, 'EntityWithAccessionedSequence', { name: ['GENE1'], referenceEntity: rgp1, compartment: [cytosol] });
    const m2 = backend.put(2, 'EntityWithAccessionedSequence', { name: ['GENE2', 'alias'], referenceEntity: rgp2, compartment: [cytosol] });
    const set = backend.put(10, 'DefinedSet', { name: ['GENE1,2'], hasMember: [m1, m2], compartment: [cytosol] });
    return { m1, m2, set };
  }

  describe('checkEligibility', () => {
    it('accepts a DefinedSet of EWASes and loads its members', async () => {
      const { set } = buildSet();
      const result = await service.checkEligibility(set);
      expect(result.ok).toBeTrue();
      expect(result.members.map(m => m.dbId)).toEqual([1, 2]);
    });

    it('refuses another class of set', async () => {
      const set = backend.put(11, 'CandidateSet', { name: ['x'] });
      const result = await service.checkEligibility(set);
      expect(result.ok).toBeFalse();
      expect(result.reason).toContain('DefinedSet');
    });

    it('refuses a set with a member that is not an EWAS, and names it', async () => {
      const { set } = buildSet();
      const atp = backend.put(3, 'SimpleEntity', { name: ['ATP'] });
      set.attributes.get('hasMember').push(atp);
      const result = await service.checkEligibility(set);
      expect(result.ok).toBeFalse();
      expect(result.reason).toContain('ATP (SimpleEntity)');
    });
  });

  it('clones the members and the set, and the new set lists the cloned members', async () => {
    const { set } = buildSet();
    const { members } = await service.checkEligibility(set);

    const result = await service.deepClone(set, members, {});

    const newMembers = result.newSet.attributes.get('hasMember');
    expect(newMembers.map((m: any) => m.dbId)).toEqual([result.memberClones.get(1)!.dbId, result.memberClones.get(2)!.dbId]);
    expect(newMembers.every((m: any) => m.dbId < 0)).toBeTrue();
    expect(result.created.length).toBe(3);
    expect(backend.registered.length).toBe(3); // staged
  });

  it('gives each member its own modification, with referenceSequence set to that member\'s referenceEntity', async () => {
    const { set } = buildSet();
    const { members } = await service.checkEligibility(set);

    const result = await service.deepClone(set, members, {
      modification: {
        className: 'ModifiedResidue',
        attributes: new Map<string, any>([['psiMod', psiMod]]),
        coordinates: new Map([[1, 15], [2, 99]]),
      }
    });

    expect(result.modifications.length).toBe(2);
    expect(result.modifications[0].dbId).not.toBe(result.modifications[1].dbId);
    const clone1 = result.memberClones.get(1)!;
    const clone2 = result.memberClones.get(2)!;
    const mod1 = result.modifications.find(m => m.dbId === clone1.attributes.get('hasModifiedResidue')[0].dbId)!;
    const mod2 = result.modifications.find(m => m.dbId === clone2.attributes.get('hasModifiedResidue')[0].dbId)!;
    expect(mod1.attributes.get('referenceSequence').dbId).toBe(rgp1.dbId);
    expect(mod2.attributes.get('referenceSequence').dbId).toBe(rgp2.dbId);
    expect(mod1.attributes.get('coordinate')).toBe(15);
    expect(mod2.attributes.get('coordinate')).toBe(99);
    expect(mod1.attributes.get('psiMod').dbId).toBe(psiMod.dbId);
  });

  it('puts a per-member name first, once, even when it is already a name of the member', async () => {
    const { set } = buildSet();
    const { members } = await service.checkEligibility(set);

    const result = await service.deepClone(set, members, {
      names: { mode: 'individual', perMember: new Map([[1, 'p-GENE1'], [2, 'alias']]) }
    });

    expect(result.memberClones.get(1)!.attributes.get('name')).toEqual(['p-GENE1', 'GENE1']);
    expect(result.memberClones.get(2)!.attributes.get('name')).toEqual(['alias', 'GENE2']);
  });

  it('applies find/replace and a prefix to each first name', async () => {
    const { set } = buildSet();
    const { members } = await service.checkEligibility(set);

    const result = await service.deepClone(set, members, { names: { mode: 'findReplace', find: 'GENE', replace: 'G', prefix: 'p-' } });

    expect(result.memberClones.get(1)!.attributes.get('name')[0]).toBe('p-G1');
    expect(result.memberClones.get(2)!.attributes.get('name')[0]).toBe('p-G2');
  });

  it('replaces compartments and creates the reaction from the old set to the new one', async () => {
    const { set } = buildSet();
    const { members } = await service.checkEligibility(set);

    const result = await service.deepClone(set, members, { compartments: [nucleoplasm], createReaction: true });

    expect(result.memberClones.get(1)!.attributes.get('compartment').map((c: any) => c.dbId)).toEqual([701]);
    expect(result.newSet.attributes.get('compartment').map((c: any) => c.dbId)).toEqual([701]);
    const reaction = result.reaction!;
    expect(reaction.attributes.get('input').map((i: any) => i.dbId)).toEqual([10]);
    expect(reaction.attributes.get('output').map((i: any) => i.dbId)).toEqual([result.newSet.dbId]);
    expect(reaction.attributes.get('name')).toEqual(['(auto-generated) GENE1,2 Modification']);
  });
});
