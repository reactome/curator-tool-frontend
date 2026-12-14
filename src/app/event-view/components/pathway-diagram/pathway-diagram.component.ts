/**
 * This component is a wrapper of cr-diagram to provide features for editing the pathway diagram that is displayed
 * in cytoscape.
 */
import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, EventEmitter, HostListener, inject, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { DiagramComponent } from 'ngx-reactome-diagram';
import { combineLatest, filter, map, Observable, Subscription, take } from 'rxjs';
import { EditorActionsComponent, ElementType } from './editor-actions/editor-actions.component';
import { DiagramToolbarComponent } from './diagram-toolbar/diagram-toolbar.component';
import { DiagramNavigatorComponent } from './diagram-navigator/diagram-navigator.component';
import { PathwayDiagramUtilService } from './utils/pathway-diagram-utils';
import { ReactomeEvent } from 'ngx-reactome-cytoscape-style';
import { Position } from 'ngx-reactome-diagram/lib/model/diagram.model';
import { REACTION_TYPES } from 'src/app/core/models/reactome-schema.model';
import { createAlias, getModificationNodes, getSelectionWithoutModifications, hasAliasableEnd, isAliasable, moveLinkToAlias } from './utils/node-alias';
import { EDGE_POINT_CLASS, LABEL_CLASS, Instance, DiagramLock } from 'src/app/core/models/reactome-instance.model';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { InfoDialogComponent } from 'src/app/shared/components/info-dialog/info-dialog.component';
import { CommitWaitDialogComponent } from 'src/app/shared/components/commit-wait-dialog/commit-wait-dialog.component';
import { AuthenticateService } from 'src/app/core/services/authenticate.service';
import { InstanceUtilities } from 'src/app/core/services/instance.service';
import { Store } from '@ngrx/store';
import { DiagramEditorService, EditingDiagramStoragePayload } from './utils/diagram-editor.service';
import { PathwayDiagramContentValidator } from './utils/diagram-content-validator.service';
import { QAReportDialogService } from 'src/app/instance/components/qa-report-dialog/qa-report-dialog.service';
import { defaultPerson, deleteInstances, newInstances, updatedInstances } from 'src/app/instance/state/instance.selectors';
import { NewInstanceActions } from 'src/app/instance/state/instance.actions';
import { UnsavedUploadDialogComponent } from 'src/app/shared/components/unsaved-upload-dialog/unsaved-upload-dialog.component';
import { MatSnackBar } from '@angular/material/snack-bar';
import { applyAgentMoves, autoLayoutDiagram, AutoLayoutScope, describeForLayoutAgent } from './utils/diagram-auto-layout';
import { AiLayoutDialogComponent, AiLayoutDialogData, AiLayoutDialogResult } from './ai-layout-dialog/ai-layout-dialog.component';

@Component({
  selector: 'app-pathway-diagram',
  standalone: true,
  imports: [DiagramComponent, CommonModule, EditorActionsComponent, DiagramToolbarComponent, DiagramNavigatorComponent, MatIconModule],
  templateUrl: './pathway-diagram.component.html',
  styleUrl: './pathway-diagram.component.scss',
  providers: [PathwayDiagramUtilService]
})
export class PathwayDiagramComponent implements AfterViewInit, OnInit, OnDestroy {
  private readonly pendingDiagramDraftSessionKey = 'pendingPathwayDiagramDraft';
  private readonly backupIntervalMs = 60 * 1000;
  private readonly thumbnailRefreshDelayMs = 400;
  private readonly editingSyncIntervalMs = 1 * 1000;
  // Special case to navigate away from the current event
  @Output() goToPathwayEvent = new EventEmitter<number>();
  @Output() openPathwayDiagramEvent = new EventEmitter<any>();
  id$ = this.route.params.pipe(
    map(params => params['id']),
    filter(id => id !== undefined)
  )
  // pathway id for the displayed diagram
  // Note: This is not the id for the PathwayDiagram instance.
  pathwayId: string = ""; // Use empty string to make the diagram service happy
  // keep the select id in queryParam
  select: string = "";
  // PathwayDiagram id for editing
  pathwayDiagramId: string = "";
  
  @ViewChild('diagramComponent')
  diagram!: DiagramComponent;

  // Thumbnail and navigation wheel overlaid on the diagram.
  @ViewChild('navigator')
  navigator?: DiagramNavigatorComponent;

  // Try to control the popup menu
  showMenu: boolean = false;
  menuPositionX: string = "0px";
  menuPositionY: string = "0px";
  // A little bit buffer between the mouse point and the menu position
  MENU_POSITION_BUFFER = 5;

  // The current node or edge under the mouse
  elementUnderMouse: any;
  elementTypeForPopup: ElementType = ElementType.CYTOSCAPE; // Default always
  // Tracking the editing status
  isEditing: boolean = false;
  // A flag to track if there is any editing. Anything just edited
  isEdited: boolean = false;
  // Flag is the edge under the mouse is edtiable
  // If the element under the mouse is not an edge, this flag should be false
  isEdgeEditable: boolean = false;
  // Flag for adding a flowline between a PE node and a ProcessNode (for pathway)
  isFlowLineAddable: boolean = false;
  // flag is the clicked pathway is deletable
  isPathwayDeletable: boolean = false;
  // flag is the clicked PE node has no edges connected to it and can be deleted
  isNodeDeletable: boolean = false;
  // Id of the node copied by the "Copy" action, to be pasted as an alias. An id, not the node, since undo/redo
  // rebuilds the network.
  private copiedNodeId: string | undefined = undefined;
  // Flag if a copied node can be pasted as an alias where the menu was opened
  isAliasPastable: boolean = false;
  // Flag if the link under the mouse can be moved to the selected node, an alias of one of its ends
  isLinkMovable: boolean = false;
  // Where the popup menu was opened, in model coordinates: an alias is pasted there
  private popupPosition: Position = { x: 0, y: 0 };
  // The last position of each node being dragged, keyed by node id, so the drag handler can tell how far
  // that node moved since the previous drag tick and move what follows it (the other compartment layer,
  // compartment labels, modifications, the compartment under a resize widget) by the same amount.
  // This used to be a single position shared by all dragged nodes, seeded with the node under the mouse.
  // cytoscape fires 'drag' once per dragged node per mouse move, so when a multi-selection containing a
  // compartment layer was dragged, that layer's delta was measured against whichever node the handler had
  // seen last. The other layer was moved by the distance between the two nodes on every tick; the error fed
  // back into the next tick and threw the compartment millions of pixels away, out of reach even when
  // zoomed out. Inserting a compartment leaves both of its layers selected, so shift-clicking more objects
  // and dragging them was enough to trigger it.
  private dragPositions = new Map<string, Position>();
  // Track a list of nodes that are under resizing
  resizingNodes: any[] = [];
  // When true, compartments cannot be moved, resized, or deleted during editing so that
  // other nodes can be rearranged without disturbing them. Kept across reloads.
  isCompartmentFixed: boolean = false;
  // Tracking the last viewport for restoring after reloading
  private storedViewport: { zoom: number, pan: { x: number, y: number } } | null = null;
  private lastLoadedNetworkId: string = '';
  // To show information
  readonly dialog = inject(MatDialog);
  private commitWaitDialogRef?: MatDialogRef<CommitWaitDialogComponent>;
  private isUploadInProgress: boolean = false;
  private isBackgroundBackupInProgress: boolean = false;
  private backupIntervalHandle: ReturnType<typeof setInterval> | undefined;
  private editingSyncIntervalHandle: ReturnType<typeof setInterval> | undefined;
  private lastBackupAtMs: number = 0;
  private localEditVersion: number = 0;
  private lastSyncedLocalEditVersion: number = 0;
  private editingSyncSubscription?: Subscription;
  private lockSyncSubscription?: Subscription;
  isLockAcquiring: boolean = false;
  // To show the label for the diagram displayed
  diagramLabel: string = 'Pathway Diagram';
  // Undo/redo history: each entry is a snapshot of the cytoscape network elements
  // (same shape as generateNetworkJson().elements) taken right before a mutating action.
  private undoStack: any[] = [];
  private redoStack: any[] = [];
  private readonly maxUndoStackSize = 25;
  // Number of currently selected nodes that are eligible for the "Align Centers" actions.
  private alignableSelectionCount: number = 0;
  // Number of currently selected elements, modifications left out (they are selected with their entity),
  // for enabling "Auto Layout Selection".
  private selectionCount: number = 0;
  private readonly snackBar = inject(MatSnackBar);

  constructor(private route: ActivatedRoute,
    private router: Router,
    private store: Store,
    private diagramUtils: PathwayDiagramUtilService,
    private authService: AuthenticateService,
    private instUtil: InstanceUtilities,
    private diagramEditorService: DiagramEditorService,
    private contentValidator: PathwayDiagramContentValidator,
    private qaReportDialogService: QAReportDialogService
  ) {
  }

  ngOnInit() {
    this.instUtil.resetInst$.subscribe((data) => {
      this.diagramUtils.handleInstanceReset(data, this);
    });
    this.instUtil.lastUpdatedInstance$.subscribe(data => {
      this.diagramUtils.handleInstanceEdit(data.attribute, data.instance, this);
    });

    this.lockSyncSubscription = this.diagramEditorService.observeDiagramLocks().subscribe(() => {
      this.syncIsEditedFromCurrentLockState();
    });

    this.editingSyncSubscription = this.diagramEditorService.observeEditingDiagramUpdates().subscribe((payload: EditingDiagramStoragePayload) => {
      this.reloadFromEditingDiagramStorage(payload);
    });
  }

