import { Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { NewInstanceActions } from 'src/app/instance/state/instance.actions';
import { Instance } from '../../models/reactome-instance.model';
import { AttributeCategory, SchemaAttribute } from '../../models/reactome-schema.model';
import { InstanceNameGenerator } from '../../post-edit/InstanceNameGenerator';
import { DataService } from '../data.service';
import { InstanceUtilities } from '../instance.service';

/**
 * The attributes a recursive clone can follow downwards. hasEvent is for Pathways, the other three
 * are the containment attributes of Complex (hasComponent), EntitySet (hasMember) and CandidateSet
 * (hasCandidate).
 */
export type RecursiveCloneAttribute = 'hasComponent' | 'hasMember' | 'hasCandidate' | 'hasEvent';

/** The attributes that put a PhysicalEntity inside a Complex or an EntitySet. */
export const CONTAINMENT_ATTRIBUTES: readonly string[] = ['hasComponent', 'hasMember', 'hasCandidate'];

/**
 * Attributes a clone never inherits, on top of the NOMANUALEDIT ones from the schema and
 * DataService.getAttributeNamesNotClonable(). Ported from InstanceCloneHelper.getAttributeNamesNotClonable
 * in the desktop Curator Tool. stableIdentifier is the one addition: the desktop got it from the
 * uneditable-attribute config, and two instances sharing a stable identifier cannot both be committed.
 */
const EXTRA_NOT_CLONABLE = ['stableIdentifier', 'authored', 'edited', 'reviewed', 'revised', 'created',
  'modified', '_doRelease', 'doRelease', 'releaseStatus', 'releaseDate', 'doi'];

/** Book-keeping slots createNewInstance fills in itself; copying them would overwrite the new dbId. */
const OWN_SLOTS = ['dbId', 'displayName', 'schemaClass'];

/**
 * Cloning of instances into new (negative dbId) instances, ported from the desktop
 * InstanceCloneHelper. It has no dialog code, so the recursive Complex clone, the EntitySet deep
 * clone, the variant container clone and the batch path can all share it.
 *
 * Nothing here commits. A clone is a new instance in the normal local-change state: the caller
 * stages it with stage() once everything it is building has been created, so a failure half way
 * through leaves nothing behind in the staged list.
 */
@Injectable({
  providedIn: 'root'
})
export class InstanceCloneService {

  private nameGenerator?: InstanceNameGenerator;

  constructor(private dataService: DataService,
    private utils: InstanceUtilities,
    private store: Store) {
  }

  /** Every attribute name a clone starts without. */
  notClonableAttributes(): Set<string> {
    return new Set([...this.dataService.getAttributeNamesNotClonable(), ...EXTRA_NOT_CLONABLE]);
  }

  /**
   * The fully loaded instance for a dbId. Instance-valued attributes only hold shells (dbId,
   * displayName, class), and the desktop refused to clone a hierarchy with a shell in it; here the
   * shell is simply loaded. A staged (edited or new) instance is returned in its staged form.
   */
  async loadFull(instance: Instance): Promise<Instance> {
    const full = await firstValueFrom(this.dataService.fetchInstance(instance.dbId));
    if (!full)
      throw new Error(`Cannot load ${instance.displayName ?? ''} (dbId ${instance.dbId}).`);
    return full;
  }

  /**
   * Copy a fully loaded instance into a new instance with a new negative dbId. Instance-valued
   * attributes still point at the original referenced instances (a shallow copy); the recursive
   * and variant clones replace them where they need to. The display name is regenerated rather than
   * set to the desktop's "Clone of ...". The clone is not staged; see stage().
   */
  async cloneInstance(source: Instance): Promise<Instance> {
    const original = source.attributes instanceof Map ? source : await this.loadFull(source);
    const copy = await firstValueFrom(this.dataService.createNewInstance(original.schemaClassName));
    const notClonable = this.notClonableAttributes();
    for (const attribute of copy.schemaClass?.attributes ?? []) {
      if (OWN_SLOTS.includes(attribute.name) || notClonable.has(attribute.name))
        continue;
      if (attribute.category === AttributeCategory.NOMANUALEDIT)
        continue;
      let value = original.attributes?.get(attribute.name);
      if (value === undefined || value === null)
        continue;
      // Copy arrays so editing the clone's slot cannot change the original's.
      if (Array.isArray(value)) {
        if (value.length === 0)
          continue;
        value = [...value];
      }
      copy.attributes.set(attribute.name, value);
    }
    this.updateDisplayName(copy);
    return copy;
  }

  /**
   * List the distinct instances a recursive clone of root along attName would create, root first,
   * in the order they would be cloned. Used for the preview, so it loads but never creates anything.
   */
  async collectRecursive(root: Instance, attName: RecursiveCloneAttribute): Promise<Instance[]> {
    const seen = new Map<number, Instance>();
    const visit = async (inst: Instance) => {
      if (seen.has(inst.dbId))
        return;
      const full = await this.loadFull(inst);
      seen.set(inst.dbId, full);
      for (const child of this.getValues(full, attName))
        if (this.utils.isInstance(child))
          await visit(child);
    };
    await visit(root);
    return [...seen.values()];
  }

  /**
   * Clone root and, recursively, every instance it holds in attName (hasComponent, hasMember,
   * hasCandidate or hasEvent). Each distinct child is cloned once, however many times it occurs:
   * a subunit repeated for stoichiometry, or a complex shared by two branches, ends up as one clone
   * that every occurrence points to. Order and repeats are kept. The recursion stops at instances
   * that have no such attribute.
   *
   * oldToNew maps an original dbId to its clone. Pass a map that already holds entries to have
   * those instances replaced rather than cloned.
   *
   * @returns the clone of root and every instance created, in creation order (children first).
   */
  async cloneRecursively(root: Instance,
    attName: RecursiveCloneAttribute,
    oldToNew: Map<number, Instance> = new Map()): Promise<{ root: Instance, created: Instance[] }> {
    const created: Instance[] = [];
    const visit = async (inst: Instance): Promise<Instance> => {
      const existing = oldToNew.get(inst.dbId);
      if (existing)
        return existing;
      const full = await this.loadFull(inst);
      const clone = await this.cloneInstance(full);
      // Registered before the children are visited, so a containment cycle (invalid, but possible
      // in staged data) ends instead of recursing for ever.
      oldToNew.set(inst.dbId, clone);
      const children = this.getValues(clone, attName);
      if (children.length > 0) {
        const newChildren: Instance[] = [];
        for (const child of children) {
          if (!this.utils.isInstance(child)) {
            newChildren.push(child);
            continue;
          }
          newChildren.push(this.ref(await visit(child)));
        }
        clone.attributes.set(attName, newChildren);
        this.updateDisplayName(clone);
      }
      created.push(clone);
      return clone;
    };
    const rootClone = await visit(root);
    return { root: rootClone, created };
  }

  /**
   * Put new instances into the normal local-change state: cache them and register them as new
   * instances, so they show up under New Instances and are committed the usual way.
   */
  stage(instances: Instance[]): void {
    for (const inst of instances) {
      this.dataService.registerInstance(inst);
      this.store.dispatch(NewInstanceActions.register_new_instance(this.utils.makeShell(inst)));
    }
  }

  /** Regenerate an instance's display name with the shared name generator. */
  updateDisplayName(instance: Instance): void {
    if (!this.nameGenerator)
      this.nameGenerator = new InstanceNameGenerator(this.dataService, this.utils);
    this.nameGenerator.updateDisplayName(instance);
  }

  /** The reference to put into another instance's slot: the shared shell for the instance. */
  ref(instance: Instance): Instance {
    return this.utils.getShellInstance(instance);
  }

  /** The schema definition of attName in the instance's class, if the class has it. */
  getAttribute(instance: Instance, attName: string): SchemaAttribute | undefined {
    return instance.schemaClass?.attributes?.find(att => att.name === attName);
  }

  hasAttribute(instance: Instance, attName: string): boolean {
    return !!this.getAttribute(instance, attName);
  }

  /** The values of a slot as an array, whatever its cardinality. */
  getValues(instance: Instance, attName: string): any[] {
    const value = instance.attributes?.get(attName);
    if (value === undefined || value === null)
      return [];
    return Array.isArray(value) ? value : [value];
  }

  /** The first value of a slot, e.g. an entity's first name. */
  getFirstValue(instance: Instance, attName: string): any {
    return this.getValues(instance, attName)[0];
  }

  /**
   * Set a slot following the attribute's cardinality: the first value for a single-valued slot, a
   * copy of the list for a multi-valued one. An empty list clears the slot. Throws if the class has
   * no such attribute, which is a mismatch between the code and the schema worth hearing about.
   */
  setValues(instance: Instance, attName: string, values: any[]): void {
    const attribute = this.getAttribute(instance, attName);
    if (!attribute)
      throw new Error(`${instance.schemaClassName} has no attribute ${attName}.`);
    if (!values || values.length === 0) {
      instance.attributes.delete(attName);
      return;
    }
    instance.attributes.set(attName, attribute.cardinality === '1' ? values[0] : [...values]);
  }
}
