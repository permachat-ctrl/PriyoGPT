import {
  isConversationId,
  type ChatMessage,
  type ChatStorage,
  type Conversation,
} from './types.ts';

export const chatStorageKey = 'priyogpt.conversations.v1';

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

function isMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    isConversationId(item.id) &&
    (item.role === 'user' || item.role === 'assistant') &&
    typeof item.content === 'string' &&
    isDate(item.createdAt) &&
    (item.delivery === 'local' || item.delivery === 'sent')
  );
}

export function loadConversations(storage: ChatStorage): {
  conversations: Conversation[];
  storageAvailable: boolean;
} {
  try {
    const raw: unknown = JSON.parse(storage.getItem(chatStorageKey) ?? '[]');
    if (!Array.isArray(raw)) return { conversations: [], storageAvailable: true };
    const seen = new Set<string>();
    const conversations: Conversation[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      if (
        !isConversationId(item.id) ||
        seen.has(item.id) ||
        typeof item.title !== 'string' ||
        !isDate(item.createdAt) ||
        !isDate(item.updatedAt) ||
        !Array.isArray(item.messages)
      )
        continue;
      const messageIds = new Set<string>();
      const messages: ChatMessage[] = [];
      for (const message of item.messages as unknown[]) {
        if (!isMessage(message) || messageIds.has(message.id)) continue;
        messageIds.add(message.id);
        messages.push({
          id: message.id,
          role: message.role,
          content: message.content,
          createdAt: message.createdAt,
          delivery: message.delivery,
          interrupted: message.interrupted === true,
          model:
            message.model && ['standard', 'pro', 'max'].includes(message.model)
              ? message.model
              : undefined,
        });
      }
      if (messages.length === 0) continue;
      seen.add(item.id);
      conversations.push({
        id: item.id,
        title: item.title.slice(0, 70),
        ...(item.customTitle === true ? { customTitle: true } : {}),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        messages,
        model: ['standard', 'pro', 'max'].includes(item.model) ? item.model : 'standard',
      });
    }
    return { conversations, storageAvailable: true };
  } catch (error) {
    return { conversations: [], storageAvailable: error instanceof SyntaxError };
  }
}

export function saveConversations(storage: ChatStorage, conversations: Conversation[]): boolean {
  try {
    storage.setItem(chatStorageKey, JSON.stringify(conversations));
    return true;
  } catch {
    return false;
  }
}

export const browserChatStorage: ChatStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
};
