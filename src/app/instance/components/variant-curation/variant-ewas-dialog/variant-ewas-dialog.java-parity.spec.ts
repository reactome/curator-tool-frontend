import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { DataService } from 'src/app/core/services/data.service';
import { InstanceUtilities } from 'src/app/core/services/instance.service';
import { VariantEwasService } from 'src/app/core/services/variant/variant-ewas.service';
import { FakeBackend, fakeUtils } from 'src/testing/clone-fakes';
import { VariantEwasDialogComponent } from './variant-ewas-dialog.component';

/**
 * Parity with the desktop Curator Tool: runs the three batch files in e2e/fixtures/variant-batch
 * through the real dialog (onBatchFile, then runBatch) and compares every instance it stages with
 * ResultsFromJavaTool.rtpj, the project the desktop tool's VariantBatchProcessor produced from the
 * same files (2026-12-18). Each variant is flattened to "path = value" lines, following references
 * to the new residue and cross-reference, so a failure names the variant and the attribute.
 *
 * The backend is faked. Its answers (dbIds, display names, and the isoforms the gene search also
 * returns) were copied from the local graph.db on 2026-12-18, so both tools saw the same data. The
 * display names come from the real InstanceNameGenerator, which needs class inheritance
 * (an EWAS is a PhysicalEntity), so isSchemaClass here knows the relevant ancestors.
 *
 * Writing this found a bug in clone-fakes: psiMod on NonsenseMutation was single-valued there
 * (see FAKE_SCHEMA).
 *
 * The files are served by a test-only "assets" entry in angular.json (test-fixtures/variant-batch)
 * and fetched, so their CRLF line endings and the unnamed KMT2D columns reach the parser unchanged.
 */

const FIXTURES = 'test-fixtures/variant-batch/';
const BATCH_FILES = ['TP53_frameshift_mutations_top5.tsv', 'KMT2D_FrameshiftMutants_top5.txt', 'KMT2D_NonsenseMutants_top5.txt'];
const JAVA_RESULTS = 'ResultsFromJavaTool.rtpj';

const ANCESTORS: Record<string, string[]> = {
  EntityWithAccessionedSequence: ['GenomeEncodedEntity', 'PhysicalEntity'],
  NonsenseMutation: ['ReplacedResidue', 'GeneticallyModifiedResidue', 'AbstractModifiedResidue'],
  FragmentReplacedModification: ['FragmentModification', 'GeneticallyModifiedResidue', 'AbstractModifiedResidue'],
  ReferenceIsoform: ['ReferenceGeneProduct', 'ReferenceSequence'],
  ReferenceGeneProduct: ['ReferenceSequence'],
};

/** An instance reduced to what both tools record, for comparison. */
interface Node {
  dbId: number;
  cls: string;
  displayName: string;
  atts: Map<string, (string | { dbId: number, displayName: string })[]>;
}

/** Flatten one new EWAS and the new instances it refers to into sorted "path = value" lines. */
function flatten(ewas: Node, lookup: (dbId: number) => Node): string[] {
  const lines: string[] = [];
  const walk = (node: Node, path: string) => {
    lines.push(`${path}.class = ${node.cls}`);
    lines.push(`${path}.displayName = ${node.displayName}`);
    for (const [att, values] of node.atts) {
      const shown = values.map(v => {
        if (typeof v === 'string')
          return v;
        if (v.dbId < 0) {
          walk(lookup(v.dbId), `${path}.${att}`);
          return '<new>';
        }
        return `${v.dbId} (${v.displayName})`;
      });
      lines.push(`${path}.${att} = ${shown.join(' | ')}`);
    }
  };
  walk(ewas, 'EWAS');
  return lines.sort();
}

const IGNORED = new Set(['dbId', 'DB_ID', 'displayName', '_displayName']);

/** New EWASs in the desktop project, keyed by name. */
function fromJava(xml: string): Map<string, string[]> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const nodes = new Map<number, Node>();
  for (const classElement of Array.from(doc.querySelector('reactome')!.children)) {
    for (const el of Array.from(classElement.querySelectorAll(':scope > instance'))) {
      const node: Node = {
        dbId: Number(el.getAttribute('DB_ID')), cls: classElement.tagName,
        displayName: el.getAttribute('displayName') ?? '', atts: new Map(),
      };
      for (const att of Array.from(el.querySelectorAll(':scope > attribute'))) {
        const name = att.getAttribute('name')!;
        if (IGNORED.has(name))
          continue;
        const referTo = att.getAttribute('referTo');
        const value = referTo === null ? att.getAttribute('value')!
          : { dbId: Number(referTo), displayName: '' }; // filled in below
        node.atts.set(name, [...(node.atts.get(name) ?? []), value]);
      }
      nodes.set(node.dbId, node);
    }
  }
  for (const node of nodes.values())
    for (const values of node.atts.values())
      for (const v of values)
        if (typeof v !== 'string')
          v.displayName = nodes.get(v.dbId)?.displayName ?? '?';
  const result = new Map<string, string[]>();
  for (const node of nodes.values())
    if (node.dbId < 0 && node.cls === 'EntityWithAccessionedSequence')
      result.set(node.atts.get('name')![0] as string, flatten(node, id => nodes.get(id)!));
  return result;
}

function fromWeb(inst: Instance): Node {
  const atts = new Map<string, (string | { dbId: number, displayName: string })[]>();
  for (const [name, value] of inst.attributes) {
    if (IGNORED.has(name) || value === undefined || value === null)
      continue;
    const values = Array.isArray(value) ? value : [value];
    atts.set(name, values.map(v => typeof v === 'object'
      ? { dbId: v.dbId, displayName: v.displayName ?? '' }
      : String(v)));
  }
  return { dbId: inst.dbId, cls: inst.schemaClassName!, displayName: inst.displayName ?? '', atts };
}

