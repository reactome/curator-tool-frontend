import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, switchMap, takeWhile, throwError, timer, catchError, map } from 'rxjs';
import { environment } from 'src/environments/environment.dev';
import { TokenRefreshService } from 'src/app/core/services/token-refresh.service';
import { EntityInfo,
  AcceptResponse, ChatEvent, ExistingMatch, GeneSearchResult, InstanceEvidence, Issue, IssueStatus, Job, Network, PaperIdentity, PaperInfo, Passage, Proposal,
  ProposalRequest, QAResult, ReactionDetail, SessionDetail, SessionSummary, SessionUserInstances, StartResponse, StoredChatMessage,
  UsageReport
} from '../models/llm-api.models';
import { parseSse } from './sse-parser';
import { LayoutAgentRequest } from 'src/app/event-view/components/pathway-diagram/utils/diagram-auto-layout';

/** An event from the diagram layout assistant (curator-tool-llm, POST /diagram/layout). */
export type LayoutAgentEvent =
  | { event: 'status', data: { text: string } }
  | { event: 'tool', data: { name: string, detail: string } }
  | { event: 'result', data: { moves: { id: string, x: number, y: number }[], summary: string, check?: unknown, usage?: unknown } }
  | { event: 'error', data: { message: string } }
  | { event: 'done', data: Record<string, never> };

/** A failed call to the annotation service, with a message that is safe to show to the curator. */
export class LlmApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'LlmApiError';
  }
}

function detailOf(body: any): string | null {
  const d = body?.detail;
  if (!d) return null;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return d.map(x => x?.msg ?? JSON.stringify(x)).join('; ');
  return JSON.stringify(d);
}

export function toApiError(e: unknown): LlmApiError {
  if (e instanceof LlmApiError) return e;
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return new LlmApiError(0, 'The annotation service is not reachable. Is curator-tool-llm running?');
    const detail = detailOf(e.error);
    if (e.status === 401) return new LlmApiError(401, detail ?? 'You are not signed in to the annotation service.');
    if (e.status === 403) return new LlmApiError(403, detail ?? 'Your account may not use the annotation service (curator role required).');
    return new LlmApiError(e.status, detail ?? `The annotation service returned ${e.status}.`);
  }
  return new LlmApiError(0, e instanceof Error ? e.message : String(e));
}

/**
 * Client for the curator-tool-llm REST API. The HeaderInterceptor adds the bearer token to these calls
 * (see isLlmRequest there). A 401 gets ONE token refresh and retry here; anything still failing is reported,
 * never turned into a logout: the service is a separate system and being unreachable or refusing a token
 * says nothing about the curator's own session.
 */
@Injectable({ providedIn: 'root' })
export class LlmApiService {
  private readonly base = environment.llmApiURL;

  constructor(private http: HttpClient, private tokenRefresh: TokenRefreshService) {}

  // ── plumbing ───────────────────────────────────────────────────────────
  private call<T>(request: () => Observable<T>): Observable<T> {
    return request().pipe(
      catchError(err => err instanceof HttpErrorResponse && err.status === 401
        ? this.tokenRefresh.refresh().pipe(
            catchError(() => throwError(() => err)),
            switchMap(() => request()))
        : throwError(() => err)),
      catchError(err => throwError(() => toApiError(err))));
  }

  private url(path: string): string {
    return `${this.base}${path}`;
  }

  // ── sessions ───────────────────────────────────────────────────────────
  /**
   * Start ONE annotation from one or more papers: PubMed IDs, PDFs, or both. Several papers are merged into a single
   * draft by the service. PubMed IDs alone go as JSON; with PDFs the request is multipart (`files`, `pmids`, `focus`).
   * `reviews` are the PDFs that are review articles (sent as `review_files`, by name): a review keeps the reactions
   * it only cites from earlier work, while a research paper keeps only what its own results show (Reactome needs
   * direct evidence). Every other PDF is research; the service reads each PubMed ID's kind from PubMed.
   */
  startPapers(pmids: string[], files: File[], focus?: string, reviews: File[] = [],
              pdfPmids: Map<File, string> = new Map()): Observable<StartResponse> {
    if (!files.length) {
      const body = pmids.length === 1 ? { pmid: pmids[0], focus: focus || null } : { pmids, focus: focus || null };
      return this.call(() => this.http.post<StartResponse>(this.url('/sessions'), body));
    }
    return this.call(() => {
      const form = new FormData();
      files.forEach(f => form.append('files', f, f.name));
      if (pmids.length) form.append('pmids', pmids.join(' '));
      if (focus) form.append('focus', focus);
      reviews.filter(f => files.includes(f)).forEach(f => form.append('review_files', f.name));
      const ids: Record<string, string> = {};
      files.forEach(f => { const id = (pdfPmids.get(f) ?? '').trim(); if (id) ids[f.name] = id; });
      if (Object.keys(ids).length) form.append('pdf_pmids', JSON.stringify(ids));
      return this.http.post<StartResponse>(this.url('/sessions/upload'), form);
    });
  }

