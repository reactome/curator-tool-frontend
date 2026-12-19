/**
 * An in-memory stand-in for DataService and InstanceUtilities, for the cloning and variant service
 * specs (InstanceCloneService, EntitySetDeepCloneService, VariantEwasService,
 * VariantContainerService). No HTTP: instances, referrers and search results live in maps.
 */
import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError } from 'rxjs';
import { Instance, InstanceList, Referrer } from '../app/core/models/reactome-instance.model';
import { AttributeCategory, SchemaClass } from '../app/core/models/reactome-schema.model';
import { InstanceCloneService } from '../app/core/services/clone/instance-clone.service';
import { DataService } from '../app/core/services/data.service';
import { InstanceUtilities } from '../app/core/services/instance.service';
import { makeAttribute, makeInstanceAttribute } from './fixtures';

const one = (name: string, type: 'instance' | 'string' | 'int' = 'instance') => type === 'instance'
  ? makeInstanceAttribute(name, ['DatabaseObject'], { cardinality: '1' })
  : makeAttribute(name);
const many = (name: string, type: 'instance' | 'string' = 'instance') => type === 'instance'
  ? makeInstanceAttribute(name, ['DatabaseObject'])
  : makeAttribute(name, { cardinality: '+' });

const PE_ATTRIBUTES = [many('name', 'string'), many('compartment'), many('disease'), many('literatureReference'),
  many('crossReference'), one('stableIdentifier'), one('created'), many('modified'),
  makeAttribute('definition'), makeAttribute('dbId', { category: AttributeCategory.NOMANUALEDIT })];

/** A small schema with the slots the cloning code touches. */
export const FAKE_SCHEMA: Record<string, SchemaClass> = {
  Complex: { name: 'Complex', attributes: [...PE_ATTRIBUTES, many('hasComponent')] },
  DefinedSet: { name: 'DefinedSet', attributes: [...PE_ATTRIBUTES, many('hasMember')] },
  CandidateSet: { name: 'CandidateSet', attributes: [...PE_ATTRIBUTES, many('hasMember'), many('hasCandidate')] },
  EntityWithAccessionedSequence: {
    name: 'EntityWithAccessionedSequence', attributes: [...PE_ATTRIBUTES, one('referenceEntity'), one('species'),
      one('startCoordinate', 'int'), one('endCoordinate', 'int'), many('hasModifiedResidue')]
  },
  SimpleEntity: { name: 'SimpleEntity', attributes: [...PE_ATTRIBUTES] },
  Pathway: { name: 'Pathway', attributes: [many('name', 'string'), many('hasEvent')] },
  Reaction: { name: 'Reaction', attributes: [many('name', 'string'), many('input'), many('output')] },
  ModifiedResidue: { name: 'ModifiedResidue', attributes: [one('psiMod'), one('coordinate', 'int'), one('referenceSequence')] },
  ReplacedResidue: { name: 'ReplacedResidue', attributes: [many('psiMod'), one('coordinate', 'int'), one('referenceSequence')] },
  // psiMod is multi-valued here, as in the real schema: NonsenseMutation is a subclass of
  // ReplacedResidue, which holds a List<PsiMod> (graph-core). It used to be single-valued in this
  // fake, so the service stored a bare PsiMod instead of a list, and the display name came out as
  // "Nonsense mutation at null 213". The specs passed and the app was fine; found by comparing with
  // the desktop tool's output (variant-ewas-dialog.java-parity.spec.ts).
  NonsenseMutation: { name: 'NonsenseMutation', attributes: [many('psiMod'), one('coordinate', 'int'), one('referenceSequence')] },
  FragmentReplacedModification: {
    name: 'FragmentReplacedModification', attributes: [one('referenceSequence'), one('alteredAminoAcidFragment', 'string'),
      one('startPositionInReferenceSequence', 'int'), one('endPositionInReferenceSequence', 'int')]
  },
  FragmentInsertionModification: {
    name: 'FragmentInsertionModification', attributes: [one('referenceSequence'), one('coordinate', 'int'),
      one('startPositionInReferenceSequence', 'int'), one('endPositionInReferenceSequence', 'int')]
  },
  DatabaseIdentifier: { name: 'DatabaseIdentifier', attributes: [one('referenceDatabase'), one('identifier', 'string')] },
  LiteratureReference: { name: 'LiteratureReference', attributes: [one('pubMedIdentifier', 'int'), one('title', 'string')] },
};

/** The fake backend. Add instances with put(); new instances get dbIds -1, -2, ... */
export class FakeBackend {
  db = new Map<number, Instance>();
  referrers = new Map<number, Referrer[]>();
  /** className -> (attribute values joined by '|') -> result. */
  search = new Map<string, Map<string, Instance[]>>();
  fillReferenceResult?: (inst: Instance) => Instance;
  nextDbId = -1;
  registered: Instance[] = [];

