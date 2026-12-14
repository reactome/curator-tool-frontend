import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { DeepCloneOptions, EntitySetDeepCloneService } from 'src/app/core/services/clone/entity-set-deep-clone.service';
import { DataService } from 'src/app/core/services/data.service';
import { SelectInstanceDialogService } from 'src/app/schema-view/list-instances/components/select-instance-dialog/select-instance-dialog.service';
import { addDistinct, pickInstances } from '../instance-picker';

export interface EntitySetDeepCloneDialogData {
  instance: Instance;
}

/**
 * Port of the desktop EntitySetDeepCloneDialog: clone a DefinedSet with its EWAS members, with
 * optional renaming, one modified residue per member, new compartments and a Reaction from the old
 * set to the new one. Only collects the options; EntitySetDeepCloneService does the work. Closes with
 * the new set.
 */
@Component({
  selector: 'app-entity-set-deep-clone-dialog',
  templateUrl: './entity-set-deep-clone-dialog.component.html',
  styleUrls: ['../variant-curation.scss']
})
export class EntitySetDeepCloneDialogComponent implements OnInit {
  loading = true;
  working = false;
  error?: string;
  reason?: string;
  set?: Instance;
  members: Instance[] = [];

  // Names
  useNames = false;
  nameMode: 'individual' | 'findReplace' = 'findReplace';
  memberNames = new Map<number, string>();
  find = '';
  replace = '';
  prefix = '';

  // Modification
  useModification = false;
  modificationClasses: string[] = [];
  modificationClass = 'ModifiedResidue';
  modificationClassAttributes = new Set<string>();
  psiMod?: Instance;
  modificationValue?: Instance;
  useCoordinates = false;
  coordinates = new Map<number, number | undefined>();

  // Compartments
  useCompartments = false;
  compartments: Instance[] = [];

  createReaction = false;

  constructor(@Inject(MAT_DIALOG_DATA) public data: EntitySetDeepCloneDialogData,
    private dialogRef: MatDialogRef<EntitySetDeepCloneDialogComponent, Instance>,
    private deepCloneService: EntitySetDeepCloneService,
    private dataService: DataService,
    private selectInstanceDialogService: SelectInstanceDialogService) {
  }

  async ngOnInit(): Promise<void> {
    try {
      const eligibility = await this.deepCloneService.checkEligibility(this.data.instance);
      this.set = eligibility.set;
      if (!eligibility.ok) {
        this.reason = eligibility.reason;
      }
      else {
        this.members = eligibility.members;
        for (const m of this.members)
          this.memberNames.set(m.dbId, m.attributes?.get('name')?.[0] ?? '');
        await this.loadModificationClasses();
      }
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.loading = false;
  }

  private async loadModificationClasses(): Promise<void> {
    // getSchemaClass reads the class map the schema tree fills in.
    await firstValueFrom(this.dataService.fetchSchemaClassTree(false));
    const abstractResidue = this.dataService.getSchemaClass('AbstractModifiedResidue');
    const names = new Set<string>();
    if (abstractResidue)
      this.dataService.grepConcreteClasses(abstractResidue, names);
    this.modificationClasses = [...names].sort();
    if (!this.modificationClasses.includes(this.modificationClass) && this.modificationClasses.length > 0)
      this.modificationClass = this.modificationClasses[0];
    await this.onModificationClassChange();
  }

  async onModificationClassChange(): Promise<void> {
    const cls = await firstValueFrom(this.dataService.fetchSchemaClass(this.modificationClass));
    this.modificationClassAttributes = new Set((cls?.attributes ?? []).map(a => a.name));
    if (!this.modificationClassAttributes.has('psiMod'))
      this.psiMod = undefined;
    if (!this.modificationClassAttributes.has('modification'))
      this.modificationValue = undefined;
  }

  /** The first name a member's clone will get, for the preview column. */
  previewName(member: Instance): string {
    if (!this.useNames)
      return '';
    return this.deepCloneService.proposedMemberName(member, this.nameOptions()) ?? '(unchanged)';
  }

  setMemberName(member: Instance, value: string): void {
    this.memberNames.set(member.dbId, value);
  }

  setCoordinate(member: Instance, value: string): void {
    const n = parseInt(value, 10);
    this.coordinates.set(member.dbId, Number.isNaN(n) ? undefined : n);
  }

  pickPsiMod(): void {
    pickInstances(this.selectInstanceDialogService, 'psiMod', ['PsiMod'], true)
      .subscribe(picked => { if (picked.length) this.psiMod = picked[0]; });
  }

  pickModificationValue(): void {
    pickInstances(this.selectInstanceDialogService, 'modification', ['DatabaseObject'], true)
      .subscribe(picked => { if (picked.length) this.modificationValue = picked[0]; });
  }

  pickCompartments(): void {
    pickInstances(this.selectInstanceDialogService, 'compartment', ['Compartment'], false)
      .subscribe(picked => this.compartments = addDistinct(this.compartments, picked));
  }

  removeCompartment(c: Instance): void {
    this.compartments = this.compartments.filter(x => x.dbId !== c.dbId);
  }

  get canApply(): boolean {
    if (this.loading || this.working || !!this.reason || this.members.length === 0)
      return false;
    if (this.useCompartments && this.compartments.length === 0)
      return false;
    return true;
  }

  get newInstanceCount(): number {
    return this.members.length + 1 + (this.useModification ? this.members.length : 0) + (this.createReaction ? 1 : 0);
  }

  private nameOptions() {
    return this.nameMode === 'individual'
      ? { mode: 'individual' as const, perMember: this.memberNames }
      : { mode: 'findReplace' as const, find: this.find, replace: this.replace, prefix: this.prefix };
  }

  async apply(): Promise<void> {
    if (!this.set)
      return;
    const options: DeepCloneOptions = { createReaction: this.createReaction };
    if (this.useNames)
      options.names = this.nameOptions();
    if (this.useModification) {
      const attributes = new Map<string, any>();
      if (this.psiMod)
        attributes.set('psiMod', this.psiMod);
      if (this.modificationValue)
        attributes.set('modification', this.modificationValue);
      const coordinates = new Map<number, number>();
      if (this.useCoordinates)
        for (const [dbId, c] of this.coordinates)
          if (c !== undefined)
            coordinates.set(dbId, c);
      options.modification = { className: this.modificationClass, attributes, coordinates };
    }
    if (this.useCompartments)
      options.compartments = this.compartments;
    this.working = true;
    this.error = undefined;
    try {
      const result = await this.deepCloneService.deepClone(this.set, this.members, options);
      this.dialogRef.close(result.newSet);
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
