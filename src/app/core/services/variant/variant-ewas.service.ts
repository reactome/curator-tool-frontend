import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Instance } from '../../models/reactome-instance.model';
import { InstanceCloneService } from '../clone/instance-clone.service';
import { DataService } from '../data.service';
import { InstanceUtilities } from '../instance.service';
import { parseVariant, ParsedVariant, VariantError, VariantNameInput } from './variant-name-parser';

/**
 * Defaults of the desktop VariantCuration constructor (ReactomeJavaConstants humanID, cosmicID and
 * cancerID), as shells so a dialog can show them without loading anything. Homo sapiens in
 * particular is slow to load in full (see DataService.fetchInstance).
 */
export const VARIANT_DEFAULTS = {
  species: { dbId: 48887, displayName: 'Homo sapiens', schemaClassName: 'Species' } as Instance,
  referenceDatabase: { dbId: 1655447, displayName: 'COSMIC', schemaClassName: 'ReferenceDatabase' } as Instance,
  disease: { dbId: 1500689, displayName: 'cancer', schemaClassName: 'Disease' } as Instance,
};

/** Everything needed to create one variant EWAS. Instance values may be shells. */
export interface VariantRequest extends VariantNameInput {
  species: Instance;
  compartments: Instance[];
  diseases: Instance[];
  /** The database of the cross-reference identifiers, e.g. COSMIC. Needed when identifiers are given. */
  referenceDatabase?: Instance;
  identifiers: string[];
  pmids: string[];
}

/** A request with every lookup done: what build() will create, shown as the preview. */
export interface VariantPlan {
  request: VariantRequest;
  parsed: ParsedVariant;
  /** Gene name to its ReferenceGeneProduct (shell). */
  referenceGeneProducts: Map<string, Instance>;
  /** PsiMod name to the PsiMod (shell). */
  psiMods: Map<string, Instance>;
  /** LiteratureReferences already in the database. */
  literatureReferences: Instance[];
  /** PMIDs with no LiteratureReference yet; build() creates one each through fillReference. */
  pmidsToCreate: string[];
  warnings: string[];
}

export interface VariantResult {
  ewas: Instance;
  modifiedResidues: Instance[];
  /** Every new instance (cross-references, new literature references, residues, the EWAS). */
  created: Instance[];
  warnings: string[];
}

/**
 * Creation of a mutant EWAS with its modified residue from a short description such as "KRAS G12D",
 * ported from VariantCuration.createEwas and its four subclasses in the desktop Curator Tool. No
 * dialog code: the single-variant dialog and the batch path both go plan() -> build() -> stage().
 * Nothing is committed.
 */
@Injectable({
  providedIn: 'root'
})
export class VariantEwasService {

  constructor(private dataService: DataService,
    private cloneService: InstanceCloneService,
    private utils: InstanceUtilities) {
  }

  /**
   * Validate the request and look up everything it refers to. Throws a VariantError for anything
   * the curator has to fix: a name that doesn't match its type, a gene with no ReferenceGeneProduct
   * in the species, a PsiMod that isn't in the database.
   */
  async plan(request: VariantRequest): Promise<VariantPlan> {
    const parsed = parseVariant(request);
    if (!request.species)
      throw new VariantError('Choose a species.');
    if (!request.compartments || request.compartments.length === 0)
      throw new VariantError('Choose a compartment.');
    if (request.identifiers.length > 0 && !request.referenceDatabase)
      throw new VariantError('Choose the reference database of the identifiers.');
    const badPmids = request.pmids.filter(p => !/^\d+$/.test(p));
    if (badPmids.length > 0)
      throw new VariantError(`"${badPmids.join('|')}" is not a PMID.`);

    const warnings: string[] = [];
    if (!request.diseases || request.diseases.length === 0)
      warnings.push('No disease is set: the new EWAS will look like a wild type.');

    const referenceGeneProducts = new Map<string, Instance>();
    const genes = [parsed.gene, ...parsed.residues.map(r => r.gene)];
    for (const gene of genes) {
      if (referenceGeneProducts.has(gene))
        continue;
      referenceGeneProducts.set(gene, await this.findReferenceGeneProduct(gene, request.species, warnings));
    }

    const psiMods = new Map<string, Instance>();
    for (const name of parsed.residues.flatMap(r => r.psiMods)) {
      if (psiMods.has(name))
        continue;
      psiMods.set(name, await this.findPsiMod(name));
    }

    const literatureReferences: Instance[] = [];
    const pmidsToCreate: string[] = [];
    for (const pmid of [...new Set(request.pmids)]) {
      const found = await this.findLiteratureReference(pmid);
      // The desktop tested the lookup result against null, but it comes back empty, not null, so a
      // PMID missing from the database never got a reference. Empty is what is tested here.
      if (found)
        literatureReferences.push(found);
      else
        pmidsToCreate.push(pmid);
    }

    return { request, parsed, referenceGeneProducts, psiMods, literatureReferences, pmidsToCreate, warnings };
  }

