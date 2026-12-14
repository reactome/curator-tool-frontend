import { CommonModule } from '@angular/common';
import { Component, Inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { Subscription } from 'rxjs';
import { LayoutAgentEvent, LlmApiError, LlmApiService } from 'src/app/paper-annotation/services/llm-api.service';
import { AutoLayoutScope, LayoutAgentRequest, MAX_AGENT_NODES } from '../utils/diagram-auto-layout';

export interface AiLayoutDialogData {
  /** Whether anything is selected in the diagram, so "Selection" can be offered. */
  hasSelection: boolean;
  /** Describes the chosen part of the diagram for the assistant (see describeForLayoutAgent()). */
  buildRequest: (scope: AutoLayoutScope) => LayoutAgentRequest | undefined;
}

/** What the dialog closes with when the assistant has finished. Closing any other way gives undefined. */
export interface AiLayoutDialogResult {
  moves: { id: string, x: number, y: number }[];
  summary: string;
}

/**
 * "AI Layout" in the diagram editor: asks the curator what to tidy (the selection or the whole diagram,
 * and optionally what to do), sends it to the layout assistant in curator-tool-llm, and shows what the
 * assistant does while it works. The dialog only returns the assistant's moves; the diagram editor
 * applies them as one undoable edit. It cannot be closed by clicking outside while the assistant runs,
 * so the diagram cannot be edited under it, but Cancel stops the request.
 */
@Component({
  selector: 'app-ai-layout-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressSpinnerModule, MatRadioModule],
  templateUrl: './ai-layout-dialog.component.html',
  styleUrl: './ai-layout-dialog.component.scss'
})
export class AiLayoutDialogComponent implements OnDestroy {
  scope: AutoLayoutScope;
  instruction = '';
  phase: 'ask' | 'running' | 'failed' = 'ask';
  /** What the assistant has done so far, newest last. */
  progress: string[] = [];
  error = '';
  private subscription?: Subscription;

  constructor(@Inject(MAT_DIALOG_DATA) public data: AiLayoutDialogData,
    private dialogRef: MatDialogRef<AiLayoutDialogComponent, AiLayoutDialogResult>,
    private llmApi: LlmApiService) {
    this.scope = data.hasSelection ? 'selection' : 'diagram';
  }

  start() {
    const request = this.data.buildRequest(this.scope);
    if (!request || !request.nodes.some(node => node.movable)) {
      this.fail(this.scope === 'selection' ?
        'Nothing to lay out in the selection. Select reactions, entities or a compartment.' :
        'This diagram has nothing to lay out.');
      return;
    }
    if (request.nodes.length > MAX_AGENT_NODES) {
      this.fail(`That is ${request.nodes.length} nodes, more than the assistant takes at once (${MAX_AGENT_NODES}). ` +
        'Select a part of the diagram, such as a compartment, and try again.');
      return;
    }
    if (this.instruction.trim())
      request.instruction = this.instruction.trim();
    this.phase = 'running';
    this.dialogRef.disableClose = true;
    this.progress = [`Sent ${request.nodes.filter(n => n.movable).length} nodes to the assistant.`];
    let result: AiLayoutDialogResult | undefined;
    this.subscription = this.llmApi.streamDiagramLayout(request).subscribe({
      next: (event: LayoutAgentEvent) => {
        switch (event.event) {
          case 'status':
            this.addProgress(event.data.text);
            break;
          case 'tool':
            this.addProgress(`The assistant ${event.data.detail}.`);
            break;
          case 'result':
            result = { moves: event.data.moves ?? [], summary: event.data.summary ?? '' };
            break;
          case 'error':
            this.fail(event.data.message);
            break;
        }
      },
      error: (e: unknown) => this.fail(e instanceof LlmApiError ? e.message : String(e)),
      complete: () => {
        if (result)
          this.dialogRef.close(result);
        else if (this.phase === 'running')
          this.fail('The assistant stopped without a result.');
      }
    });
  }

  cancel() {
    this.subscription?.unsubscribe();
    this.dialogRef.close(undefined);
  }

  ngOnDestroy() {
    this.subscription?.unsubscribe();
  }

  private addProgress(text: string) {
    // The same status line twice in a row ("Checking the result…") says nothing new.
    if (text && this.progress[this.progress.length - 1] !== text)
      this.progress.push(text);
  }

  private fail(message: string) {
    this.subscription?.unsubscribe();
    this.phase = 'failed';
    this.error = message;
    this.dialogRef.disableClose = false;
  }
}
