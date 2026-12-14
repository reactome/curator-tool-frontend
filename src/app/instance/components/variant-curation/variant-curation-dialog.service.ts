import { Injectable } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { RecursiveCloneAttribute } from 'src/app/core/services/clone/instance-clone.service';
import { EntitySetDeepCloneDialogComponent } from './entity-set-deep-clone-dialog/entity-set-deep-clone-dialog.component';
import { RecursiveCloneDialogComponent } from './recursive-clone-dialog/recursive-clone-dialog.component';
import { VariantContainerDialogComponent } from './variant-container-dialog/variant-container-dialog.component';
import { VariantEwasDialogComponent, VariantEwasDialogResult } from './variant-ewas-dialog/variant-ewas-dialog.component';

/**
 * Opens the deep-clone and variant curation dialogs. Each dialog closes with the instance to open
 * next (the root clone, the new set, the new EWAS, the top-level container clone), or nothing when
 * cancelled.
 */
@Injectable({
  providedIn: 'root'
})
export class VariantCurationDialogService {

  constructor(private dialog: MatDialog) {
  }

  openRecursiveClone(instance: Instance, attributeName: RecursiveCloneAttribute): Observable<Instance | undefined> {
    return this.dialog.open(RecursiveCloneDialogComponent, {
      width: '640px',
      data: { instance, attributeName }
    }).afterClosed();
  }

  openEntitySetDeepClone(instance: Instance): Observable<Instance | undefined> {
    return this.dialog.open(EntitySetDeepCloneDialogComponent, {
      width: '900px',
      maxHeight: '95vh',
      data: { instance }
    }).afterClosed();
  }

  openVariantEwas(wildType?: Instance): Observable<VariantEwasDialogResult | undefined> {
    const ref: MatDialogRef<VariantEwasDialogComponent, VariantEwasDialogResult> = this.dialog.open(VariantEwasDialogComponent, {
      width: '900px',
      maxHeight: '95vh',
      data: { wildType }
    });
    return ref.afterClosed();
  }

  openVariantContainers(wildType: Instance, variant?: Instance): Observable<Instance | undefined> {
    return this.dialog.open(VariantContainerDialogComponent, {
      width: '1000px',
      maxHeight: '95vh',
      data: { wildType, variant }
    }).afterClosed();
  }
}
