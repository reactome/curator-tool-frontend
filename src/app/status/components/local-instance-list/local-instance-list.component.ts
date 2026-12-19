import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { Instance, SelectedInstancesList } from 'src/app/core/models/reactome-instance.model';
import { Router, ActivatedRoute } from "@angular/router";
import { Store } from "@ngrx/store";
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { deleteInstances, updatedInstances } from 'src/app/instance/state/instance.selectors';
import { newInstances } from 'src/app/instance/state/instance.selectors';
import { UpdateInstanceActions, NewInstanceActions, DeleteInstanceActions } from 'src/app/instance/state/instance.actions';
import { DataService } from 'src/app/core/services/data.service';
import { AuthenticateService } from 'src/app/core/services/authenticate.service';
import { InstanceUtilities } from 'src/app/core/services/instance.service';
import { ACTION_BUTTONS } from 'src/app/core/models/reactome-schema.model';
import { Observable, of, from, concatMap, tap, map, EMPTY, toArray, catchError, finalize, Subscription } from 'rxjs';
import { DeletionService } from 'src/app/instance/deletion-commit/utils/deletion.service';
import { ActionButton } from 'src/app/schema-view/list-instances/components/list-instances-view/instance-list-table/instance-list-table.component';
import { DeleteBulkDialogService } from 'src/app/schema-view/list-instances/components/delete-bulk-dialog/delete-bulk-dialog.service';
import { DeletionDialogService } from 'src/app/instance/components/deletion-dialog/deletion-dialog.service';
import { CommitResultDialogService, CommitResult } from './commit-result-dialog/commit-result-dialog.service';
import { CommitWaitDialogComponent } from 'src/app/shared/components/commit-wait-dialog/commit-wait-dialog.component';
import { MatchedInstancesDialogService } from 'src/app/shared/components/matched-instances-dialog/matched-instances-dialog.service';
import { MatchResolutionService } from 'src/app/core/services/match-resolution.service';
import { COMMIT_REFUSED_REASON, DatabaseSyncService, isInstanceChangedError } from 'src/app/core/services/database-sync.service';
import { StagedSection, StagedViewDeps } from './staged-list-view';


@Component({
  selector: 'app-local-instance-list',
  templateUrl: './local-instance-list.component.html',
  styleUrls: ['./local-instance-list.component.scss'],
})
export class UpdatedInstanceListComponent implements OnInit {
  // instances to be committed
  // There will be a checkbox to manage toBeUploade
  // toBeUploaded: Instance[] = [];
  updatedInstanceActions: Array<ActionButton> = [ACTION_BUTTONS.COMPARE2DB, ACTION_BUTTONS.UNDO, ACTION_BUTTONS.COMMIT];
  deletedInstanceActions: Array<ActionButton> = [ACTION_BUTTONS.UNDO, ACTION_BUTTONS.COMMIT];
  newInstanceActionButtons: Array<ActionButton> = [ACTION_BUTTONS.DELETE, ACTION_BUTTONS.COMMIT];

  private subscriptions: Subscription[] = [];

  isSelection: boolean = false;
  newInstances: Instance[] = [];
  updatedInstances: Instance[] = [];
  deletedInstances: Instance[] = [];
  pathwayDisplayNames: Record<number, string> = {};
  showHeader: boolean = false;

  // To notify the parent component to close this panel
  @Output() closeAction = new EventEmitter<undefined>();
  @Input() blockRoute: boolean = false;
  selectedUpdatedInstances: Instance[] = [];
  selectedNewInstances: Instance[] = [];
  selectedDeletedInstances: Instance[] = [];

  showCheck: boolean = false;

  readonly SelectedInstancesList = SelectedInstancesList; // To use in the html file

  private resizing = false;
  private resizeIndex = -1;
  private pathwayDisplayNameRequests: Set<number> = new Set<number>();
  sectionFlexes = [4, 4, 2]; // Initial flex values for new, updated, deleted
  private commitWaitDialogRef?: MatDialogRef<CommitWaitDialogComponent>;

