import { useEffect, useState, type ReactNode } from 'react';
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
  return (
    <SessionChatProvider key={user?.id || 'guest'} userId={user?.id} client={client}>
      {children}
    </SessionChatProvider>
  );
}

function SessionChatProvider({
  children,
  userId,
  client,
}: {
  children: ReactNode;
  userId?: string;
  client: ChatClient;
}) {
  const [store] = useState(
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
  );
  useEffect(() => () => store.stopAll(), [store]);
  return <ChatContext.Provider value={store}>{children}</ChatContext.Provider>;
}
