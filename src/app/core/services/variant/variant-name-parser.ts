/**
 * Parsing of variant names into the coordinates and modified residues of a mutant EWAS. Pure
 * functions, ported from the four VariantCuration subclasses of the desktop Curator Tool
 * (org.gk.variant), so they can be tested without a backend.
 */

/** The four kinds of variant, named after the modified-residue class each one creates. */
export type VariantType = 'ReplacedResidue' | 'NonsenseMutation' | 'FragmentReplacedModification' | 'FragmentInsertionModification';

export const VARIANT_TYPES: { type: VariantType, label: string, pattern: string, example: string }[] = [
  { type: 'ReplacedResidue', label: 'Missense (ReplacedResidue)', pattern: 'GENE A123B', example: 'KRAS G12D' },
  { type: 'NonsenseMutation', label: 'Nonsense (NonsenseMutation)', pattern: 'GENE A123*', example: 'TP53 R213*' },
  { type: 'FragmentReplacedModification', label: 'Frameshift (FragmentReplacedModification)', pattern: 'GENE A123Bfs*N', example: 'APC E1309Dfs*4' },
  { type: 'FragmentInsertionModification', label: 'Fusion (FragmentInsertionModification)', pattern: 'GENE1(s1-e1)-GENE2(s2-e2) fusion', example: 'BCR(1-902)-ABL1(27-1130) fusion' },
];

/**
 * One-letter amino acid codes to the names PsiMod uses, from VariantCuration.setAminoAcidDict.
 * A PsiMod name is one of these followed by " removal" or " residue".
 */
export const AMINO_ACIDS: Readonly<Record<string, string>> = {
  A: 'L-alanine',
  R: 'L-arginine',
  N: 'L-asparagine',
  D: 'L-aspartic acid',
  C: 'L-cysteine',
  E: 'L-glutamic acid',
  Q: 'L-glutamine',
  H: 'L-histidine',
  I: 'L-isoleucine',
  L: 'L-leucine',
  K: 'L-lysine',
  M: 'L-methionine',
  F: 'L-phenylalanine',
  P: 'L-proline',
  U: 'L-selenocysteine',
  S: 'L-serine',
  T: 'L-threonine',
  W: 'L-tryptophan',
  Y: 'L-tyrosine',
  V: 'L-valine',
  G: 'glycine',
};

/** A curator-facing problem with the input, as opposed to a failure talking to the server. */
export class VariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VariantError';
  }
}

/** The PsiMod name for a one-letter code and a suffix, e.g. ('G', 'removal') gives 'glycine removal'. */
export function psiModName(aaCode: string, suffix: 'removal' | 'residue'): string {
  const aa = AMINO_ACIDS[aaCode];
  if (!aa)
    throw new VariantError(`"${aaCode}" is not a one-letter amino acid code.`);
  return `${aa} ${suffix}`;
}

/** One modified residue to create on the variant EWAS. */
export interface ResidueSpec {
  className: VariantType;
  /** The gene whose ReferenceGeneProduct is the residue's referenceSequence. */
  gene: string;
  coordinate?: number;
  startPositionInReferenceSequence?: number;
  endPositionInReferenceSequence?: number;
  alteredAminoAcidFragment?: string;
  /** PsiMod names, in slot order. */
  psiMods: string[];
}

export interface ParsedVariant {
  type: VariantType;
  name: string;
  /** The gene of the EWAS's referenceEntity. */
  gene: string;
  startCoordinate: number;
  endCoordinate: number;
  residues: ResidueSpec[];
}

export interface VariantNameInput {
  type: VariantType;
  name: string;
  /** Missense only: the EWAS coordinates, entered by the curator. */
  startCoordinate?: number;
  endCoordinate?: number;
  /** Required for a frameshift, optional for a fusion. */
  alteredAminoAcidFragment?: string;
}

// Gene symbols may hold digits, dots, dashes and underscores (HLA-A, C1orf112). The desktop used
// \w+, which a dash breaks. Patterns are anchored, unlike the desktop's Matcher.find(), so that a
// name with something extra in it is reported instead of being half-read.
const GENE = '([A-Za-z0-9][\\w.-]*)';
const MISSENSE = new RegExp(`^${GENE}\\s+([A-Z])(\\d+)([A-Z])$`);
const NONSENSE = new RegExp(`^${GENE}\\s+([A-Z])(\\d+)\\*$`);
const FRAMESHIFT = new RegExp(`^${GENE}\\s+([A-Z])(\\d+)([A-Z])fs\\*(\\d+)$`);
// The fusion pattern is the desktop's: GENE1(s1-e1), optional text, a dash, GENE2(s2-e2), "fusion".
// The first gene must not swallow the parenthesis, so it is \w-only here.
const FUSION = /^([A-Za-z0-9][\w.]*)\((\d+)-(\d+)\)\w*-([A-Za-z0-9][\w.]*)\((\d+)-(\d+)\)\s*fusion$/;

function toInt(text: string): number {
  return parseInt(text, 10);
}

function checkCoordinates(start: number | undefined, end: number | undefined, what: string): void {
  if (start === undefined || end === undefined || Number.isNaN(start) || Number.isNaN(end))
    throw new VariantError(`Enter the start and end coordinates of the ${what}.`);
  if (start < 1 || end < start)
    throw new VariantError(`The ${what} coordinates ${start}-${end} are not a valid range.`);
}

