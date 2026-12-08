import { Injectable } from '@angular/core';
import { defer, finalize, Observable } from 'rxjs';

/**
 * What the annotation page is waiting for: a decision the service is applying (Accept, Reject, Resolve, Dismiss,
 * Keep, Remove) or the page re-reading the annotation afterwards. While either runs, every decision button on the
 * page is disabled and a progress bar shows.
 *
 * Why every button, not only the one clicked: accepting a fix re-resolves the whole draft, re-checks it against
 * Reactome and remakes the suggested fixes, which takes seconds, and the page then re-reads everything. Until that
 * is done the page shows the old state, so a second Accept clicked meanwhile was often for a fix the first one had
 * already replaced or made stale, and came back "no longer applies". Curators could not tell anything was going on.
 *
 * The page stays readable and scrollable (no blocking pane): only deciding waits.
 *
 * Counters, not flags, so overlapping calls (a reload started by something else) do not clear each other. A
 * decision hands over to the reload it causes without a gap: the reload is started from the decision's `next`
 * handler, which runs before the decision's `finalize`.
 */
@Injectable({ providedIn: 'root' })
export class AnnotationActivityService {
  private deciding = 0;
  private reloading = 0;

  /** A decision or a reload is running: decision buttons are disabled. */
  get busy(): boolean {
    return this.deciding > 0 || this.reloading > 0;
  }

  /** Run a decision call, counted from subscription until it completes, fails or is unsubscribed. */
  decide<T>(call: Observable<T>): Observable<T> {
    return defer(() => {
      this.deciding++;
      return call.pipe(finalize(() => this.deciding--));
    });
  }

  /** Run the page's re-read of the annotation, counted the same way. */
  reload<T>(call: Observable<T>): Observable<T> {
    return defer(() => {
      this.reloading++;
      return call.pipe(finalize(() => this.reloading--));
    });
  }
}
