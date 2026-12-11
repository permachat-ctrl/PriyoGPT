import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, CircleAlert, Plug, RotateCcw } from 'lucide-react';
import { Logo } from '../ui/Logo';
import { GlassButton } from '../ui/GlassButton';
import { MessageMarkdown } from './MessageMarkdown';
import { MessageCopyButton } from './MessageCopyButton';
import { useTypedText } from './useTypedText';
import type { ChatMessage, Conversation, RequestState } from '../../chat/types';

type Props = {
  conversation: Conversation;
  request?: RequestState;
  configured: boolean;
  saved: boolean;
  onRetry: () => void;
};

export const MessageList = memo(function MessageList({
  conversation,
  request,
  configured,
  saved,
  onRetry,
}: Props) {
  const scrollArea = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const previousCount = useRef(0);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const lastMessage = conversation.messages.at(-1);
  const lastContent = lastMessage?.content;
  const generating = request?.phase === 'connecting' || request?.phase === 'generating';

  const scrollIfNearBottom = useCallback(() => {
    const area = scrollArea.current;
    if (!area || !nearBottom.current) return;
    if (area.scrollTop + area.clientHeight < area.scrollHeight - 1) {
      area.scrollTop = area.scrollHeight;
    }
  }, []);

  useLayoutEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    const newUserMessage =
      conversation.messages.length > previousCount.current && lastMessage?.role === 'user';
    const firstRender = previousCount.current === 0;
    previousCount.current = conversation.messages.length;
    if (nearBottom.current || newUserMessage) {
      area.scrollTo({ top: area.scrollHeight, behavior: firstRender ? 'instant' : 'auto' });
      nearBottom.current = true;
    }
  }, [conversation.messages.length, lastContent, lastMessage?.role, request?.phase]);

  return (
    <div className="message-area-wrap">
      <div
        className="message-scroll-area"
        data-streaming={generating}
        ref={scrollArea}
        role="region"
        aria-label="Conversation messages"
        tabIndex={0}
        onScroll={() => {
          const area = scrollArea.current;
          if (!area) return;
          nearBottom.current = area.scrollHeight - area.scrollTop - area.clientHeight < 100;
          const shouldShow = !nearBottom.current;
          setShowScrollButton((prev) => (prev === shouldShow ? prev : shouldShow));
        }}
      >
        <div className="message-column">
          <h1 className="sr-only">Conversation: {conversation.title}</h1>
          <div className="conversation-date">
            <span />A little space for this conversation
            <span />
          </div>
          {conversation.messages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              isStreaming={
                generating && message.id === lastMessage?.id && message.role === 'assistant'
              }
              generating={generating}
              saved={saved}
              onTypingProgress={scrollIfNearBottom}
            />
          ))}
          {request?.phase === 'connecting' && (
            <div className="response-loading" role="status">
              <Logo />
              <span>
                Waiting for a response
                <span className="loading-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </div>
          )}
          {request?.phase === 'generating' && (
            <p className="generation-status" role="status">
              PriyoGPT is responding…
            </p>
          )}
          {!configured && (
            <div className="connection-message" role="status">
              <span className="connection-icon">
                <Plug size={18} />
              </span>
              <div>
                <h2>A conversation space, ready for its AI.</h2>
                <p>
                  {saved
                    ? 'Your message is saved in this browser.'
                    : 'Your message is available for this visit.'}{' '}
                  An AI backend hasn’t been connected yet, so there’s no AI response. You can keep
                  writing or start a new chat.
                </p>
              </div>
            </div>
          )}
          {request?.phase === 'error' && (
            <div className="connection-message response-error" role="alert">
              <CircleAlert size={19} />
              <div>
                <h2>The response didn’t come through.</h2>
                <p>{request.error || 'Your message is still here. Try the connection again.'}</p>
                {request.errorCode === 'AUTH_REQUIRED' && (
                  <GlassButton href="/account" variant="quiet">
                    Sign in
                  </GlassButton>
                )}
                <GlassButton
                  variant="quiet"
                  className="message-action message-retry"
                  onClick={onRetry}
                >
                  <RotateCcw size={14} aria-hidden="true" /> Try again
                </GlassButton>
              </div>
            </div>
          )}
          {request?.phase === 'stopped' && (
            <div className="stopped-state" role="status">
              <span>Response stopped.</span>
              <GlassButton
                variant="quiet"
                className="message-action message-retry"
                onClick={onRetry}
              >
                <RotateCcw size={14} aria-hidden="true" /> Try again
              </GlassButton>
            </div>
          )}
        </div>
      </div>
      {showScrollButton && (
        <button
          className="scroll-to-bottom glass"
          type="button"
          aria-label="Scroll to latest message"
          onClick={() => {
            const area = scrollArea.current;
            area?.scrollTo({ top: area.scrollHeight, behavior: 'auto' });
          }}
        >
          <ArrowDown size={17} />
        </button>
      )}
    </div>
  );
});

const MessageItem = memo(function MessageItem({
  message,
  isStreaming,
  generating,
  saved,
  onTypingProgress,
}: {
  message: ChatMessage;
  isStreaming: boolean;
  generating: boolean;
  saved: boolean;
  onTypingProgress: () => void;
}) {
  const isAssistant = message.role === 'assistant';
  const { displayed, typing } = useTypedText(message.content, isAssistant && isStreaming);

  useLayoutEffect(() => {
    if (typing) onTypingProgress();
  }, [displayed, typing, onTypingProgress]);

  const active = isStreaming || typing;

  return (
    <article
      className={`chat-message chat-message--${message.role}`}
      data-streaming={active ? 'true' : undefined}
      aria-label={
        message.role === 'user'
          ? 'Your message'
          : `${message.model === 'max' ? 'PriyoGPT Max' : message.model === 'pro' ? 'PriyoGPT Pro' : 'PriyoGPT'} response`
      }
    >
      <div className="message-avatar" aria-hidden="true">
        {isAssistant ? <Logo /> : 'Y'}
      </div>
      <div className="message-content">
        <div className="message-author">
          {message.role === 'user'
            ? 'You'
            : message.model === 'max'
              ? 'PriyoGPT Max'
              : message.model === 'pro'
                ? 'PriyoGPT Pro'
                : 'PriyoGPT'}
          {message.delivery === 'local' && (
            <span>{saved ? 'Saved locally · not sent' : 'Not sent · this visit only'}</span>
          )}
        </div>
        <div className="message-body">
          {isAssistant ? <MessageMarkdown content={displayed} typing={typing} /> : message.content}
        </div>
        <div className="message-actions" data-streaming={isStreaming}>
          <MessageCopyButton text={message.content} disabled={isStreaming} />
        </div>
        {message.interrupted && !generating && (
          <p className="interrupted-note">Response incomplete.</p>
        )}
      </div>
    </article>
  );
});