  /** The PubMed ID of the article in a PDF, before it is uploaded for annotation (the PDF is not kept). */
  identifyPaper(file: File): Observable<PaperIdentity> {
    return this.call(() => {
      const form = new FormData();
      form.append('file', file, file.name);
      return this.http.post<PaperIdentity>(this.url('/papers/identify'), form);
    });
  }

  /** The same, for a PDF already uploaded in an annotation (one made before its PubMed ID was known). */
  identifySessionPaper(id: string, source: string): Observable<PaperIdentity> {
    return this.call(() => this.http.post<PaperIdentity>(this.url(`/sessions/${id}/papers/identify`), { source }));
  }

  /** Give an uploaded PDF its PubMed ID (or change it; '' removes it): its reactions then cite that paper. */
  setPaperPmid(id: string, source: string, pmid: string): Observable<{ papers: PaperInfo[]; title: string | null }> {
    return this.call(() => this.http.put<{ papers: PaperInfo[]; title: string | null }>(
      this.url(`/sessions/${id}/papers/pmid`), { source, pmid }));
  }

  /**
   * Find the papers worth annotating a gene from (PubMed search, re-rank, LLM judge). Runs as a job that takes a minute
   * or more: poll it with pollGeneSearch. Without `maxPapers` the service picks (5).
   */
  findPapersByGene(gene: string, maxPapers?: number): Observable<{ jobId: string }> {
    const body = maxPapers ? { gene, max_papers: maxPapers } : { gene };
    return this.call(() => this.http.post<{ jobId: string }>(this.url('/papers/by-gene'), body));
  }

  /** pollJob for a gene search: the final, done state carries the GeneSearchResult. */
  pollGeneSearch(jobId: string, everyMs = 3000): Observable<Job<GeneSearchResult>> {
    return this.pollJob(jobId, everyMs) as Observable<Job<GeneSearchResult>>;
  }

  sessions(): Observable<SessionSummary[]> {
    return this.call(() => this.http.get<SessionSummary[]>(this.url('/sessions')));
  }

  /** Delete one of the curator's sessions (annotations) for good, with its uploaded PDFs. 409 while it is still running. */
  deleteSession(id: string): Observable<void> {
    return this.call(() => this.http.delete<void>(this.url(`/sessions/${id}`)));
  }

  session(id: string): Observable<SessionDetail> {
    return this.call(() => this.http.get<SessionDetail>(this.url(`/sessions/${id}`)));
  }

  job(id: string): Observable<Job> {
    return this.call(() => this.http.get<Job>(this.url(`/jobs/${id}`)));
  }

  /** Emits each job state until it is done or failed (the final state is emitted too, then it completes). */
  pollJob(id: string, everyMs = 3000): Observable<Job> {
    return timer(0, everyMs).pipe(
      switchMap(() => this.job(id)),
      takeWhile(j => j.status !== 'done' && j.status !== 'failed', true));
  }

  // ── review material ────────────────────────────────────────────────────
  issues(id: string, status?: IssueStatus): Observable<Issue[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.call(() => this.http.get<Issue[]>(this.url(`/sessions/${id}/issues`), { params }));
  }

  setIssueStatus(id: string, issueId: string, status: IssueStatus): Observable<Issue> {
    return this.call(() => this.http.patch<Issue>(this.url(`/sessions/${id}/issues/${issueId}`), { status }));
  }

  reaction(id: string, key: string): Observable<ReactionDetail> {
    return this.call(() => this.http.get<ReactionDetail>(this.url(`/sessions/${id}/reactions/${key}`)));
  }

  /** Every entity of the draft with its staged dbId and the reactions using it. */
  entities(id: string): Observable<EntityInfo[]> {
    return this.call(() => this.http.get<EntityInfo[]>(this.url(`/sessions/${id}/entities`)));
  }

  /** The reactions and their entities as nodes and edges, for drawing. */
  network(id: string): Observable<Network> {
    return this.call(() => this.http.get<Network>(this.url(`/sessions/${id}/network`)));
  }

  instanceEvidence(id: string, dbId: number): Observable<InstanceEvidence[]> {
    return this.call(() => this.http.get<InstanceEvidence[]>(this.url(`/sessions/${id}/instances/${dbId}/evidence`)));
  }

  /** Language-model tokens spent on this annotation, per step. */
  usage(id: string): Observable<UsageReport> {
    return this.call(() => this.http.get<UsageReport>(this.url(`/sessions/${id}/usage`)));
  }

  exportInstances(id: string): Observable<SessionUserInstances> {
    return this.call(() => this.http.get<SessionUserInstances>(this.url(`/sessions/${id}/export`)));
  }

  searchPaper(id: string, q: string, section?: string, limit = 5): Observable<Passage[]> {
    let params = new HttpParams().set('q', q).set('limit', limit);
    if (section) params = params.set('section', section);
    return this.call(() => this.http.get<Passage[]>(this.url(`/sessions/${id}/paper/search`), { params }));
  }