/**
 * Validate a variant name against its type's pattern and work out the EWAS coordinates and the
 * modified residues, following the table in docs/prompts/variant-deep-clone.md. Throws a
 * VariantError with a message for the curator when the input does not fit.
 */
export function parseVariant(input: VariantNameInput): ParsedVariant {
  const name = (input.name ?? '').trim().replace(/\s+/g, ' ');
  if (!name)
    throw new VariantError('Enter the variant name.');
  const pattern = VARIANT_TYPES.find(t => t.type === input.type);
  const mismatch = () => new VariantError(
    `"${name}" does not match the ${pattern?.label ?? input.type} pattern "${pattern?.pattern}", e.g. "${pattern?.example}".`);

  switch (input.type) {
    case 'ReplacedResidue': {
      const m = MISSENSE.exec(name);
      if (!m)
        throw mismatch();
      const [, gene, wt, pos, replacement] = m;
      if (wt === replacement)
        throw new VariantError(`${name} replaces ${wt} with itself.`);
      const coordinate = toInt(pos);
      checkCoordinates(input.startCoordinate, input.endCoordinate, 'EWAS');
      if (coordinate < input.startCoordinate! || coordinate > input.endCoordinate!)
        throw new VariantError(`Position ${coordinate} is outside the EWAS coordinates ${input.startCoordinate}-${input.endCoordinate}.`);
      return {
        type: input.type, name, gene,
        startCoordinate: input.startCoordinate!,
        endCoordinate: input.endCoordinate!,
        residues: [{
          className: 'ReplacedResidue', gene, coordinate,
          psiMods: [psiModName(wt, 'removal'), psiModName(replacement, 'residue')]
        }]
      };
    }
    case 'NonsenseMutation': {
      const m = NONSENSE.exec(name);
      if (!m)
        throw mismatch();
      const [, gene, wt, pos] = m;
      const coordinate = toInt(pos);
      if (coordinate < 2)
        throw new VariantError(`A stop at position ${coordinate} leaves no protein.`);
      return {
        type: input.type, name, gene,
        startCoordinate: 1,
        endCoordinate: coordinate - 1,
        residues: [{ className: 'NonsenseMutation', gene, coordinate, psiMods: [psiModName(wt, 'removal')] }]
      };
    }
    case 'FragmentReplacedModification': {
      const m = FRAMESHIFT.exec(name);
      if (!m)
        throw mismatch();
      // The residue letters are not checked against the amino acid table: a frameshift creates no
      // PsiMod, as in the desktop tool, so they never have to name one.
      const [, gene, , pos, , shift] = m;
      const fragment = input.alteredAminoAcidFragment?.trim();
      if (!fragment)
        throw new VariantError('A frameshift needs the altered amino acid fragment.');
      const coordinate = toInt(pos);
      const end = coordinate + toInt(shift) - 2;
      if (end < coordinate)
        throw new VariantError(`fs*${shift} gives an end before position ${coordinate}.`);
      return {
        type: input.type, name, gene,
        startCoordinate: 1,
        endCoordinate: end,
        residues: [{
          className: 'FragmentReplacedModification', gene,
          startPositionInReferenceSequence: coordinate,
          endPositionInReferenceSequence: end,
          alteredAminoAcidFragment: fragment,
          psiMods: []
        }]
      };
    }
    case 'FragmentInsertionModification': {
      const m = FUSION.exec(name);
      if (!m)
        throw mismatch();
      const [, gene1, s1, e1, gene2, s2, e2] = m;
      const start1 = toInt(s1), end1 = toInt(e1), start2 = toInt(s2), end2 = toInt(e2);
      checkCoordinates(start1, end1, gene1);
      checkCoordinates(start2, end2, gene2);
      const residues: ResidueSpec[] = [{
        className: 'FragmentInsertionModification', gene: gene2,
        coordinate: end1 + 1,
        startPositionInReferenceSequence: start2,
        endPositionInReferenceSequence: end2,
        psiMods: []
      }];
      const fragment = input.alteredAminoAcidFragment?.trim();
      if (fragment)
        residues.push({
          className: 'FragmentReplacedModification', gene: gene1,
          startPositionInReferenceSequence: end1,
          endPositionInReferenceSequence: end1,
          alteredAminoAcidFragment: fragment,
          psiMods: []
        });
      return { type: input.type, name, gene: gene1, startCoordinate: start1, endCoordinate: end1, residues };
    }
  }
  throw new VariantError(`Unknown variant type ${input.type}.`);
}

/** Split a '|'-separated field (identifiers, PMIDs, disease dbIds) into its trimmed, non-empty parts. */
export function splitPipe(text: string | undefined | null): string[] {
  if (!text)
    return [];
  return text.split('|').map(t => t.trim()).filter(t => t.length > 0);
}

/** Map a hasModifiedResidue value from a batch file to a variant type, case-insensitively. */
export function toVariantType(text: string): VariantType | undefined {
  const lower = (text ?? '').trim().toLowerCase();
  return VARIANT_TYPES.find(t => t.type.toLowerCase() === lower)?.type;
}