  /**
   * Create the EWAS, its modified residue(s), cross-references and any new literature references.
   * They are not staged; call stage() with result.created.
   */
  async build(plan: VariantPlan): Promise<VariantResult> {
    const { request, parsed } = plan;
    const warnings = [...plan.warnings];
    const created: Instance[] = [];
    const ref = (inst: Instance) => this.cloneService.ref(inst);
    const set = (inst: Instance, att: string, values: any[]) => this.cloneService.setValues(inst, att, values);

    const crossReferences: Instance[] = [];
    for (const identifier of request.identifiers) {
      const xref = await this.create('DatabaseIdentifier');
      set(xref, 'referenceDatabase', [ref(request.referenceDatabase!)]);
      set(xref, 'identifier', [identifier]);
      this.cloneService.updateDisplayName(xref);
      crossReferences.push(xref);
      created.push(xref);
    }

    const literature: Instance[] = [...plan.literatureReferences];
    for (const pmid of plan.pmidsToCreate) {
      const reference = await this.createLiteratureReference(pmid, warnings);
      literature.push(reference);
      created.push(reference);
    }

    const modifiedResidues: Instance[] = [];
    for (const spec of parsed.residues) {
      const residue = await this.create(spec.className);
      if (spec.coordinate !== undefined)
        set(residue, 'coordinate', [spec.coordinate]);
      if (spec.startPositionInReferenceSequence !== undefined)
        set(residue, 'startPositionInReferenceSequence', [spec.startPositionInReferenceSequence]);
      if (spec.endPositionInReferenceSequence !== undefined)
        set(residue, 'endPositionInReferenceSequence', [spec.endPositionInReferenceSequence]);
      if (spec.alteredAminoAcidFragment)
        set(residue, 'alteredAminoAcidFragment', [spec.alteredAminoAcidFragment]);
      if (spec.psiMods.length > 0)
        set(residue, 'psiMod', spec.psiMods.map(name => ref(plan.psiMods.get(name)!)));
      set(residue, 'referenceSequence', [ref(plan.referenceGeneProducts.get(spec.gene)!)]);
      this.cloneService.updateDisplayName(residue);
      modifiedResidues.push(residue);
      created.push(residue);
    }

    const ewas = await this.create('EntityWithAccessionedSequence');
    set(ewas, 'name', [parsed.name]);
    set(ewas, 'referenceEntity', [ref(plan.referenceGeneProducts.get(parsed.gene)!)]);
    set(ewas, 'startCoordinate', [parsed.startCoordinate]);
    set(ewas, 'endCoordinate', [parsed.endCoordinate]);
    set(ewas, 'compartment', request.compartments.map(ref));
    set(ewas, 'species', [ref(request.species)]);
    set(ewas, 'disease', (request.diseases ?? []).map(ref));
    set(ewas, 'hasModifiedResidue', modifiedResidues.map(ref));
    if (crossReferences.length > 0)
      set(ewas, 'crossReference', crossReferences.map(ref));
    if (literature.length > 0)
      set(ewas, 'literatureReference', literature.map(ref));
    this.cloneService.updateDisplayName(ewas);
    created.push(ewas);

    return { ewas, modifiedResidues, created, warnings };
  }

  /** Put the created instances into the normal local-change state. */
  stage(result: VariantResult): void {
    this.cloneService.stage(result.created);
  }

