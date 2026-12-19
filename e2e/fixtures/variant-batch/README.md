# Variant batch-file fixtures

Sample inputs for the **Batch file** tab of the variant import (parsed by
`src/app/core/services/variant/variant-batch.ts`). Each file is the header row plus the first 5
data rows of a real curator export (OneDrive folder `OneDrive_1_12-17-2026`, received 2026-12-17).

| File | Variant type | Notes |
|---|---|---|
| `TP53_frameshift_mutations_top5.tsv` | FragmentReplacedModification | CRLF line endings |
| `KMT2D_FrameshiftMutants_top5.txt` | FragmentReplacedModification | CRLF line endings; the header has two **unnamed** columns after `name` (the data rows hold the frameshift position and length there) |
| `KMT2D_NonsenseMutants_top5.txt` | NonsenseMutation | CRLF line endings |
| `ResultsFromJavaTool.rtpj` | (expected output) | The desktop Curator Tool's project after running the three files above through its batch variant import (`VariantBatchProcessor`), 2026-12-18. 45 new instances: per variant an EWAS, its modified residue and a DatabaseIdentifier. |

The files are kept exactly as exported, quirks included, so tests exercise what curators really
upload. `.gitattributes` turns off line-ending normalization for this folder to preserve the CRLFs.

`variant-ewas-dialog.java-parity.spec.ts` (unit suite) runs the three batch files through the web
dialog and requires the result to match `ResultsFromJavaTool.rtpj` attribute for attribute. Karma
serves this folder at `test-fixtures/variant-batch/` through a test-only `assets` entry in
`angular.json`. If you change a batch file, rerun it in the desktop tool and replace the `.rtpj`.
Note that the desktop file chooser's "Tab Delimited" filter hides `.tsv` files (it compares the
extension against `".tsv"`, dot included); pick "All Files" to open the TP53 file.
