import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject } from 'rxjs';
import { LayoutAgentEvent, LlmApiError, LlmApiService } from 'src/app/paper-annotation/services/llm-api.service';
import { AiLayoutDialogComponent, AiLayoutDialogData } from './ai-layout-dialog.component';
import { LayoutAgentRequest } from '../utils/diagram-auto-layout';

describe('AiLayoutDialogComponent', () => {
  let events: Subject<LayoutAgentEvent>;
  let llmApi: jasmine.SpyObj<LlmApiService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<AiLayoutDialogComponent>>;
  let request: LayoutAgentRequest | undefined;

  function build(hasSelection = true) {
    events = new Subject<LayoutAgentEvent>();
    llmApi = jasmine.createSpyObj('LlmApiService', ['streamDiagramLayout']);
    llmApi.streamDiagramLayout.and.returnValue(events);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const data: AiLayoutDialogData = { hasSelection, buildRequest: () => request };
    TestBed.configureTestingModule({
      imports: [AiLayoutDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: LlmApiService, useValue: llmApi },
      ]
    });
    const fixture = TestBed.createComponent(AiLayoutDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    request = {
      nodes: [{ id: 'a', name: 'A', kind: 'entity', x: 0, y: 0, width: 100, height: 40, compartment: null, movable: true }],
      links: [], compartments: []
    };
  });

  it('starts on the selection when there is one, else on the whole diagram', () => {
    expect(build(true).scope).toBe('selection');
    TestBed.resetTestingModule();
    expect(build(false).scope).toBe('diagram');
  });

  it('sends the instruction, shows progress, and closes with the moves', () => {
    const dialog = build();
    dialog.instruction = '  line them up ';
    dialog.start();
    expect(llmApi.streamDiagramLayout.calls.mostRecent().args[0].instruction).toBe('line them up');
    expect(dialogRef.disableClose).toBeTrue();
    events.next({ event: 'status', data: { text: 'Looking at the diagram…' } });
    events.next({ event: 'tool', data: { name: 'move_nodes', detail: 'moved 1 node' } });
    expect(dialog.progress).toContain('The assistant moved 1 node.');
    events.next({ event: 'result', data: { moves: [{ id: 'a', x: 5, y: 6 }], summary: 'Aligned A.' } });
    events.next({ event: 'done', data: {} });
    events.complete();
    expect(dialogRef.close).toHaveBeenCalledWith({ moves: [{ id: 'a', x: 5, y: 6 }], summary: 'Aligned A.' });
  });

  it('shows an error from the service and lets the curator close', () => {
    const dialog = build();
    dialog.start();
    events.error(new LlmApiError(0, 'The annotation service is not reachable. Is curator-tool-llm running?'));
    expect(dialog.phase).toBe('failed');
    expect(dialog.error).toContain('not reachable');
    expect(dialogRef.disableClose).toBeFalse();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('does not call the service when there is nothing to lay out', () => {
    request = undefined;
    const dialog = build();
    dialog.start();
    expect(llmApi.streamDiagramLayout).not.toHaveBeenCalled();
    expect(dialog.phase).toBe('failed');
  });

  it('cancel stops the request', () => {
    const dialog = build();
    dialog.start();
    dialog.cancel();
    expect(events.observed).toBeFalse();
    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });
});
