import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ChatStore } from './store';

export const ChatContext = createContext<ChatStore | null>(null);

export function useChat() {
  const store = useContext(ChatContext);
  if (!store) throw new Error('useChat requires ChatProvider');
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { ...snapshot, store, configured: store.client.configured };
}
