import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Instance } from '../../models/reactome-instance.model';
import { DataService } from '../data.service';
import { InstanceCloneService } from './instance-clone.service';

/** Whether a set can be deep cloned, and its loaded members when it can. */
export interface DeepCloneEligibility {
  ok: boolean;
  reason?: string;
  set?: Instance;
  members: Instance[];
}

/**
 * How the cloned members are named. 'individual' takes a final name per member; 'findReplace'
 * applies find/replace (literal text) and a prefix to each member's first name. Either way the new
 * name goes first in `name`.
 */
export interface DeepCloneNameOptions {
  mode: 'individual' | 'findReplace';
  /** For 'individual': original member dbId to the new name. A blank name leaves the member alone. */
  perMember?: Map<number, string>;
  find?: string;
  replace?: string;
  prefix?: string;
}

/**
 * The modified residue each cloned member gets. Every member gets its own new instance of
 * className with the template's attributes, its referenceSequence set to that member's
 * referenceEntity, and its coordinate from `coordinates` when one is given for the member.
 */
export interface DeepCloneModificationOptions {
  className: string;
  /** Attribute values shared by every member's modification, e.g. psiMod. */
  attributes: Map<string, any>;
  /** Original member dbId to the coordinate of its modification. */
  coordinates?: Map<number, number>;
}

export interface DeepCloneOptions {
  names?: DeepCloneNameOptions;
  modification?: DeepCloneModificationOptions;
  /** Replaces compartment on the cloned members and the new set. */
  compartments?: Instance[];
  /** Create a Reaction with the original set as input and the new set as output. */
  createReaction?: boolean;
}

export interface DeepCloneResult {
  newSet: Instance;
  /** Original member dbId to its clone. */
  memberClones: Map<number, Instance>;
  modifications: Instance[];
  reaction?: Instance;
  /** Every new instance, staged. */
  created: Instance[];
}

/**
 * Port of EntitySetDeepCloneDialog.commit() and its handle* methods from the desktop Curator Tool:
 * clone a DefinedSet together with its EWAS members, then optionally rename the members, give each
 * one its own modified residue, change compartments and create a Reaction from the old set to the
 * new one. No dialog code lives here.
 */
@Injectable({
  providedIn: 'root'
})
export class EntitySetDeepCloneService {

  constructor(private dataService: DataService,
    private cloneService: InstanceCloneService) {
  }

  /**
   * Deep clone is only offered for a DefinedSet whose members are all EWASes, as in the desktop
   * tool. The reason is returned when it isn't, for the dialog to show.
   */
  async checkEligibility(set: Instance): Promise<DeepCloneEligibility> {
    if (set.schemaClassName !== 'DefinedSet')
      return { ok: false, reason: `Only a DefinedSet can be deep cloned; this is a ${set.schemaClassName}.`, members: [] };
    const full = await this.cloneService.loadFull(set);
    const memberRefs: Instance[] = this.cloneService.getValues(full, 'hasMember');
    if (memberRefs.length === 0)
      return { ok: false, reason: 'The set has no members.', set: full, members: [] };
    const others = memberRefs.filter(m => m.schemaClassName !== 'EntityWithAccessionedSequence');
    if (others.length > 0) {
      const listed = others.slice(0, 5).map(m => `${m.displayName} (${m.schemaClassName})`).join(', ');
      return {
        ok: false,
        reason: `Every member must be an EntityWithAccessionedSequence. Not: ${listed}${others.length > 5 ? ', ...' : ''}.`,
        set: full,
        members: []
      };
    }
    const members: Instance[] = [];
    for (const ref of memberRefs)
      if (!members.some(m => m.dbId === ref.dbId))
        members.push(await this.cloneService.loadFull(ref));
    return { ok: true, set: full, members };
  }

  /** The name a member would get under the name options, or undefined to leave it as it is. */
  proposedMemberName(member: Instance, names: DeepCloneNameOptions | undefined): string | undefined {
    if (!names)
      return undefined;
    if (names.mode === 'individual') {
      const name = names.perMember?.get(member.dbId)?.trim();
      return name ? name : undefined;
    }
    const original: string | undefined = this.cloneService.getFirstValue(member, 'name');
    if (original === undefined)
      return undefined;
    const prefix = names.prefix ?? '';
    const find = names.find?.trim() ?? '';
    if (find.length > 0)
      // Literal text, not a regular expression as in the desktop's String.replaceAll: a name full
      // of brackets and '+' signs would otherwise need escaping by hand.
      return prefix + original.split(find).join(names.replace ?? '');
    if (prefix.trim().length > 0)
      return prefix + original;
    return undefined;
  }

