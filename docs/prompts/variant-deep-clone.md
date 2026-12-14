# Prompt: Deep cloning and variant EWAS annotation

Run this from the curator-tool-frontend repo. Pull the latest `main` first. The local
checkout may be far behind.

---

Port four pieces of desktop Curator Tool logic into this Angular app. Together they let
curators annotate disease variants without hand-building every mutant instance:

1. **Variant EWAS creation**: build a mutant EWAS (with its modified residue) from a
   short description such as `KRAS G12D`.
2. **Recursive Complex clone**: clone a Complex and all of its subunits in one step.
3. **EntitySet deep clone**: clone a DefinedSet together with its EWAS members, then
   rename them, add a modified residue to each, change compartments and optionally create
   a Reaction from the old set to the new one.
4. **Variant container cloning**: this is new and the main goal. Given a wild-type EWAS
   and its variant, find the Complexes and EntitySets that contain the wild type, then
   clone them bottom-up with the variant swapped in. The desktop tool can find these
   containers but never clones them.

The desktop source lives in the CuratorToolDesktop repo (`../CuratorToolDesktop`):

| Piece | Desktop source |
|---|---|
| Generic and recursive clone | `src/org/gk/elv/InstanceCloneHelper.java` |
| EntitySet deep clone | `src/org/gk/gkCurator/EntitySetDeepCloneDialog.java` (`commit()` and the `handle*` methods) |
| Variant EWAS creation | `src/org/gk/variant/VariantCuration.java` (`createEwas`, `getPsiMod`, amino-acid table) and its subclasses `ReplacedResidue…`, `NonsenseMutation…`, `FragmentReplacedModification…`, `FragmentInsertionModification…VariantCuration.java` |
| Container lookup | `VariantCuration.getComplexesAndEntitySets`, `getContainingPhysicalEntities`, `getNonDiseaseEntities`, `getReactions` |
| Batch input | `src/org/gk/variant/VariantBatchProcessor.java` (tab-separated file, one variant per row) |

Read those files for the details. The summaries below describe behaviour to keep and the
desktop bugs **not** to port.

## Follow existing conventions

- Read `src/app/core/services/data.service.ts` (URL fields built from `environment.ApiRoot`;
  `cloneInstanceForCommit`), the new-instance store (`NewInstanceActions.register_new_instance`,
  new instances use negative dbIds), `src/app/core/post-edit/InstanceNameGenerator.ts` for
  display names, the referrers dialog in `src/app/instance/components/referrers-dialog/`,
  and the existing `new-instance-dialog`.
- Put the cloning and variant logic in plain TypeScript services or helpers with no
  dialog code in them, so they can be unit-tested and reused by the batch path. The
  dialogs only collect input and show a preview.
- Use Angular Material. Don't add new libraries.
- All created and edited instances go into the app's normal local-change state. The
  curator reviews and commits them the usual way. Don't commit automatically.

## Backend contract

curator-tool-ws (`../curator-tool-ws`, controller `CurationController`) already has what
this needs. No new endpoint is required to start.

- `GET getReferrers/{dbId}` returns `[{ attributeName, referrers: SimpleInstance[] }]`.
  Use it to walk **up** from an entity: keep referrers where `attributeName` is
  `hasComponent` (Complex), `hasMember` (EntitySet) or `hasCandidate` (CandidateSet).
- `GET searchInstances/{className}/{skip}/{limit}?attributes=…&operands=…&searchKeys=…`
  for lookups:
  - `ReferenceGeneProduct` by `geneName` **and** `species`
  - `EntityWithAccessionedSequence` by `referenceEntity`, to list a gene's EWASes
  - `PsiMod` by `name`
  - `LiteratureReference` by `pubMedIdentifier`
- `POST fillReference` builds a LiteratureReference from a PMID that isn't in the database.
- `GET findByDbId/{dbId}` / `POST findByDbIds` load full instances before cloning.
- `POST commit` already saves nested new (negative-dbId) instances together with the
  instance being committed. A cloned Complex committed with new subunits saves them too.

If walking up with `getReferrers` turns out too slow for widely used EWASes, propose a
`GET containingEntities/{dbId}` endpoint in curator-tool-ws as a follow-up. Don't block
on it.

## 1. Shared clone helper

Port `InstanceCloneHelper.cloneInstance` to a TypeScript helper:

- Copy every attribute value of a **fully loaded** instance into a new instance with a new
  negative dbId, registered as a new instance.
