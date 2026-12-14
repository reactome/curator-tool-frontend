import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Instance, Referrer } from '../../models/reactome-instance.model';
import { CONTAINMENT_ATTRIBUTES, InstanceCloneService } from '../clone/instance-clone.service';
import { DataService } from '../data.service';

/**
 * The Complexes and EntitySets that contain a wild-type EWAS, directly or through each other, with
 * the parent-child links found while walking up. Only wild-type containers (no disease) are kept.
 */
export interface ContainerGraph {
  wildType: Instance;
  /** Container dbId to the fully loaded container. */
  containers: Map<number, Instance>;
  /** Container dbId to the dbIds of its children on a path to the wild type (the EWAS included). */
  children: Map<number, number[]>;
  /** dbId (the EWAS or a container) to the containers holding it. */
  parents: Map<number, number[]>;
  /** Containers left out because they already have a disease. */
  diseaseContainers: Instance[];
}

/** A node of the tree shown to the curator: the wild type at the root, its containers below it. */
export interface ContainerTreeNode {
  instance: Instance;
  children: ContainerTreeNode[];
  /** Set where a container already shown higher up in the same branch would recur (a cycle). */
  cyclic?: boolean;
}

export interface ContainerCloneOptions {
  /** Container dbId to the curator's name for its clone. Missing ones get proposeName(). */
  names?: Map<number, string>;
  /** EntitySets whose clone keeps only the swapped-in members (see the open question in the PR). */
  dropOtherMembers?: Set<number>;
}

export interface ContainerCloneResult {
  /** Original dbId to its replacement, the wild type to the variant included. */
  oldToNew: Map<number, Instance>;
  /** The clones of ticked containers no other ticked container holds. */
  topLevel: Instance[];
  created: Instance[];
}

/**
 * Variant container cloning: given a wild-type EWAS and its variant, find the Complexes and
 * EntitySets containing the wild type and clone them bottom-up with the variant swapped in. The
 * lookup is a port of VariantCuration.getComplexesAndEntitySets and friends in the desktop Curator
 * Tool; the desktop could find the containers but never cloned them. No dialog code.
 */
@Injectable({
  providedIn: 'root'
})
export class VariantContainerService {

  constructor(private dataService: DataService,
    private cloneService: InstanceCloneService) {
  }

  /**
   * Walk up from the wild type through hasComponent, hasMember and hasCandidate referrers,
   * breadth first, visiting each instance once. getReferrers includes staged (local) referrers.
   *
   * A container that has a disease is left out and not walked past: it is already a disease
   * entity, and a wild-type container above it could not be reached by swapping the variant in
   * through wild-type containers alone. The desktop's recursion returned as soon as one entity had
   * no containers, which could skip the siblings after it; every branch is followed here.
   */
  async findContainers(wildType: Instance): Promise<ContainerGraph> {
    const graph: ContainerGraph = {
      wildType,
      containers: new Map(),
      children: new Map(),
      parents: new Map(),
      diseaseContainers: [],
    };
    const visited = new Set<number>([wildType.dbId]);
    const rejected = new Set<number>();
    const queue: number[] = [wildType.dbId];
    while (queue.length > 0) {
      const childId = queue.shift()!;
      const referrers = await firstValueFrom(this.dataService.getReferrers(childId));
      const parentRefs = this.referrersThrough(referrers, CONTAINMENT_ATTRIBUTES);
      for (const parentRef of parentRefs) {
        if (rejected.has(parentRef.dbId))
          continue;
        let parent = graph.containers.get(parentRef.dbId);
        if (!parent) {
          parent = await this.cloneService.loadFull(parentRef);
          if (this.hasDisease(parent)) {
            rejected.add(parent.dbId);
            graph.diseaseContainers.push(parent);
            continue;
          }
          graph.containers.set(parent.dbId, parent);
        }
        this.link(graph, parent.dbId, childId);
        if (!visited.has(parent.dbId)) {
          visited.add(parent.dbId);
          queue.push(parent.dbId);
        }
      }
    }
    return graph;
  }

