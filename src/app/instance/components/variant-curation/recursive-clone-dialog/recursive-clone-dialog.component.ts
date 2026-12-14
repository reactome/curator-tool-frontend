import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Instance, MAX_STAGED_INSTANCES } from 'src/app/core/models/reactome-instance.model';
import { InstanceCloneService, RecursiveCloneAttribute } from 'src/app/core/services/clone/instance-clone.service';

export interface RecursiveCloneDialogData {
  instance: Instance;
  attributeName: RecursiveCloneAttribute;
}

/**
 * "Clone with subunits" (Complex, along hasComponent) and "Clone with contained events" (Pathway,
 * along hasEvent): previews every instance that will be cloned, then clones them with
 * InstanceCloneService.cloneRecursively and stages the clones. Closes with the clone of the root.
 */
@Component({
  selector: 'app-recursive-clone-dialog',
  templateUrl: './recursive-clone-dialog.component.html',
  styleUrls: ['../variant-curation.scss']
})
export class RecursiveCloneDialogComponent implements OnInit {
  readonly maxStaged = MAX_STAGED_INSTANCES;
  loading = true;
  working = false;
  error?: string;
  toClone: Instance[] = [];

  constructor(@Inject(MAT_DIALOG_DATA) public data: RecursiveCloneDialogData,
    private dialogRef: MatDialogRef<RecursiveCloneDialogComponent, Instance>,
    private cloneService: InstanceCloneService) {
  }

  get title(): string {
    return this.data.attributeName === 'hasEvent' ? 'Clone with contained events' : 'Clone with subunits';
  }

  async ngOnInit(): Promise<void> {
    try {
      this.toClone = await this.cloneService.collectRecursive(this.data.instance, this.data.attributeName);
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.loading = false;
  }

  async apply(): Promise<void> {
    this.working = true;
    this.error = undefined;
    try {
      const { root, created } = await this.cloneService.cloneRecursively(this.data.instance, this.data.attributeName);
      this.cloneService.stage(created);
      this.dialogRef.close(root);
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
      this.working = false;
    }
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