  /**
   * Filter, class filter and paging for each section, so the panel stays usable with hundreds of
   * staged instances (a variant batch import stages three per variant). Only new instances fold
   * their parts; see staged-list-view.ts.
   */
  private readonly viewDeps: StagedViewDeps = {
    isPart: inst => inst.schemaClassName === 'DatabaseIdentifier'
      || this.instanceUtilities.isSchemaClass(inst, 'AbstractModifiedResidue', this.dataService),
    full: dbId => this.dataService.getCachedInstance(dbId),
  };
  readonly newSection = new StagedSection(true, this.viewDeps);
  readonly updatedSection = new StagedSection(false, this.viewDeps);
  readonly deletedSection = new StagedSection(false, this.viewDeps);

  constructor(private router: Router,
    private route: ActivatedRoute,
    private store: Store,
    private dataService: DataService,
    private authService: AuthenticateService,
    private instanceUtilities: InstanceUtilities,
    private dialog: MatDialog,
    private deletionService: DeletionService,
    private deleteBulkDialogService: DeleteBulkDialogService,
    private deletionDialogService: DeletionDialogService,
    private commitResultDialogService: CommitResultDialogService,
    private matchedInstancesDialogService: MatchedInstancesDialogService,
    private matchResolutionService: MatchResolutionService,
    private databaseSyncService: DatabaseSyncService
  ) {
  }


  ngOnInit(): void {
    let subscription = this.store.select(newInstances()).subscribe((instances) => {
      if (instances !== undefined) {
        this.newInstances = instances;
        this.newSection.setInstances(instances);
      }
    });
    this.subscriptions.push(subscription);

    subscription = this.store.select(updatedInstances()).subscribe((instances) => {
      if (instances !== undefined) {
        // Remove instances that are also in deletedInstances
        this.updatedInstances = instances.filter(
          inst => !this.deletedInstances.some(del => del.dbId === inst.dbId)
        );
        this.updatedSection.setInstances(this.updatedInstances);
      }
    });
    this.subscriptions.push(subscription);

    subscription = this.store.select(deleteInstances()).subscribe((instances) => {
      if (instances !== undefined) {
        this.deletedInstances = instances;
        this.deletedSection.setInstances(instances);
      }
    });
    this.subscriptions.push(subscription);

    this.subscriptions.push(subscription);
    this.getSelectedInstances();
  }

  // getPathwayDisplayName(item: PathwayDiagramObject): string {
  //   const pathwayDbId = Number(item?.pathwayDbId);
  //   if (!Number.isFinite(pathwayDbId) || pathwayDbId <= 0)
  //     return `PathwayDiagram ${item?.pathwayDiagramDbId ?? ''}`;
  //   return this.pathwayDisplayNames[pathwayDbId] || `Pathway ${pathwayDbId}`;
  // }

  // private preloadPathwayDisplayNames(objects: PathwayDiagramObject[]) {
  //   const pathwayDbIds = Array.from(new Set((objects || [])
  //     .map(item => Number(item?.pathwayDbId))
  //     .filter(pathwayDbId => Number.isFinite(pathwayDbId) && pathwayDbId > 0)));

  //   pathwayDbIds.forEach((pathwayDbId: number) => {
  //     if (this.pathwayDisplayNames[pathwayDbId] || this.pathwayDisplayNameRequests.has(pathwayDbId))
  //       return;

  //     this.pathwayDisplayNameRequests.add(pathwayDbId);
  //     this.dataService.fetchInstance(pathwayDbId).pipe(
  //       finalize(() => this.pathwayDisplayNameRequests.delete(pathwayDbId))
  //     ).subscribe({
  //       next: (pathway: Instance) => {
  //         this.pathwayDisplayNames[pathwayDbId] = pathway?.displayName || `Pathway ${pathwayDbId}`;
  //       },
  //       error: () => {
  //         this.pathwayDisplayNames[pathwayDbId] = `Pathway ${pathwayDbId}`;
  //       }
  //     });
  //   });
  // }

