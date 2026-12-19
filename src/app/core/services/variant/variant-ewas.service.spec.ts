import { TestBed } from '@angular/core/testing';
import { FakeBackend, setUpCloneTestBed } from 'src/testing/clone-fakes';
import { parseVariantBatch } from './variant-batch';
import { VARIANT_DEFAULTS, VariantEwasService, VariantRequest } from './variant-ewas.service';
import { parseVariant, psiModName, VariantError } from './variant-name-parser';

describe('parseVariant', () => {
  it('reads a missense name, with the EWAS coordinates entered by the curator', () => {
    const parsed = parseVariant({ type: 'ReplacedResidue', name: 'KRAS G12D', startCoordinate: 1, endCoordinate: 189 });
    expect(parsed.gene).toBe('KRAS');
    expect([parsed.startCoordinate, parsed.endCoordinate]).toEqual([1, 189]);
    expect(parsed.residues).toEqual([{
      className: 'ReplacedResidue', gene: 'KRAS', coordinate: 12,
      psiMods: ['glycine removal', 'L-aspartic acid residue']
    }]);
  });

  it('needs the coordinates of a missense EWAS, and the position inside them', () => {
    expect(() => parseVariant({ type: 'ReplacedResidue', name: 'KRAS G12D' })).toThrowError(VariantError, /start and end/);
    expect(() => parseVariant({ type: 'ReplacedResidue', name: 'KRAS G12D', startCoordinate: 20, endCoordinate: 189 }))
      .toThrowError(VariantError, /outside/);
  });

  it('gives a nonsense mutation 1 to position-1 and the stop as the coordinate', () => {
    const parsed = parseVariant({ type: 'NonsenseMutation', name: 'TP53 R213*' });
    expect([parsed.startCoordinate, parsed.endCoordinate]).toEqual([1, 212]);
    expect(parsed.residues).toEqual([{
      className: 'NonsenseMutation', gene: 'TP53', coordinate: 213, psiMods: ['L-arginine removal']
    }]);
  });

  it('gives a frameshift 1 to position+N-2, and the fragment from the position to the end', () => {
    // 'B' is not an amino acid code; a frameshift creates no PsiMod, so its letters are not looked up.
    const parsed = parseVariant({ type: 'FragmentReplacedModification', name: 'GENE A100Bfs*5', alteredAminoAcidFragment: 'XYZ' });
    expect([parsed.startCoordinate, parsed.endCoordinate]).toEqual([1, 103]);
    expect(parsed.residues[0]).toEqual({
      className: 'FragmentReplacedModification', gene: 'GENE',
      startPositionInReferenceSequence: 100, endPositionInReferenceSequence: 103,
      alteredAminoAcidFragment: 'XYZ', psiMods: []
    });
  });

  it('needs the altered fragment for a frameshift', () => {
    expect(() => parseVariant({ type: 'FragmentReplacedModification', name: 'APC E1309Dfs*4' }))
      .toThrowError(VariantError, /altered amino acid fragment/);
  });

  it('reads a fusion, with an optional replaced fragment on the first gene', () => {
    const parsed = parseVariant({
      type: 'FragmentInsertionModification', name: 'BCR(1-902)-ABL1(27-1130) fusion', alteredAminoAcidFragment: 'E'
    });
    expect(parsed.gene).toBe('BCR');
    expect([parsed.startCoordinate, parsed.endCoordinate]).toEqual([1, 902]);
    expect(parsed.residues).toEqual([
      {
        className: 'FragmentInsertionModification', gene: 'ABL1', coordinate: 903,
        startPositionInReferenceSequence: 27, endPositionInReferenceSequence: 1130, psiMods: []
      },
      {
        className: 'FragmentReplacedModification', gene: 'BCR',
        startPositionInReferenceSequence: 902, endPositionInReferenceSequence: 902,
        alteredAminoAcidFragment: 'E', psiMods: []
      }
    ]);
    const plain = parseVariant({ type: 'FragmentInsertionModification', name: 'BCR(1-902)-ABL1(27-1130) fusion' });
    expect(plain.residues.length).toBe(1);
  });

  it('reports a name that does not match its type, with the pattern', () => {
    expect(() => parseVariant({ type: 'NonsenseMutation', name: 'KRAS G12D' }))
      .toThrowError(VariantError, /does not match .*GENE A123\*/);
    expect(() => parseVariant({ type: 'NonsenseMutation', name: 'TP53 B213*' })).toThrowError(VariantError, /"B" is not/);
  });

  it('builds PsiMod names from the one-letter code table', () => {
    expect(psiModName('G', 'removal')).toBe('glycine removal');
    expect(psiModName('D', 'residue')).toBe('L-aspartic acid residue');
  });
});