  /** The tree shown to the curator, rooted at the wild type. A container holding several on-path children appears under each. */
  buildTree(graph: ContainerGraph): ContainerTreeNode {
    const build = (inst: Instance, path: Set<number>): ContainerTreeNode => {
      const node: ContainerTreeNode = { instance: inst, children: [] };
      for (const parentId of this.sortedByName(graph, graph.parents.get(inst.dbId) ?? [])) {
        const parent = graph.containers.get(parentId)!;
        if (path.has(parentId)) {
          node.children.push({ instance: parent, children: [], cyclic: true });
          continue;
        }
        path.add(parentId);
        node.children.push(build(parent, path));
        path.delete(parentId);
      }
      return node;
    };
    return build(graph.wildType, new Set([graph.wildType.dbId]));
  }

  /**
   * Ticking a container ticks every container between it and the wild type, since those have to be
   * cloned for the swap to reach it: all its on-path descendants.
   */
  closeDownward(graph: ContainerGraph, ticked: Iterable<number>): Set<number> {
    const result = new Set<number>();
    const stack = [...ticked];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (result.has(id) || !graph.containers.has(id))
        continue;
      result.add(id);
      for (const child of graph.children.get(id) ?? [])
        stack.push(child);
    }
    return result;
  }

  /** A container can't be unticked while a ticked container holds it. */
  isLocked(graph: ContainerGraph, ticked: Set<number>, dbId: number): boolean {
    return (graph.parents.get(dbId) ?? []).some(p => ticked.has(p));
  }

  /** The ticked containers, deepest first: every container comes after the containers it holds. */
  cloneOrder(graph: ContainerGraph, ticked: Set<number>): number[] {
    const order: number[] = [];
    const done = new Set<number>();
    const inProgress = new Set<number>();
    const visit = (id: number) => {
      if (done.has(id) || inProgress.has(id))
        return; // inProgress: a containment cycle; the clone keeps the original reference there
      inProgress.add(id);
      for (const child of graph.children.get(id) ?? [])
        if (ticked.has(child))
          visit(child);
      inProgress.delete(id);
      done.add(id);
      order.push(id);
    };
    for (const id of [...ticked].sort((a, b) => a - b))
      visit(id);
    return order;
  }

  /**
   * The default name for a container's clone: the wild type's first name replaced by the variant's
   * wherever it appears in the container's first name, or else the variant's first name (its short
   * name, e.g. "KRAS G12D") put in front.
   */
  proposeName(container: Instance, wildType: Instance, variant: Instance): string {
    const name: string = this.cloneService.getFirstValue(container, 'name') ?? container.displayName ?? '';
    const wtName: string | undefined = this.cloneService.getFirstValue(wildType, 'name');
    const variantName: string = this.cloneService.getFirstValue(variant, 'name') ?? variant.displayName ?? '';
    if (wtName && name.includes(wtName))
      return name.split(wtName).join(variantName);
    return `${variantName} ${name}`.trim();
  }

  /**
   * Clone the ticked containers bottom-up with one shared oldToNew map seeded with wild type ->
   * variant. In hasComponent, hasMember and hasCandidate every value with an entry in the map is
   * replaced by its clone, keeping order and repeats (stoichiometry). Children that are not on a
   * path to the wild type stay as they are, shared with the original. Each clone gets the variant's
   * disease and its (curator-edited) name. The clones are staged.
   */
  async cloneContainers(graph: ContainerGraph,
    variant: Instance,
    ticked: Iterable<number>,
    options: ContainerCloneOptions = {}): Promise<ContainerCloneResult> {
    if (variant.dbId === graph.wildType.dbId)
      throw new Error('The variant and the wild type are the same instance.');
    const fullVariant = await this.cloneService.loadFull(variant);
    const disease = this.cloneService.getValues(fullVariant, 'disease');
    const closed = this.closeDownward(graph, ticked);
    const oldToNew = new Map<number, Instance>([[graph.wildType.dbId, fullVariant]]);
    const created: Instance[] = [];

    for (const id of this.cloneOrder(graph, closed)) {
      const original = graph.containers.get(id)!;
      const clone = await this.cloneService.cloneInstance(original);
      for (const att of CONTAINMENT_ATTRIBUTES) {
        if (!this.cloneService.hasAttribute(clone, att))
          continue;
        const values: any[] = this.cloneService.getValues(clone, att);
        if (values.length === 0)
          continue;
        let mapped = values.map(v => (v && oldToNew.has(v.dbId)) ? this.cloneService.ref(oldToNew.get(v.dbId)!) : v);
        if (att !== 'hasComponent' && options.dropOtherMembers?.has(id))
          mapped = mapped.filter((_, i) => values[i] && oldToNew.has(values[i].dbId));
        this.cloneService.setValues(clone, att, mapped);
      }
      if (this.cloneService.hasAttribute(clone, 'disease'))
        this.cloneService.setValues(clone, 'disease', disease);
      const name = options.names?.get(id)?.trim() || this.proposeName(original, graph.wildType, fullVariant);
      const otherNames = this.cloneService.getValues(clone, 'name').slice(1);
      this.cloneService.setValues(clone, 'name', [name, ...otherNames.filter((n: string) => n !== name)]);
      this.cloneService.updateDisplayName(clone);
      oldToNew.set(id, clone);
      created.push(clone);
    }

    const topLevel = [...closed]
      .filter(id => !this.isLocked(graph, closed, id))
      .map(id => oldToNew.get(id)!);
    this.cloneService.stage(created);
    return { oldToNew, topLevel, created };
  }

  /**
   * The reactions that use an entity, for context only (cloning reactions is out of scope): as an
   * input, through CatalystActivity.physicalEntity, or as a Regulation.regulator. The desktop
   * null-checked the wrong set in the catalyst and regulation branches; each set is checked here.
   */
  async findReactions(entity: Instance): Promise<Instance[]> {
    const reactions = new Map<number, Instance>();
    const add = (list: Instance[]) => list.forEach(r => reactions.set(r.dbId, r));
    const referrers = await firstValueFrom(this.dataService.getReferrers(entity.dbId));
    add(this.referrersThrough(referrers, ['input']));
    const catalysts = this.referrersThrough(referrers, ['physicalEntity'])
      .filter(r => r.schemaClassName === 'CatalystActivity');
    for (const catalyst of catalysts)
      add(this.referrersThrough(await firstValueFrom(this.dataService.getReferrers(catalyst.dbId)), ['catalystActivity']));
    for (const regulation of this.referrersThrough(referrers, ['regulator']))
      add(this.referrersThrough(await firstValueFrom(this.dataService.getReferrers(regulation.dbId)), ['regulatedBy']));
    return [...reactions.values()].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? ''));
  }

  hasDisease(instance: Instance): boolean {
    return this.cloneService.getValues(instance, 'disease').length > 0;
  }

  private referrersThrough(referrers: Referrer[] | undefined, attributes: readonly string[]): Instance[] {
    const found = new Map<number, Instance>();
    for (const group of referrers ?? [])
      if (attributes.includes(group.attributeName))
        for (const r of group.referrers ?? [])
          if (r && !found.has(r.dbId))
            found.set(r.dbId, r);
    return [...found.values()];
  }

  private link(graph: ContainerGraph, parentId: number, childId: number): void {
    const children = graph.children.get(parentId) ?? [];
    if (!children.includes(childId))
      graph.children.set(parentId, [...children, childId]);
    const parents = graph.parents.get(childId) ?? [];
    if (!parents.includes(parentId))
      graph.parents.set(childId, [...parents, parentId]);
  }

  private sortedByName(graph: ContainerGraph, ids: number[]): number[] {
    return [...ids].sort((a, b) =>
      (graph.containers.get(a)?.displayName ?? '').localeCompare(graph.containers.get(b)?.displayName ?? ''));
  }
}
