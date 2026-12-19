import { Instance } from 'src/app/core/models/reactome-instance.model';

/**
 * What one section of the staged-instances panel (new / updated / deleted) shows: a text filter,
 * a class filter, paging, and, for new instances, folding.
 *
 * Folding: a batch variant import stages three instances per variant (the EWAS, its modified
 * residue and a DatabaseIdentifier), so at a few hundred variants two rows in three are parts the
 * curator never looks at on their own. A part (see isPart, supplied by the panel) that another
 * staged instance in the same list refers to is listed under that instance instead of on its own
 * row; the row gets a "+2 parts" note. Folding only ever hides a part that has a staged referrer in
 * view, so a part whose EWAS was discarded comes back as a row of its own rather than vanishing.
 * Choosing a class turns folding off, so "NonsenseMutation" lists the residues themselves.
 *
 * Pure, so it can be tested without the panel.
 */

export const STAGED_PAGE_SIZE = 100;

export interface StagedViewOptions {
  /** Matched, case-insensitively, against dbId, display name and class name. */
  filter: string;
  /** Only this class, when set. Turns folding off. */
  className: string;
  foldParts: boolean;
  pageIndex: number;
  pageSize: number;
}

export interface StagedViewDeps {
  /** True for instances that are only parts of another one, e.g. a modified residue. */
  isPart(instance: Instance): boolean;
  /** The fully loaded instance, for its references; the store only holds shells. */
  full(dbId: number): Instance | undefined;
}

export interface RowNote {
  text: string;
  /** Shown on hover: the folded parts, one per line. */
  title: string;
}

export interface StagedView {
  /** Every row that passes the filters, in staging order (before paging). */
  matching: Instance[];
  /** The rows on the current page. */
  page: Instance[];
  /** pageIndex, moved back onto the last page if the list got shorter. */
  pageIndex: number;
  /** Parts folded under a row, by the row's dbId. */
  parts: Map<number, Instance[]>;
  notes: Map<number, RowNote>;
  /** How many instances are folded away, over the whole list. */
  foldedCount: number;
  /** Every class in the list with its count, by name. Not affected by the filters. */
  classCounts: { name: string, count: number }[];
}

export const EMPTY_STAGED_VIEW: StagedView = {
  matching: [], page: [], pageIndex: 0, parts: new Map(), notes: new Map(), foldedCount: 0, classCounts: []
};

function referencedDbIds(instance: Instance | undefined): number[] {
  const ids: number[] = [];
  if (!(instance?.attributes instanceof Map))
    return ids;
  for (const [name, value] of instance.attributes) {
    if (name === 'dbId' || value === null || value === undefined)
      continue;
    for (const v of Array.isArray(value) ? value : [value])
      if (v && typeof v === 'object' && typeof v.dbId === 'number')
        ids.push(v.dbId);
  }
  return ids;
}

export function buildStagedView(instances: Instance[], options: StagedViewOptions, deps: StagedViewDeps): StagedView {
  const counts = new Map<string, number>();
  for (const inst of instances) {
    const name = inst.schemaClassName ?? '';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const classCounts = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Folding, over the whole list so the hidden count doesn't depend on the filter.
  const parts = new Map<number, Instance[]>();
  const folded = new Set<number>();
  if (options.foldParts && !options.className) {
    const byId = new Map(instances.map(i => [i.dbId, i]));
    const isPart = new Map(instances.map(i => [i.dbId, deps.isPart(i)]));
    for (const parent of instances) {
      if (isPart.get(parent.dbId))
        continue; // parts are never parents, so a chain of parts can't hide itself
      for (const id of referencedDbIds(deps.full(parent.dbId))) {
        const part = byId.get(id);
        if (!part || folded.has(id) || !isPart.get(id))
          continue;
        folded.add(id);
        parts.set(parent.dbId, [...(parts.get(parent.dbId) ?? []), part]);
      }
    }
  }

  const query = options.filter.trim().toLowerCase();
  const matchesNameOrId = (inst: Instance) => String(inst.dbId).includes(query)
    || (inst.displayName ?? '').toLowerCase().includes(query);
  const matching = instances.filter(inst => !folded.has(inst.dbId)
    && (!options.className || inst.schemaClassName === options.className)
    && (!query
      || matchesNameOrId(inst)
      || (inst.schemaClassName ?? '').toLowerCase().includes(query)
      // A match on a folded part's name or dbId, e.g. a COSMIC id, finds the variant it belongs
      // to. Not on its class: "DatabaseIdentifier" would otherwise list every variant.
      || (parts.get(inst.dbId) ?? []).some(matchesNameOrId)));

  const lastPage = Math.max(0, Math.ceil(matching.length / options.pageSize) - 1);
  const pageIndex = Math.min(Math.max(0, options.pageIndex), lastPage);
  const page = matching.slice(pageIndex * options.pageSize, (pageIndex + 1) * options.pageSize);

  const notes = new Map<number, RowNote>();
  for (const row of page) {
    const rowParts = parts.get(row.dbId);
    if (rowParts)
      notes.set(row.dbId, {
        text: `+${rowParts.length} part${rowParts.length > 1 ? 's' : ''}`,
        title: rowParts.map(p => `${p.displayName} [${p.schemaClassName}]`).join('\n'),
      });
  }
  return { matching, page, pageIndex, parts, notes, foldedCount: folded.size, classCounts };
}

/** What "select all" picks: every matching row on every page, plus the parts folded under them. */
export function selectableInstances(view: StagedView): Instance[] {
  return view.matching.flatMap(row => [row, ...(view.parts.get(row.dbId) ?? [])]);
}

/** The settings and current view of one section; the panel keeps one per section. */
export class StagedSection {
  filter = '';
  className = '';
  foldParts: boolean;
  pageIndex = 0;
  readonly pageSize = STAGED_PAGE_SIZE;
  view: StagedView = EMPTY_STAGED_VIEW;
  private instances: Instance[] = [];

  constructor(readonly canFold: boolean, private deps: StagedViewDeps) {
    this.foldParts = canFold;
  }

  /** New contents from the store. */
  setInstances(instances: Instance[]): void {
    this.instances = instances;
    this.refresh();
  }

  /** After a filter changes: back to the first page. */
  filterChanged(): void {
    this.pageIndex = 0;
    this.refresh();
  }

  toggleFold(): void {
    this.foldParts = !this.foldParts;
    this.filterChanged();
  }

  goToPage(pageIndex: number): void {
    this.pageIndex = pageIndex;
    this.refresh();
  }

  get isFiltered(): boolean {
    return this.filter.trim().length > 0 || this.className.length > 0;
  }

  refresh(): void {
    this.view = buildStagedView(this.instances, {
      filter: this.filter, className: this.className, foldParts: this.canFold && this.foldParts,
      pageIndex: this.pageIndex, pageSize: this.pageSize,
    }, this.deps);
    this.pageIndex = this.view.pageIndex;
  }

  selectable(): Instance[] {
    return selectableInstances(this.view);
  }
}