describe('parseVariantBatch', () => {
  const header = ['name', 'hasModifiedResidue', 'compartment.DB_ID', 'FragmentReplacedModification.alteredAminoAcidFragment',
    'DatabaseIdentifer.referenceDatabase.DB_ID', 'DatabaseIdentifier.identifier', 'disease.DB_ID', 'pmid', 'species.DB_ID'].join('\t');

  it('reads each row, splitting identifiers, diseases and each PMID on |', () => {
    const text = [header,
      ['TP53 R213*', 'NonsenseMutation', '70101', '', '1655447', 'COSV1|COSV2', '1500689|162582', '123|456', '48887'].join('\t'),
      ''].join('\n');
    const { rows, error } = parseVariantBatch(text);
    expect(error).toBeUndefined();
    expect(rows.length).toBe(1);
    expect(rows[0]).toEqual(jasmine.objectContaining({
      line: 2, name: 'TP53 R213*', type: 'NonsenseMutation', compartmentDbIds: [70101], referenceDatabaseDbId: 1655447,
      identifiers: ['COSV1', 'COSV2'], diseaseDbIds: [1500689, 162582], pmids: ['123', '456'], speciesDbId: 48887
    }));
    expect(rows[0].error).toBeUndefined();
  });

  it('reports a ReplacedResidue row without coordinates instead of skipping it', () => {
    const text = [header, ['KRAS G12D', 'ReplacedResidue', '70101', '', '1655447', 'COSV1', '1500689', '', '48887'].join('\t')].join('\n');
    const { rows } = parseVariantBatch(text);
    expect(rows.length).toBe(1);
    expect(rows[0].error).toContain('startCoordinate and endCoordinate');
  });

  it('reports a missing column for the whole file', () => {
    expect(parseVariantBatch('name\thasModifiedResidue\n').error).toContain('compartment.DB_ID');
  });
});

