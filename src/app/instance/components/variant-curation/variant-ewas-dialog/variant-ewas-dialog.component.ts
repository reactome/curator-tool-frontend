import { Component } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { BatchVariantRow, parseVariantBatch } from 'src/app/core/services/variant/variant-batch';
import { VARIANT_DEFAULTS, VariantEwasService } from 'src/app/core/services/variant/variant-ewas.service';
import { VARIANT_TYPES } from 'src/app/core/services/variant/variant-name-parser';

export interface VariantEwasDialogResult {
  /** The new EWAS to open. */
  ewas: Instance;
}

/** One batch row with its outcome. */
interface BatchRowState {
  row: BatchVariantRow;
  status: 'pending' | 'working' | 'done' | 'error';
  message?: string;
  ewas?: Instance;
}

/**
 * "Create variant EWASs": reads the desktop VariantBatchProcessor's tab-separated file and builds,
 * for each row, a mutant EWAS and its modified residue. Only collects input; VariantEwasService does
 * the work.
 *
 * The dialog used to have a "Single variant" tab as well, a form for one variant prefilled from the
 * EWAS it was opened on. Curators work from batch files, so it was removed (2026-12-18); the
 * service still has everything a single-variant form would need (plan, build, stage).
 */
@Component({
  selector: 'app-variant-ewas-dialog',
  templateUrl: './variant-ewas-dialog.component.html',
  styleUrls: ['../variant-curation.scss']
})
export class VariantEwasDialogComponent {
  /** Listed in the file-format help, so it always matches what the parser accepts. */
  readonly types = VARIANT_TYPES;
  batchRows: BatchRowState[] = [];
  batchError?: string;
  batchFileName?: string;
  batchRunning = false;

  constructor(private dialogRef: MatDialogRef<VariantEwasDialogComponent, VariantEwasDialogResult>,
    private variantService: VariantEwasService) {
  }

  close(): void {
    this.dialogRef.close();
  }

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