  ngAfterViewInit(): void {
    this.route.params.subscribe(params => {
      console.debug('Route params before loading in pathway-dagiram: ', params);
      const queryParams = this.route.snapshot.queryParams;
      console.debug('Query params before loading in pathway-diagram: ', queryParams);
      const id = params['id'];
      // Do nothing if nothing is loaded
      if (!id || id === '0') return;
      const loadNewDiagram = () => {
        this.pathwayId = id;
        this.diagram.diagramId = this.pathwayId;
        this.select = queryParams['select'] ?? '';
        // Always not in the editing mode when loading via URL
        this.isEditing = false;
        this.isEdited = false;
        this.loadPathwayDiagram();
        this.pathwayDiagramId = ''; // reset any previous PathwayDiagram id
        // this.restorePendingDiagramDraft();
      };
      const isSwitchingDiagram = this.pathwayId.length > 0 && this.pathwayId !== id;
      if (isSwitchingDiagram) {
        this.backupEditsThenProceed(loadNewDiagram);
        return;
      }
      loadNewDiagram();
    });
    // Do any post processing after the network is displayed.
    // Use this method to avoid threading issue and any arbitray delay.
    this.diagram.cytoscapeContainer!.nativeElement.addEventListener('network_displayed', () => {
      this.initDiagram();
      // Need to do selection here
      this.selectObjectsInDiagram(this.select);
    })
    // The following works and may provide some flexibility. However,
    // this may bring us some headace to handle the two subscriptions
    // for both pathParams and queryParams. It may not be reliable
    // to figure out the sequence of these two subscriptions. Therefore,
    // we will handle the event click directly to synchronize selection.
    // Handle the selection when in the same diagram.
    // Ideally this should be handled inside the diagram widget.
    // Turn both on and pay attention to any side effects
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      // Handle query params change here
      const queryParams = this.route.snapshot.queryParams;
      const params = this.route.snapshot.params;
      if (this.pathwayId !== params['id'])
        return;
      const currentSelected = queryParams['select'];
      this.select = currentSelected;
      this.selectObjectsInDiagram(currentSelected);
    });

    if (!this.backupIntervalHandle) {
      this.backupIntervalHandle = setInterval(() => {
        this.backupEditedDiagram('periodic autosave');
      }, this.backupIntervalMs);
    }

    if (!this.editingSyncIntervalHandle) {
      this.editingSyncIntervalHandle = setInterval(() => {
        this.syncEditingDiagramToLocalStorage();
      }, this.editingSyncIntervalMs);
    }
  }

  ngOnDestroy(): void {
    this.backupEditedDiagram('component destroy/logout');
    if (this.backupIntervalHandle) {
      clearInterval(this.backupIntervalHandle);
      this.backupIntervalHandle = undefined;
    }
    if (this.editingSyncIntervalHandle) {
      clearInterval(this.editingSyncIntervalHandle);
      this.editingSyncIntervalHandle = undefined;
    }
    this.editingSyncSubscription?.unsubscribe();
    this.editingSyncSubscription = undefined;
    this.lockSyncSubscription?.unsubscribe();
    this.lockSyncSubscription = undefined;
    // Keep lock until the user explicitly unlocks from the UI.
  }

  @HostListener('window:beforeunload')
  handleBeforeUnload() {
    this.backupEditedDiagram('browser unload/reload');
  }

  @HostListener('document:keydown', ['$event'])
  handleUndoRedoKeydown(event: KeyboardEvent) {
    if (!this.isEditing)
      return;
    const isModifierPressed = event.ctrlKey || event.metaKey;
    if (!isModifierPressed || event.key.toLowerCase() !== 'z' && event.key.toLowerCase() !== 'y')
      return;
    const targetTagName = (event.target as HTMLElement)?.tagName;
    if (targetTagName === 'INPUT' || targetTagName === 'TEXTAREA')
      return;

    if (event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.redo();
    } else if (event.shiftKey) {
      event.preventDefault();
      this.redo();
    } else {
      event.preventDefault();
      this.undo();
    }
  }

  get isDiagramLocked(): boolean {
    return !!this.diagramEditorService.getCachedDiagramLock(this.pathwayDiagramId);
  }

  get isLockOwnedByMe(): boolean {
    return this.diagramEditorService.isDiagramLockedByMe(this.pathwayDiagramId);
  }

 // TODO: remove the "reason" parameter and just call this method "backupEditedDiagram" since it will be used for all backup scenarios including periodic autosave, navigate to another diagram, and component destroy/logout.
  private backupEditedDiagram(reason: string): void {
    if (this.isBackgroundBackupInProgress)
      return;
    if (!this.isEdited)
      return;

    if (!this.pathwayDiagramId || this.pathwayDiagramId.length === 0)
      return;

    if (!this.diagram?.cy)
      return;

    if (!this.diagramEditorService.shouldRunPeriodicBackup(reason, this.lastBackupAtMs, this.backupIntervalMs))
      return;

    const networkJson = this.generateNetworkJson();
    this.isBackgroundBackupInProgress = true;
    this.diagramEditorService.backupCyNetwork(this.pathwayDiagramId, networkJson).pipe(take(1)).subscribe({
      next: () => {
        this.lastBackupAtMs = Date.now();
        this.isBackgroundBackupInProgress = false;
      },
      error: () => {
        this.isBackgroundBackupInProgress = false;
      }
    });
  }

  private syncIsEditedFromCurrentLockState(): void {
    const candidate = this.pathwayDiagramId && this.pathwayDiagramId.length > 0
      ? this.pathwayDiagramId
      : this.diagram?.diagramId;
    const diagramDbId = Number(candidate);
    if (!Number.isFinite(diagramDbId) || diagramDbId <= 0)
      return;

    // The diagram we're actively editing had its lock released somewhere other than this
    // component's own Unlock/unlockDiagram() button -- most notably the status panel's lock
    // list, which can unlock any diagram directly without it being open here at all. Editing
    // must stop the moment that happens, regardless of isEdited: the curator no longer holds
    // the lock, so continuing to allow interactive edits here would be editing without one.
    // This has to run before the isEdited early-return below, which exists for a different,
    // narrower purpose and must not suppress this check.
    if (this.isEditing && !this.diagramEditorService.isDiagramLockedByMe(diagramDbId)) {
      // Also resets isEdited and reloads the canonical diagram (see
      // disableEditingAndReloadCanonical's doc comment). Resetting isEdited in particular stops
      // the periodic background backup (backupEditedDiagram(), gated on isEdited, not isEditing)
      // from continuing to fire against a diagram this session no longer holds the lock for --
      // which the server rejects, surfacing as a repeating backupCyNetwork failure every
      // backupIntervalMs.
      this.disableEditingAndReloadCanonical();
      return;
    }

    // If we already know locally that the diagram has been edited (e.g. a live edit,
    // or Validate Diagram's Auto-Fix), don't let a lock-state broadcast override that.
    // The server's hasBackupDiagram flag only updates once the periodic backup runs
    // (up to backupIntervalMs later), so a broadcast arriving in that window would
    // otherwise silently reset isEdited back to false right after a fresh edit, even
    // though the diagram genuinely has unsaved local changes.
    if (this.isEdited)
      return;
    const lockInfo = this.diagramEditorService.getCachedDiagramLock(diagramDbId);
    this.applyLockStateForIsEdited(lockInfo);
  }

  private syncEditingDiagramToLocalStorage(): void {
    if (!this.isEdited)
      return;
    if (!this.diagram?.cy)
      return;
    if (this.localEditVersion <= this.lastSyncedLocalEditVersion)
      return;

    const activeDiagramDbId = this.getActiveDiagramDbIdForEditingSync();
    if (!activeDiagramDbId)
      return;

    const networkJsonText = JSON.stringify(this.generateNetworkJson());
    this.diagramEditorService.syncEditingDiagramToLocalStorage(activeDiagramDbId, networkJsonText);
    this.lastSyncedLocalEditVersion = this.localEditVersion;
  }

  private reloadFromEditingDiagramStorage(payload: EditingDiagramStoragePayload): void {
    if (!this.diagram?.cy)
      return;

    const activeDiagramDbId = this.getActiveDiagramDbIdForEditingSync();
    if (!activeDiagramDbId || payload.diagramDbId !== activeDiagramDbId)
      return;

    try {
      const networkJson = JSON.parse(payload.networkJsonText);
      if (!networkJson?.elements)
        return;
      this.clearUndoHistory();
      this.diagram.displayNetwork(networkJson.elements);
      this.isEdited = true;
    }
    catch {
      // Ignore malformed localStorage payload.
    }
  }

  private getActiveDiagramDbIdForEditingSync(): number | null {
    if (!this.isEditing)
      return null;

    const candidate = this.pathwayDiagramId && this.pathwayDiagramId.length > 0
      ? this.pathwayDiagramId
      : this.diagram?.diagramId;
    const diagramDbId = Number(candidate);
    if (!Number.isFinite(diagramDbId) || diagramDbId <= 0)
      return null;
    return diagramDbId;
  }

  private promptUploadBeforeDiscard(action: string, proceed: () => void) {
    if (!this.isEdited) {
      proceed();
      return;
    }
    const dialogRef = this.dialog.open(UnsavedUploadDialogComponent, {
      data: {
        title: 'Unsaved Changes',
        message: `This diagram has unsaved changes. Upload before ${action}?`
      },
      disableClose: true
    });
    dialogRef.afterClosed().pipe(take(1)).subscribe((shouldUpload: boolean | null) => {
      if (shouldUpload === true)
        this.uploadDiagram(false, proceed); // Apply when unlocking a diagram.
      else if (shouldUpload === false)
        proceed();
    });
  }

  /**
   * Backs up any unsaved edits to the server (same mechanism as the periodic autosave) before
   * proceeding, if there are any -- used wherever we're about to leave the current in-editing
   * view (switching diagrams, disabling editing) so re-entering editing later can restore the
   * work via resolveEditingLoadPlan()'s hasBackupDiagram check, without forcing the curator to
   * actually commit/upload first.
   */
  private backupEditsThenProceed(proceed: () => void): void {
    if (!this.isEdited || !this.pathwayDiagramId || !this.diagram?.cy) {
      proceed();
      return;
    }

    if (this.isBackgroundBackupInProgress) {
      proceed();
      return;
    }

    const networkJson = this.generateNetworkJson();
    this.isBackgroundBackupInProgress = true;
    this.diagramEditorService.backupCyNetwork(this.pathwayDiagramId, networkJson).pipe(take(1)).subscribe({
      next: () => {
        this.lastBackupAtMs = Date.now();
        this.isBackgroundBackupInProgress = false;
        proceed();
      },
      error: () => {
        this.isBackgroundBackupInProgress = false;
        proceed();
      }
    });
  }

  private storeViewport() {
    if (this.diagram.cy) {
      this.storedViewport = {
        zoom: this.diagram.cy.zoom(),
        pan: this.diagram.cy.pan()
      };
      console.debug('Stored viewport:', this.storedViewport);
    }
  }

  private loadPathwayDiagram() {
    this.storeViewport();
    const currentUsername = this.getCurrentUsername();
    const requestedDiagramDbId = Number(this.diagram.diagramId);
    const cachedLockInfo = this.diagramEditorService.getCachedDiagramLock(requestedDiagramDbId);
    this.applyLockStateForIsEdited(cachedLockInfo);

    this.diagramUtils.clearSelection(this.diagram);
    this.diagramEditorService.resolvePrimaryLoadPlan(requestedDiagramDbId).pipe(take(1)).subscribe({
      next: (plan) => {
        this.applyDiagramLoadPlan(`${requestedDiagramDbId}`, plan);
      },
      error: () => {
        this.dialog.open(InfoDialogComponent, {
          data: {
            title: 'Error',
            message: 'Failed to load diagram. The diagram may not exist or is invalid.'
          }
        });
      }
    });
  }

  private applyDiagramLoadPlan(diagramId: string, plan: { mode: 'cy'; elements: any } | { mode: 'diagram' } | { mode: 'empty' }): void {
    this.clearUndoHistory();
    this.diagram.diagramId = diagramId;
    if (plan.mode === 'cy') {
      this.diagram.displayNetwork(plan.elements);
      this.setDiagramLabel();
      return;
    }
    if (plan.mode === 'diagram') {
      try {
        this.diagram.loadDiagram();
        this.setDiagramLabel();
      }
      catch (error) {
        console.error('Error loading pathway diagram JSON:', error);
        this.dialog.open(InfoDialogComponent, {
          data: {
            title: 'Error',
            message: 'Failed to load diagram. The diagram may not exist or is invalid.'
          }
        });
      }
      return;
    }
    this.createEmptyDiagram(parseInt(diagramId));
    this.setDiagramLabel();
  }

  private setDiagramLabel() {
    this.diagramUtils.getDataService().fetchInstance(parseInt(this.diagram.diagramId)).subscribe((instance: Instance) => {
      if (instance) {
        this.diagramLabel = `${instance.schemaClassName}: ${instance.displayName}` || 'Pathway Diagram';
      }
    });
  }

  /**
   * When a diagram is switched to the editing mode, its PathwayDiagram JSON diagram will be used for editing.
   * If the diagram is not shared (i.e. there is only one representedPathway in the PathwayDiagram instance), the PathwayDiagram
   * and Pathway itself should have the same JSON text. Using either JSON text should be fine. As the matter of the fact, the 
   * backend uses symbolic link to point to the same JSON text for both instances. However, if the diagram is shared by multiple pathways 
   * (one normal and other disease Pathways), the PathwayDiagram JSON text may be different from the Pathway JSON text. Disabling editing
   * will still use the editing JSON text, which is PathwayDiagram, for display to keep the users at the same view. The user has to 
   * upload the edited pathway diagram to the JSON text for the Pathway instance, which is post-processed at the server side for 
   * overlaying etc.
   */
  /**
   * The actual, synchronous cytoscape-level work of turning editing off: stop nodes/edges from
   * being draggable, clear resize widgets, and flip isEditing. Split out from disableEditing()
   * so callers that have already resolved what to do with any unsaved changes through their own
   * gate (unlockDiagram(), via its own promptUploadBeforeDiscard()) can apply it directly and
   * immediately, without disableEditing()'s own (asynchronous) backup step running redundantly
   * and racing whatever the caller does next.
   */
  private applyDisabledEditingState(): void {
    this.diagramUtils.disableEditing(this.diagram);
    // Sweep for all resize widgets rather than relying solely on resizingNodes bookkeeping,
    // which can miss widgets left over from a stale load/backup or an undo/redo restore.
    this.diagramUtils.disableAllResizing(this.diagram);
    this.resizingNodes.length = 0; // reset to empty
    this.isEditing = false;
  }

  /**
   * Used wherever editing stops because the lock is gone -- this session explicitly unlocked
   * (unlockDiagram()), or another session/tab took it over (the external-lock-loss branch of
   * syncIsEditedFromCurrentLockState()). Unlike the curator's own Disable Editing toggle, which
   * deliberately keeps showing the in-progress edit (it's backed up and resumable the moment
   * editing is re-enabled), losing the lock means there is no guarantee of that: someone else
   * may already hold the lock and be editing their own version. So rather than leave an orphaned
   * local edit on screen, this pulls the display back to the current canonical/published
   * diagram, the same one a curator would see just viewing it without ever having edited.
   */
  private disableEditingAndReloadCanonical(): void {
    this.applyDisabledEditingState();
    this.isEdited = false;
    this.loadPathwayDiagram();
  }

  private disableEditing() {
    // Without a backup, disabling editing with unsaved changes would lose them: re-enabling
    // editing re-acquires the lock and rebuilds the network from resolveEditingLoadPlan(),
    // which loads the stale canonical diagram (not the in-memory edits) whenever the server
    // has no backup yet. Backing up first (rather than prompting to upload, like
    // unlockDiagram() does) means disabling editing needs no confirmation at all -- it's meant
    // to be a quick, reversible way to see how the diagram looks without the editing chrome,
    // toggled back and forth freely, not a commit point. resolveEditingLoadPlan() picks the
    // backup back up automatically once editing is re-enabled.
    this.backupEditsThenProceed(() => this.applyDisabledEditingState());
  }

  private unlockDiagram(): void {
    const lockToRelease = this.diagramEditorService.getCachedDiagramLock(this.pathwayDiagramId);
    const finalizeUnlock = () => {
      // Apply directly and synchronously here, NOT via disableEditing()'s backup-then-proceed
      // wrapper: this is already past unlockDiagram()'s own promptUploadBeforeDiscard() below,
      // which already resolved what to do with any unsaved changes, so a second, asynchronous
      // backup attempt here is redundant at best. At worst (this was the actual bug) it defers
      // actually disabling cytoscape interactivity until after the lock is released a few lines
      // down, leaving the diagram still visibly editable even though isEditing/isEdited already
      // say otherwise. Also reloads the canonical diagram (see disableEditingAndReloadCanonical's
      // doc comment): once unlocked, this session has no guarantee its in-progress edits are
      // preserved anywhere, so the display shouldn't keep showing them as if they still were.
      this.disableEditingAndReloadCanonical();

      if (!lockToRelease)
        return;

      this.diagramEditorService.unlockDiagram(lockToRelease).pipe(take(1)).subscribe({
        next: () => {},
        error: () => {}
      });
    };

    this.promptUploadBeforeDiscard('unlocking this diagram', finalizeUnlock);
  }

  private canEdit(): Observable<boolean> {
    return combineLatest([
      this.store.select(newInstances()).pipe(take(1)),
      this.store.select(updatedInstances()).pipe(take(1)),
      this.store.select(deleteInstances()).pipe(take(1))
    ]).pipe(
      map(([newInsts, updatedInsts, deletedInsts]) => {
        const pendingInstances = [...newInsts, ...updatedInsts, ...deletedInsts];
        const hasBlockingInstances = pendingInstances.some(inst => this.isBlockingClassForPathwayDiagramEdit(inst));
        if (hasBlockingInstances) {
          this.dialog.open(InfoDialogComponent, {
            data: {
              title: 'Information',
              message: 'Commit staged Event, PhysicalEntity, Regulation, CatalystActivity, and PathwayDiagram before editing a pathway diagram.'
            }
          });
          return false;
        }
        return true;
      })
    );
  }

  private isBlockingClassForPathwayDiagramEdit(instance: Instance): boolean {
    const dataService = this.diagramUtils.getDataService();
    const schemaClassName = instance.schemaClassName;
    if (dataService.isEventClass(schemaClassName) ||
      dataService.isPhysicalEntityClass(schemaClassName) ||
      dataService.isRegulationClass(schemaClassName))
      return true;
    if (schemaClassName === 'PathwayDiagram' || schemaClassName === 'CatalystActivity')
      return true;
    return false;
  }

  private showDiagramLockedDialog(lockInfo: DiagramLock | null | undefined) {
    const dialogData = this.diagramEditorService.buildDiagramLockedDialogData(lockInfo);

    this.dialog.open(InfoDialogComponent, {
      data: dialogData
    });
  }

  private onEditingLockAcquired(lockInfo: DiagramLock, diagramId: string): void {
    this.isLockAcquiring = false;
    this.pathwayDiagramId = lockInfo.diagramDbId?.toString() ?? diagramId;
    this.diagram.diagramId = this.pathwayDiagramId;
    this.isEditing = true;
    this.diagramUtils.clearSelection(this.diagram);

    this.diagramEditorService.resolveEditingLoadPlan(this.pathwayDiagramId, lockInfo).pipe(take(1)).subscribe({
      next: (plan) => {
        this.applyDiagramLoadPlan(this.pathwayDiagramId, plan);
        this.applyLockStateForIsEdited(lockInfo);
      },
      error: () => {
        this.applyDiagramLoadPlan(this.pathwayDiagramId, { mode: 'diagram' });
        this.applyLockStateForIsEdited(lockInfo);
      }
    });
  }

  private ensureEditingLockAndLoad(diagramId: string): void {
    this.pathwayDiagramId = diagramId;
    this.diagram.diagramId = diagramId;
    
    const numericDiagramId = Number(diagramId);
    if (!Number.isFinite(numericDiagramId) || numericDiagramId <= 0) {
      this.isLockAcquiring = false;
      return;
    }

    this.isLockAcquiring = true;
    this.diagramEditorService.acquireEditingLock(numericDiagramId).pipe(take(1)).subscribe({
      next: (lockInfo) => {
        this.isLockAcquiring = false;
        if (!this.diagramEditorService.isDiagramLockedByMe(numericDiagramId)) {
          this.showDiagramLockedDialog(lockInfo);
          return;
        }
        if (lockInfo) {
          this.applyLockStateForIsEdited(lockInfo);
          this.onEditingLockAcquired(lockInfo!, diagramId);
          return;
        }
      },
      error: () => {
        this.isLockAcquiring = false;
      }
    });
  }

  private getCurrentUsername(): string {
    return (this.authService.getUser() || '').trim().toLowerCase();
  }

  private applyLockStateForIsEdited(lockInfo: DiagramLock | null | undefined): void {
    if (!lockInfo)
      this.isEdited = false;
    else
      this.isEdited = lockInfo!.hasBackupDiagram ?? false;
  }

  private enableEditing() {
    this.canEdit().pipe(take(1)).subscribe((canEdit: boolean) => {
      if (!canEdit)
        return;

      // Enabling editing rebuilds the cytoscape network from scratch (see applyDiagramLoadPlan),
      // which resets zoom/pan. Capture the current viewport now so restoreViewport() (invoked
      // automatically once the rebuilt network fires 'network_displayed') puts it back.
      this.storeViewport();

      if (this.pathwayDiagramId && this.pathwayDiagramId.length > 0) {
        this.ensureEditingLockAndLoad(this.pathwayDiagramId);
        return;
      }

      this.diagramEditorService.fetchPathwayDiagram(this.pathwayId).pipe(take(1)).subscribe({
        next: (pathwayDiagram: Instance) => {
          if (!pathwayDiagram) {
            this.showNoPathwayDiagramDialog();
            return;
          }
          this.ensureEditingLockAndLoad(pathwayDiagram.dbId.toString());
        },
        error: () => {
          this.showNoPathwayDiagramDialog();
        }
      });
    });
  }

  private showNoPathwayDiagramDialog() {
    this.dialog.open(InfoDialogComponent, {
      data: {
        title: 'Information',
        message: 'No PathwayDiagram instance was found. Create a PathwayDiagram first and commit it before editing.',
        instanceInfo: `Pathway dbId: ${this.pathwayId}`
      }
    });
  }

  /**
   * "Find by dbId": look up an object among those currently displayed in this diagram and,
   * if found, select it and zoom/pan the view to it. Reports why nothing happened (invalid
   * input, or a dbId not on this diagram) rather than silently doing nothing, since a search
   * that appears to do nothing is indistinguishable from one that hasn't run yet.
   */
  findObjectByDbId(rawValue: string) {
    const trimmed = (rawValue ?? '').trim();
    if (!trimmed)
      return;
    const dbId = Number(trimmed);
    if (!Number.isInteger(dbId)) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Find by dbId',
          message: `"${trimmed}" is not a valid dbId.`
        }
      });
      return;
    }
    if (!this.diagramUtils.isDbIdInDiagram(this.diagram, dbId)) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Find by dbId',
          message: `No object with dbId ${dbId} is displayed in this diagram.`
        }
      });
      return;
    }
    // Route through the same ?select= query param the event tree uses to select objects in this
    // diagram, rather than calling selectObjectsInDiagram directly, so this.select and the URL
    // stay in sync with what is actually selected (see the NavigationEnd handling above).
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { select: dbId },
      queryParamsHandling: 'merge'
    });
  }

  /**
   * Select objects in cytoscape.js based on the passed dbId.
   * Note: dbId may be a list of ids separated by ','.
   * @param dbId
   */
  selectObjectsInDiagram(dbId: any) {
    if (dbId) {
      const id = parseInt(dbId);
      // parseInt only reads the first id of a list ("a,b"), so for a list this shortcut would skip
      // selecting the rest whenever the first happened to be selected already. select() does its
      // own same-selection check over the whole list.
      if (!String(dbId).includes(',') && this.diagramUtils.isDbIdSelected(this.diagram, id))
        return;
      this.diagramUtils.select(this.diagram, dbId);
    }
    else {
      this.diagramUtils.clearSelection(this.diagram);
    }
  }

  /**
   * Create an empty diagram for editing.
   * @param pathwayId
   */
  createEmptyDiagram(pathwayId: number) {
    this.clearUndoHistory();
    this.pathwayId = pathwayId.toString();
    this.diagram.diagramId = this.pathwayId;
    this.select = '';

    // this.diagram.resetState(); 
    this.diagramUtils.clearSelection(this.diagram);
    // Show nothing for this diagram
    this.diagram.displayNetwork([]);
  }

  private initDiagram() {
    // Do nothing if nothing is loaded
    if (!this.pathwayId || this.pathwayId.length == 0)
      return;
    this.diagramUtils.diagramService = this.diagram.getDiagramService();
    // A network captured in the editing mode (a backup, an undo snapshot, or one synced from
    // another tab) still has compartment label nodes and edge point nodes, but no HyperEdge
    // tracks them after it is displayed again. Always start from a clean network, so that
    // enableEditing() below expands it the same way as any other diagram, and nothing is
    // left behind for disableEditing() to miss.
    this.diagramUtils.removeEditingArtifacts(this.diagram);
    this.diagramUtils.updateCompartmentZOrder(this.diagram.cy);
    // Subunits drawn inside a complex are not its children, so without this a complex listed
    // after its subunits in the diagram JSON covers them (see entity-z-order.ts).
    this.diagramUtils.updateEntityZOrder(this.diagram.cy);
    // Must run before enableEditing() below, which groups edges into HyperEdges by hyperEdgeId.
    this.diagramUtils.markLoadedFlowLines(this.diagram.cy);
    // Any resizing widgets are transient UI state and must never survive a (re)load - otherwise
    // a compartment can end up stuck showing resize widgets with no reachable "Disable Resizing" action.
    this.diagramUtils.disableAllResizing(this.diagram);
    this.resizingNodes.length = 0;
    // When the diagram is loaded first, disable node dragging to avoid
    // change the coordinates
    this.diagram.cy.nodes().grabify().panify();

    // Force it to use the light mode
    this.diagram.dark.isDark = false;

    // Have to add the following to zoom using mouse scroll.
    this.diagram.cy.zoomingEnabled(true);
    this.diagram.cy.userZoomingEnabled(true);
    this.diagram.cy.panningEnabled(true);
    this.diagram.cy.userPanningEnabled(true);

    // Add the popup trigger to the whole cytoscape and let
    // showCyPopup to figure out what menus should be shown.
    this.diagram.cy.on('cxttapstart', (e: any) => {
      this.showCyPopup(e);
    });
    this.diagram.cy.on('mousedown', (e: any) => {
      if (this.showMenu) {
        this.showMenu = false;
        e.preventDefault();
      }
    });
    this.diagram.cy.on('mouseup', () => {
      this.dragPositions.clear();
    });
    // 'grab' fires on every node that will be dragged (the node under the mouse, or all selected
    // grabbable nodes when that one is selected), before any of them moves: record where each starts.
    this.diagram.cy.on('grab', 'node', (e: any) => {
      const pos = e.target.position();
      this.dragPositions.set(e.target.id(), { x: pos.x, y: pos.y });
    });
    // Capture one undo snapshot per drag gesture (move or resize), not per mousemove tick.
    // 'grabon' fires once, on the node under the mouse; 'grab' fires once per dragged node,
    // which pushed one identical snapshot per selected node, so undoing a multi-node move
    // took as many clicks as there were nodes.
    this.diagram.cy.on('grabon', 'node', () => {
      if (this.isEditing)
        this.pushUndoSnapshot();
    });
    // Compartments and entities are each stacked by which one lies inside which, so restack once
    // one has been moved or resized (a resize widget's 'resizing' node is dragged, not the node itself).
    this.diagram.cy.on('dragfree', 'node', (e: any) => {
      const node = e.target;
      if ((node.hasClass('Compartment') && !node.hasClass(LABEL_CLASS)) || node.hasClass('resizing'))
        this.diagramUtils.updateCompartmentZOrder(this.diagram.cy);
      if ((node.hasClass('PhysicalEntity') && !node.hasClass('Modification')) || node.hasClass('resizing'))
        this.diagramUtils.updateEntityZOrder(this.diagram.cy);
    });
    // Keep the toolbar's "Align Centers" and "Auto Layout Selection" buttons in sync with the current
    // selection. Edges count too: selecting a reaction line lays out its reaction.
    this.diagram.cy.on('select unselect', () => {
      this.updateAlignableSelectionCount();
    });
    // Resize the compartment for resizing nodes
    this.diagram.cy.on('drag', 'node', (e: any) => {
      this.markDiagramEdited();
      let node = e.target;
      // See dragPositions. A node with no recorded start (not expected, since 'grab' precedes 'drag')
      // counts as not having moved, rather than as having moved from (0, 0).
      const current = node.position();
      const previousDragPos: Position = this.dragPositions.get(node.id()) ?? { x: current.x, y: current.y };
      // Recorded after the handling below, which may itself reposition the node (e.g. a resize widget).
      const recordPosition = () => {
        const pos = node.position();
        this.dragPositions.set(node.id(), { x: pos.x, y: pos.y });
      };
      // If a node that had resize enabled is being moved, disable its resize mode
      if (node.hasClass('Compartment') && !node.hasClass(LABEL_CLASS)) {
        this.diagramUtils.disableResizeCompartment(node, this.diagram);
        let idx = this.resizingNodes.indexOf(node);
        if (idx >= 0) this.resizingNodes.splice(idx, 1);
        // Also need to make sure its sibling has no resizing
        // Check sibling
        let { isInner, other } = this.diagramUtils.getSiblingCompartment(node, this.diagram.cy);
        if (other) {
          this.diagramUtils.disableResizeCompartment(other, this.diagram);
          idx = this.resizingNodes.indexOf(other);
          if (idx >= 0) this.resizingNodes.splice(idx, 1);
        }
      }
      else if (this.resizingNodes.includes(node)) {
        this.diagramUtils.disableResizeCompartment(node, this.diagram);
        let idx = this.resizingNodes.indexOf(node);
        if (idx >= 0) this.resizingNodes.splice(idx, 1);
      }

      if (node.hasClass('Modification') && !e.target.hasClass('resizing')) {
        // Modification nodes follow their parent in moveModifications. When dragged by
        // themselves, they can only slide along the parent's boundary.
        this.diagramUtils.snapModificationToParentBoundary(node, this.diagram.cy);
        recordPosition();
        return;
      }
      if (node.hasClass('resizing')) {
        // This may be used for both compartment and PE node
        this.diagramUtils.resizeCompartment(node, e, previousDragPos);
      }
      else if (node.hasClass('Compartment') && !node.hasClass(LABEL_CLASS)) {
        // Handle compartment dragging - move both inner and outer layers together
        this.diagramUtils.moveCompartmentLayers(node, e, previousDragPos);
      }
      else if (node.hasClass('Protein') || node.hasClass('RNA') || node.hasClass('Gene')) {
        // Handle Modification move only for the above three types of nodes.
        this.diagramUtils.moveModifications(node, e, previousDragPos);
      }
      recordPosition();
    });
    // Reset for anything for editing
    this.diagramUtils.id2hyperEdge.clear();
    if (this.isEditing) {
      this.diagramUtils.enableEditing(this.diagram);
      // enableEditing() makes every compartment draggable, and the network may have just
      // been rebuilt (e.g. by undo/redo), so reapply the fixed state.
      if (this.isCompartmentFixed)
        this.diagramUtils.setCompartmentsFixed(this.diagram, true);
    }
    this.restoreViewport();
    // The graph was just (re)created, so any previous selection is gone.
    this.updateAlignableSelectionCount();
    // Point the thumbnail and navigation wheel at the new cytoscape instance.
    this.navigator?.attach(this.diagram.cy, this.diagram.cytoscapeContainer!.nativeElement);
  }

  private restoreViewport() {
    if (this.storedViewport && this.diagram.cy && this.pathwayId === this.lastLoadedNetworkId) {
      this.diagram.cy.viewport({
        zoom: this.storedViewport.zoom,
        pan: this.storedViewport.pan
      });
      console.debug('Restored viewport:', this.storedViewport);
    }
    this.lastLoadedNetworkId = this.pathwayId;
  }

  private showCyPopup(event: any) { // Use any to avoid any compiling error
    this.elementUnderMouse = event.target;

    // Check for multiple selected nodes with reactomeId in editing mode first
    if (this.isEditing && this.diagram?.cy) {
      const selectedNodes = this.diagram.cy.$(':selected').nodes().filter((node: any) => {
        // Use the following to check if it is a reaction node or PE node
        return this.isNodeForAlignment(node);
      });
      if (selectedNodes.length > 1) {
        this.elementTypeForPopup = ElementType.MULTIPLE_NODES;
        // The offset set 5px is important to prevent the native popup menu appear
        this.menuPositionX = (event.renderedPosition.x + this.MENU_POSITION_BUFFER) + "px";
        this.menuPositionY = (event.renderedPosition.y + this.MENU_POSITION_BUFFER) + "px";
        this.showMenu = true;
        return;
      }
    }

    if (this.elementUnderMouse === undefined ||
      this.elementUnderMouse === this.diagram!.cy) { // Should check for instanceof. But not sure how!
      this.elementTypeForPopup = ElementType.CYTOSCAPE; // As the default
    }
    else if (this.elementUnderMouse.isEdge()) {
      if (this.elementUnderMouse.data('edgeType') === 'FlowLine')
        this.elementTypeForPopup = ElementType.FLOWLINE;
      else
        this.elementTypeForPopup = ElementType.EDGE;
    }
    else if (this.elementUnderMouse.isNode()) {
      if (this.elementUnderMouse.hasClass("Compartment"))
        this.elementTypeForPopup = ElementType.COMPARTMENT;
      else if (this.elementUnderMouse.hasClass('PhysicalEntity')) {
        this.elementTypeForPopup = ElementType.PE_Node;
        this.isFlowLineAddable = this.diagramUtils.isFlowLineAddable(this.elementUnderMouse, this);
        this.isNodeDeletable = this.diagramUtils.isNodeDeletable(this.elementUnderMouse);
      }
      // Both process nodes (class "SUB") and encapsulated nodes (class "Interacting") are pathway
      // nodes, so check "Pathway" rather than "SUB" to treat them alike. See isFlowLineAddable,
      // which makes the same distinction.
      else if (this.elementUnderMouse.hasClass("Pathway")) {
        this.elementTypeForPopup = ElementType.PATHWAY_NODE;
        this.isFlowLineAddable = this.diagramUtils.isFlowLineAddable(this.elementUnderMouse, this);
        this.isPathwayDeletable = this.diagramUtils.isPathwayDeletable(this.elementUnderMouse);
      }
      else if (this.elementUnderMouse.hasClass(EDGE_POINT_CLASS))
        this.elementTypeForPopup = ElementType.EDGE_POINT;
      else if (this.elementUnderMouse.data('reactionId'))
        this.elementTypeForPopup = ElementType.REACTION_NODE;
      else {
        this.elementTypeForPopup = ElementType.NODE;
        this.isFlowLineAddable = this.diagramUtils.isFlowLineAddable(this.elementUnderMouse, this);
      }
    }
    else
      this.elementTypeForPopup = ElementType.CYTOSCAPE;
    this.isEdgeEditable = this.diagramUtils.isEdgeEditable(this.elementUnderMouse);
    this.popupPosition = { x: event.position.x, y: event.position.y };
    this.isAliasPastable = this.isEditing && this.getCopiedNode() !== undefined &&
      (this.elementTypeForPopup === ElementType.CYTOSCAPE || this.elementTypeForPopup === ElementType.COMPARTMENT);
    this.isLinkMovable = this.isEditing && hasAliasableEnd(this.elementUnderMouse) && this.getSelectedAlias() !== undefined;
    // The offset set 5px is important to prevent the native popup menu appear
    this.menuPositionX = (event.renderedPosition.x + this.MENU_POSITION_BUFFER) + "px";
    this.menuPositionY = (event.renderedPosition.y + this.MENU_POSITION_BUFFER) + "px";
    this.showMenu = true;
  }

  isNodeResizing() {
    if (!this.elementUnderMouse)
      return false;
    return this.resizingNodes.includes(this.elementUnderMouse);
  }

  isNodeResizable() {
    if (!this.elementUnderMouse)
      return false;
    const elmType = this.elementTypeForPopup;
    // A compartment label is compartment for deletion. But it should not be resized.
    if ((elmType == ElementType.COMPARTMENT && !this.elementUnderMouse.hasClass(LABEL_CLASS) && !this.isCompartmentFixed) ||
      elmType === ElementType.PE_Node ||
      elmType === ElementType.PATHWAY_NODE)
      return true;
    return false;
  }

  private setCompartmentsFixed(fixed: boolean) {
    this.isCompartmentFixed = fixed;
    if (!this.isEditing || !this.diagram?.cy)
      return; // Applied in initDiagram() once editing is enabled
    this.diagramUtils.setCompartmentsFixed(this.diagram, fixed);
    // setCompartmentsFixed() removes the resize widgets of fixed compartments
    if (fixed)
      this.resizingNodes = this.resizingNodes.filter((node: any) => !node.hasClass('Compartment'));
  }

  onAction(action: string) {
    console.debug('Action fired: ' + action);

    switch (action) {
      case 'enableEditing':
        this.enableEditing();
        break;

      case 'disableEditing':
        this.disableEditing();
        break;

      case 'disableEdgeEditing':
        const hyperEdgeId = this.diagramUtils.getHyperEdgeId(this.elementUnderMouse);
        this.diagramUtils.disableReactionEditing(hyperEdgeId, this.diagram);
        break;

      case 'enableEdgeEditing':
        // Cannot name it as hyperEdgeId since it is in the same block as the previous one
        const hyperEdgeId1 = this.diagramUtils.getHyperEdgeId(this.elementUnderMouse);
        this.diagramUtils.enableReactionEditing(hyperEdgeId1, this.diagram);
        break;

      case 'addPoint':
        const mousePosition: Position = {
          x: parseInt(this.menuPositionX) - this.MENU_POSITION_BUFFER,
          y: parseInt(this.menuPositionY) - this.MENU_POSITION_BUFFER
        };
        this.pushUndoSnapshot();
        this.diagramUtils.addPoint(mousePosition, this.elementUnderMouse);
        this.markDiagramEdited();
        break;

      case 'removePoint':
        this.pushUndoSnapshot();
        this.diagramUtils.removePoint(this.elementUnderMouse);
        this.markDiagramEdited();
        break;

      case 'delete':
        this.pushUndoSnapshot();
        this.diagramUtils.deleteHyperEdge(this.elementUnderMouse);
        this.markDiagramEdited();
        break;

      case 'resizeCompartment':
        this.diagramUtils.enableResizeCompartment(this.elementUnderMouse, this.diagram);
        this.resizingNodes.push(this.elementUnderMouse);
        break;

      case 'disableResize':
        this.disableResize();
        break;

      case 'disableAllResizing':
        this.diagramUtils.disableAllResizing(this.diagram);
        this.resizingNodes.length = 0;
        break;

      case 'fixCompartments':
        this.setCompartmentsFixed(true);
        break;

      case 'unfixCompartments':
        this.setCompartmentsFixed(false);
        break;

      case 'toggleDarkMode':
        this.diagram.dark.isDark = !this.diagram.dark.isDark;
        break;

      case 'zoomIn':
        this.zoomBy(1.25);
        break;

      case 'zoomOut':
        this.zoomBy(1 / 1.25);
        break;

      case 'fitToScreen':
        this.fitDiagram();
        break;

      case 'copyNode':
        this.copiedNodeId = this.elementUnderMouse.id();
        break;

      case 'pasteAsAlias':
        this.pasteAsAlias();
        break;

      case 'moveLinkToAlias':
        this.moveLinkToAlias();
        break;

      case 'addFlowLine':
        this.pushUndoSnapshot();
        this.diagramUtils.addFlowLine(this.elementUnderMouse, this);
        this.markDiagramEdited();
        break;

      case 'undo':
        this.undo();
        break;

      case 'redo':
        this.redo();
        break;

      case 'goToPathway':
        const reactomeId = this.elementUnderMouse?.data('reactomeId');
        if (reactomeId) {
          this.promptUploadBeforeDiscard('loading another diagram', () => {
            // this.router.navigate(['/event_view/instance/' + reactomeId]);
            // We will let the event tree to handle the router etc to show the diagram
            this.goToPathwayEvent.emit(reactomeId);
          });
        }
        break;

      case 'deletePathway':
        if (this.resizingNodes.includes(this.elementUnderMouse)) {
          this.disableResize();
        }
        this.pushUndoSnapshot();
        this.diagramUtils.deletePathwayNode(this.elementUnderMouse, this.diagram);
        this.markDiagramEdited();
        break;

      case 'deleteNode':
        if (this.resizingNodes.includes(this.elementUnderMouse)) {
          this.disableResize();
        }
        this.pushUndoSnapshot();
        this.diagramUtils.deleteNode(this.elementUnderMouse, this.diagram);
        this.markDiagramEdited();
        break;

      case 'deleteCompartment':
        if (this.resizingNodes.includes(this.elementUnderMouse)) {
          this.disableResize();
        }
        this.pushUndoSnapshot();
        this.diagramUtils.deleteCompartment(this.elementUnderMouse, this.diagram);
        this.markDiagramEdited();
        break;

      case 'insertCompartment':
        this.pushUndoSnapshot();
        this.diagramUtils.insertCompartment(this.diagram);
        this.markDiagramEdited();
        break;

      case 'upload':
        this.uploadDiagram();
        break;


      case 'reload':
        this.promptUploadBeforeDiscard('reloading this diagram', () => {
          this.diagram.diagramId = this.pathwayId
          // Disable editing first
          this.isEditing = false;
          this.isEdited = false;
          this.loadPathwayDiagram();
        });
        break;

      case 'editPathwayDiagram':
        this.diagramEditorService.fetchPathwayDiagram(this.pathwayId).subscribe({
          next: (pathwayDiagram: Instance) => {
            if (pathwayDiagram) {
              this.openPathwayDiagramEvent.emit(pathwayDiagram.dbId);
            }
            else {
              // Create a new PathwayDiagram instance when none exists
              this.createAndOpenNewPathwayDiagram();
            }
          },
          error: (error: Error) => {
            // Create a new PathwayDiagram instance on fetch error
            this.createAndOpenNewPathwayDiagram();
          }
        });
        break;

      case 'autoLayoutSelection':
        this.autoLayout('selection');
        break;

      case 'autoLayoutDiagram':
        this.autoLayout('diagram');
        break;

      case 'aiLayout':
        this.aiLayout();
        break;

      // From the right-click menu of a reaction or a compartment: lay out what was clicked, whatever
      // else happened to be selected.
      case 'autoLayoutElement':
        if (!this.elementUnderMouse || !this.diagram?.cy)
          break;
        this.diagram.cy.elements().unselect();
        this.elementUnderMouse.select();
        this.autoLayout('selection');
        break;

      case 'alignCentersVertically':
        this.pushUndoSnapshot();
        this.alignNodesVertically();
        this.markDiagramEdited();
        break;

      case 'alignCentersHorizontally':
        this.pushUndoSnapshot();
        this.alignNodesHorizontally();
        this.markDiagramEdited();
        break;

      case 'unlockDiagram':
        this.unlockDiagram();
        break;

      case 'validateDiagram':
        if (!this.isEditing) return;
        this.commitWaitDialogRef = this.dialog.open(CommitWaitDialogComponent, {
          disableClose: true, hasBackdrop: true, autoFocus: false, restoreFocus: false,
          data: { title: 'Validating Diagram', message: 'Please wait while the diagram is checked against the database...' }
        });
        this.contentValidator.validate(this.pathwayId, this.pathwayDiagramId, this.diagram.cy).subscribe({
          next: (result) => {
            this.commitWaitDialogRef?.close();
            this.commitWaitDialogRef = undefined;
            this.qaReportDialogService.openDialog(result.report.instance, result.report)
              .afterClosed().subscribe(dialogResult => {
                if (dialogResult === 'autofix') {
                  this.pushUndoSnapshot();
                  this.contentValidator.autoFix(result, this.diagram).subscribe(() => {
                    this.markDiagramEdited();
                    // Reaction structure is now checked straight from this live cytoscape
                    // network, so the fix is already reflected the next time Validate Diagram
                    // runs -- but the publicly released diagram (the one everyone else sees)
                    // only changes on "Upload Diagram", so that step still can't be skipped.
                    this.dialog.open(InfoDialogComponent, {
                      data: {
                        title: 'Diagram Corrected',
                        message: 'The live diagram has been corrected. Remember to upload the diagram -- this fix won\'t be part of the next release until you do.'
                      }
                    });
                  });
                }
                else if (this.isEdited) {
                  // Reaction structure was checked against the currently open diagram, not
                  // necessarily what's been published -- so a clean report here doesn't by
                  // itself mean the release is up to date. Only worth saying when there's
                  // actually something unsaved: if nothing has been edited this session, the
                  // open diagram and the published one are the same thing already.
                  this.dialog.open(InfoDialogComponent, {
                    data: {
                      title: 'Validation Complete',
                      message: 'This report reflects the currently open diagram. Remember to upload the diagram so these results are included in the next release.'
                    }
                  });
                }
              });
          },
          error: (err) => {
            console.error('Diagram content validation failed:', err);
            this.commitWaitDialogRef?.close();
            this.commitWaitDialogRef = undefined;
            this.dialog.open(InfoDialogComponent, {
              data: {
                title: 'Error',
                message: 'Failed to validate the diagram against the database.',
                instanceInfo: err?.message ?? String(err)
              }
            });
          }
        });
        break;

      default:
        console.debug('Unknown action: ' + action);
        break;
    }

    // Hide the menu after the action is processed
    this.showMenu = false;
  }

  private uploadDiagram(restoreEditing: boolean = true, onComplete?: () => void) {
    if (this.isUploadInProgress)
      return;
    // Nothing to be uploaded 
    if (this.pathwayDiagramId !== undefined && this.pathwayDiagramId.length === 0) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Information',
          message: 'No diagram is edited. Nothing to be uploaded.'
        }
      });
      if (onComplete)
        onComplete();
      return;
    }
    // Keep the original mode of editing.
    const wasEditing = this.isEditing;
    // Make sure disable diagram first
    if (wasEditing)
      this.diagramUtils.disableEditing(this.diagram);
    // Whatever isEditing says, never upload editing artifacts (compartment label nodes, edge
    // point nodes): they may be in a network restored from an undo snapshot or a backup.
    this.diagramUtils.removeEditingArtifacts(this.diagram);
    // cy refers to itself. This creates a circular structure.
    // Need to do a little bit of workaround here.
    // Get rid of any circular structure by doing the following fixes
    const networkJson = this.generateNetworkJson();
    this.isUploadInProgress = true;
    this.commitWaitDialogRef = this.dialog.open(CommitWaitDialogComponent, {
      disableClose: true,
      hasBackdrop: true,
      autoFocus: false,
      restoreFocus: false
    });

    this.store.select(defaultPerson()).pipe(take(1)).subscribe((persons: Instance[]) => {
      const defaultPersonId = persons && persons.length > 0 ? persons[0].dbId : undefined;
      if (defaultPersonId === undefined) {
        this.commitWaitDialogRef?.close();
        this.commitWaitDialogRef = undefined;
        this.isUploadInProgress = false;
        this.dialog.open(InfoDialogComponent, {
          data: {
            title: 'Error',
            message: 'Cannot find the default person. Upload aborted.'
          }
        });
        if (wasEditing && restoreEditing)
          this.enableEditing();
        if (onComplete)
          onComplete();
        return;
      }

      // Use pathwayDiagramId, instead of pathwayId for uploading
      this.diagramEditorService.uploadCytoscapeNetwork(this.pathwayDiagramId, networkJson, defaultPersonId).subscribe({
      next: (success) => {
        this.commitWaitDialogRef?.close();
        this.commitWaitDialogRef = undefined;
        this.isUploadInProgress = false;
        const dialogConfig = {
          data: {
            title: success ? 'Information' : 'Error',
            message: success ? 'The diagram has been uploaded successfully.' : 'The diagram has not been uploaded successfully.'
          }
        };
        this.dialog.open(InfoDialogComponent, dialogConfig);
        if (success) {
          // After uploading, we can consider the diagram is not edited anymore. So reset the flag.
          this.isEdited = false;
        }
        if (wasEditing && restoreEditing)
          this.enableEditing();
        if (onComplete)
          onComplete();
      },
      error: (error: Error) => {
        this.commitWaitDialogRef?.close();
        this.commitWaitDialogRef = undefined;
        this.isUploadInProgress = false;
        // There is no need to show the error message. the Data service should handle it already.
        // this.dialog.open(InfoDialogComponent, {
        //   data: {
        //     title: 'Error',
        //     message: error?.message || 'Failed to upload the diagram.'
        //   }
        // });
        if (wasEditing && restoreEditing)
          this.enableEditing();
        if (onComplete)
          onComplete();
      }
      });
    });
  }

  private generateNetworkJson() {
    // Resize widgets are transient UI helpers, not part of the diagram model, and must
    // never be persisted (backup/upload) or captured in an undo/redo snapshot - otherwise
    // they can reappear on reload/undo with no way left to dismiss them.
    // Likewise, whether a node can be dragged or pans the view is editing state (e.g. Fix
    // Compartments), reapplied by initDiagram() and enableEditing(), so it is not kept either.
    const nodes = this.diagram.cy.nodes().not('.resizing').jsons().map((node: any) => {
      const { grabbable, pannable, ...rest } = node;
      return rest;
    });
    const edges = this.diagram.cy.edges().jsons();
    const elements = {
      nodes: nodes,
      edges: edges
    };
    // We will use the default style and avoid keeping style. This also reduce the size of
    // the uploaded JSON.
    // const metadata = {
    //   zoom: this.diagram.cy.zoom(),
    //   pan: this.diagram.cy.pan(),
    //   style: this.diagram.cy.style().json()
    // };
    const networkJson = {
      elements: elements
      // metadata: metadata
    };
    return networkJson;
  }

  private markDiagramEdited() {
    this.isEdited = true;
    this.localEditVersion += 1;
    if (this.lastBackupAtMs === 0)
      this.lastBackupAtMs = Date.now();
    // Called on every drag tick, so the thumbnail is redrawn once the gesture
    // settles rather than for each intermediate position.
    this.navigator?.refreshThumbnail(this.thumbnailRefreshDelayMs);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get canAlign(): boolean {
    return this.alignableSelectionCount > 1;
  }

  get hasSelection(): boolean {
    return this.selectionCount > 0;
  }

  // Computed straight from the live graph (rather than the resizingNodes bookkeeping array) so
  // this stays accurate even if that array ever drifts out of sync with the actual widget nodes.
  get hasActiveResizing(): boolean {
    return !!this.diagram?.cy && this.diagram.cy.nodes('.resizing').length > 0;
  }

  /**
   * Capture the current cytoscape network as a snapshot for undo. Call this right before
   * a mutating action is applied so the stack holds pre-action states.
   */
  private pushUndoSnapshot(): void {
    if (!this.diagram?.cy)
      return;
    this.undoStack.push(this.cloneElements(this.generateNetworkJson().elements));
    if (this.undoStack.length > this.maxUndoStackSize)
      this.undoStack.shift();
    // A fresh action invalidates any previously undone redo history.
    this.redoStack.length = 0;
  }

  private clearUndoHistory(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  private cloneElements(elements: any): any {
    return JSON.parse(JSON.stringify(elements));
  }

  undo(): void {
    if (!this.canUndo || !this.diagram?.cy)
      return;
    const previous = this.undoStack.pop();
    this.redoStack.push(this.cloneElements(this.generateNetworkJson().elements));
    this.restoreSnapshot(previous);
  }

  redo(): void {
    if (!this.canRedo || !this.diagram?.cy)
      return;
    const next = this.redoStack.pop();
    this.undoStack.push(this.cloneElements(this.generateNetworkJson().elements));
    this.restoreSnapshot(next);
  }

  private restoreSnapshot(elements: any): void {
    // Any transient UI state (popup menu, in-progress resize widgets) refers to elements
    // that are about to be replaced wholesale.
    this.resizingNodes.length = 0;
    this.elementUnderMouse = undefined;
    this.showMenu = false;
    this.diagram.displayNetwork(elements);
    this.markDiagramEdited();
  }

  private createAndOpenNewPathwayDiagram() {
    const dataService = this.diagramUtils.getDataService();
    dataService.fetchInstance(parseInt(this.pathwayId)).subscribe((pathwayInstance: Instance) => {
      if (!pathwayInstance)
        return;
      dataService.createNewInstance('PathwayDiagram').subscribe((newPathwayDiagram: Instance) => {
        if (newPathwayDiagram && newPathwayDiagram.attributes) {
          const pathwayShell = this.instUtil.makeShell(pathwayInstance);
          newPathwayDiagram.attributes.set('representedPathway', [pathwayShell]);
          // This is based on InstanceNameGenerator. Better to call that function!
          newPathwayDiagram.displayName = 'Diagram of ' + pathwayInstance.displayName;
          newPathwayDiagram.attributes.set('displayName', newPathwayDiagram.displayName);
          // Register the new instance so it can be referenced
          dataService.registerInstance(newPathwayDiagram);
          this.store.dispatch(NewInstanceActions.register_new_instance(this.instUtil.makeShell(newPathwayDiagram)));
          this.openPathwayDiagramEvent.emit(newPathwayDiagram.dbId);
        }
      });
    });
  }

  private disableResize() {
    this.diagramUtils.disableResizeCompartment(this.elementUnderMouse, this.diagram);
    const index = this.resizingNodes.indexOf(this.elementUnderMouse);
    if (index >= 0)
      this.resizingNodes.splice(index, 1);
  }

  private zoomBy(factor: number): void {
    const cy = this.diagram?.cy;
    if (!cy)
      return;
    const container = cy.container();
    const renderedPosition = container
      ? { x: container.clientWidth / 2, y: container.clientHeight / 2 }
      : undefined;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition
    } as any);
  }

  private fitDiagram(): void {
    const cy = this.diagram?.cy;
    if (!cy || cy.elements().length === 0)
      return;
    cy.fit(cy.elements(), 30);
  }

  handleReactomeEvent(event: any) {
    const reactomeEvent = event as ReactomeEvent;
    // Forward event selection
    // Turn this on only for debug select. Need this for all events
    // if (reactomeEvent.type !== ReactomeEventTypes.select) {
    //   return;
    // }
    // Apparently we cannot use isNode or isEdge to check the detail's type.
    // We have to use this way to check if a reaction or a node is used.
    let reactomeId = event.detail.reactomeId;
    let affectedElms = undefined;
    if (reactomeEvent.detail.type !== 'reaction') { // Check for node attachment only
      affectedElms = this.diagram.cy.nodes().filter((node: any) => {
        // This is for nodeAttachments!
        return node.data('nodeReactomeId') && node.data('nodeReactomeId') === reactomeId;
      }
      );
    }
    else {
      // We'd like to get the reaction node too. Therefore, scan all elements.
      affectedElms = this.diagram.cy.elements().filter((elm: any) => {
        return (elm.data('reactomeId') && (elm.data('reactomeId') === reactomeId)) ||
          (elm.data('nodeReactomeId') && (elm.data('nodeReactomeId') === reactomeId));
      });
    }
    if (affectedElms === undefined || affectedElms.length === 0)
      return;
    this.diagram.applyEvent(event, affectedElms);
  }

  /** The node copied by the "Copy" action, if it is still in the diagram. */
  private getCopiedNode(): any {
    if (!this.copiedNodeId || !this.diagram?.cy)
      return undefined;
    const node = this.diagram.cy.getElementById(this.copiedNodeId);
    return node.nonempty() && isAliasable(node) ? node : undefined;
  }

  /** The single selected node, if it is one that a link could be moved to. */
  private getSelectedAlias(): any {
    // Not counting the PTMs selected with the alias, which made an alias with PTMs never count as
    // the single selected node. See getSelectionWithoutModifications().
    const selected = getSelectionWithoutModifications(this.diagram.cy).nodes();
    return selected.length === 1 && isAliasable(selected[0]) ? selected[0] : undefined;
  }

  private pasteAsAlias() {
    const node = this.getCopiedNode();
    if (!node)
      return;
    this.pushUndoSnapshot();
    const alias = createAlias(node, this.popupPosition, this.diagram.cy);
    // Draggable, as enableEditing() makes every node: pasting is offered in editing mode only
    alias.grabify().unpanify();
    getModificationNodes(alias, this.diagram.cy).grabify().unpanify();
    this.diagram.cy.$(':selected').unselect();
    alias.select();
    this.markDiagramEdited();
  }

  private moveLinkToAlias() {
    const edge = this.elementUnderMouse;
    const alias = this.getSelectedAlias();
    if (!edge || !alias)
      return;
    if (!(isAliasable(edge.source()) && edge.source().data('reactomeId') === alias.data('reactomeId')) &&
        !(isAliasable(edge.target()) && edge.target().data('reactomeId') === alias.data('reactomeId'))) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Error in Linking',
          message: 'A link can only be moved to an alias of the entity or pathway it is linked to.'
        }
      });
      return;
    }
    this.pushUndoSnapshot();
    const hyperEdge = this.diagramUtils.id2hyperEdge.get(this.diagramUtils.getHyperEdgeId(edge));
    const newEdge = moveLinkToAlias(edge, alias, this.diagram.cy);
    if (hyperEdge && newEdge) {
      hyperEdge.deRegisterObject(edge);
      hyperEdge.registerObject(newEdge);
      hyperEdge.registerObject(alias);
    }
    this.markDiagramEdited();
  }

  addEvent(event: Instance) {
    // A sub-pathway may be drawn more than once, but a reaction only once (ElvInstanceEditHandler.isInsertable()
    // in the desktop tool).
    if (REACTION_TYPES.includes(event.schemaClassName) && this.diagramUtils.isEventAdded(event, this.diagram.cy)) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Error',
          message: 'This event has been added in the diagram already: ',
          instanceInfo: event.displayName + '[' + event.dbId + ']'
        }
      });
      return;
    }
    // Need to enable editing first
    if (!this.isEditing) {
      this.dialog.open(InfoDialogComponent, {
        data: {
          title: 'Error',
          message: 'Editing must be enabled before adding a new event.',
          instanceInfo: event.displayName + '[' + event.dbId + ']'
        }
      });
      return;
    }
    this.pushUndoSnapshot();
    this.diagramUtils.addNewEvent(event, this.diagram.cy);
    this.markDiagramEdited();
  }

  /**
   * "Auto Layout": rearrange the selected reactions (or the whole diagram) so they read left to
   * right with no overlaps and straight lines. See diagram-auto-layout.ts for what is kept in place.
   * A single undo step; the message offers Undo as well, since a whole-diagram layout is a big change
   * to take back by finding the toolbar button.
   */
  private autoLayout(scope: AutoLayoutScope) {
    if (!this.isEditing || !this.diagram?.cy)
      return;
    // Resize widgets are separate nodes placed around the node being resized and would be left
    // behind where it was.
    this.diagramUtils.disableAllResizing(this.diagram);
    this.resizingNodes.length = 0;
    const redoBackup = [...this.redoStack];
    this.pushUndoSnapshot();
    const report = autoLayoutDiagram(this.diagram.cy, scope, this.diagramUtils);
    if (report.moved === 0) {
      // Nothing changed: drop the snapshot just taken rather than leave an undo step that does nothing.
      this.undoStack.pop();
      this.redoStack.push(...redoBackup);
      this.snackBar.open(scope === 'selection' ?
        'Nothing to lay out. Select reactions, entities or a compartment first.' :
        'The diagram is already laid out.', 'OK', { duration: 5000 });
      return;
    }
    this.diagramUtils.updateEntityZOrder(this.diagram.cy);
    this.markDiagramEdited();
    let message = `Auto Layout moved ${report.moved} node${report.moved === 1 ? '' : 's'}.`;
    if (report.crowdedCompartments.length > 0)
      message += ` Some nodes still overlap in ${report.crowdedCompartments.join(', ')}: the compartment may be too small for them.`;
    // Undo from the message only while the layout is still the last edit: after a drag, say, it would
    // take back the drag instead.
    const editVersion = this.localEditVersion;
    this.snackBar.open(message, 'Undo', { duration: 10000 })
      .onAction().subscribe(() => {
        if (this.localEditVersion === editVersion)
          this.undo();
      });
  }

  /**
   * "AI Layout": the layout assistant in curator-tool-llm fine-tunes the selection or the whole diagram
   * (see AiLayoutDialogComponent). The dialog stays open, and the diagram can't be edited, while the
   * assistant works; its moves are then applied like Auto Layout's, as one undo step, after
   * applyAgentMoves() has checked each one against the node's compartment again.
   */
  private aiLayout() {
    if (!this.isEditing || !this.diagram?.cy)
      return;
    const data: AiLayoutDialogData = {
      hasSelection: this.hasSelection,
      buildRequest: scope => describeForLayoutAgent(this.diagram.cy, scope, this.diagramUtils),
    };
    this.dialog.open<AiLayoutDialogComponent, AiLayoutDialogData, AiLayoutDialogResult>(AiLayoutDialogComponent, { data, width: '600px' })
      .afterClosed().subscribe(result => {
        if (!result || !this.isEditing || !this.diagram?.cy)
          return;
        this.diagramUtils.disableAllResizing(this.diagram);
        this.resizingNodes.length = 0;
        const redoBackup = [...this.redoStack];
        this.pushUndoSnapshot();
        const report = applyAgentMoves(this.diagram.cy, result.moves, this.diagramUtils);
        if (report.moved === 0) {
          this.undoStack.pop();
          this.redoStack.push(...redoBackup);
          this.snackBar.open(result.summary || 'The assistant found nothing to change.', 'OK', { duration: 8000 });
          return;
        }
        this.diagramUtils.updateEntityZOrder(this.diagram.cy);
        this.markDiagramEdited();
        let message = result.summary || `AI Layout moved ${report.moved} node${report.moved === 1 ? '' : 's'}.`;
        if (report.crowdedCompartments.length > 0)
          message += ` Some nodes still overlap in ${report.crowdedCompartments.join(', ')}.`;
        const editVersion = this.localEditVersion;
        this.snackBar.open(message, 'Undo', { duration: 15000 })
          .onAction().subscribe(() => {
            if (this.localEditVersion === editVersion)
              this.undo();
          });
      });
  }

  private alignNodesVertically() {
    if (!this.diagram?.cy) return;

    const selectedNodes = this.diagram.cy.$(':selected').nodes().filter((node: any) => {
      return this.isNodeForAlignment(node);
    });
    if (selectedNodes.length < 2) return;

    // Calculate the average x position (vertical center line)
    let totalX = 0;
    selectedNodes.forEach((node: any) => {
      totalX += node.position('x');
    });
    const averageX = totalX / selectedNodes.length;

    // Move all nodes to the average x position and their modification nodes
    selectedNodes.forEach((node: any) => {
      const oldX = node.position('x');
      const deltaX = averageX - oldX;

      node.position('x', averageX);

      // Move associated modification nodes
      const modificationNodes = getModificationNodes(node, this.diagram.cy);

      modificationNodes.forEach((modNode: any) => {
        const modPos = modNode.position();
        modNode.position({
          x: modPos.x + deltaX,
          y: modPos.y
        });
      });
    });
  }

  private alignNodesHorizontally() {
    if (!this.diagram?.cy) return;

    const selectedNodes = this.diagram.cy.$(':selected').nodes().filter((node: any) => {
      return this.isNodeForAlignment(node);
    });
    if (selectedNodes.length < 2) return;

    // Calculate the average y position (horizontal center line)
    let totalY = 0;
    selectedNodes.forEach((node: any) => {
      totalY += node.position('y');
    });
    const averageY = totalY / selectedNodes.length;

    // Move all nodes to the average y position and their modification nodes
    selectedNodes.forEach((node: any) => {
      const oldY = node.position('y');
      const deltaY = averageY - oldY;

      node.position('y', averageY);

      // Move associated modification nodes
      const modificationNodes = getModificationNodes(node, this.diagram.cy);

      modificationNodes.forEach((modNode: any) => {
        const modPos = modNode.position();
        modNode.position({
          x: modPos.x,
          y: modPos.y + deltaY
        });
      });
    });
  }

  /**
   * Check if a node should be used for alignment
   * @param node
   * @returns 
   */
  private isNodeForAlignment(node: any): boolean {
    return node.hasClass('PhysicalEntity') || (node.hasClass('reaction') && !node.hasClass(EDGE_POINT_CLASS));
  }

  private updateAlignableSelectionCount(): void {
    if (!this.diagram?.cy) {
      this.alignableSelectionCount = 0;
      this.selectionCount = 0;
      return;
    }
    this.selectionCount = getSelectionWithoutModifications(this.diagram.cy).length;
    this.alignableSelectionCount = this.diagram.cy.$(':selected').nodes().filter((node: any) => {
      return this.isNodeForAlignment(node);
    }).length;
  }

}
