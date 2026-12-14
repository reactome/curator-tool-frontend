import { splitPipe, toVariantType, VariantType } from './variant-name-parser';

/**
 * Parsing of the tab-separated batch file read by VariantBatchProcessor in the desktop Curator
 * Tool: a header row, then one variant per row. Pure, so it can be tested without a backend.
 *
 * Columns (any order):
 *   name                                                    required
 *   hasModifiedResidue                                      required: the variant type
 *   compartment.DB_ID                                       required
 *   FragmentReplacedModification.alteredAminoAcidFragment   frameshift (required), fusion (optional)
 *   DatabaseIdentifer.referenceDatabase.DB_ID               (sic; the correct spelling is accepted too)
 *   DatabaseIdentifier.identifier                           '|'-separated
 *   disease.DB_ID                                           '|'-separated
 *   pmid                                                    optional, '|'-separated
 *   species.DB_ID                                           required
 *   startCoordinate, endCoordinate                          missense rows only (new; see below)
 *
 * The desktop silently skipped ReplacedResidue rows. A missense variant needs its EWAS coordinates
 * and the desktop format has no column for them, so two optional columns were added; a missense
 * row without them is reported as an error rather than skipped.
 */

export const BATCH_COLUMNS = {
  name: 'name',
  type: 'hasModifiedResidue',
  compartment: 'compartment.DB_ID',
  fragment: 'FragmentReplacedModification.alteredAminoAcidFragment',
  referenceDatabase: 'DatabaseIdentifer.referenceDatabase.DB_ID',
  referenceDatabaseCorrected: 'DatabaseIdentifier.referenceDatabase.DB_ID',
  identifier: 'DatabaseIdentifier.identifier',
  disease: 'disease.DB_ID',
  pmid: 'pmid',
  species: 'species.DB_ID',
  start: 'startCoordinate',
  end: 'endCoordinate',
} as const;

const REQUIRED = [BATCH_COLUMNS.name, BATCH_COLUMNS.type, BATCH_COLUMNS.compartment, BATCH_COLUMNS.species];

/** One parsed row, with dbIds still unresolved. */
export interface BatchVariantRow {
  /** 1-based line number in the file, for error messages. */
  line: number;
  name: string;
  type?: VariantType;
  compartmentDbIds: number[];
  alteredAminoAcidFragment?: string;
  referenceDatabaseDbId?: number;
  identifiers: string[];
  diseaseDbIds: number[];
  pmids: string[];
  speciesDbId?: number;
  startCoordinate?: number;
  endCoordinate?: number;
  /** Set when the row cannot be used as it is. */
  error?: string;
}

export interface BatchParseResult {
  rows: BatchVariantRow[];
  /** A problem with the file as a whole, e.g. a missing column. */
  error?: string;
}

function toDbIds(text: string | undefined): number[] | string {
  const parts = splitPipe(text);
  const ids = parts.map(p => Number(p));
  const bad = parts.filter((_, i) => !Number.isInteger(ids[i]) || ids[i] <= 0);
  if (bad.length > 0)
    return `"${bad.join('|')}" is not a dbId`;
  return ids;
}

function toOptionalInt(text: string | undefined): number | undefined | string {
  const trimmed = text?.trim();
  if (!trimmed)
    return undefined;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : `"${trimmed}" is not a whole number`;
}

/** Parse a whole batch file. Blank lines are ignored. */
export function parseVariantBatch(text: string): BatchParseResult {
  const lines = (text ?? '').split(/\r?\n/);
  const headerIndex = lines.findIndex(l => l.trim().length > 0);
  if (headerIndex < 0)
    return { rows: [], error: 'The file is empty.' };
  const header = lines[headerIndex].split('\t').map(h => h.trim());
  const col = new Map<string, number>(header.map((h, i) => [h, i]));
  const missing = REQUIRED.filter(c => !col.has(c));
  if (missing.length > 0)
    return { rows: [], error: `The header has no ${missing.join(', ')} column${missing.length > 1 ? 's' : ''}.` };

  const rows: BatchVariantRow[] = [];
  for (let i = headerIndex + 1; i < lines.length; i++) {
    if (lines[i].trim().length === 0)
      continue;
    const fields = lines[i].split('\t');
    const get = (column: string) => {
      const index = col.get(column);
      return index === undefined ? undefined : fields[index]?.trim();
    };
    const errors: string[] = [];
    const ids = (column: string) => {
      const parsed = toDbIds(get(column));
      if (typeof parsed === 'string') {
        errors.push(`${column}: ${parsed}`);
        return [];
      }
      return parsed;
    };
    const int = (column: string) => {
      const parsed = toOptionalInt(get(column));
      if (typeof parsed === 'string') {
        errors.push(`${column}: ${parsed}`);
        return undefined;
      }
      return parsed;
    };

    const typeText = get(BATCH_COLUMNS.type) ?? '';
    const type = toVariantType(typeText);
    if (!type)
      errors.push(`"${typeText}" is not a variant type (ReplacedResidue, NonsenseMutation, FragmentReplacedModification or FragmentInsertionModification)`);
    const species = ids(BATCH_COLUMNS.species);
    const refDb = ids(col.has(BATCH_COLUMNS.referenceDatabase) ? BATCH_COLUMNS.referenceDatabase : BATCH_COLUMNS.referenceDatabaseCorrected);
    const row: BatchVariantRow = {
      line: i + 1,
      name: get(BATCH_COLUMNS.name) ?? '',
      type,
      compartmentDbIds: ids(BATCH_COLUMNS.compartment),
      alteredAminoAcidFragment: get(BATCH_COLUMNS.fragment) || undefined,
      referenceDatabaseDbId: refDb[0],
      identifiers: splitPipe(get(BATCH_COLUMNS.identifier)),
      diseaseDbIds: ids(BATCH_COLUMNS.disease),
      // Each PMID on its own; the desktop parsed the whole '|'-separated string as one number.
      pmids: splitPipe(get(BATCH_COLUMNS.pmid)),
      speciesDbId: species[0],
      startCoordinate: int(BATCH_COLUMNS.start),
      endCoordinate: int(BATCH_COLUMNS.end),
    };
    if (!row.name)
      errors.push('the name is empty');
    if (row.compartmentDbIds.length === 0 && !errors.some(e => e.startsWith(BATCH_COLUMNS.compartment)))
      errors.push('no compartment');
    if (row.speciesDbId === undefined && !errors.some(e => e.startsWith(BATCH_COLUMNS.species)))
      errors.push('no species');
    if (row.pmids.some(p => !/^\d+$/.test(p)))
      errors.push(`pmid: "${row.pmids.join('|')}" is not a list of PMIDs`);
    if (type === 'ReplacedResidue' && (row.startCoordinate === undefined || row.endCoordinate === undefined))
      errors.push('a ReplacedResidue row needs startCoordinate and endCoordinate columns');
    if (errors.length > 0)
      row.error = errors.join('; ');
    rows.push(row);
  }
  return { rows };
}
