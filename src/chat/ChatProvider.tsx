import { useEffect, useMemo, type ReactNode } from 'react';
import { chatClient, type ChatClient } from './client';
import { ChatContext } from './chat-context';
import { browserChatStorage } from './storage';
import { ChatStore } from './store';
import { useAccount } from '../account/context';

export function ChatProvider({
  children,
  client = chatClient,
}: {
  children: ReactNode;
  client?: ChatClient;
}) {
  const { user } = useAccount();
  const userId = user?.id;
  const store = useMemo(
    () =>
      new ChatStore(
        client,
        userId
          ? {
              getItem: (key) => browserChatStorage.getItem(key + '.user.' + userId),
              setItem: (key, value) => browserChatStorage.setItem(key + '.user.' + userId, value),
            }
          : browserChatStorage,
      ),
    [client, userId],
  );
  useEffect(() => () => store.stopAll(), [store]);
  return <ChatContext.Provider value={store}>{children}</ChatContext.Provider>;
}