- Clear these attributes on the copy: the uneditable attributes from the schema config, plus
  `stableIdentifier`, `authored`, `edited`, `reviewed`, `revised`, `created`, `modified`,
  `_doRelease`, `releaseStatus`, `releaseDate`, `doi`.
- Regenerate the display name with `InstanceNameGenerator` instead of using the desktop's
  `"Clone of …"`.
- Instance-valued attributes still point to the **original** referenced instances (shallow
  copy). The recursive and variant clones below replace them where needed.

Add a recursive variant that takes an attribute name (`hasComponent`, `hasMember`,
`hasCandidate`, `hasEvent`) and an `oldToNew: Map<dbId, Instance>`:

- Each distinct child is cloned **once**, even when it appears several times in one
  Complex (stoichiometry) or in several branches. Repeats must point to the same clone.
- Stop at leaves (instances without the attribute). Load any instance that isn't fully
  loaded before copying it. The desktop aborts on "shell" instances; here, fetch them.

## 2. Recursive Complex clone

Add a "Clone (with subunits)" action for Complex instances, next to the existing clone
action if there is one. It uses the recursive helper on `hasComponent`. Before applying,
show a preview listing each instance to be cloned, with the number of new instances.
Optionally offer the same for Pathways along `hasEvent`, as the desktop does.

## 3. EntitySet deep clone

Port `EntitySetDeepCloneDialog` as a dialog on DefinedSet instances:

- Only allowed when the set is a DefinedSet whose `hasMember` values are all EWASes.
  Show the reason when it isn't.
- Clone every member and the set. The new set's `hasMember` lists the cloned members.
- Options, each off by default:
  - **Names.** Either edit a final name per member in a table, or apply find/replace plus
    a prefix to every member's first name. The new name goes first in `name`.
  - **Modification.** Fill in one modified-residue template (any `AbstractModifiedResidue`
    subclass; default `ModifiedResidue`). Each cloned member gets its **own** copy, with
    `referenceSequence` set to that member's `referenceEntity`. An optional per-member
    table sets the `coordinate`.
  - **Compartments.** Replace `compartment` on the clones and the new set.
  - **Reaction.** Create a Reaction with the original set as input, the new set as output,
    and the name `(auto-generated) <set name> Modification`.
- Regenerate display names for every clone, modification and the new set.
- Desktop bug not to port: `handleNames` checks `names.contains(names)` instead of
  `names.contains(name)`, so per-member names can be added twice.

## 4. Variant EWAS creation

Port `VariantCuration.createEwas` and the four subclasses into a service that returns a
new EWAS and its new modified residue, without committing them.

Shared inputs: gene name, species (default human), compartment, disease(s), reference
database plus identifier(s) for cross-references (e.g. COSMIC, `|`-separated), and optional
PMIDs (`|`-separated).

The new EWAS gets:

- `name`
- `referenceEntity`: the ReferenceGeneProduct matching gene name and species
- `startCoordinate`, `endCoordinate`
- `compartment`, `species`, `disease`
- `crossReference`: one new `DatabaseIdentifier` per identifier
- `literatureReference`: found by PMID, or created through `fillReference`

| Type | Input / name pattern | Coordinates | Modified residue |
|---|---|---|---|
| ReplacedResidue (missense) | gene, position, WT residue, new residue; name `GENE A123B` | start/end entered by the curator | `ReplacedResidue`: `coordinate`, `psiMod` = [`<WT aa> removal`, `<new aa> residue`], `referenceSequence` |
| NonsenseMutation | `GENE A123*` | 1 to 122 | `NonsenseMutation`: `coordinate` 123, `psiMod` = `<WT aa> removal`, `referenceSequence` |
| FragmentReplacedModification (frameshift) | `GENE A123Bfs*N` plus the altered amino-acid fragment | 1 to `123 + N - 2` | `FragmentReplacedModification`: `alteredAminoAcidFragment`, start in ref seq 123, end = EWAS end, `referenceSequence` |
| FragmentInsertionModification (fusion) | `GENE1(s1-e1)…-GENE2(s2-e2) fusion`, optional altered fragment | s1 to e1 on GENE1 | `FragmentInsertionModification`: `referenceSequence` = GENE2, `coordinate` e1+1, start/end in ref seq s2/e2. With an altered fragment, also a `FragmentReplacedModification` on GENE1 at e1 |

