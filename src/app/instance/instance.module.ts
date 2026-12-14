import { CdkDrag, CdkDragPlaceholder, CdkDropList } from "@angular/cdk/drag-drop";
import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { MatSidenavModule } from "@angular/material/sidenav";
import { MatTooltipModule } from "@angular/material/tooltip";
import { StoreModule } from '@ngrx/store';
import { ListInstancesModule } from "../schema-view/list-instances/list-instances.module";
import { SharedModule } from '../shared/shared.module';
import { BreadCrumbComponent } from './components/instance-view/bread-crumb/bread-crumb.component';
import {
  ActionMenuComponent
} from "./components/instance-view/instance-table/instance-table-row-element/action-menu/action-menu.component";
import {
  QAReportsActionMenuComponent
} from "./components/instance-view/qa-reports-action-menu/qa-reports-action-menu.component";
import {
  DisableControlDirective
} from "./components/instance-view/instance-table/instance-table-row-element/disableControlDirective";
import {
  InstanceTableRowElementComponent
} from './components/instance-view/instance-table/instance-table-row-element/instance-table-row-element.component';
import { InstanceTableComponent } from './components/instance-view/instance-table/instance-table.component';
import { InstanceViewComponent } from './components/instance-view/instance-view.component';
import { NewInstanceDialogComponent } from './components/new-instance-dialog/new-instance-dialog.component';
import { QAReportDialogComponent } from './components/qa-report-dialog/qa-report-dialog.component';
import { DiagramSyncDialogComponent } from './components/diagram-sync-dialog/diagram-sync-dialog.component';
import { InstanceRoutingModule } from './instance-routing.module';
import { DELETE_INSTANCES_STATE_NAME, NEW_INSTANCES_STATE_NAME, DEFAUT_PERSON_STATE_NAME } from "./state/instance.selectors";
import { defaultPersonReducer, deletedInstancesReducer, newInstancesReducer } from "./state/instance.reducers";
import { TextCurationComponent } from "../schema-view/main-schema-view/text-curation/components/text-curation.component";
import { ReferrersDialogComponent } from "./components/referrers-dialog/referrers-dialog.component";
import { DeletionDialogComponent } from "./components/deletion-dialog/deletion-dialog.component";
import { ReferrersTableComponent } from "./components/referrers-table/referrers-table.component";
import {
  ConfirmDeleteDialogComponent
} from "./components/deletion-dialog/confirm-delete-dialog/confirm-delete-dialog.component";
import { QAReportTable } from "./components/qa-report-dialog/selected-instances-table/qa-report-table.component";
import { MatExpansionModule } from "@angular/material/expansion";
import { TextEditorDialogComponent } from "./components/instance-view/instance-table/instance-table-row-element/text-editor-dialog/text-editor-dialog.component";
import { StoichiometryDialogComponent } from "./components/instance-view/instance-table/stoichiometry-dialog/stoichiometry-dialog.component";
import { ChangeClassDialogComponent } from "./components/change-class-dialog/change-class-dialog.component";
import { HttpClientModule } from "@angular/common/http";
import { AngularEditorModule } from "@kolkov/angular-editor";
import { DeletionCommitModule } from "./deletion-commit/deletion-commit.module";
import { MatchInstancesDialogComponent } from './components/match-instances-dialog/match-instances-dialog.component';
import { ClassNameIconComponent } from '../event-view/components/event-tree/class-name-icon/class-name-icon.component';
import { RecursiveCloneDialogComponent } from './components/variant-curation/recursive-clone-dialog/recursive-clone-dialog.component';
import { EntitySetDeepCloneDialogComponent } from './components/variant-curation/entity-set-deep-clone-dialog/entity-set-deep-clone-dialog.component';
import { VariantEwasDialogComponent } from './components/variant-curation/variant-ewas-dialog/variant-ewas-dialog.component';
import { VariantContainerDialogComponent } from './components/variant-curation/variant-container-dialog/variant-container-dialog.component';

@NgModule({
    declarations: [
        InstanceTableComponent,
        ActionMenuComponent,
        QAReportsActionMenuComponent,
        InstanceTableRowElementComponent,
        BreadCrumbComponent,
        InstanceViewComponent,
        NewInstanceDialogComponent,
        QAReportDialogComponent,
        DiagramSyncDialogComponent,
        DisableControlDirective,
        ReferrersDialogComponent,
        DeletionDialogComponent,
        ReferrersTableComponent,
        ConfirmDeleteDialogComponent,
        QAReportTable,
        TextEditorDialogComponent,
        StoichiometryDialogComponent,
        ChangeClassDialogComponent,
        MatchInstancesDialogComponent,
        RecursiveCloneDialogComponent,
        EntitySetDeepCloneDialogComponent,
        VariantEwasDialogComponent,
        VariantContainerDialogComponent,
    ],
  imports: [
    CommonModule,
    InstanceRoutingModule,
    // EffectsModule.forFeature(InstanceEffects),
    // EffectsModule.forFeature(NewInstanceEffects),
    StoreModule.forFeature(NEW_INSTANCES_STATE_NAME, newInstancesReducer),
    StoreModule.forFeature(DELETE_INSTANCES_STATE_NAME, deletedInstancesReducer),
    StoreModule.forFeature(DEFAUT_PERSON_STATE_NAME, defaultPersonReducer),
    // Need to register here for update. The registered state can be used out of this module.
    // StoreModule.forFeature(UPDATE_INSTANCES_STATE_NAME, updatedInstancesReducer),
    SharedModule,
    CdkContextMenuTrigger,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    MatTooltipModule,
    MatSidenavModule,
    CdkDrag,
    ListInstancesModule,
    CdkDropList,
    NgOptimizedImage,
    CdkDragPlaceholder,
    TextCurationComponent,
    MatExpansionModule,
    HttpClientModule,
    AngularEditorModule,
    ClassNameIconComponent,
],
  exports: [
    InstanceTableComponent,
    InstanceTableRowElementComponent,
    InstanceViewComponent,
    TextEditorDialogComponent,
    // EditorComponent
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class InstanceModule {
}
