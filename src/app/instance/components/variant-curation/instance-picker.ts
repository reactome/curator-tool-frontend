import { Observable, map } from 'rxjs';
import { Instance } from 'src/app/core/models/reactome-instance.model';
import { AttributeCategory, AttributeDataType, AttributeDefiningType, SchemaAttribute } from 'src/app/core/models/reactome-schema.model';
import { SelectInstanceDialogService } from 'src/app/schema-view/list-instances/components/select-instance-dialog/select-instance-dialog.service';

/**
 * Let the curator pick instances of the allowed classes with the usual select-instance dialog, as
 * if filling an attribute called `label`. Emits the picked instances (shells), or an empty list when
 * cancelled. Kept apart from VariantCurationDialogService so the dialogs can use it without an
 * import cycle.
 */
export function pickInstances(selectInstanceDialogService: SelectInstanceDialogService,
  label: string,
  allowedClasses: string[],
  single: boolean): Observable<Instance[]> {
  const attribute: SchemaAttribute = {
    name: label,
    allowedClases: allowedClasses,
    cardinality: single ? '1' : '+',
    origin: '',
    category: AttributeCategory.OPTIONAL,
    definingType: AttributeDefiningType.NONE_DEFINING,
    type: AttributeDataType.INSTANCE,
  };
  return selectInstanceDialogService.openDialog({ attribute, value: undefined })
    .afterClosed().pipe(map(result => result ?? []));
}

/** Add instances to a list, skipping ones already in it. Returns a new list. */
export function addDistinct(list: Instance[], added: Instance[]): Instance[] {
  const result = [...list];
  for (const inst of added)
    if (!result.some(i => i.dbId === inst.dbId))
      result.push(inst);
  return result;
}
