import { CONVERSATION_KEY, NLQueryConversationStore, SavedConversation, SavedExchange } from './nl-query-conversation-store.service';

describe('NLQueryConversationStore', () => {
  let store: NLQueryConversationStore;

  const exchange = (question: string): SavedExchange => ({ question, view: 'list', error: 'x' });
  const conversation = (overrides: Partial<SavedConversation> = {}): SavedConversation =>
    ({ user: 'curator1', exchanges: [exchange('q1')], draft: '', scrollTop: 0, ...overrides });

  beforeEach(() => {
    store = new NLQueryConversationStore();
    sessionStorage.removeItem(CONVERSATION_KEY);
    localStorage.setItem('login_username', 'curator1');
  });

  afterEach(() => {
    sessionStorage.removeItem(CONVERSATION_KEY);
    localStorage.removeItem('login_username');
  });

  it('gives a saved conversation back', () => {
    store.save(conversation({ draft: 'half a question', scrollTop: 120 }));

    expect(store.load()).toEqual(conversation({ draft: 'half a question', scrollTop: 120 }));
  });

  it('has nothing to give back when nothing was saved', () => {
    expect(store.load()).toBeNull();
  });

  it('saves nothing for an empty conversation with no draft', () => {
    store.save(conversation());
    store.save(conversation({ exchanges: [] }));

    // The second save, after New conversation, removes the first.
    expect(sessionStorage.getItem(CONVERSATION_KEY)).toBeNull();
  });

  it('gives the conversation back only to the curator who had it, and then forgets it', () => {
    store.save(conversation());
    localStorage.setItem('login_username', 'curator2');

    expect(store.load()).toBeNull();
    expect(sessionStorage.getItem(CONVERSATION_KEY)).toBeNull();
  });

  it('keeps a conversation saved after a logout for the same curator logging in again', () => {
    localStorage.removeItem('login_username');
    store.save(conversation());
    localStorage.setItem('login_username', 'curator1');

    expect(store.load()?.exchanges).toEqual([exchange('q1')]);
  });

  it('ignores a saved value it cannot read', () => {
    sessionStorage.setItem(CONVERSATION_KEY, '{not json');

    expect(store.load()).toBeNull();
  });

  it('leaves out the oldest exchanges when the conversation does not fit', () => {
    const setItem = Storage.prototype.setItem;
    spyOn(Storage.prototype, 'setItem').and.callFake(function (this: Storage, key: string, value: string) {
      if (value.includes('"q1"')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });

    store.save(conversation({ exchanges: [exchange('q1'), exchange('q2'), exchange('q3')] }));

    expect(store.load()?.exchanges.map(e => e.question)).toEqual(['q2', 'q3']);
  });
});
