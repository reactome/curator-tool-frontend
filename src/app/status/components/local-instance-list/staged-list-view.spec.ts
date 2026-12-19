import { Instance } from 'src/app/core/models/reactome-instance.model';
import { buildStagedView, selectableInstances, StagedSection, StagedViewDeps, StagedViewOptions } from './staged-list-view';

/** A staged variant the way the batch import leaves it: EWAS -> residue, EWAS -> DatabaseIdentifier. */
function variant(n: number, name: string, xref: string) {
  const ewas: Instance = { dbId: -(n * 3 + 1), displayName: `${name} [nucleoplasm]`, schemaClassName: 'EntityWithAccessionedSequence' };
  const residue: Instance = { dbId: -(n * 3 + 2), displayName: `Nonsense mutation at L-glutamine ${n}`, schemaClassName: 'NonsenseMutation' };
  const id: Instance = { dbId: -(n * 3 + 3), displayName: `ClinVar:${xref}`, schemaClassName: 'DatabaseIdentifier' };
  const full: Instance = {
    ...ewas, attributes: new Map<string, any>([
      ['hasModifiedResidue', [residue]], ['crossReference', [id]],
      ['compartment', [{ dbId: 7660, displayName: 'nucleoplasm', schemaClassName: 'Compartment' }]],
    ])
  };
  return { ewas, residue, id, full };
}

const PART_CLASSES = ['NonsenseMutation', 'FragmentReplacedModification', 'DatabaseIdentifier'];

function deps(fulls: Instance[]): StagedViewDeps {
  const byId = new Map(fulls.map(f => [f.dbId, f]));
  return { isPart: i => PART_CLASSES.includes(i.schemaClassName!), full: id => byId.get(id) };
}

const options = (o: Partial<StagedViewOptions> = {}): StagedViewOptions =>
  ({ filter: '', className: '', foldParts: true, pageIndex: 0, pageSize: 100, ...o });

describe('buildStagedView', () => {
  const a = variant(1, 'KMT2D Q56*', 'VCV000829800');
  const b = variant(2, 'KMT2D C69*', 'VCV001033587');
  const loose: Instance = { dbId: -100, displayName: 'COSMIC:COSV1', schemaClassName: 'DatabaseIdentifier' };
  const all = [a.ewas, a.residue, a.id, b.ewas, b.residue, b.id, loose];
  const d = deps([a.full, b.full]);

  it('folds each variant\'s residue and identifier under its EWAS, with a note', () => {
    const view = buildStagedView(all, options(), d);
    expect(view.matching).toEqual([a.ewas, b.ewas, loose]);
    expect(view.foldedCount).toBe(4);
    expect(view.parts.get(a.ewas.dbId)).toEqual([a.residue, a.id]);
    expect(view.notes.get(a.ewas.dbId)!.text).toBe('+2 parts');
    expect(view.notes.get(a.ewas.dbId)!.title).toContain('ClinVar:VCV000829800 [DatabaseIdentifier]');
  });

  it('keeps a part with no staged referrer as a row of its own', () => {
    // E.g. the EWAS was discarded: the identifier must not disappear with it.
    const view = buildStagedView([a.residue, a.id, loose], options(), d);
    expect(view.matching).toEqual([a.residue, a.id, loose]);
    expect(view.foldedCount).toBe(0);
  });

  it('lists every instance when folding is off', () => {
    expect(buildStagedView(all, options({ foldParts: false }), d).matching).toEqual(all);
  });

  it('does not fold under a referrer whose full instance is not loaded', () => {
    const view = buildStagedView(all, options(), deps([a.full]));
    expect(view.matching).toEqual([a.ewas, b.ewas, b.residue, b.id, loose]);
  });

  it('filters by name, dbId or class, case-insensitively', () => {
    expect(buildStagedView(all, options({ filter: 'c69' }), d).matching).toEqual([b.ewas]);
    expect(buildStagedView(all, options({ filter: String(a.ewas.dbId) }), d).matching).toEqual([a.ewas]);
    expect(buildStagedView(all, options({ filter: 'databaseidentifier' }), d).matching).toEqual([loose]);
  });

  it('finds a variant by the identifier folded under it', () => {
    expect(buildStagedView(all, options({ filter: 'VCV001033587' }), d).matching).toEqual([b.ewas]);
  });

  it('lists one class, unfolded, and counts the classes over the whole list', () => {
    const view = buildStagedView(all, options({ className: 'NonsenseMutation', filter: 'Q56' }), d);
    expect(view.matching).toEqual([]); // the residue's own name has no "Q56"
    const residues = buildStagedView(all, options({ className: 'NonsenseMutation' }), d);
    expect(residues.matching).toEqual([a.residue, b.residue]);
    expect(residues.classCounts).toEqual([
      { name: 'DatabaseIdentifier', count: 3 },
      { name: 'EntityWithAccessionedSequence', count: 2 },
      { name: 'NonsenseMutation', count: 2 },
    ]);
  });

  it('pages, and moves back onto the last page when the list gets shorter', () => {
    const many = Array.from({ length: 250 }, (_, i) => variant(i + 10, `GENE X${i}*`, `V${i}`));
    const list = many.flatMap(v => [v.ewas, v.residue, v.id]);
    const dd = deps(many.map(v => v.full));
    const page2 = buildStagedView(list, options({ pageIndex: 2 }), dd);
    expect(page2.matching.length).toBe(250);
    expect(page2.page.length).toBe(50);
    expect(page2.page[0]).toBe(many[200].ewas);
    expect(page2.notes.size).toBe(50); // notes only for the rows on the page
    expect(buildStagedView(list.slice(0, 30), options({ pageIndex: 2 }), dd).pageIndex).toBe(0);
  });

  it('selects every matching row on every page, with its folded parts', () => {
    const view = buildStagedView(all, options({ filter: 'KMT2D', pageSize: 1 }), d);
    expect(view.page).toEqual([a.ewas]);
    expect(selectableInstances(view)).toEqual([a.ewas, a.residue, a.id, b.ewas, b.residue, b.id]);
  });
});

describe('StagedSection', () => {
  const a = variant(1, 'KMT2D Q56*', 'VCV000829800');
  const b = variant(2, 'KMT2D C69*', 'VCV001033587');

  it('goes back to the first page when a filter changes', () => {
    const section = new StagedSection(true, deps([a.full, b.full]));
    section.setInstances([a.ewas, a.residue, a.id, b.ewas, b.residue, b.id]);
    section.pageIndex = 5;
    section.filter = 'C69';
    section.filterChanged();
    expect(section.pageIndex).toBe(0);
    expect(section.view.matching).toEqual([b.ewas]);
    expect(section.isFiltered).toBeTrue();
  });

  it('never folds in a section that cannot fold (updated, deleted)', () => {
    const section = new StagedSection(false, deps([a.full]));
    section.setInstances([a.ewas, a.residue, a.id]);
    expect(section.foldParts).toBeFalse();
    expect(section.view.matching.length).toBe(3);
  });

  it('toggles folding', () => {
    const section = new StagedSection(true, deps([a.full]));
    section.setInstances([a.ewas, a.residue, a.id]);
    expect(section.view.matching.length).toBe(1);
    section.toggleFold();
    expect(section.view.matching.length).toBe(3);
  });
});
