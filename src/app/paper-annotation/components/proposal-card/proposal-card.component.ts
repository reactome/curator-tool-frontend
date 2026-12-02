import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Proposal } from '../../models/llm-api.models';
import { LlmApiError, LlmApiService } from '../../services/llm-api.service';
import { AnnotationActivityService } from '../../services/annotation-activity.service';

/** One proposed edit: what it changes, the quotes behind it, and accept / reject. Nothing is applied until accepted. */
@Component({
  selector: 'app-proposal-card',
  templateUrl: './proposal-card.component.html',
  styleUrls: ['./proposal-card.component.scss']
})
export class ProposalCardComponent {
  @Input({ required: true }) sessionId!: string;
  @Input({ required: true }) proposal!: Proposal;
  /** Emitted with the proposal's new state after it was accepted or rejected. */
  @Output() decided = new EventEmitter<Proposal>();

  /**
   * What this card asked for, while the page is still busy with it: the service applying it, then the page
   * re-reading the annotation. Kept through the re-read so the card keeps saying what is happening until the page
   * shows the result (until then it still looks pending). Cleared on an error.
   */
  phase: 'accept' | 'reject' | null = null;
  error: string | null = null;
  showEvidence = false;

  constructor(private api: LlmApiService, public activity: AnnotationActivityService) {}

  /** Shown with a spinner while this card's decision is being applied and the page catches up. */
  get working(): string | null {
    if (!this.phase || !this.activity.busy) return null;
    return this.phase === 'accept' ? 'Applying the fix and updating the annotation…' : 'Rejecting…';
  }

  get statusLabel(): string {
    return ({ pending: 'waiting for your decision', accepted: 'accepted', rejected: 'rejected',
      stale: 'no longer applies (the annotation changed)' } as Record<string, string>)[this.proposal.status];
  }

  accept(): void {
    if (this.activity.busy) return;
    this.decide('accept', this.api.accept(this.sessionId, this.proposal.id), r => r.proposal);
  }

  reject(): void {
    if (this.activity.busy) return;
    this.decide('reject', this.api.reject(this.sessionId, this.proposal.id), p => p);
  }

  private decide<T>(phase: 'accept' | 'reject', call: import('rxjs').Observable<T>, pick: (r: T) => Proposal): void {
    this.phase = phase;
    this.error = null;
    this.activity.decide(call).subscribe({
      next: r => this.decided.emit(pick(r)),
      error: (e: LlmApiError) => {
        this.phase = null;
        this.error = e.message;
        // a 409 means it was decided elsewhere or went stale: show the real state
        if (e.status === 409) this.api.proposals(this.sessionId).subscribe(list => {
          const fresh = list.find(p => p.id === this.proposal.id);
          if (fresh) this.decided.emit(fresh);
        });
      }
    });
  }
}