  /**
   * Clone the set and every member, apply the options, and stage the result. members are the
   * loaded members from checkEligibility().
   */
  async deepClone(set: Instance, members: Instance[], options: DeepCloneOptions): Promise<DeepCloneResult> {
    const created: Instance[] = [];
    const memberClones = new Map<number, Instance>();
    for (const member of members) {
      if (memberClones.has(member.dbId))
        continue;
      const clone = await this.cloneService.cloneInstance(member);
      memberClones.set(member.dbId, clone);
      created.push(clone);
    }

    // handleNames. The desktop checked names.contains(names) instead of names.contains(name), so a
    // name already present was added a second time; here it is moved to the front instead.
    for (const member of members) {
      const name = this.proposedMemberName(member, options.names);
      if (name === undefined)
        continue;
      const clone = memberClones.get(member.dbId)!;
      const names: string[] = this.cloneService.getValues(clone, 'name').filter((n: string) => n !== name);
      this.cloneService.setValues(clone, 'name', [name, ...names]);
    }

    // handleModifications: each member gets its own copy of the template.
    const modifications: Instance[] = [];
    if (options.modification) {
      for (const member of members) {
        const clone = memberClones.get(member.dbId)!;
        const modification = await this.createModification(options.modification, member, clone);
        modifications.push(modification);
        created.push(modification);
        const residues = this.cloneService.getValues(clone, 'hasModifiedResidue');
        this.cloneService.setValues(clone, 'hasModifiedResidue', [...residues, this.cloneService.ref(modification)]);
      }
    }

    // handleCompartments on the members.
    const compartments = options.compartments?.length ? options.compartments.map(c => this.cloneService.ref(c)) : undefined;
    if (compartments)
      for (const clone of memberClones.values())
        if (this.cloneService.hasAttribute(clone, 'compartment'))
          this.cloneService.setValues(clone, 'compartment', compartments);

    for (const clone of memberClones.values())
      this.cloneService.updateDisplayName(clone);

    // The new set, holding the cloned members in the original order (repeats kept).
    const newSet = await this.cloneService.cloneInstance(set);
    const newMembers = this.cloneService.getValues(set, 'hasMember')
      .map((m: Instance) => memberClones.has(m.dbId) ? this.cloneService.ref(memberClones.get(m.dbId)!) : m);
    this.cloneService.setValues(newSet, 'hasMember', newMembers);
    if (compartments && this.cloneService.hasAttribute(newSet, 'compartment'))
      this.cloneService.setValues(newSet, 'compartment', compartments);
    this.cloneService.updateDisplayName(newSet);
    created.push(newSet);

    // handleReaction
    let reaction: Instance | undefined;
    if (options.createReaction) {
      reaction = await firstValueFrom(this.dataService.createNewInstance('Reaction'));
      this.cloneService.setValues(reaction, 'input', [this.cloneService.ref(set)]);
      this.cloneService.setValues(reaction, 'output', [this.cloneService.ref(newSet)]);
      const setName = this.cloneService.getFirstValue(set, 'name') ?? set.displayName;
      this.cloneService.setValues(reaction, 'name', [`(auto-generated) ${setName} Modification`]);
      this.cloneService.updateDisplayName(reaction);
      created.push(reaction);
    }

    this.cloneService.stage(created);
    return { newSet, memberClones, modifications, reaction, created };
  }

  private async createModification(template: DeepCloneModificationOptions,
    member: Instance,
    memberClone: Instance): Promise<Instance> {
    const modification = await firstValueFrom(this.dataService.createNewInstance(template.className));
    for (const [attName, value] of template.attributes) {
      if (value === undefined || value === null || (Array.isArray(value) && value.length === 0))
        continue;
      if (!this.cloneService.hasAttribute(modification, attName))
        continue;
      this.cloneService.setValues(modification, attName, Array.isArray(value) ? value : [value]);
    }
    const refSeq = this.cloneService.getFirstValue(memberClone, 'referenceEntity');
    if (refSeq && this.cloneService.hasAttribute(modification, 'referenceSequence'))
      this.cloneService.setValues(modification, 'referenceSequence', [refSeq]);
    const coordinate = template.coordinates?.get(member.dbId);
    if (coordinate !== undefined && coordinate !== null && !Number.isNaN(coordinate)
      && this.cloneService.hasAttribute(modification, 'coordinate'))
      this.cloneService.setValues(modification, 'coordinate', [coordinate]);
    this.cloneService.updateDisplayName(modification);
    return modification;
  }
}