  compareWithDB(instance: Instance) {
    if (this.blockRoute) {
      this.instanceUtilities.setLastClickedDbIdForComparison(instance.dbId);
      return;
    }
    let currentPathRoot = this.route.pathFromRoot.map(route => route.snapshot.url)
      .reduce((acc, val) => acc.concat(val), [])
      .map(urlSegment => urlSegment.path);
    let newUrl = currentPathRoot[0] + "/instance/" + instance.dbId.toString();
    // Apparently there is a bug in Angular that confuses the configured router for list_instances
    // and instance view. Therefore, give it something more here.
    this.router.navigate([newUrl, "comparison", instance.dbId.toString()]);
  }

  handleAction(actionButton: { instance: Instance, action: string }) {
    switch (actionButton.action) {
      case "compare": {
        this.compareWithDB(actionButton.instance)
        break;
      }

      case "delete": {
        this.deletionDialogService.openDialog(actionButton.instance);
        break;
      }

      case "undo": {
        if (this.deletedInstances.includes(actionButton.instance))
          this.resetDeletedInstance(actionButton.instance);
        else
          this.resetUpdatedInstance(actionButton.instance);
        break;
      }

      case "upload": {
        this.commitInstance(actionButton.instance);
        break;
      }
      default: {
        console.error("Unknown action: ", actionButton);
        break;
      }
    }
  }

  private commitInstance(instance: Instance) {
    // instances in different list should have different call
    if (this.deletedInstances.includes(instance)) {
      this.deletionService.processDeletion([instance]);
    }

    else if (this.updatedInstances.includes(instance)) {
      this.openCommitWaitDialog('Committing Updated Instance', 'Please wait while the selected updated instance is committed.');
      this.dataService.commit(instance).pipe(
        finalize(() => this.closeCommitWaitDialog())
      ).subscribe({
        next: rtn => {
          this.instanceUtilities.processCommit(instance, rtn, this.dataService);
          this.commitResultDialogService.openDialog(this.instanceUtilities.buildCommitSummaryResults(instance, rtn));
        },
        error: error => {
          // A 409 "updated elsewhere" means the database copy was committed after this one was
          // staged, and every retry will be rejected the same way. Open the database comparison
          // straight away, where modified / modifiedList can be unlocked and reset, instead of
          // leaving the curator with only Undo (which loses their edits).
          if (isInstanceChangedError(error))
            this.showOutOfSync(instance, COMMIT_REFUSED_REASON);
        }
      });
    }
    else if (this.newInstances.includes(instance)) {
      this.openCommitWaitDialog('Committing New Instance', 'Please wait while the selected new instance is committed.');
      // Run the pre-commit duplication check for new instances (see shouldCheckForMatches).
      if (!this.dataService.shouldCheckForMatches(instance)) {
        this.doCommitInstance(instance).pipe(
          finalize(() => this.closeCommitWaitDialog())
        ).subscribe();
        return;
      }
      this.dataService.matchInstances(instance).pipe(
        concatMap(matches => {
          if (matches && matches.length > 0) {
            // Close the "please wait" spinner before showing the interactive matches
            // dialog. Otherwise the wait dialog (opened with disableClose + backdrop)
            // stays stacked underneath, which blocks interactions in the matches dialog.
            this.closeCommitWaitDialog();
            return this.matchedInstancesDialogService.openDialog({
              title: 'Matches Found',
              groups: [{ newInstance: instance, matches }]
            }).afterClosed().pipe(
              concatMap(resolutions => this.matchResolutionService.resolve(resolutions)),
              concatMap(toCommit => {
                if (toCommit.some(inst => inst.dbId === instance.dbId)) {
                  this.openCommitWaitDialog('Committing New Instance', 'Please wait while the selected new instance is committed.');
                  return this.doCommitInstance(instance);
                }
                return EMPTY;
              })
            );
          }
          return this.doCommitInstance(instance);
        }),
        finalize(() => this.closeCommitWaitDialog())
      ).subscribe();
    }
  }