describe('VariantEwasService', () => {
  let backend: FakeBackend;
  let service: VariantEwasService;
  const human = VARIANT_DEFAULTS.species;
  const cytosol = { dbId: 70101, displayName: 'cytosol', schemaClassName: 'Compartment' };
  const kras = { dbId: 501, displayName: 'UniProt:P01116 KRAS', schemaClassName: 'ReferenceGeneProduct' };
  const tp53 = { dbId: 502, displayName: 'UniProt:P04637 TP53', schemaClassName: 'ReferenceGeneProduct' };

  function request(overrides: Partial<VariantRequest>): VariantRequest {
    return {
      type: 'NonsenseMutation', name: 'TP53 R213*', species: human, compartments: [cytosol],
      diseases: [VARIANT_DEFAULTS.disease], referenceDatabase: VARIANT_DEFAULTS.referenceDatabase,
      identifiers: ['COSV1'], pmids: [], ...overrides
    };
  }

  beforeEach(() => {
    ({ backend } = setUpCloneTestBed());
    service = TestBed.inject(VariantEwasService);
    backend.addSearchResult('ReferenceGeneProduct', ['KRAS', 'Homo sapiens'], [kras as any]);
    backend.addSearchResult('ReferenceGeneProduct', ['TP53', 'Homo sapiens'], [tp53 as any]);
    backend.addSearchResult('PsiMod', ['L-arginine removal'], [{ dbId: 601, displayName: 'L-arginine removal', schemaClassName: 'PsiMod' } as any]);
    backend.addSearchResult('PsiMod', ['glycine removal'], [{ dbId: 602, displayName: 'glycine removal', schemaClassName: 'PsiMod' } as any]);
    backend.addSearchResult('PsiMod', ['L-aspartic acid residue'], [{ dbId: 603, displayName: 'L-aspartic acid residue', schemaClassName: 'PsiMod' } as any]);
    backend.addSearchResult('LiteratureReference', ['111'], [{ dbId: 801, displayName: 'Paper', schemaClassName: 'LiteratureReference' } as any]);
  });

  it('creates a nonsense-mutation EWAS with its residue, cross-reference and disease', async () => {
    const result = await service.build(await service.plan(request({})));
    const ewas = result.ewas;
    expect(ewas.schemaClassName).toBe('EntityWithAccessionedSequence');
    expect(ewas.attributes.get('name')).toEqual(['TP53 R213*']);
    expect(ewas.attributes.get('referenceEntity').dbId).toBe(tp53.dbId);
    expect(ewas.attributes.get('startCoordinate')).toBe(1);
    expect(ewas.attributes.get('endCoordinate')).toBe(212);
    expect(ewas.attributes.get('species').dbId).toBe(48887);
    expect(ewas.attributes.get('disease').map((d: any) => d.dbId)).toEqual([1500689]);
    const residue = result.modifiedResidues[0];
    expect(residue.schemaClassName).toBe('NonsenseMutation');
    expect(residue.attributes.get('coordinate')).toBe(213);
    expect(residue.attributes.get('psiMod').map((p: any) => p.dbId)).toEqual([601]);
    expect(residue.attributes.get('referenceSequence').dbId).toBe(tp53.dbId);
    expect(ewas.attributes.get('hasModifiedResidue').map((r: any) => r.dbId)).toEqual([residue.dbId]);
    const xref = result.created.find(i => i.schemaClassName === 'DatabaseIdentifier')!;
    expect(xref.attributes.get('identifier')).toBe('COSV1');
    expect(ewas.attributes.get('crossReference')[0].dbId).toBe(xref.dbId);
    expect(backend.registered).toEqual([]); // not staged until stage()
  });

  it('creates a missense residue with both PsiMods in order', async () => {
    const result = await service.build(await service.plan(request({
      type: 'ReplacedResidue', name: 'KRAS G12D', startCoordinate: 1, endCoordinate: 189
    })));
    const residue = result.modifiedResidues[0];
    expect(residue.attributes.get('psiMod').map((p: any) => p.dbId)).toEqual([602, 603]);
    expect(residue.attributes.get('coordinate')).toBe(12);
  });

  it('uses an existing literature reference and creates one for a PMID the database lacks', async () => {
    backend.fillReferenceResult = inst => ({
      ...inst, attributes: new Map<string, any>([['pubMedIdentifier', 222], ['title', 'A new paper']])
    });
    const plan = await service.plan(request({ pmids: ['111', '222'] }));
    expect(plan.literatureReferences.map(r => r.dbId)).toEqual([801]);
    expect(plan.pmidsToCreate).toEqual(['222']);

    const result = await service.build(plan);
    const refs = result.ewas.attributes.get('literatureReference');
    expect(refs.length).toBe(2);
    const created = result.created.find(i => i.schemaClassName === 'LiteratureReference')!;
    expect(created.attributes.get('title')).toBe('A new paper');
    expect(created.dbId).toBeLessThan(0);
  });

  it('keeps a new reference with only its PMID when PubMed cannot be reached', async () => {
    const result = await service.build(await service.plan(request({ pmids: ['333'] })));
    const created = result.created.find(i => i.schemaClassName === 'LiteratureReference')!;
    expect(created.attributes.get('pubMedIdentifier')).toBe(333);
    expect(result.warnings.join()).toContain('333');
  });

  it('reports a gene with no ReferenceGeneProduct in the species', async () => {
    await expectAsync(service.plan(request({ name: 'NOPE R213*' }))).toBeRejectedWithError(VariantError, /No ReferenceGeneProduct for gene NOPE in Homo sapiens/);
  });

  it('reports a PsiMod that is not in the database', async () => {
    await expectAsync(service.plan(request({ name: 'TP53 W213*' }))).toBeRejectedWithError(VariantError, /No PsiMod named "L-tryptophan removal"/);
  });
});
