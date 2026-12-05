import { Injectable } from '@angular/core';
import { NLQueryResponse } from './nl-query.service';

/** sessionStorage key for this tab's Ask the Graph conversation. */
export const CONVERSATION_KEY = 'nlQueryConversation';

/** One question and its outcome, as much of it as is needed to show it again. */
export interface SavedExchange {
  question: string;
  response?: NLQueryResponse;
  error?: string;
  view: 'list' | 'table';
  listSource?: string;
}

export interface SavedConversation {
  /** The curator who had the conversation (localStorage 'login_username'). */
  user: string | null;
  exchanges: SavedExchange[];
  /** A question typed but not yet sent. */
  draft: string;
  /** How far the conversation was scrolled. */
  scrollTop: number;
}

/**
 * Keeps the Ask the Graph conversation in sessionStorage, so it survives leaving the page and
 * coming back (Back, the menu, a reload). Before this, it lived only in NLQueryPanelComponent, and
 * any navigation in the tab destroyed it: a curator who followed a result link in the same tab
 * came Back to an empty page and had to ask everything again.
 *
 * - sessionStorage, not localStorage: the conversation belongs to the tab. A new tab starts a new
 *   conversation, and several tabs can each hold their own without overwriting each other.
 * - The conversation is saved with the user name of the curator who had it and only given back to
 *   that curator. Logging out (or the inactivity logout) clears the token and user name in
 *   localStorage but leaves sessionStorage alone, so without this check the next curator to log
 *   in in the same tab would see the previous one's questions and results. The panel passes the
 *   curator it was shown to, not whoever is logged in when it saves: the panel saves when it is
 *   destroyed, which can be after a logout or after someone else has logged in. A curator logged
 *   out for inactivity gets the conversation back on logging in again.
 * - Only what can't be rebuilt is saved: the rendered answer and the instance listings are built
 *   again from the response.
 * - A result can be large (up to the sidecar's row limit), and sessionStorage holds about 5 MB per
 *   site. When the conversation doesn't fit, the oldest exchanges are left out until it does, so
 *   the latest answers are the ones kept. Those left out are also missing from the context sent
 *   with follow-up questions after a restore.
 */
@Injectable({ providedIn: 'root' })
export class NLQueryConversationStore {
  load(): SavedConversation | null {
    let saved: SavedConversation;
    try {
      const raw = sessionStorage.getItem(CONVERSATION_KEY);
      if (!raw) return null;
      saved = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!saved || !Array.isArray(saved.exchanges) || saved.user !== this.currentUser()) {
      this.clear();
      return null;
    }
    return saved;
  }

  /** Save the conversation; load() gives it back only to conversation.user. */
  save(conversation: SavedConversation): void {
    if (!conversation.exchanges.length && !conversation.draft) {
      this.clear();
      return;
    }
    const exchanges = [...conversation.exchanges];
    for (;;) {
      try {
        sessionStorage.setItem(CONVERSATION_KEY,
          JSON.stringify({ ...conversation, exchanges }));
        return;
      } catch {
        // Over the storage quota: drop the oldest exchange and try again.
        if (!exchanges.length) {
          this.clear();
          return;
        }
        exchanges.shift();
      }
    }
  }

  clear(): void {
    sessionStorage.removeItem(CONVERSATION_KEY);
  }

  /** The curator logged in in this browser (set at login, removed at logout). */
  currentUser(): string | null {
    return localStorage.getItem('login_username');
  }
}