PsiMod names are built from the one-letter code using the table in
`VariantCuration.setAminoAcidDict` (e.g. `G` gives `glycine`, `D` gives `L-aspartic acid`),
followed by ` removal` or ` residue`.

Validate the name against the type's pattern. Show a clear error when it doesn't match,
when the gene has no ReferenceGeneProduct for the species, or when a PsiMod isn't found.

Desktop bugs not to port:

- A PMID missing from the database never gets a new reference, because the code checks
  `pubsFound == null` (the result is empty, not null).
- The batch path parses the whole PMID string, not each PMID.
- `VariantBatchProcessor` silently skips ReplacedResidue rows.

**UI.** A "Create variant EWAS" dialog with a variant-type selector whose fields change
with the type, and a preview of the instances to be created. Offering it from a wild-type
EWAS should prefill gene, species and compartment.

**Batch (optional, last).** Accept the same tab-separated file as `VariantBatchProcessor`.
Columns: `name`, `hasModifiedResidue` (type), `compartment.DB_ID`,
`FragmentReplacedModification.alteredAminoAcidFragment`,
`DatabaseIdentifer.referenceDatabase.DB_ID` (sic), `DatabaseIdentifier.identifier`,
`disease.DB_ID`, optional `pmid`, `species.DB_ID`. Show per-row results and errors.

## 5. Variant container cloning (new)

This is the step that saves curators the most time.

**Inputs.** A wild-type EWAS, plus the variant EWAS (just created in step 4, or an
existing one picked by the curator).

**Find the containers.** Port `getComplexesAndEntitySets`:

- Walk up from the wild-type EWAS through `hasComponent`, `hasMember` and `hasCandidate`
  referrers, recursively.
- Keep only wild-type containers (no `disease` value).
- Record the parent–child links found along the way; the clone step needs them.
- Guard against cycles and visit each instance once. The desktop returns early from the
  recursion, which can miss branches; don't copy that.

**Choose.** Show the containers as a tree rooted at the wild-type EWAS, using the links
found while walking up. The curator ticks the containers to make disease versions of.
Ticking a container also ticks every container between it and the EWAS, since those must
be cloned for the swap to reach it. Untick on the way down is not allowed while a parent
is ticked.

For each ticked container, also list the reactions that use it, read-only, for context:
as an input, through `CatalystActivity.physicalEntity`, or as a `Regulation.regulator`.
Desktop bug not to port: `getReactions` null-checks `reactionsWithRelatedInput` instead
of the set it just fetched in the catalyst and regulation branches. Cloning reactions is
out of scope.

**Clone bottom-up.** With one shared `oldToNew` map, seeded with `wtEwas → variantEwas`:

- For each ticked container, deepest first, clone it with the shared helper (section 1).
- In `hasComponent`, `hasMember` and `hasCandidate`, replace every value that has an entry
  in `oldToNew` with its clone. Keep the order and the repeats, which encode stoichiometry.
- Children that aren't on a path to the wild-type EWAS stay as they are (shared, not
  cloned).
- Set `disease` on each clone to the variant's `disease` values.
- Regenerate display names.

**Default names.** Replace the wild-type EWAS's first name with the variant's first name
wherever it appears in the container's first name. If it doesn't appear, prefix the
variant's short name (e.g. `KRAS G12D`). Show every proposed name in an editable preview
table before applying.

**Result.** Show a summary of the new instances, and open the top-level clone.

**Open question: EntitySets with other members.** When an EntitySet has members besides
the wild type, should the disease set keep them? Default to keeping them (only the wild
type is swapped). Add a per-set "drop other members" checkbox in the preview, and flag
this choice in the PR so curators can confirm it.

## Tests

Unit-test the services with fixture instances, no HTTP:

- **Recursive clone.** A Complex with a repeated subunit and a shared nested Complex
  produces one clone per distinct child, and the repeats point to the same clone.
- **Container cloning.**
  - A WT EWAS inside complex A, which sits inside set B, which sits inside complex C.
    Ticking C clones A, B and C. The new C reaches the variant through the new B and A.
    Untouched siblings are shared, and every clone has `disease` set.
  - Stoichiometry and member order are preserved.
- **Variant creation.** Each type's name parsing, coordinates and modified-residue
  attributes match the table above (e.g. `TP53 R213*` gives 1–212 and coordinate 213;
  `GENE A100Bfs*5` gives 1–103).
- **EntitySet deep clone.** Each member gets its own modification, with
  `referenceSequence` set to that member's `referenceEntity`.
