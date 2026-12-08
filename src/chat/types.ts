export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  delivery: 'local' | 'sent';
  interrupted?: boolean;
  model?: 'standard' | 'pro' | 'max';
};

export type Conversation = {
  id: string;
  title: string;
  customTitle?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  model?: 'standard' | 'pro' | 'max';
};

export type RequestState = {
  phase: 'connecting' | 'generating' | 'unconfigured' | 'complete' | 'stopped' | 'error';
  error?: string;
  errorCode?: string;
};

export type ChatSnapshot = {
  conversations: Conversation[];
  requests: Record<string, RequestState>;
  storageAvailable: boolean;
};

export type ChatStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const MAX_MESSAGE_LENGTH = 20_000;

export function isConversationId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value);
}