  existing(id: string): Observable<ExistingMatch[]> {
    return this.call(() => this.http.get<ExistingMatch[]>(this.url(`/sessions/${id}/existing`)));
  }

  checkExisting(id: string): Observable<ExistingMatch[]> {
    return this.call(() => this.http.post<ExistingMatch[]>(this.url(`/sessions/${id}/existing/check`), {}));
  }

  /** QA every reaction at once; the service returns them most urgent first and records the findings as issues. */
  qaAll(id: string, llm = true): Observable<QAResult[]> {
    const params = new HttpParams().set('llm', llm);
    return this.call(() => this.http.post<QAResult[]>(this.url(`/sessions/${id}/qa`), {}, { params }));
  }

  qa(id: string, reactionKey: string, llm = true): Observable<QAResult> {
    const params = new HttpParams().set('llm', llm);
    return this.call(() => this.http.post<QAResult>(this.url(`/sessions/${id}/qa/${reactionKey}`), {}, { params }));
  }

  // ── edits ──────────────────────────────────────────────────────────────
  proposals(id: string, status?: Proposal['status']): Observable<Proposal[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.call(() => this.http.get<Proposal[]>(this.url(`/sessions/${id}/proposals`), { params }));
  }

  propose(id: string, body: ProposalRequest): Observable<Proposal> {
    return this.call(() => this.http.post<Proposal>(this.url(`/sessions/${id}/proposals`), body));
  }

  /**
   * Remove a reaction from the draft as the curator's own decision. The service records it as an accepted proposal, so
   * issues, QA, suggestions, other pending proposals and the exported instances follow. Same reply as accept().
   */
  removeReaction(id: string, key: string): Observable<AcceptResponse> {
    return this.call(() => this.http.delete<AcceptResponse>(this.url(`/sessions/${id}/reactions/${encodeURIComponent(key)}`)));
  }

  accept(id: string, proposalId: string): Observable<AcceptResponse> {
    return this.call(() => this.http.post<AcceptResponse>(this.url(`/sessions/${id}/proposals/${proposalId}/accept`), {}));
  }

  reject(id: string, proposalId: string): Observable<Proposal> {
    return this.call(() => this.http.post<Proposal>(this.url(`/sessions/${id}/proposals/${proposalId}/reject`), {}));
  }

  // ── chat ───────────────────────────────────────────────────────────────
  chatHistory(id: string): Observable<StoredChatMessage[]> {
    return this.call(() => this.http.get<StoredChatMessage[]>(this.url(`/sessions/${id}/chat`)));
  }

  /**
   * Streams one chat turn. Read with fetch because EventSource cannot send the Authorization header.
   * Unsubscribing aborts the request. The observable errors with an LlmApiError if the request itself
   * fails; problems inside the turn arrive as an 'error' event followed by 'done'.
   */
  streamChat(id: string, message: string, selectedDbIds: number[] = []): Observable<ChatEvent> {
    return this.streamEvents<ChatEvent>(`/sessions/${id}/chat`, { message, selectedDbIds });
  }

  // ── diagram layout ─────────────────────────────────────────────────────
  /**
   * Asks the layout assistant to fine-tune (part of) a pathway diagram. Streams status and tool events
   * while it works, then 'result' with the moves, then 'done'. It changes nothing itself: the diagram
   * editor applies the moves. Unsubscribing aborts the request.
   */
  streamDiagramLayout(request: LayoutAgentRequest): Observable<LayoutAgentEvent> {
    return this.streamEvents<LayoutAgentEvent>('/diagram/layout', request);
  }

  /** POSTs body and emits the server-sent events of the reply, with one token refresh on a 401. */
  private streamEvents<E>(path: string, body: unknown): Observable<E> {
    return new Observable<E>(subscriber => {
      const controller = new AbortController();
      const post = () => fetch(this.url(path), {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token') ?? ''}` },
        body: JSON.stringify(body)
      });
      (async () => {
        try {
          let res = await post();
          if (res.status === 401) {
            await firstValueFrom(this.tokenRefresh.refresh());
            res = await post();
          }
          if (!res.ok) {
            const body = await res.json().catch(() => null);
            throw toApiError(new HttpErrorResponse({ status: res.status, error: body }));
          }
          const reader = res.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const parsed = parseSse(buffer);
            buffer = parsed.rest;
            parsed.events.forEach(e => subscriber.next(e as E));
          }
          buffer += decoder.decode();
          if (buffer.trim()) parseSse(buffer + '\n\n').events.forEach(e => subscriber.next(e as E));
          subscriber.complete();
        } catch (e) {
          if ((e as { name?: string })?.name === 'AbortError') return;
          subscriber.error(e instanceof TypeError ? new LlmApiError(0, 'The annotation service is not reachable. Is curator-tool-llm running?') : toApiError(e));
        }
      })();
      return () => controller.abort();
    });
  }
}
