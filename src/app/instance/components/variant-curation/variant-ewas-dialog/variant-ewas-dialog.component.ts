import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { BatchVariantRow, parseVariantBatch } from 'src/app/core/services/variant/variant-batch';
import { VARIANT_DEFAULTS, VariantEwasService, VariantPlan, VariantRequest, VariantResult } from 'src/app/core/services/variant/variant-ewas.service';
import { splitPipe, VARIANT_TYPES, VariantType } from 'src/app/core/services/variant/variant-name-parser';
import { SelectInstanceDialogService } from 'src/app/schema-view/list-instances/components/select-instance-dialog/select-instance-dialog.service';
import { addDistinct, pickInstances } from '../instance-picker';

export interface VariantEwasDialogData {
  /** The wild-type EWAS the dialog was opened from, used to prefill gene, species and compartment. */
  wildType?: Instance;
}

export interface VariantEwasDialogResult {
  /** The new EWAS to open. */
  ewas: Instance;
  /** The curator asked to go on to clone the wild type's containers with this variant. */
  cloneContainers?: boolean;
}

/** One batch row with its outcome. */
interface BatchRowState {
  row: BatchVariantRow;
  status: 'pending' | 'working' | 'done' | 'error';
  message?: string;
  ewas?: Instance;
}

/**
 * "Create variant EWAS": builds a mutant EWAS and its modified residue from a name such as
 * "KRAS G12D", with a preview of what will be created. A second tab takes the desktop
 * VariantBatchProcessor's tab-separated file. Only collects input; VariantEwasService does the work.
 */
@Component({
  selector: 'app-variant-ewas-dialog',
  templateUrl: './variant-ewas-dialog.component.html',
  styleUrls: ['../variant-curation.scss']
})
export class VariantEwasDialogComponent {
  readonly types = VARIANT_TYPES;
  tabIndex = 0;

  type: VariantType = 'ReplacedResidue';
  name = '';
  startCoordinate?: number;
  endCoordinate?: number;
  alteredAminoAcidFragment = '';
  species: Instance = VARIANT_DEFAULTS.species;
  compartments: Instance[] = [];
  diseases: Instance[] = [VARIANT_DEFAULTS.disease];
  referenceDatabase?: Instance = VARIANT_DEFAULTS.referenceDatabase;
  identifiers = '';
  pmids = '';

  plan?: VariantPlan;
  result?: VariantResult;
  error?: string;
  working = false;

