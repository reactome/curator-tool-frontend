import { Component, EventEmitter, Input, OnInit, OnDestroy, Output } from '@angular/core';
import { Router } from '@angular/router';
import { Store } from "@ngrx/store";
import { InstanceUtilities } from 'src/app/core/services/instance.service';
import { Instance, NEW_DISPLAY_NAME, SelectedInstancesList } from "../../../../../core/models/reactome-instance.model";
import { BookmarkActions } from "../../../../instance-bookmark/state/bookmark.actions";
import { Subscription } from 'rxjs';
import { deleteInstances, updatedInstances } from 'src/app/instance/state/instance.selectors';
import { combineLatest } from 'rxjs';

export interface ActionButton {
  name: string;
  tooltip: string;
}

@Component({
  selector: 'app-instance-list-table',
  templateUrl: './instance-list-table.component.html',
  styleUrls: ['./instance-list-table.component.scss'],
})

export class InstanceListTableComponent implements OnInit, OnDestroy {
  @Input() dataSource: Instance[] = [];
  @Input() selectedInstances: Instance[] | null = null;
  @Input() actionButtons: Array<ActionButton> = [];
  @Input() secondaryActionButtons: Array<ActionButton> = [];
  @Input() isSelection: boolean = false;
  // When isSelection is true, the dbId and display name are plain text. Set this to true to render
  // them as links that emit urlClickEvent so the host can decide how to open the instance.
  @Input() enableSelectionLinks: boolean = false;
  @Input() showHeader: boolean = true;
  displayedColumns: string[] = ['dbId', 'displayName', 'actionButtons'];
  @Output() selectionEvent = new EventEmitter<Instance>();
  @Output() actionEvent = new EventEmitter<{ instance: Instance, action: string }>();
  selected: number = 0;
  displayName: string | undefined = '';
  @Input() showEmptyMessage: boolean = true;
  @Input() blockRoute: boolean = false;
  @Input() showBookmark: boolean = true; // Keep true, removing from the batch edit view.
  @Input() showCheckMark: boolean = true;
  @Input() selectedInstanceListName: string = SelectedInstancesList.mainInstanceList;
  @Input() isLocal: boolean = false;
  @Input() highlightRow: boolean = false;
  // @Input() instanceURL: string | undefined; 
  /**
   * Open the dbId and display-name links in a new browser tab. Ask the Graph sets this (through
   * InstanceListViewComponent.openInNewTab): its conversation lives only in the page component, so
   * following a link in the same tab threw the whole conversation away, and going Back showed an
   * empty page. Before this input existed, openInNewTab reached only navigateUrl(), which these
   * routerLink anchors never call when blockRoute is off, so the links still opened in place.
   * The links keep their routerLink: with a target other than _self, RouterLink leaves the click
   * to the browser, so middle-click and "copy link" keep working too.
   */
  @Input() openInNewTab: boolean = false;
  /**
   * A short gray note after a row's display name, by dbId, with a hover text. The staged-instances
   * panel uses it for "+2 parts" when it folds a variant's residue and identifier under its EWAS.
   */
  @Input() rowNotes: Map<number, { text: string, title: string }> | null = null;
  @Output() urlClickEvent = new EventEmitter<Instance>();
  @Output() selectionChangeEvent = new EventEmitter<Instance[]>();
  @Output() checkedEvent = new EventEmitter<Instance>();
  @Output() uncheckedEvent = new EventEmitter<Instance>();
  readonly newDisplayName: string = NEW_DISPLAY_NAME;
  routerNavigationUrl: string = ''
  showSecondaryButtons: boolean = false;
  deletedDBIds: number[] = [];
  updatedDBIds: number[] = [];
  private deletedDbIdSet = new Set<number>();
  private updatedDbIdSet = new Set<number>();
  checkedMap: Map<number, boolean> = new Map();
  showSchemaClassName: Map<number, boolean> = new Map();
  private storeSubscription!: Subscription;

  @Input() set selectAll(value: boolean) {
    for (let instance of this.dataSource) {
      this.checkedMap.set(instance.dbId, value);
    }
  }


  constructor(private store: Store,
    private instUtils: InstanceUtilities,
    private router: Router) {
  }

  ngOnInit() {
    this.storeSubscription = combineLatest([
      this.store.select(deleteInstances()),
      this.store.select(updatedInstances()),
    ]).subscribe(([deleted, updated]) => {
      this.deletedDBIds = deleted.map(inst => inst.dbId);
      this.updatedDBIds = updated.map(inst => inst.dbId);
      // Sets for the per-row checks below, which run on every change detection for every row:
      // Array.includes made that rows x staged instances.
      this.deletedDbIdSet = new Set(this.deletedDBIds);
      this.updatedDbIdSet = new Set(this.updatedDBIds);
    });
  }

  ngOnDestroy() {
    if (this.storeSubscription) {
      this.storeSubscription.unsubscribe();
    }
  }

  addCheckBox(instance: Instance) {
    if (this.selectedInstances !== null) {
      this.checkedEvent.emit(instance);
      return;
    }
    this.instUtils.addSelectedInstance(this.selectedInstanceListName, instance);
    this.checkedEvent.emit(instance);
  }

  removeCheckBox(instance: Instance) {
    if (this.selectedInstances !== null) {
      this.uncheckedEvent.emit(instance);
      return;
    }
    this.instUtils.removeSelectedInstance(this.selectedInstanceListName, instance);
    this.uncheckedEvent.emit(instance);

  }

  isChecked(instance: Instance): boolean {
    if (this.selectedInstances !== null) {
      return this.selectedInstances.some(selected => selected.dbId === instance.dbId);
    }
    return this.instUtils.isInstanceSelected(this.selectedInstanceListName, instance);
  }

  click(instance: Instance, action: string) {
    let actionButton = { instance, action };
    this.actionEvent.emit(actionButton);
  }

  onRowClick(row: Instance) {
    this.selected = row.dbId;
    this.selectionEvent.emit(row);
  }

  addBookmark(instance: Instance) {
    this.store.dispatch(BookmarkActions.add_bookmark(this.instUtils.makeShell(instance)));
  }

  onInstanceLinkClicked(instance: Instance, event?: MouseEvent) {
    // Don't let the click bubble up to the row selection handler
    event?.stopPropagation();
    //this.getInstanceUrl(instance);
    this.urlClickEvent.emit(instance);
    this.instUtils.setLastClickedDbId(instance.dbId);
  }

  /** The target of the routerLink anchors: a new tab when openInNewTab is set, otherwise none (same tab). */
  get linkTarget(): string | undefined {
    return this.openInNewTab ? '_blank' : undefined;
  }

  setNavigationUrl(instance: Instance) {
    // Determine the parent view context from the current route
    const currentUrl = this.router.url;
    let baseView = 'schema_view'; // default
    
    if (currentUrl.includes('/event_view')) {
      baseView = 'event_view';
    } else if (currentUrl.includes('/schema_view')) {
      baseView = 'schema_view';
    }
    
    // Build the navigation URL based on the determined view context
    // Don't use comparison view
    this.routerNavigationUrl = `/${baseView}/instance/${instance.dbId.toString()}`;
  }

  isDeleted(row: Instance): boolean {
    return this.deletedDbIdSet.has(row.dbId);
  }

  isUpdated(row: Instance): boolean {
    return this.updatedDbIdSet.has(row.dbId);
  }
}