  private doCommitInstance(instance: Instance) {
    return this.dataService.commit(instance).pipe(
      tap(rtn => {
        this.instanceUtilities.processCommit(instance, rtn, this.dataService);
        this.commitResultDialogService.openDialog(this.instanceUtilities.buildCommitSummaryResults(instance, rtn));
      })
    );
  }

  commitUpdatedInstances() {
    if (!this.selectedUpdatedInstances || this.selectedUpdatedInstances.length === 0) return;

    this.openCommitWaitDialog(
      'Committing Updated Instances',
      'Please wait while selected updated instances are committed.'
    );

    const instancesToCommit = [...this.selectedUpdatedInstances];
    const failures: { instance: Instance; error: any }[] = [];

    // Commit sequentially (one at a time) rather than in parallel. Each commit
    // mutates shared state (the id2instance cache and NgRx store dbId remapping
    // in processCommit), so concurrent commits race and leave the store out of
    // sync with the backend. concatMap guarantees each commit fully completes
    // before the next one starts. See commitNewInstances for the same pattern.
    from(instancesToCommit).pipe(
      concatMap(instance =>
        this.dataService.commit(instance).pipe(
          tap(rtn => this.instanceUtilities.processCommit(instance, rtn, this.dataService)),
          map(rtn => this.instanceUtilities.buildCommitSummaryResults(instance, rtn)),
          // Don't let one failed commit silently abort the rest of the batch.
          // Record the failure, surface it, and keep committing the others.
          catchError(error => {
            console.error('Failed to commit updated instance', instance?.dbId, instance?.displayName, error);
            failures.push({ instance, error });
            return of([] as CommitResult[]);
          })
        )
      ),
      toArray(),
      finalize(() => this.closeCommitWaitDialog())
    ).subscribe(resultGroups => {
      const results: CommitResult[] = resultGroups.flat();
      if (results.length > 0)
        this.commitResultDialogService.openDialog(results);
      if (failures.length > 0) {
        const failed = failures.map(f => `#${f.instance?.dbId} ${f.instance?.displayName ?? ''}`).join(', ');
        console.error(`[commitUpdatedInstances] ${failures.length} instance(s) failed to commit:`, failed, failures);
        const changedElsewhere = failures.filter(f => isInstanceChangedError(f.error)).length;
        const syncHint = changedElsewhere > 0
          ? `\n\n${changedElsewhere} of them changed in the database after you edited them. ` +
            'Compare each of them with the database copy (the compare button on its row), unlock modified and ' +
            'modifiedList there and reset them to the db value, then commit again.'
          : '';
        window.alert(`${failures.length} instance(s) failed to commit and were NOT saved:\n${failed}${syncHint}\n\nSee the console for details.`);
      }
      this.selectedUpdatedInstances = [];
      this.showCheck = false;
      this.instanceUtilities.clearSelectedInstances(SelectedInstancesList.updatedInstanceList);
    });
  }

  handleDeletion() {
    this.deletionService.processDeletion(this.selectedDeletedInstances);
    this.selectedDeletedInstances = [];
    this.showCheck = false;
    this.instanceUtilities.clearSelectedInstances(SelectedInstancesList.deletedInstanceList);
  }

  // clearSelectedPathwayDiagramObjects() {
  //   this.selectedPathwayDiagramObjects = [];
  // }

  // isPathwayDiagramObjectSelected(item: PathwayDiagramObject): boolean {
  //   return this.selectedPathwayDiagramObjects.some(selected => selected.pathwayDiagramDbId === item.pathwayDiagramDbId);
  // }

  // togglePathwayDiagramObjectSelection(item: PathwayDiagramObject, selected: boolean) {
  //   if (selected) {
  //     if (!this.isPathwayDiagramObjectSelected(item))
  //       this.selectedPathwayDiagramObjects.push(item);
  //     return;
  //   }
  //   this.selectedPathwayDiagramObjects = this.selectedPathwayDiagramObjects.filter(current => current.pathwayDiagramDbId !== item.pathwayDiagramDbId);
  // }


