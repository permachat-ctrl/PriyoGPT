import type { ChatClient } from './client.ts';
import { ChatRequestError } from './client.ts';
import { loadConversations, saveConversations } from './storage.ts';
import { deriveTopicTitle } from '../../shared/topic-title.ts';
import {
  MAX_MESSAGE_LENGTH,
  type ChatMessage,
  type ChatSnapshot,
  type ChatStorage,
  type Conversation,
  type RequestState,
} from './types.ts';

type RunningRequest = { controller: AbortController; responseId: string };

/** Owns conversation state independently of React and of any AI provider. */
export class ChatStore {
  readonly client: ChatClient;
  private storage: ChatStorage;
  private snapshot: ChatSnapshot;
  private listeners = new Set<() => void>();
  private running = new Map<string, RunningRequest>();

  constructor(client: ChatClient, storage: ChatStorage) {
    this.client = client;
    this.storage = storage;
    this.snapshot = { ...loadConversations(storage), requests: {} };
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(patch: Partial<ChatSnapshot>, persist = false) {
    this.snapshot = { ...this.snapshot, ...patch };
    if (persist)
      this.snapshot = {
        ...this.snapshot,
        storageAvailable: saveConversations(this.storage, this.snapshot.conversations),
      };
    this.listeners.forEach((listener) => listener());
  }

  private setPhase(id: string, phase: RequestState['phase']) {
    this.publish({ requests: { ...this.snapshot.requests, [id]: { phase } } });
  }

  private updateConversation(
    id: string,
    update: (conversation: Conversation) => Conversation,
    persist = false,
  ) {
    this.publish(
      {
        conversations: this.snapshot.conversations.map((conversation) =>
          conversation.id === id ? update(conversation) : conversation,
        ),
      },
      persist,
    );
  }

  send(
    conversationId: string | null,
    input: string,
    model: 'standard' | 'pro' | 'max' = 'standard',
  ): string | null {
    const content = input.trim();
    if (!content || content.length > MAX_MESSAGE_LENGTH) return null;
    const existing = this.snapshot.conversations.find(
      (conversation) => conversation.id === conversationId,
    );
    if ((conversationId && !existing) || (conversationId && this.running.has(conversationId)))
      return null;
    const timestamp = new Date().toISOString();
    const id = existing?.id ?? crypto.randomUUID();
    const message: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      createdAt: timestamp,
      delivery: 'local',
    };
    const conversation: Conversation = existing
      ? { ...existing, model, messages: [...existing.messages, message], updatedAt: timestamp }
      : {
          id,
          title: deriveTopicTitle([{ role: 'user', content }]),
          createdAt: timestamp,
          updatedAt: timestamp,
          messages: [message],
          model,
        };
    this.publish(
      {
        conversations: [
          conversation,
          ...this.snapshot.conversations.filter((item) => item.id !== id),
        ],
      },
      true,
    );
    if (this.client.configured) void this.generate(conversation);
    else this.setPhase(id, 'unconfigured');
    return id;
  }

  private async generate(conversation: Conversation) {
    const id = conversation.id;
    const request = { controller: new AbortController(), responseId: crypto.randomUUID() };
    this.running.set(id, request);
    this.setPhase(id, 'connecting');
    let receivedText = false;
    let receivedTitle = false;
    try {
      for await (const event of this.client.stream({
        conversationId: id,
        messages: conversation.messages,
        model: conversation.model || 'standard',
        signal: request.controller.signal,
      })) {
        if (request.controller.signal.aborted || this.running.get(id) !== request) return;
        if (event.type === 'done') break;
        if (event.type === 'title') {
          receivedTitle = true;
          const clean = event.title.replace(/\s+/g, ' ').trim().slice(0, 70);
          if (clean) {
            this.updateConversation(id, (current) =>
              current.customTitle ? current : { ...current, title: clean },
            );
          }
          continue;
        }
        if (!event.text) continue;
        receivedText = true;
        this.updateConversation(id, (current) => {
          const response = current.messages.find((message) => message.id === request.responseId);
          const messages: ChatMessage[] = response
            ? current.messages.map((message) =>
                message.id === response.id
                  ? { ...message, content: message.content + event.text }
                  : message,
              )
            : [
                ...current.messages,
                {
                  id: request.responseId,
                  role: 'assistant',
                  content: event.text,
                  createdAt: new Date().toISOString(),
                  delivery: 'sent',
                  interrupted: true,
                  model: conversation.model || 'standard',
                },
              ];
          return {
            ...current,
            messages: messages.map((message) =>
              message.id === conversation.messages.at(-1)?.id
                ? { ...message, delivery: 'sent' }
                : message,
            ),
          };
        });
        this.setPhase(id, 'generating');
      }
      if (request.controller.signal.aborted || this.running.get(id) !== request) return;
      if (!receivedText) throw new Error('The backend returned no text.');
      this.updateConversation(id, (current) => {
        const messages = current.messages.map((message) =>
          message.id === request.responseId ? { ...message, interrupted: false } : message,
        );
        const title =
          !receivedTitle && !current.customTitle
            ? deriveTopicTitle(messages)
            : current.title;
        return {
          ...current,
          title,
          messages,
        };
      });
      this.setPhase(id, 'complete');
    } catch (error) {
      if (request.controller.signal.aborted || this.running.get(id) !== request) return;
      this.publish({
        requests: {
          ...this.snapshot.requests,
          [id]: {
            phase: 'error',
            error:
              error instanceof ChatRequestError
                ? error.message
                : 'The response did not come through. Please try again.',
            errorCode: error instanceof ChatRequestError ? error.code : 'AI_REQUEST_FAILED',
          },
        },
      });
    } finally {
      if (this.running.get(id) === request) {
        this.running.delete(id);
        this.publish({}, true);
      }
    }
  }

  rename(id: string, title: string): boolean {
    const clean = title.replace(/\s+/g, ' ').trim().slice(0, 70);
    if (!clean || !this.snapshot.conversations.some((conversation) => conversation.id === id))
      return false;
    this.updateConversation(
      id,
      (conversation) => ({ ...conversation, title: clean, customTitle: true }),
      true,
    );
    return true;
  }

  delete(id: string): boolean {
    if (!this.snapshot.conversations.some((conversation) => conversation.id === id)) return false;
    const request = this.running.get(id);
    if (request) {
      request.controller.abort();
      this.running.delete(id);
    }
    const requests = { ...this.snapshot.requests };
    delete requests[id];
    this.publish(
      {
        conversations: this.snapshot.conversations.filter((conversation) => conversation.id !== id),
        requests,
      },
      true,
    );
    return true;
  }

  retry(id: string, model?: 'standard' | 'pro' | 'max') {
    if (!this.client.configured || this.running.has(id)) return;
    const conversation = this.snapshot.conversations.find((item) => item.id === id);
    if (!conversation || !['error', 'stopped'].includes(this.snapshot.requests[id]?.phase)) return;
    const last = conversation.messages.at(-1);
    const messages =
      last?.role === 'assistant' && last.interrupted
        ? conversation.messages.slice(0, -1)
        : conversation.messages;
    const next = { ...conversation, messages, model: model || conversation.model || 'standard' };
    this.updateConversation(id, () => next, true);
    void this.generate(next);
  }

  stop(id: string) {
    const request = this.running.get(id);
    if (!request) return;
    request.controller.abort();
    this.running.delete(id);
    this.setPhase(id, 'stopped');
    this.publish({}, true);
  }

  stopAll() {
    for (const id of this.running.keys()) this.stop(id);
  }
}
