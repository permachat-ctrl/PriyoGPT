import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Compass,
  Feather,
  LockKeyhole,
  Menu,
  MessageCircle,
  PenLine,
  Plus,
  Plug,
} from 'lucide-react';
import { ChatSidebar } from '../components/chat/ChatSidebar';
import { ChatComposer } from '../components/chat/ChatComposer';
import { MessageList } from '../components/chat/MessageList';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { GlassButton } from '../components/ui/GlassButton';
import { AppLink } from '../components/ui/AppLink';
import { Logo } from '../components/ui/Logo';
import { useChat } from '../chat/chat-context';
import { useAccount } from '../account/context';
import { navigate } from '../lib/navigation';

const starterPrompts = [
  {
    Icon: Feather,
    text: 'Help me plan a calm, focused week',
    prompt: 'Help me plan a calm, focused week. Ask me a few questions first.',
  },
  {
    Icon: Compass,
    text: 'Explain something I’m curious about',
    prompt: 'I’m curious about something. Explain it simply, then go one level deeper.',
  },
  {
    Icon: PenLine,
    text: 'Help me find the right words',
    prompt: 'Help me find the right words for a message I need to send.',
  },
] as const;

export function ChatPage({ conversationId }: { conversationId: string | null }) {
  const { conversations, requests, storageAvailable, store, configured } = useChat();
  const { status, user } = useAccount();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selectedModels, setSelectedModels] = useState<Record<string, 'standard' | 'pro' | 'max'>>(
    {},
  );
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const conversation = conversations.find((item) => item.id === conversationId);
  const draftKey = conversationId ?? 'new';
  const selectedModel = selectedModels[draftKey] || conversation?.model || 'standard';
  const request = conversationId ? requests[conversationId] : undefined;
  const generating = request?.phase === 'connecting' || request?.phase === 'generating';
  const missingConversation = Boolean(conversationId && !conversation);

  useEffect(() => {
    const breakpoint = window.matchMedia('(min-width: 901px)');
    const resize = () => {
      if (breakpoint.matches) closeSidebar();
    };
    breakpoint.addEventListener('change', resize);
    return () => breakpoint.removeEventListener('change', resize);
  }, [closeSidebar]);

  useEffect(() => {
    if (conversation) document.title = `${conversation.title} — PriyoGPT`;
  }, [conversation]);

  if (status === 'loading') {
    return (
      <div className="chat-shell">
        <div className="chat-loading" role="status" aria-live="polite">
          <span className="chat-loading-mark">
            <Logo />
          </span>
          <span>Opening your space…</span>
        </div>
      </div>
    );
  }

  const fillStarter = (prompt: string) => {
    setDrafts((current) => ({ ...current, [draftKey]: prompt }));
    requestAnimationFrame(() => {
      const input = document.getElementById('chat-message');
      if (!(input instanceof HTMLTextAreaElement)) return;
      input.focus();
      input.setSelectionRange(prompt.length, prompt.length);
    });
  };

  const newChat = () => {
    setDrafts((current) => ({ ...current, new: '' }));
    closeSidebar();
    navigate('/chat', { focus: '#chat-message' });
    requestAnimationFrame(() => document.getElementById('chat-message')?.focus());
  };

  const deleteConversation = (id: string) => {
    const active = id === conversationId;
    if (!store.delete(id)) return;
    if (active) {
      navigate('/chat', { focus: '#chat-message' });
      requestAnimationFrame(() => document.getElementById('chat-message')?.focus());
    }
  };

  const send = () => {
    const id = store.send(conversationId, drafts[draftKey] ?? '', selectedModel);
    if (!id) return;
    setDrafts((current) => ({ ...current, [draftKey]: '' }));
    // The first message assigns an address to the current chat; it does not leave this page.
    if (id !== conversationId) navigate(`/chat/${id}`, { inPlace: true });
  };

  return (
    <div className="chat-shell">
      <a className="skip-link" href="#chat-message">
        Skip to message input
      </a>
      <ChatSidebar
        conversations={conversations}
        activeId={conversationId}
        open={sidebarOpen}
        onClose={closeSidebar}
        onNewChat={newChat}
        onRename={(id, title) => {
          store.rename(id, title);
        }}
        onDelete={deleteConversation}
      />
      <main
        id="main-content"
        className="chat-workspace"
        tabIndex={-1}
        inert={sidebarOpen ? true : undefined}
      >
        <header className="workspace-header">
          <div className="workspace-heading">
            <button
              type="button"
              className="icon-button chat-menu-toggle"
              aria-label="Open chat history"
              aria-expanded={sidebarOpen}
              aria-controls="chat-sidebar"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={19} />
            </button>
            <span className="workspace-title">
              {conversation?.title ??
                (missingConversation ? 'Conversation not found' : 'A fresh conversation')}
              <span>YOUR SPACE TO THINK OUT LOUD</span>
            </span>
          </div>
          <div className="workspace-header-actions">
            <span
              className={`connection-badge ${request?.phase === 'complete' ? 'is-connected' : ''}`}
            >
              <span />
              {request?.phase === 'error'
                ? 'Request failed'
                : generating
                  ? 'Connecting…'
                  : configured
                    ? 'AI enabled'
                    : 'AI not connected'}
            </span>
            <ThemeToggle />
            <button
              className="icon-button mobile-new-chat"
              type="button"
              aria-label="New chat"
              onClick={newChat}
            >
              <Plus size={19} />
            </button>
          </div>
        </header>
        {!storageAvailable && (
          <div className="chat-storage-notice" role="status">
            Browser storage is unavailable. Your conversations will only last for this visit.
          </div>
        )}
        {conversation ? (
          <MessageList
            key={conversation.id}
            conversation={conversation}
            request={request}
            configured={configured}
            saved={storageAvailable}
            onRetry={() => store.retry(conversation.id, selectedModel)}
          />
        ) : (
          <div
            className="chat-welcome"
            role="region"
            aria-label="Conversation welcome"
            tabIndex={0}
          >
            <div className="welcome-mark">
              <span />
              <Logo />
              <span />
            </div>
            <span className="eyebrow">
              {missingConversation ? 'A SMALL DETOUR' : 'A LITTLE SPACE FOR CONVERSATION'}
            </span>
            <h1>
              {missingConversation ? (
                <>
                  This chat isn’t <em>here.</em>
                </>
              ) : (
                <>
                  What’s on <em>your mind?</em>
                </>
              )}
            </h1>
            <p>
              {missingConversation ? (
                'This conversation isn’t saved in this browser. Start a new one to make a little space for your next thought.'
              ) : (
                <>
                  A question, a thought, a new perspective.
                  <br />
                  Every conversation starts with a little possibility.
                </>
              )}
            </p>
            {missingConversation ? (
              <GlassButton variant="glass" onClick={newChat}>
                Start a new chat <ArrowUpRight size={16} />
              </GlassButton>
            ) : (
              <>
                <div className="welcome-detail">
                  <MessageCircle size={14} />
                  <span>Your words. Your pace. Your space.</span>
                </div>
                {user ? (
                  <div className="starter-prompts" aria-label="Conversation starters">
                    {starterPrompts.map(({ Icon, text, prompt }) => (
                      <button
                        key={text}
                        type="button"
                        className="starter-prompt glass"
                        onClick={() => fillStarter(prompt)}
                      >
                        <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
                        <span>{text}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  configured && (
                    <div className="welcome-signin">
                      <LockKeyhole size={14} strokeWidth={1.7} aria-hidden="true" />
                      <span>Sign in to send messages to PriyoGPT.</span>
                      <AppLink href="/account">Sign in</AppLink>
                    </div>
                  )
                )}
              </>
            )}
            {!configured && !missingConversation && (
              <div className="welcome-development">
                <Plug size={15} />
                <span>
                  Interface preview<span className="development-divider">/</span>AI connection
                  pending
                </span>
              </div>
            )}
          </div>
        )}
        {!missingConversation && (
          <ChatComposer
            value={drafts[draftKey] ?? ''}
            onChange={(value) => setDrafts((current) => ({ ...current, [draftKey]: value }))}
            onSend={send}
            onStop={() => {
              if (conversationId) store.stop(conversationId);
            }}
            generating={generating}
            configured={configured}
            model={selectedModel}
            onModelChange={(model) =>
              setSelectedModels((current) => ({ ...current, [draftKey]: model }))
            }
          />
        )}
      </main>
    </div>
  );
}