  /**
   * The ReferenceGeneProduct for a gene name in a species. searchInstances matches an
   * instance-valued attribute by display name only (CurationRepository), so the species is searched
   * by its name. An isoform (a ReferenceIsoform is a ReferenceGeneProduct too) is only used when
   * there is nothing else.
   */
  async findReferenceGeneProduct(gene: string, species: Instance, warnings: string[] = []): Promise<Instance> {
    if (!species.displayName)
      throw new VariantError('The species has no name to search by.');
    const list = await firstValueFrom(this.dataService.searchInstances('ReferenceGeneProduct', 0, 50,
      ['geneName', 'species'], ['Equal', 'Equal'], [gene, species.displayName]));
    const found = (list?.instances ?? []).slice()
      .sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? ''));
    if (found.length === 0)
      throw new VariantError(`No ReferenceGeneProduct for gene ${gene} in ${species.displayName}.`);
    const canonical = found.filter(i => i.schemaClassName === 'ReferenceGeneProduct');
    const candidates = canonical.length > 0 ? canonical : found;
    if (candidates.length > 1)
      warnings.push(`${candidates.length} ReferenceGeneProducts match ${gene}; using ${candidates[0].displayName}.`);
    return candidates[0];
  }

  /** The PsiMod with exactly this name, e.g. "glycine removal". */
  async findPsiMod(name: string): Promise<Instance> {
    const list = await firstValueFrom(this.dataService.searchInstances('PsiMod', 0, 5, ['name'], ['Equal'], [name]));
    const found = list?.instances ?? [];
    if (found.length === 0)
      throw new VariantError(`No PsiMod named "${name}".`);
    return found[0];
  }

  /** The LiteratureReference with this PMID, or undefined when the database has none. */
  async findLiteratureReference(pmid: string): Promise<Instance | undefined> {
    const list = await firstValueFrom(this.dataService.searchInstances('LiteratureReference', 0, 5,
      ['pubMedIdentifier'], ['Equal'], [pmid]));
    return (list?.instances ?? [])[0];
  }

  /**
   * A new LiteratureReference for a PMID, filled in by the server's fillReference (title, journal,
   * authors, ...). If that fails the reference keeps just its PMID, with a warning, so one
   * unreachable PubMed lookup doesn't lose the whole variant.
   */
  private async createLiteratureReference(pmid: string, warnings: string[]): Promise<Instance> {
    const reference = await this.create('LiteratureReference');
    this.cloneService.setValues(reference, 'pubMedIdentifier', [parseInt(pmid, 10)]);
    try {
      const filled = await firstValueFrom(this.dataService.fillReference(reference));
      if (filled?.attributes instanceof Map) {
        for (const [att, value] of filled.attributes) {
          if (att === 'dbId' || att === 'displayName' || att === 'schemaClass')
            continue;
          if (value === undefined || value === null)
            continue;
          reference.attributes.set(att, value);
        }
      }
    }
    catch (err) {
      warnings.push(`PubMed details for PMID ${pmid} could not be fetched; the new reference has only its PMID.`);
    }
    this.cloneService.updateDisplayName(reference);
    return reference;
  }

  private create(className: string): Promise<Instance> {
    return firstValueFrom(this.dataService.createNewInstance(className));
  }

  /**
   * Load an instance by dbId and check its class, for the batch path whose file only holds dbIds.
   * Loads are cached by DataService, so a species repeated on every row is loaded once.
   */
  async resolveDbId(dbId: number, expectedClass: string, what: string): Promise<Instance> {
    let inst: Instance | undefined;
    try {
      inst = await firstValueFrom(this.dataService.fetchInstance(dbId));
    }
    catch (err) {
      inst = undefined;
    }
    if (!inst)
      throw new VariantError(`No ${what} with dbId ${dbId}.`);
    if (!this.utils.isSchemaClass(inst, expectedClass, this.dataService))
      throw new VariantError(`dbId ${dbId} is a ${inst.schemaClassName}, not a ${expectedClass} (${what}).`);
    return this.utils.makeShell(inst) as Instance;
  }
}