  /** Add a fully loaded instance. Plain-object attributes are turned into a Map; schemaClass is filled in. */
  put(dbId: number, schemaClassName: string, attributes: Record<string, any> = {}, displayName?: string): Instance {
    const inst: Instance = {
      dbId, schemaClassName,
      displayName: displayName ?? (attributes['name']?.[0] ?? `${schemaClassName} ${dbId}`),
      schemaClass: FAKE_SCHEMA[schemaClassName],
      attributes: new Map(Object.entries(attributes)),
    };
    this.db.set(dbId, inst);
    return inst;
  }

  /** Record that parent holds child through attributeName, as getReferrers(child) reports it. */
  addReferrer(childDbId: number, attributeName: string, parent: Instance): void {
    const groups = this.referrers.get(childDbId) ?? [];
    let group = groups.find(g => g.attributeName === attributeName);
    if (!group) {
      group = { attributeName, referrers: [] };
      groups.push(group);
    }
    group.referrers.push(shell(parent));
    this.referrers.set(childDbId, groups);
  }

  addSearchResult(className: string, keys: string[], result: Instance[]): void {
    const byKey = this.search.get(className) ?? new Map<string, Instance[]>();
    byKey.set(keys.join('|'), result.map(shell));
    this.search.set(className, byKey);
  }

  dataService(): DataService {
    const fake = {
      fetchInstance: (dbId: number): Observable<Instance> => {
        const inst = this.db.get(dbId);
        return inst ? of(inst) : throwError(() => new Error(`no instance ${dbId}`));
      },
      createNewInstance: (className: string): Observable<Instance> => {
        const dbId = this.nextDbId--;
        return of({
          dbId, schemaClassName: className, displayName: 'To be generated',
          schemaClass: FAKE_SCHEMA[className] ?? { name: className, attributes: [] },
          attributes: new Map<string, any>([['dbId', dbId], ['displayName', 'To be generated']]),
        });
      },
      getAttributeNamesNotClonable: () => ['authored', 'reviewed'],
      registerInstance: (inst: Instance) => {
        this.registered.push(inst);
        this.db.set(inst.dbId, inst);
      },
      getReferrers: (dbId: number): Observable<Referrer[]> => of(this.referrers.get(dbId) ?? []),
      searchInstances: (className: string, _skip: number, _limit: number,
        _atts?: string[], _ops?: string[], keys?: string[]): Observable<InstanceList> => {
        const found = this.search.get(className)?.get((keys ?? []).join('|')) ?? [];
        return of({ instances: found, totalCount: found.length });
      },
      fillReference: (inst: Instance): Observable<Instance> => this.fillReferenceResult
        ? of(this.fillReferenceResult(inst))
        : throwError(() => new Error('PubMed down')),
    };
    return fake as unknown as DataService;
  }
}

export function shell(inst: Instance): Instance {
  return { dbId: inst.dbId, displayName: inst.displayName, schemaClassName: inst.schemaClassName };
}

/** InstanceUtilities with just what the cloning code uses. Shells are shared per dbId, as in the app. */
export function fakeUtils(backend: FakeBackend): InstanceUtilities {
  const shells = new Map<number, Instance>();
  const fake = {
    getShellInstance: (inst: Instance) => {
      let s = shells.get(inst.dbId);
      if (!s) {
        s = shell(inst);
        shells.set(inst.dbId, s);
      }
      s.displayName = inst.displayName;
      return s;
    },
    makeShell: (inst: Instance) => shell(inst),
    isInstance: (value: any) => value !== null && typeof value === 'object' && 'dbId' in value,
    isSchemaClass: (inst: Instance, className: string) => inst.schemaClassName === className,
  };
  return fake as unknown as InstanceUtilities;
}

/**
 * Configure TestBed with the fakes and return the backend. updateDisplayName is replaced by a
 * stand-in (first name, else the class) so the specs don't depend on InstanceNameGenerator.
 */
export function setUpCloneTestBed(): { backend: FakeBackend, store: jasmine.SpyObj<Store> } {
  const backend = new FakeBackend();
  const store = jasmine.createSpyObj<Store>('Store', ['dispatch']);
  TestBed.configureTestingModule({
    providers: [
      { provide: DataService, useValue: backend.dataService() },
      { provide: InstanceUtilities, useValue: fakeUtils(backend) },
      { provide: Store, useValue: store },
    ]
  });
  const cloneService = TestBed.inject(InstanceCloneService);
  spyOn(cloneService, 'updateDisplayName').and.callFake((inst: Instance) => {
    const name = inst.attributes?.get('name');
    inst.displayName = Array.isArray(name) && name.length > 0 ? name[0] : inst.schemaClassName;
    inst.attributes?.set('displayName', inst.displayName);
  });
  return { backend, store };
}