  batchRows: BatchRowState[] = [];
  batchError?: string;
  batchFileName?: string;
  batchRunning = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: VariantEwasDialogData,
    private dialogRef: MatDialogRef<VariantEwasDialogComponent, VariantEwasDialogResult>,
    private variantService: VariantEwasService,
    private selectInstanceDialogService: SelectInstanceDialogService) {
    this.prefill(data?.wildType);
  }

  get typeInfo() {
    return this.types.find(t => t.type === this.type)!;
  }

  /** Gene, species, compartment and coordinates from the wild-type EWAS the dialog was opened on. */
  private prefill(wildType: Instance | undefined): void {
    const attributes = wildType?.attributes;
    if (!(attributes instanceof Map))
      return;
    const firstName: string | undefined = attributes.get('name')?.[0];
    if (firstName)
      this.name = firstName + ' ';
    const species = attributes.get('species');
    const speciesValue = Array.isArray(species) ? species[0] : species;
    if (speciesValue)
      this.species = speciesValue;
    const compartment = attributes.get('compartment');
    if (compartment)
      this.compartments = Array.isArray(compartment) ? [...compartment] : [compartment];
    this.startCoordinate = attributes.get('startCoordinate') ?? undefined;
    this.endCoordinate = attributes.get('endCoordinate') ?? undefined;
  }

  /** Any edit invalidates the preview, so what is created is always what was shown. */
  changed(): void {
    this.plan = undefined;
    this.error = undefined;
  }

  pickSpecies(): void {
    pickInstances(this.selectInstanceDialogService, 'species', ['Species'], true)
      .subscribe(picked => { if (picked.length) { this.species = picked[0]; this.changed(); } });
  }

  pickCompartments(): void {
    pickInstances(this.selectInstanceDialogService, 'compartment', ['Compartment'], false)
      .subscribe(picked => { this.compartments = addDistinct(this.compartments, picked); this.changed(); });
  }

  pickDiseases(): void {
    pickInstances(this.selectInstanceDialogService, 'disease', ['Disease'], false)
      .subscribe(picked => { this.diseases = addDistinct(this.diseases, picked); this.changed(); });
  }

  pickReferenceDatabase(): void {
    pickInstances(this.selectInstanceDialogService, 'referenceDatabase', ['ReferenceDatabase'], true)
      .subscribe(picked => { if (picked.length) { this.referenceDatabase = picked[0]; this.changed(); } });
  }

  remove(list: 'compartments' | 'diseases', inst: Instance): void {
    this[list] = this[list].filter(i => i.dbId !== inst.dbId);
    this.changed();
  }

  private request(): VariantRequest {
    return {
      type: this.type,
      name: this.name,
      startCoordinate: this.startCoordinate === null ? undefined : this.startCoordinate,
      endCoordinate: this.endCoordinate === null ? undefined : this.endCoordinate,
      alteredAminoAcidFragment: this.alteredAminoAcidFragment,
      species: this.species,
      compartments: this.compartments,
      diseases: this.diseases,
      referenceDatabase: this.referenceDatabase,
      identifiers: splitPipe(this.identifiers),
      pmids: splitPipe(this.pmids),
    };
  }

  async preview(): Promise<void> {
    this.working = true;
    this.error = undefined;
    this.plan = undefined;
    try {
      this.plan = await this.variantService.plan(this.request());
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.working = false;
  }

  async create(): Promise<void> {
    if (!this.plan)
      return;
    this.working = true;
    this.error = undefined;
    try {
      this.result = await this.variantService.build(this.plan);
      this.variantService.stage(this.result);
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.working = false;
  }

  residueSummary(plan: VariantPlan): string[] {
    return plan.parsed.residues.map(r => {
      const parts: string[] = [r.className];
      if (r.coordinate !== undefined) parts.push(`coordinate ${r.coordinate}`);
      if (r.startPositionInReferenceSequence !== undefined)
        parts.push(`residues ${r.startPositionInReferenceSequence}-${r.endPositionInReferenceSequence}`);
      if (r.alteredAminoAcidFragment) parts.push(`fragment ${r.alteredAminoAcidFragment}`);
      if (r.psiMods.length) parts.push(`psiMod ${r.psiMods.map(p => plan.psiMods.get(p)?.displayName ?? p).join(', ')}`);
      parts.push(`on ${plan.referenceGeneProducts.get(r.gene)?.displayName ?? r.gene}`);
      return parts.join(', ');
    });
  }

  openEwas(): void {
    if (this.result)
      this.dialogRef.close({ ewas: this.result.ewas });
  }

  cloneContainers(): void {
    if (this.result)
      this.dialogRef.close({ ewas: this.result.ewas, cloneContainers: true });
  }

  close(): void {
    this.dialogRef.close();
  }

  // ---- Batch ----

  onBatchFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so choosing the same file again reloads it
    if (!file)
      return;
    this.batchFileName = file.name;
    file.text().then(text => {
      const parsed = parseVariantBatch(text);
      this.batchError = parsed.error;
      this.batchRows = parsed.rows.map(row => ({
        row,
        status: row.error ? 'error' : 'pending',
        message: row.error,
      }));
    });
  }

  get batchPending(): number {
    return this.batchRows.filter(r => r.status === 'pending').length;
  }

  get batchDone(): number {
    return this.batchRows.filter(r => r.status === 'done').length;
  }

  /**
   * Create a variant for every row without an error. Each row is planned, built and staged on its
   * own, so one bad row doesn't stop the others, and every row reports what happened to it.
   */
  async runBatch(): Promise<void> {
    this.batchRunning = true;
    for (const state of this.batchRows) {
      if (state.status !== 'pending')
        continue;
      state.status = 'working';
      try {
        const row = state.row;
        const species = await this.variantService.resolveDbId(row.speciesDbId!, 'Species', 'species');
        const compartments: Instance[] = [];
        for (const id of row.compartmentDbIds)
          compartments.push(await this.variantService.resolveDbId(id, 'Compartment', 'compartment'));
        const diseases: Instance[] = [];
        for (const id of row.diseaseDbIds)
          diseases.push(await this.variantService.resolveDbId(id, 'Disease', 'disease'));
        const referenceDatabase = row.referenceDatabaseDbId !== undefined
          ? await this.variantService.resolveDbId(row.referenceDatabaseDbId, 'ReferenceDatabase', 'reference database')
          : (row.identifiers.length > 0 ? VARIANT_DEFAULTS.referenceDatabase : undefined);
        const plan = await this.variantService.plan({
          type: row.type!,
          name: row.name,
          startCoordinate: row.startCoordinate,
          endCoordinate: row.endCoordinate,
          alteredAminoAcidFragment: row.alteredAminoAcidFragment,
          species, compartments, diseases, referenceDatabase,
          identifiers: row.identifiers,
          pmids: row.pmids,
        });
        const result = await this.variantService.build(plan);
        this.variantService.stage(result);
        state.status = 'done';
        state.ewas = result.ewas;
        state.message = [`created ${result.ewas.displayName}`, ...result.warnings].join('; ');
      }
      catch (err: any) {
        state.status = 'error';
        state.message = err?.message ?? String(err);
      }
    }
    this.batchRunning = false;
  }

  openBatchEwas(state: BatchRowState): void {
    if (state.ewas)
      this.dialogRef.close({ ewas: state.ewas });
  }
}