async function fetchFixture(name: string): Promise<string> {
  const response = await fetch(FIXTURES + name);
  if (!response.ok)
    throw new Error(`Could not load ${FIXTURES}${name} (${response.status}); is the test asset entry in angular.json?`);
  return response.text();
}

describe('Variant batch import: parity with the desktop Curator Tool', () => {
  let backend: FakeBackend;
  let store: jasmine.SpyObj<Store>;
  let dialog: VariantEwasDialogComponent;

  beforeEach(() => {
    backend = new FakeBackend();
    store = jasmine.createSpyObj<Store>('Store', ['dispatch']);
    const utils = {
      ...fakeUtils(backend),
      isSchemaClass: (inst: Instance, cls: string) =>
        inst.schemaClassName === cls || (ANCESTORS[inst.schemaClassName!] ?? []).includes(cls),
      registerDisplayNameChange: () => { },
      addToModifiedAttributes: () => { },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DataService, useValue: backend.dataService() },
        { provide: InstanceUtilities, useValue: utils },
        { provide: Store, useValue: store },
      ]
    });
    dialog = new VariantEwasDialogComponent(
      jasmine.createSpyObj<MatDialogRef<VariantEwasDialogComponent>>('MatDialogRef', ['close']),
      TestBed.inject(VariantEwasService));

    // graph.db, 2026-12-18.
    backend.put(48887, 'Species', {}, 'Homo sapiens');
    backend.put(7660, 'Compartment', {}, 'nucleoplasm');
    backend.put(9944973, 'Disease', {}, 'Kabuki syndrome');
    backend.put(1500689, 'Disease', {}, 'cancer');
    backend.put(9651084, 'ReferenceDatabase', {}, 'ClinVar');
    backend.put(1655447, 'ReferenceDatabase', {}, 'COSMIC');
    const rgp = (dbId: number, displayName: string, cls = 'ReferenceGeneProduct') =>
      ({ dbId, displayName, schemaClassName: cls } as Instance);
    // The gene search returns the isoforms too, here deliberately ahead of the canonical entry: the
    // desktop tool sorts them after it, and the web tool must end up with the same one.
    backend.addSearchResult('ReferenceGeneProduct', ['KMT2D', 'Homo sapiens'], [
      rgp(401245, 'UniProt:O14686-1 KMT2D', 'ReferenceIsoform'),
      rgp(150393, 'UniProt:O14686-3 KMT2D', 'ReferenceIsoform'),
      rgp(95334, 'UniProt:O14686 KMT2D')]);
    backend.addSearchResult('ReferenceGeneProduct', ['TP53', 'Homo sapiens'], [
      rgp(402408, 'UniProt:P04637-1 TP53', 'ReferenceIsoform'),
      rgp(151653, 'UniProt:P04637-2 TP53', 'ReferenceIsoform'),
      rgp(69487, 'UniProt:P04637 TP53'),
      rgp(8973945, 'UniProt:P04637-3 TP53', 'ReferenceIsoform')]);
    const psiMod = (dbId: number, displayName: string) => ({ dbId, displayName, schemaClassName: 'PsiMod' } as Instance);
    backend.addSearchResult('PsiMod', ['L-glutamine removal'], [psiMod(611061, 'L-glutamine removal [MOD:01637]')]);
    backend.addSearchResult('PsiMod', ['L-cysteine removal'], [psiMod(611077, 'L-cysteine removal [MOD:01635]')]);
    backend.addSearchResult('PsiMod', ['L-glutamic acid removal'], [psiMod(611100, 'L-glutamic acid removal [MOD:01636]')]);
    backend.addSearchResult('PsiMod', ['L-tryptophan removal'], [psiMod(611097, 'L-tryptophan removal [MOD:01648]')]);
  });

  /** Load a file the way the file input does, and wait for the dialog to parse it. */
  async function loadFile(name: string): Promise<void> {
    const file = new File([await fetchFixture(name)], name);
    dialog.batchRows = [];
    dialog.onBatchFile({ target: { files: [file], value: '' } } as unknown as Event);
    for (let i = 0; i < 100 && dialog.batchRows.length === 0 && !dialog.batchError; i++)
      await new Promise(resolve => setTimeout(resolve));
  }

  it('stages the same EWASs, residues and cross-references as the desktop tool', async () => {
    const web = new Map<string, string[]>();
    for (const name of BATCH_FILES) {
      await loadFile(name);
      expect(dialog.batchError).withContext(name).toBeUndefined();
      expect(dialog.batchRows.length).withContext(name).toBe(5);
      await dialog.runBatch();
      for (const state of dialog.batchRows) {
        expect(state.status).withContext(`${name} line ${state.row.line}: ${state.message}`).toBe('done');
        // No warnings: the message is just "created <EWAS>".
        expect(state.message).withContext(`${name} line ${state.row.line}`).not.toContain(';');
        const ewas = state.ewas!;
        web.set(ewas.attributes.get('name')[0],
          flatten(fromWeb(ewas), dbId => fromWeb(backend.db.get(dbId)!)));
      }
    }

    const java = fromJava(await fetchFixture(JAVA_RESULTS));
    expect(java.size).toBe(15);
    expect([...web.keys()].sort()).toEqual([...java.keys()].sort());
    for (const [variant, lines] of java)
      expect(web.get(variant)).withContext(variant).toEqual(lines);
    // An EWAS, a residue and a cross-reference per variant, all staged.
    expect(backend.registered.length).toBe(45);
    expect(store.dispatch).toHaveBeenCalledTimes(45);
  });
});
