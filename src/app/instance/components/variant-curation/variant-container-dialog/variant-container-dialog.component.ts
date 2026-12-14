import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Instance, MAX_STAGED_INSTANCES } from 'src/app/core/models/reactome-instance.model';
import { InstanceCloneService } from 'src/app/core/services/clone/instance-clone.service';
import { ContainerCloneResult, ContainerGraph, ContainerTreeNode, VariantContainerService } from 'src/app/core/services/variant/variant-container.service';
import { SelectInstanceDialogService } from 'src/app/schema-view/list-instances/components/select-instance-dialog/select-instance-dialog.service';
import { pickInstances } from '../instance-picker';

export interface VariantContainerDialogData {
  wildType: Instance;
  /** The variant EWAS, when known (e.g. just created). Otherwise the curator picks one. */
  variant?: Instance;
}

/** One line of the container tree as shown: the instance and how deep it sits. */
interface TreeRow {
  instance: Instance;
  depth: number;
  cyclic?: boolean;
}

/** One ticked container in the preview table. */
interface PreviewRow {
  container: Instance;
  name: string;
  /** An EntitySet with members other than the ones being swapped. */
  hasOtherMembers: boolean;
}

/**
 * "Clone containers for a variant": finds the Complexes and EntitySets holding a wild-type EWAS,
 * lets the curator tick the ones to make disease versions of, shows the proposed names in an
 * editable table, and clones them bottom-up with the variant swapped in. Only collects input;
 * VariantContainerService does the work. Closes with the top-level clone to open.
 */
@Component({
  selector: 'app-variant-container-dialog',
  templateUrl: './variant-container-dialog.component.html',
  styleUrls: ['../variant-curation.scss', './variant-container-dialog.component.scss']
})
export class VariantContainerDialogComponent implements OnInit {
  readonly maxStaged = MAX_STAGED_INSTANCES;
  loading = true;
  working = false;
  error?: string;
  variant?: Instance;
  variantWarning?: string;
  graph?: ContainerGraph;
  rows: TreeRow[] = [];
  ticked = new Set<number>();
  preview: PreviewRow[] = [];
  dropOtherMembers = new Set<number>();
  reactions = new Map<number, Instance[] | 'loading' | string>();
  result?: ContainerCloneResult;

  constructor(@Inject(MAT_DIALOG_DATA) public data: VariantContainerDialogData,
    private dialogRef: MatDialogRef<VariantContainerDialogComponent, Instance>,
    private containerService: VariantContainerService,
    private cloneService: InstanceCloneService,
    private selectInstanceDialogService: SelectInstanceDialogService) {
  }

  async ngOnInit(): Promise<void> {
    try {
      if (this.data.variant)
        await this.setVariant(this.data.variant);
      this.graph = await this.containerService.findContainers(this.data.wildType);
      this.rows = this.flatten(this.containerService.buildTree(this.graph));
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.loading = false;
  }

  private flatten(root: ContainerTreeNode): TreeRow[] {
    const rows: TreeRow[] = [];
    const walk = (node: ContainerTreeNode, depth: number) => {
      rows.push({ instance: node.instance, depth, cyclic: node.cyclic });
      for (const child of node.children)
        walk(child, depth + 1);
    };
    walk(root, 0);
    return rows;
  }

  chooseVariant(): void {
    pickInstances(this.selectInstanceDialogService, 'variant', ['EntityWithAccessionedSequence'], true)
      .subscribe(picked => {
        if (picked.length)
          this.setVariant(picked[0]).catch(err => this.error = err?.message ?? String(err));
      });
  }

  private async setVariant(variant: Instance): Promise<void> {
    const full = await this.cloneService.loadFull(variant);
    this.variantWarning = undefined;
    if (full.dbId === this.data.wildType.dbId) {
      this.variantWarning = 'The variant cannot be the wild type itself.';
      this.variant = undefined;
      return;
    }
    if (!this.containerService.hasDisease(full))
      this.variantWarning = 'This EWAS has no disease, so the clones get none either.';
    this.variant = full;
    // The default names are made from the variant's name, so a new variant proposes them afresh.
    this.preview = [];
    this.refreshPreview();
  }

  isTicked(dbId: number): boolean {
    return this.ticked.has(dbId);
  }

  isLocked(dbId: number): boolean {
    return !!this.graph && this.containerService.isLocked(this.graph, this.ticked, dbId);
  }

  /** Ticking adds every container between this one and the wild type; unticking is refused while a parent is ticked. */
  toggle(dbId: number, checked: boolean): void {
    if (!this.graph)
      return;
    if (checked) {
      this.ticked = this.containerService.closeDownward(this.graph, [...this.ticked, dbId]);
    }
    else {
      if (this.isLocked(dbId))
        return;
      const next = new Set(this.ticked);
      next.delete(dbId);
      this.ticked = next;
    }
    this.refreshPreview();
  }

  /** Rebuild the preview rows in clone order, keeping names the curator already edited. */
  private refreshPreview(): void {
    if (!this.graph)
      return;
    const previous = new Map(this.preview.map(p => [p.container.dbId, p.name]));
    const onPath = (id: number) => new Set(this.graph!.children.get(id) ?? []);
    this.preview = this.containerService.cloneOrder(this.graph, this.ticked).map(id => {
      const container = this.graph!.containers.get(id)!;
      const kept = onPath(id);
      const members = ['hasMember', 'hasCandidate'].flatMap(att => this.cloneService.getValues(container, att));
      return {
        container,
        name: previous.get(id) ?? (this.variant ? this.containerService.proposeName(container, this.data.wildType, this.variant) : ''),
        hasOtherMembers: members.some((m: Instance) => !kept.has(m.dbId)),
      };
    });
    for (const id of [...this.dropOtherMembers])
      if (!this.ticked.has(id))
        this.dropOtherMembers.delete(id);
    for (const row of this.preview)
      this.loadReactions(row.container);
  }

  private loadReactions(container: Instance): void {
    if (this.reactions.has(container.dbId))
      return;
    this.reactions.set(container.dbId, 'loading');
    this.containerService.findReactions(container)
      .then(list => this.reactions.set(container.dbId, list))
      .catch(err => this.reactions.set(container.dbId, `could not be loaded: ${err?.message ?? err}`));
  }

  reactionsOf(dbId: number): Instance[] | undefined {
    const value = this.reactions.get(dbId);
    return Array.isArray(value) ? value : undefined;
  }

  reactionsStatus(dbId: number): string | undefined {
    const value = this.reactions.get(dbId);
    if (value === 'loading')
      return 'loading…';
    return typeof value === 'string' ? value : undefined;
  }

  toggleDrop(dbId: number, checked: boolean): void {
    if (checked)
      this.dropOtherMembers.add(dbId);
    else
      this.dropOtherMembers.delete(dbId);
  }

  get canApply(): boolean {
    return !this.loading && !this.working && !!this.variant && !!this.graph && this.ticked.size > 0
      && this.preview.every(p => p.name.trim().length > 0);
  }

  async apply(): Promise<void> {
    if (!this.graph || !this.variant)
      return;
    this.working = true;
    this.error = undefined;
    try {
      const names = new Map(this.preview.map(p => [p.container.dbId, p.name.trim()]));
      this.result = await this.containerService.cloneContainers(this.graph, this.variant, this.ticked,
        { names, dropOtherMembers: this.dropOtherMembers });
    }
    catch (err: any) {
      this.error = err?.message ?? String(err);
    }
    this.working = false;
  }

  open(instance: Instance): void {
    this.dialogRef.close(instance);
  }

  close(): void {
    this.dialogRef.close();
  }
}