  ngOnDestroy(): void {
    for (let subscription of this.subscriptions)
      subscription.unsubscribe();
  }

  /**
* Save a single object via the REST API.
* Backend may persist related objects and return all saved ones.
*/
  private saveOne(inst: Instance): Observable<Instance[]> {
    return this.dataService.commit(inst).pipe(
      tap(rtn => {
        this.instanceUtilities.processCommit(inst, rtn, this.dataService);
      }),
      map(saved => Array.isArray(saved) ? saved : [saved])
    );
  }

  /**
* Save the selected new instances via REST API (sequentially).
* Delegates to the shared implementation in InstanceUtilities so this list and
* the schema list view stay in sync.
*/
  commitNewInstances() {
    this.instanceUtilities.commitNewInstances(this.selectedNewInstances, this.dataService, this.matchResolutionService, () => {
      this.selectedNewInstances = [];
      this.showCheck = false;
      this.instanceUtilities.clearSelectedInstances(SelectedInstancesList.newInstanceList);
    });
  }

  private openCommitWaitDialog(title: string, message: string) {
    this.closeCommitWaitDialog();
    this.commitWaitDialogRef = this.dialog.open(CommitWaitDialogComponent, {
      disableClose: true,
      hasBackdrop: true,
      autoFocus: false,
      restoreFocus: false,
      data: { title, message }
    });
  }

  private closeCommitWaitDialog() {
    this.commitWaitDialogRef?.close();
    this.commitWaitDialogRef = undefined;
  }

  private resetDeletedInstance(instance: Instance) {
    this.store.dispatch(DeleteInstanceActions.remove_deleted_instance(instance));
    this.store.dispatch(DeleteInstanceActions.reset_deleted_instance(instance));
    // Check if this is an updated instance or new instance: need to add them back.
    if (instance.dbId < 0) // In the current iteration, new intance will be deleted without being staged. Therefore,
      // this will not be called at all. Keeping it for completeness.
      this.store.dispatch(NewInstanceActions.register_new_instance(this.instanceUtilities.makeShell(instance)));
    else if (instance.modifiedAttributes && instance.modifiedAttributes.length > 0)
      this.store.dispatch(UpdateInstanceActions.register_updated_instance(this.instanceUtilities.makeShell(instance)));
  }

  /**
   * Open the database comparison for a staged updated instance after a commit was refused with
   * 409 "Instance has been updated elsewhere" (see DatabaseSyncService). Raise the request, then
   * open the comparison; the instance view takes the request once the comparison has loaded and
   * shows why above its out-of-sync note. The fix is made there: unlock modified / modifiedList
   * and reset them to the db value.
   */
  showOutOfSync(instance: Instance, reason?: string) {
    this.databaseSyncService.requestComparison(instance.dbId, reason);
    this.compareWithDB(instance);
  }

  private resetUpdatedInstance(instance: Instance) {
    this.dataService.fetchInstance(instance.dbId).subscribe(inst => {
      this.store.dispatch(UpdateInstanceActions.reset_updated_instance({
        modifiedAttributes: inst.modifiedAttributes,
        instance: inst
      }));
    });
  }

  resetSelectedUpdatedInstances() {
    for (let instance of this.selectedUpdatedInstances) {
      this.resetUpdatedInstance(instance);
    }
    this.selectedUpdatedInstances = [];
    this.showCheck = false;
  }

  resetSelectedDeletedInstances() {
    for (let instance of this.selectedDeletedInstances) {
      this.resetDeletedInstance(instance);
    }
    this.selectedDeletedInstances = [];
    this.showCheck = false;
  }

  resetSelectedNewInstances() {
    for (let instance of this.selectedNewInstances) {
      this.store.dispatch(NewInstanceActions.remove_new_instance(this.instanceUtilities.makeShell(instance)));
      this.store.dispatch(DeleteInstanceActions.commit_deleted_instance(this.instanceUtilities.makeShell(instance)));
    }
    this.selectedNewInstances = [];
    this.showCheck = false;
  }

  close() {
    this.closeAction.emit();
  }

  navigateUrl(instance: Instance) {
    if (this.blockRoute) {
      // blockRoute is only set in the event view. Open the instance in the event view:
      // for event instances (pathways/reactions) route to their diagram; for everything
      // else just load it in the event view's instance panel.
      if (this.dataService.isEventClass(instance.schemaClassName))
        this.router.navigate(["/event_view/instance/" + instance.dbId]);
      else
        this.instanceUtilities.setLastClickedDbId(instance.dbId);
      return;
    }
    if (!this.isSelection)
      this.router.navigate(["/schema_view/instance/" + instance.dbId.toString()]);
  }

  onUpdatedSelectionChange(selectedInstances: Instance[]) {
    this.selectedUpdatedInstances = selectedInstances;
  }

  toggleSelectAll(selectAll: boolean) {
    this.showCheck = selectAll;
    if (this.showCheck) {
      this.showCheck = true;
    } else {
      this.selectedUpdatedInstances = this.updatedInstances;
      this.selectedUpdatedInstances = [];
      this.showCheck = false;
    }

    // TODO: emit this list back to table 
  }


  isInstanceSelected(listName: string, instance: Instance): boolean {
    return this.instanceUtilities.isInstanceSelected(listName, instance);
  }

  getSelectedInstances() {
    this.instanceUtilities.getSelectedInstances(SelectedInstancesList.updatedInstanceList).subscribe(selectedInstances => {
      this.selectedUpdatedInstances = selectedInstances;
    });
    this.instanceUtilities.getSelectedInstances(SelectedInstancesList.newInstanceList).subscribe(selectedInstances => {
      this.selectedNewInstances = selectedInstances;
    });
    this.instanceUtilities.getSelectedInstances(SelectedInstancesList.deletedInstanceList).subscribe(selectedInstances => {
      this.selectedDeletedInstances = selectedInstances;
    });
  }

  setSelectedInstances(listName: string, data: Instance[]) {
    this.instanceUtilities.addSelectedInstances(listName, data);
  }

  clearSelectedInstances(listName: string) {
    this.instanceUtilities.clearSelectedInstances(listName);
  }

  deleteAllSelectedNewInstances() {
    this.deleteBulkDialogService.openDialog(this.selectedNewInstances).afterClosed().subscribe(confirmed => {
      if (confirmed) {
        this.selectedNewInstances = [];
        this.showCheck = false;
      }
    });
  }

  startResize(event: MouseEvent, dividerIndex: number): void {
    this.resizing = true;
    this.resizeIndex = dividerIndex;
    event.preventDefault();

    const startY = event.clientY;
    const startFlexes = [...this.sectionFlexes];

    const mouseMoveListener = (moveEvent: MouseEvent) => {
      if (!this.resizing) return;

      const deltaY = moveEvent.clientY - startY;
      const threshold = 50; // Minimum height for each section

      // Update flex values based on mouse movement
      if (this.resizeIndex === 0) {
        // Resizing between new and updated sections
        this.sectionFlexes[0] = Math.max(1, startFlexes[0] + deltaY / 50);
        this.sectionFlexes[1] = Math.max(1, startFlexes[1] - deltaY / 50);
      } else if (this.resizeIndex === 1) {
        // Resizing between updated and deleted sections
        this.sectionFlexes[1] = Math.max(1, startFlexes[1] + deltaY / 50);
        this.sectionFlexes[2] = Math.max(1, startFlexes[2] - deltaY / 50);
      }
    };

    const mouseUpListener = () => {
      this.resizing = false;
      document.removeEventListener('mousemove', mouseMoveListener);
      document.removeEventListener('mouseup', mouseUpListener);
    };


    document.addEventListener('mousemove', mouseMoveListener);
    document.addEventListener('mouseup', mouseUpListener);

  }
}